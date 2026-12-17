import { formatCurrency } from '@/utils/format';

export type CuentaBajaSource = {
  id: number;
  codigo: string;
  descripcion: string;
  estado: string;
  saldo_afectado: number;
  hijos_count?: number;
  es_hoja?: boolean;
  hijos?: unknown[];
};

export function cuentaHijosCount(cuenta: CuentaBajaSource): number {
  if (typeof cuenta.hijos_count === 'number') return cuenta.hijos_count;
  if (cuenta.hijos) return cuenta.hijos.length;
  if (cuenta.es_hoja === false) return 1;
  return 0;
}

export function evaluarBajaCuenta(
  cuenta: CuentaBajaSource,
  fondoCuentaId?: number | null
) {
  const hijos = cuentaHijosCount(cuenta);
  const afectado = Number(cuenta.saldo_afectado) || 0;
  const esFondo = fondoCuentaId != null && fondoCuentaId === cuenta.id;
  const yaInactiva = cuenta.estado === 'INACTIVA';

  const noEliminar: string[] = [];
  if (esFondo) {
    noEliminar.push(
      'Está configurada como cuenta de Fondo a rendir. Primero hay que cambiar esa configuración en Cargos a rendir.'
    );
  }
  if (hijos > 0) {
    noEliminar.push(
      hijos === 1
        ? 'Tiene 1 subcuenta. Hay que eliminar o mover esa subcuenta antes de borrar esta cuenta.'
        : `Tiene ${hijos} subcuentas. Hay que eliminar o mover las subcuentas antes de borrar esta cuenta.`
    );
  }
  if (afectado > 0) {
    noEliminar.push(
      `Tiene saldo afectado de ${formatCurrency(afectado)} (imputaciones propias o de subcuentas). Mientras haya afectaciones no se puede eliminar.`
    );
  }

  const noDesactivar: string[] = [];
  if (yaInactiva) {
    noDesactivar.push('La cuenta ya está inactiva.');
  }
  if (esFondo) {
    noDesactivar.push(
      'Está configurada como cuenta de Fondo a rendir. No se puede desactivar hasta cambiar esa configuración.'
    );
  }
  if (afectado > 0) {
    noDesactivar.push(
      `Tiene saldo afectado de ${formatCurrency(afectado)}. No se puede desactivar mientras existan imputaciones.`
    );
  }

  return {
    puedeEliminar: noEliminar.length === 0,
    puedeDesactivar: noDesactivar.length === 0,
    noEliminar,
    noDesactivar,
  };
}
