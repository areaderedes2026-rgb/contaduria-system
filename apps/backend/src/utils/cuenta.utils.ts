/** Tipos de cuenta presupuestaria municipal */
export const TIPOS_CUENTA = ['RECURSO', 'GASTO', 'PATRIMONIAL'] as const;
export type TipoCuenta = (typeof TIPOS_CUENTA)[number];

export const ESTADOS_CUENTA = ['ACTIVA', 'INACTIVA'] as const;
export type EstadoCuenta = (typeof ESTADOS_CUENTA)[number];

const CODIGO_REGEX = /^[0-9]+(\.[0-9]+)*$/;

/** Espacio o punto separan segmentos. Siempre se guarda con punto (1.1.01). */
export function normalizeCodigoCuenta(codigo: string): string {
  return codigo
    .trim()
    .replace(/\s+/g, '.')
    .replace(/\.+/g, '.')
    .replace(/^\.+|\.+$/g, '');
}

export function getNivelFromCodigo(codigo: string): number {
  return codigo.split('.').length;
}

export function isValidCodigoFormat(codigo: string): boolean {
  return CODIGO_REGEX.test(codigo);
}

export function isValidCodigoHierarchy(codigo: string, padreCodigo: string | null): boolean {
  if (!padreCodigo) return true;
  return codigo.startsWith(`${padreCodigo}.`) && codigo !== padreCodigo;
}

export function calcularSaldoDisponible(saldoInicial: number, saldoAfectado: number): number {
  return Number((saldoInicial - saldoAfectado).toFixed(2));
}

export interface NodoSaldo {
  id: number;
  cuenta_padre_id: number | null;
  saldo_inicial: number;
  saldo_afectado: number;
  monto_pagado?: number;
}

export interface SaldoAgregado {
  saldo_inicial: number;
  saldo_afectado: number;
  saldo_disponible: number;
  monto_pagado: number;
  es_hoja: boolean;
  hijos_count: number;
}

/**
 * Importes de una cuenta padre = suma de sus hijas (recursivo).
 * Solo las hojas usan el saldo propio cargado en la cuenta.
 */
export function buildSaldosAgregados(rows: NodoSaldo[]): Map<number, SaldoAgregado> {
  const byId = new Map(rows.map((row) => [row.id, row]));
  const children = new Map<number, number[]>();

  for (const row of rows) {
    if (row.cuenta_padre_id != null && byId.has(row.cuenta_padre_id)) {
      const list = children.get(row.cuenta_padre_id) ?? [];
      list.push(row.id);
      children.set(row.cuenta_padre_id, list);
    }
  }

  const memo = new Map<number, SaldoAgregado>();
  const visiting = new Set<number>();

  function walk(id: number): SaldoAgregado {
    const cached = memo.get(id);
    if (cached) return cached;

    const row = byId.get(id);
    if (!row) {
      return {
        saldo_inicial: 0,
        saldo_afectado: 0,
        saldo_disponible: 0,
        monto_pagado: 0,
        es_hoja: true,
        hijos_count: 0,
      };
    }

    if (visiting.has(id)) {
      const fallback: SaldoAgregado = {
        saldo_inicial: row.saldo_inicial,
        saldo_afectado: row.saldo_afectado,
        saldo_disponible: calcularSaldoDisponible(row.saldo_inicial, row.saldo_afectado),
        monto_pagado: row.monto_pagado ?? 0,
        es_hoja: true,
        hijos_count: 0,
      };
      return fallback;
    }

    visiting.add(id);
    const kids = children.get(id) ?? [];
    let result: SaldoAgregado;

    if (kids.length === 0) {
      result = {
        saldo_inicial: row.saldo_inicial,
        saldo_afectado: row.saldo_afectado,
        saldo_disponible: calcularSaldoDisponible(row.saldo_inicial, row.saldo_afectado),
        monto_pagado: row.monto_pagado ?? 0,
        es_hoja: true,
        hijos_count: 0,
      };
    } else {
      let inicial = 0;
      let afectado = 0;
      let pagado = 0;
      for (const kidId of kids) {
        const child = walk(kidId);
        inicial += child.saldo_inicial;
        afectado += child.saldo_afectado;
        pagado += child.monto_pagado;
      }
      inicial = Number(inicial.toFixed(2));
      afectado = Number(afectado.toFixed(2));
      pagado = Number(pagado.toFixed(2));
      result = {
        saldo_inicial: inicial,
        saldo_afectado: afectado,
        saldo_disponible: calcularSaldoDisponible(inicial, afectado),
        monto_pagado: pagado,
        es_hoja: false,
        hijos_count: kids.length,
      };
    }

    visiting.delete(id);
    memo.set(id, result);
    return result;
  }

  for (const row of rows) walk(row.id);
  return memo;
}

export function applySaldoAgregado<T extends {
  id: number;
  saldo_inicial: number;
  saldo_afectado: number;
  saldo_disponible: number;
}>(
  cuenta: T,
  map: Map<number, SaldoAgregado>
): T & { es_hoja: boolean; hijos_count: number } {
  const agg = map.get(cuenta.id);
  if (!agg) {
    return {
      ...cuenta,
      es_hoja: true,
      hijos_count: 0,
    };
  }
  return {
    ...cuenta,
    saldo_inicial: agg.saldo_inicial,
    saldo_afectado: agg.saldo_afectado,
    saldo_disponible: agg.saldo_disponible,
    es_hoja: agg.es_hoja,
    hijos_count: agg.hijos_count,
  };
}
