import { AlertTriangle, Ban, Trash2 } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { Alert } from '@/components/ui/Alert';
import {
  evaluarBajaCuenta,
  type CuentaBajaSource,
} from '@/utils/cuentaBaja';

interface CuentaBajaModalProps {
  open: boolean;
  cuenta: CuentaBajaSource | null;
  fondoCuentaId?: number | null;
  onClose: () => void;
  onDelete: () => void;
  onDeactivate: () => void;
  deleting?: boolean;
  deactivating?: boolean;
  error?: string;
}

export function CuentaBajaModal({
  open,
  cuenta,
  fondoCuentaId,
  onClose,
  onDelete,
  onDeactivate,
  deleting,
  deactivating,
  error,
}: CuentaBajaModalProps) {
  if (!cuenta) return null;

  const baja = evaluarBajaCuenta(cuenta, fondoCuentaId);

  if (baja.puedeEliminar) {
    return (
      <Modal open={open} onClose={onClose} title="Confirmar eliminación" size="sm">
        <p className="mb-4 text-sm text-slate-600">
          ¿Está seguro que desea eliminar la cuenta{' '}
          <strong className="font-mono">{cuenta.codigo}</strong> — {cuenta.descripcion}? Esta
          acción no se puede deshacer.
        </p>
        {error && (
          <div className="mb-4">
            <Alert type="error">{error}</Alert>
          </div>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button variant="danger" loading={deleting} onClick={onDelete}>
            <Trash2 size={15} />
            Eliminar
          </Button>
        </div>
      </Modal>
    );
  }

  return (
    <Modal open={open} onClose={onClose} title="No se puede eliminar" size="sm">
      <div className="mb-4 flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-amber-100 text-amber-700">
          <AlertTriangle size={20} />
        </div>
        <div className="min-w-0 text-sm text-slate-600">
          <p>
            La cuenta <strong className="font-mono">{cuenta.codigo}</strong> — {cuenta.descripcion}{' '}
            no se puede eliminar por lo siguiente:
          </p>
          <ul className="mt-2 list-disc space-y-1 pl-4">
            {baja.noEliminar.map((motivo) => (
              <li key={motivo}>{motivo}</li>
            ))}
          </ul>
        </div>
      </div>

      {baja.puedeDesactivar ? (
        <p className="mb-4 text-sm text-slate-600">
          Puede <strong>desactivarla</strong>: dejará de usarse en nuevas imputaciones y no
          aparecerá entre las cuentas activas, pero se conserva el historial y los saldos.
        </p>
      ) : (
        <div className="mb-4 text-sm text-slate-600">
          Tampoco se puede desactivar:
          <ul className="mt-2 list-disc space-y-1 pl-4">
            {baja.noDesactivar.map((motivo) => (
              <li key={motivo}>{motivo}</li>
            ))}
          </ul>
        </div>
      )}

      {error && (
        <div className="mb-4">
          <Alert type="error">{error}</Alert>
        </div>
      )}

      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={onClose}>
          {baja.puedeDesactivar ? 'Cancelar' : 'Entendido'}
        </Button>
        {baja.puedeDesactivar && (
          <Button variant="danger" loading={deactivating} onClick={onDeactivate}>
            <Ban size={15} />
            Desactivar cuenta
          </Button>
        )}
      </div>
    </Modal>
  );
}
