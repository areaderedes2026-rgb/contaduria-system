import type { PoolClient } from 'pg';
import type { EstadoExpediente } from './expediente.utils.js';

/** Estados en los que aún puede librarse una afectación/anticipo pendiente. */
export const ESTADOS_PERMITE_LIBRAMIENTO: readonly EstadoExpediente[] = [
  'AFECTADO',
  'LIBRADO',
  'PAGADO',
];

export function puedeLibrarPendiente(estado: string, anulado: boolean): boolean {
  return !anulado && (ESTADOS_PERMITE_LIBRAMIENTO as readonly string[]).includes(estado);
}

export function puedeRegistrarPago(estado: string, anulado: boolean): boolean {
  return puedeLibrarPendiente(estado, anulado);
}

function derivarEstado(params: {
  pendientesDeLibrar: number;
  libramientosActivos: number;
  libramientosImpagos: number;
}): EstadoExpediente {
  if (params.pendientesDeLibrar > 0) {
    return params.libramientosActivos > 0 ? 'LIBRADO' : 'AFECTADO';
  }
  if (params.libramientosImpagos > 0) return 'LIBRADO';
  if (params.libramientosActivos > 0) return 'PAGADO';
  return 'AFECTADO';
}

/**
 * Recalcula AFECTADO / LIBRADO / PAGADO según documentos pendientes y libramientos.
 * No toca ARCHIVADO ni expedientes anulados.
 */
export async function applyEstadoExpedienteDerivado(
  client: PoolClient,
  expedienteId: number,
  usuarioId: number
): Promise<{ anterior: EstadoExpediente; nuevo: EstadoExpediente }> {
  const result = await client.query<{
    estado: EstadoExpediente;
    circuito: string;
    anulado: boolean;
    pendientes: string;
    libs_activos: string;
    libs_impagos: string;
  }>(
    `SELECT
       e.estado,
       COALESCE(e.circuito, 'NORMAL') AS circuito,
       e.anulado,
       (
         CASE WHEN COALESCE(e.circuito, 'NORMAL') = 'CARGO_A_RENDIR' THEN (
           SELECT COUNT(*)::text FROM anticipos a
           WHERE a.expediente_id = e.id AND a.deleted_at IS NULL AND a.anulada = false
             AND NOT EXISTS (
               SELECT 1 FROM libramientos_anticipo l
               WHERE l.anticipo_id = a.id AND l.deleted_at IS NULL AND l.anulado = false
             )
         ) ELSE (
           SELECT COUNT(*)::text FROM afectaciones a
           WHERE a.expediente_id = e.id AND a.deleted_at IS NULL AND a.anulada = false
             AND NOT EXISTS (
               SELECT 1 FROM libramientos l
               WHERE l.afectacion_id = a.id AND l.deleted_at IS NULL AND l.anulado = false
             )
         ) END
       ) AS pendientes,
       (
         CASE WHEN COALESCE(e.circuito, 'NORMAL') = 'CARGO_A_RENDIR' THEN (
           SELECT COUNT(*)::text FROM libramientos_anticipo l
           WHERE l.expediente_id = e.id AND l.deleted_at IS NULL AND l.anulado = false
         ) ELSE (
           SELECT COUNT(*)::text FROM libramientos l
           WHERE l.expediente_id = e.id AND l.deleted_at IS NULL AND l.anulado = false
         ) END
       ) AS libs_activos,
       (
         CASE WHEN COALESCE(e.circuito, 'NORMAL') = 'CARGO_A_RENDIR' THEN (
           SELECT COUNT(*)::text FROM libramientos_anticipo l
           WHERE l.expediente_id = e.id AND l.deleted_at IS NULL AND l.anulado = false AND l.pagado = false
         ) ELSE (
           SELECT COUNT(*)::text FROM libramientos l
           WHERE l.expediente_id = e.id AND l.deleted_at IS NULL AND l.anulado = false AND l.pagado = false
         ) END
       ) AS libs_impagos
     FROM expedientes e
     WHERE e.id = $1 AND e.deleted_at IS NULL`,
    [expedienteId]
  );

  const row = result.rows[0];
  if (!row) {
    throw new Error('EXPEDIENTE_NOT_FOUND');
  }

  const anterior = row.estado;
  if (row.anulado || anterior === 'ARCHIVADO' || anterior === 'INICIADO') {
    return { anterior, nuevo: anterior };
  }

  const nuevo = derivarEstado({
    pendientesDeLibrar: parseInt(row.pendientes ?? '0', 10),
    libramientosActivos: parseInt(row.libs_activos ?? '0', 10),
    libramientosImpagos: parseInt(row.libs_impagos ?? '0', 10),
  });

  if (nuevo !== anterior) {
    await client.query(
      `UPDATE expedientes SET estado = $1, usuario_modificacion_id = $2, updated_at = NOW()
       WHERE id = $3 AND deleted_at IS NULL`,
      [nuevo, usuarioId, expedienteId]
    );
  }

  return { anterior, nuevo };
}
