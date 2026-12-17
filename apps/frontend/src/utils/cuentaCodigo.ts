/**
 * Espacio o punto separan la jerarquía. En pantalla y en la base queda con punto.
 * Mientras se escribe se permite un punto al final (1.1.).
 */
export function normalizeCodigoCuentaTyping(value: string): string {
  return value
    .replace(/[^\d.\s]/g, '')
    .replace(/\s+/g, '.')
    .replace(/\.{2,}/g, '.');
}

export function normalizeCodigoCuenta(value: string): string {
  return normalizeCodigoCuentaTyping(value).replace(/^\.+|\.+$/g, '');
}

/** Padre más específico cuyo código es prefijo jerárquico (5.1.01 → 5.1, o 5 si 5.1 no existe). */
export function resolvePadreDesdeCodigo<T extends { id: number; codigo: string }>(
  codigo: string,
  padres: T[],
  excludeId?: number
): T | null {
  const normalized = normalizeCodigoCuenta(codigo);
  if (!normalized) return null;

  const byCodigo = new Map<string, T>();
  for (const padre of padres) {
    if (excludeId != null && padre.id === excludeId) continue;
    byCodigo.set(padre.codigo, padre);
  }

  const parts = normalized.split('.');
  for (let i = parts.length - 1; i >= 1; i--) {
    const found = byCodigo.get(parts.slice(0, i).join('.'));
    if (found) return found;
  }
  return null;
}
