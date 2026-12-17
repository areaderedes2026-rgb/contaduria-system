export interface HistorialItem {
  created_at: string | Date;
  usuario_id?: number | null;
  usuario_nombre?: string | null;
  usuario_username?: string | null;
}

export interface HistorialFilterState {
  desde: string;
  hasta: string;
  usuarioKey: string;
}

export const EMPTY_HISTORIAL_FILTERS: HistorialFilterState = {
  desde: '',
  hasta: '',
  usuarioKey: '',
};

export function historialHasFilters(filters: HistorialFilterState): boolean {
  return Boolean(filters.desde || filters.hasta || filters.usuarioKey);
}

export function historialUserKey(item: HistorialItem): string {
  if (item.usuario_id != null) return `id:${item.usuario_id}`;
  const name = (item.usuario_nombre || item.usuario_username || '').trim();
  if (name) return `name:${name}`;
  return 'sistema';
}

export function historialUserLabel(item: HistorialItem): string {
  return (item.usuario_nombre || item.usuario_username || 'Sistema').trim() || 'Sistema';
}

export function uniqueHistorialUsers(items: HistorialItem[]): Array<{ key: string; label: string }> {
  const map = new Map<string, string>();
  for (const item of items) {
    const key = historialUserKey(item);
    if (!map.has(key)) map.set(key, historialUserLabel(item));
  }
  return [...map.entries()]
    .map(([key, label]) => ({ key, label }))
    .sort((a, b) => a.label.localeCompare(b.label, 'es'));
}

function toTime(value: string | Date): number {
  return value instanceof Date ? value.getTime() : new Date(value).getTime();
}

function startOfDay(isoDate: string): number {
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(y, m - 1, d).getTime();
}

function endOfDay(isoDate: string): number {
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(y, m - 1, d, 23, 59, 59, 999).getTime();
}

export function filterHistorial<T extends HistorialItem>(
  items: T[],
  filters: HistorialFilterState
): T[] {
  const desde = filters.desde ? startOfDay(filters.desde) : null;
  const hasta = filters.hasta ? endOfDay(filters.hasta) : null;
  const userKey = filters.usuarioKey;

  return items.filter((item) => {
    const time = toTime(item.created_at);
    if (Number.isNaN(time)) return false;
    if (desde != null && time < desde) return false;
    if (hasta != null && time > hasta) return false;
    if (userKey && historialUserKey(item) !== userKey) return false;
    return true;
  });
}
