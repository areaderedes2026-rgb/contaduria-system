import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useAuthStore } from '@/stores/authStore';
import { getMe } from '@/services/auth.service';
import { ApiClientError, pingApi } from '@/services/api';
import { forceLogout } from '@/lib/session';
import { hardReloadApp } from '@/lib/displayMode';
import { BootScreen } from '@/components/app/BootScreen';

const HYDRATE_FALLBACK_MS = 2000;
const ME_TIMEOUT_MS = 10_000;
const RETRY_MS = 2500;
const OFFICE_HOST = 'contaduria.local';

function isLanHostname(hostname: string): boolean {
  return /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[0-1])\.)/.test(hostname);
}

/** Si abrieron la PWA por IP, pasar al nombre estable (hosts ya apunta bien). */
function redirectLanIpToOfficeHost(): boolean {
  if (typeof window === 'undefined') return false;
  const { hostname, port, pathname, search, hash } = window.location;
  if (hostname === OFFICE_HOST || hostname === 'localhost' || hostname === '127.0.0.1') {
    return false;
  }
  if (!isLanHostname(hostname)) return false;
  const p = port || '3000';
  window.location.replace(`https://${OFFICE_HOST}:${p}${pathname}${search}${hash}`);
  return true;
}

type GatePhase = 'hydrating' | 'validating' | 'waiting-server' | 'ready';

function dismissHtmlSplash(): void {
  try {
    window.__CONTADURIA_BOOTED__ = true;
    window.__contaduriaDismissBootSplash?.();
  } catch {
    /* ignore */
  }
}

async function getMeWithTimeout(ms: number) {
  let timer: number | undefined;
  try {
    return await Promise.race([
      getMe(),
      new Promise<never>((_, reject) => {
        timer = window.setTimeout(() => {
          reject(new ApiClientError('Tiempo de espera agotado', 0, 'NETWORK_ERROR'));
        }, ms);
      }),
    ]);
  } finally {
    if (timer) window.clearTimeout(timer);
  }
}

/**
 * 1) Espera rehidratación de localStorage
 * 2) Si hay token, valida /auth/me antes de mostrar la app
 * 3) Si el servidor aún no responde (PC recién encendida), espera con feedback
 * 4) Si el token expiró, redirige a login con mensaje claro
 */
export function AuthSessionGate({ children }: { children: ReactNode }) {
  const token = useAuthStore((s) => s.token);
  const hasHydrated = useAuthStore((s) => s.hasHydrated);
  const setUser = useAuthStore((s) => s.setUser);
  const [phase, setPhase] = useState<GatePhase>('hydrating');
  const [attempt, setAttempt] = useState(0);
  const cancelledRef = useRef(false);
  const validatingRef = useRef(false);
  const [redirecting, setRedirecting] = useState(() => {
    if (typeof window === 'undefined') return false;
    const { hostname } = window.location;
    return (
      hostname !== OFFICE_HOST &&
      hostname !== 'localhost' &&
      hostname !== '127.0.0.1' &&
      isLanHostname(hostname)
    );
  });

  useEffect(() => {
    if (redirecting && redirectLanIpToOfficeHost()) return;
    setRedirecting(false);
  }, [redirecting]);

  useEffect(() => {
    if (hasHydrated) return;
    const t = window.setTimeout(() => {
      useAuthStore.getState().setHasHydrated(true);
    }, HYDRATE_FALLBACK_MS);
    return () => window.clearTimeout(t);
  }, [hasHydrated]);

  const validateSession = useCallback(async () => {
    if (validatingRef.current) return;
    validatingRef.current = true;

    const currentToken = useAuthStore.getState().token;
    if (!currentToken) {
      setPhase('ready');
      dismissHtmlSplash();
      validatingRef.current = false;
      return;
    }

    setPhase((prev) => (prev === 'waiting-server' ? 'waiting-server' : 'validating'));

    try {
      const user = await getMeWithTimeout(ME_TIMEOUT_MS);
      if (cancelledRef.current) return;
      setUser(user);
      setPhase('ready');
      dismissHtmlSplash();
    } catch (err: unknown) {
      if (cancelledRef.current) return;

      const unauthorized =
        err instanceof ApiClientError &&
        (err.statusCode === 401 ||
          err.code === 'INVALID_TOKEN' ||
          err.code === 'NO_TOKEN');

      if (unauthorized) {
        forceLogout('expired');
        return;
      }

      // Red / timeout / backend caído: esperar con UI (no echar al usuario)
      setPhase('waiting-server');
      dismissHtmlSplash();
    } finally {
      validatingRef.current = false;
    }
  }, [setUser]);

  useEffect(() => {
    if (redirecting) return;
    if (!hasHydrated) {
      setPhase('hydrating');
      return;
    }

    cancelledRef.current = false;
    void validateSession();

    return () => {
      cancelledRef.current = true;
      validatingRef.current = false;
    };
  }, [hasHydrated, token, attempt, validateSession, redirecting]);

  // Reintento automático mientras el servidor no responde
  useEffect(() => {
    if (phase !== 'waiting-server') return;

    const tick = window.setInterval(() => {
      void (async () => {
        const online = await pingApi();
        if (online && !cancelledRef.current) {
          setAttempt((n) => n + 1);
        }
      })();
    }, RETRY_MS);

    return () => window.clearInterval(tick);
  }, [phase]);

  // Sin token: listo apenas hidrata
  useEffect(() => {
    if (redirecting) return;
    if (hasHydrated && !token) {
      setPhase('ready');
      dismissHtmlSplash();
    }
  }, [hasHydrated, token, redirecting]);

  if (redirecting) {
    return (
      <BootScreen
        message="Abriendo la dirección estable…"
        hint={`https://${OFFICE_HOST}:3000`}
      />
    );
  }

  if (phase === 'hydrating') {
    return <BootScreen message="Cargando sesión…" hint="Preparando el sistema" />;
  }

  if (phase === 'validating') {
    return (
      <BootScreen
        message="Verificando sesión…"
        hint="Comprobando que su acceso siga vigente"
      />
    );
  }

  if (phase === 'waiting-server') {
    return (
      <BootScreen
        message="Conectando con el servidor…"
        hint="En esta PC abra Chrome en https://contaduria.local:3000 (no use la IP). Si acaba de encender, espere a Docker y a Iniciar servidor."
        onRetry={() => setAttempt((n) => n + 1)}
        onReload={hardReloadApp}
        retryLabel="Reintentar ahora"
      />
    );
  }

  return children;
}

declare global {
  interface Window {
    __CONTADURIA_BOOTED__?: boolean;
    __contaduriaDismissBootSplash?: () => void;
  }
}
