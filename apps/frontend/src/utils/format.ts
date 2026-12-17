export function formatCurrency(value: number): string {
  return new Intl.NumberFormat('es-AR', {
    style: 'currency',
    currency: 'ARS',
    minimumFractionDigits: 2,
  }).format(value);
}

/**
 * Convierte un número a texto de importe argentino (1.234.567,89).
 */
export function toImporteInput(value: number): string {
  if (!Number.isFinite(value)) return '';
  const fixed = (Math.round(value * 100) / 100).toFixed(2);
  const [intPart, decPart] = fixed.split('.');
  const intFormatted = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${intFormatted},${decPart}`;
}

function splitImporteTyping(value: string): { intRaw: string; decRaw: string | null } | null {
  const s = value.replace(/[^\d.,]/g, '');
  if (!s) return null;

  const lastComma = s.lastIndexOf(',');
  const lastDot = s.lastIndexOf('.');

  let intPart: string;
  let decPart: string | null = null;

  if (lastComma >= 0 && lastDot >= 0) {
    if (lastComma > lastDot) {
      intPart = s.slice(0, lastComma);
      decPart = s.slice(lastComma + 1);
    } else {
      intPart = s.slice(0, lastDot);
      decPart = s.slice(lastDot + 1);
    }
  } else if (lastComma >= 0) {
    intPart = s.slice(0, lastComma);
    decPart = s.slice(lastComma + 1);
  } else if (lastDot >= 0) {
    const after = s.slice(lastDot + 1).replace(/\D/g, '');
    // Punto como decimal: al final, o 1–2 dígitos. Tres dígitos = miles (1.000).
    if (after.length <= 2) {
      intPart = s.slice(0, lastDot);
      decPart = after;
    } else {
      intPart = s;
      decPart = null;
    }
  } else {
    intPart = s;
    decPart = null;
  }

  let intRaw = intPart.replace(/\D/g, '').replace(/^0+(?=\d)/, '');
  if (intRaw === '') intRaw = '0';
  const decRaw = decPart == null ? null : decPart.replace(/\D/g, '').slice(0, 2);
  return { intRaw, decRaw };
}

/**
 * Formatea un importe mientras se escribe (formato argentino: 1.234.567,89).
 * Miles con punto. Coma o punto inician los decimales (hasta 2).
 * No fuerza ",00" al tipear: eso se completa al salir del campo.
 */
export function formatImporteInput(value: string): string {
  const parts = splitImporteTyping(value);
  if (!parts) return '';

  const intFormatted = parts.intRaw.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  if (parts.decRaw == null) return intFormatted;
  return `${intFormatted},${parts.decRaw}`;
}

/** Completa decimales a 2 dígitos (usar en blur). */
export function finalizeImporteInput(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return '';
  const parsed = parseImporteAR(trimmed);
  if (Number.isNaN(parsed)) return trimmed;
  return toImporteInput(parsed);
}

/**
 * Posición del cursor tras reformatear, para seguir escribiendo en la parte correcta.
 */
function prefixEnteredDecimals(prefix: string): number | null {
  const comma = prefix.lastIndexOf(',');
  const dot = prefix.lastIndexOf('.');
  if (comma >= 0 && comma > dot) {
    return prefix.slice(comma + 1).replace(/\D/g, '').length;
  }
  if (dot >= 0 && dot > comma) {
    const after = prefix.slice(dot + 1);
    if (/^\d{0,2}$/.test(after)) return after.replace(/\D/g, '').length;
  }
  return null;
}

export function getImporteCaretIndex(
  rawValue: string,
  rawCursor: number,
  formatted: string
): number {
  if (!formatted) return 0;

  const prefix = rawValue.slice(0, Math.max(0, rawCursor));
  const formattedComma = formatted.indexOf(',');
  const decTyped = prefixEnteredDecimals(prefix);

  if (decTyped != null) {
    if (formattedComma === -1) return formatted.length;
    return Math.min(formattedComma + 1 + Math.min(decTyped, 2), formatted.length);
  }

  const intDigitsBefore = prefix.replace(/\D/g, '').length;
  if (intDigitsBefore <= 0) {
    return formattedComma === -1 ? 0 : formattedComma;
  }

  let seen = 0;
  for (let i = 0; i < formatted.length; i++) {
    const ch = formatted[i];
    if (ch === ',') break;
    if (/\d/.test(ch)) {
      seen += 1;
      if (seen === intDigitsBefore) return i + 1;
    }
  }

  return formattedComma === -1 ? formatted.length : formattedComma;
}

/** Convierte un importe en formato argentino a número. */
export function parseImporteAR(formatted: string): number {
  const trimmed = formatted.trim();
  if (!trimmed) return NaN;

  const lastComma = trimmed.lastIndexOf(',');
  const lastDot = trimmed.lastIndexOf('.');

  let normalized: string;
  if (lastComma >= 0 && lastDot >= 0) {
    normalized =
      lastComma > lastDot
        ? trimmed.replace(/\./g, '').replace(',', '.')
        : trimmed.replace(/,/g, '');
  } else if (lastComma >= 0) {
    normalized = trimmed.replace(/\./g, '').replace(',', '.');
  } else if (lastDot >= 0) {
    const after = trimmed.slice(lastDot + 1).replace(/\D/g, '');
    if (after.length <= 2) {
      const intPart = trimmed.slice(0, lastDot).replace(/\D/g, '') || '0';
      normalized = `${intPart}.${after || '0'}`;
    } else {
      normalized = trimmed.replace(/\./g, '');
    }
  } else {
    normalized = trimmed.replace(/\D/g, '');
  }

  return parseFloat(normalized);
}

export const TIPO_CUENTA_LABELS: Record<string, string> = {
  RECURSO: 'Recurso',
  GASTO: 'Gasto',
  PATRIMONIAL: 'Patrimonial',
};

export const ESTADO_CUENTA_LABELS: Record<string, string> = {
  ACTIVA: 'Activa',
  INACTIVA: 'Inactiva',
};

export const ESTADO_EXPEDIENTE_LABELS: Record<string, string> = {
  INICIADO: 'Iniciado',
  AFECTADO: 'Afectado',
  LIBRADO: 'Librado',
  PAGADO: 'Pagado',
  ARCHIVADO: 'Archivado',
};

export function labelTramiteExpediente(circuito?: string): string {
  if (circuito === 'CARGO_A_RENDIR') return 'Anticipo';
  if (circuito === 'NORMAL') return 'Afectación';
  return 'Sin definir';
}

export function labelEstadoExpediente(
  estado: string,
  circuito?: string
): string {
  if (circuito === 'CARGO_A_RENDIR' && estado === 'AFECTADO') return 'Anticipado';
  return ESTADO_EXPEDIENTE_LABELS[estado] ?? estado;
}

export function formatDate(date: string): string {
  const [y, m, d] = date.split('-');
  return `${d}/${m}/${y}`;
}

export function formatExpedienteNumero(numero: number, anio: number): string {
  return `${numero}/${anio}`;
}

function anioDesde(anioOrFecha: number | string): number {
  if (typeof anioOrFecha === 'number') return anioOrFecha;
  const year = parseInt(anioOrFecha.slice(0, 4), 10);
  return Number.isFinite(year) ? year : new Date().getFullYear();
}

/** Formato afectación: {numero}/{año}, correlativo anual. */
export function formatAfectacionNumero(numero: number, anioOrFecha: number | string): string {
  return `${numero}/${anioDesde(anioOrFecha)}`;
}

/** Formato libramiento: {numero}/{año}, correlativo anual. */
export function formatLibramientoNumero(numero: number, anioOrFecha: number | string): string {
  return formatAfectacionNumero(numero, anioOrFecha);
}

/** Formato anticipo: {numero}/{año}, correlativo anual. */
export function formatAnticipoNumero(numero: number, anioOrFecha: number | string): string {
  return formatAfectacionNumero(numero, anioOrFecha);
}

/** Formato pago: {numero}/{anio} correlativo anual. */
export function formatPagoNumero(numero: number, anio: number): string {
  return `${numero}/${anio}`;
}
