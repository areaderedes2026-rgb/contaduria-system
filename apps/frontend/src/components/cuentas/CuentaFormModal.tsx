import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { CuentaPadreCombobox } from '@/components/cuentas/CuentaPadreCombobox';
import {
  SpreadsheetFieldGrid,
  SpreadsheetFormError,
  SpreadsheetFormFooter,
  cellInput,
  cellSelect,
  type SpreadsheetField,
} from '@/components/spreadsheet';
import {
  createCuenta,
  getCuentasPadres,
  updateCuenta,
} from '@/services/cuentas.service';
import { ApiClientError } from '@/services/api';
import {
  formatCurrency,
  toImporteInput,
  parseImporteAR,
  TIPO_CUENTA_LABELS,
} from '@/utils/format';
import { ImporteInput } from '@/components/ui/ImporteInput';
import type { Cuenta, CuentaPadreOption, CuentaTreeNode } from '@/types';
import {
  normalizeCodigoCuenta,
  normalizeCodigoCuentaTyping,
  resolvePadreDesdeCodigo,
} from '@/utils/cuentaCodigo';

interface FormState {
  codigo: string;
  descripcion: string;
  tipo: string;
  saldo_inicial: string;
  estado: string;
}

type FieldId = 'codigo' | 'descripcion' | 'tipo' | 'padre' | 'saldo' | 'estado';

const TIPO_OPTIONS = [
  { value: 'RECURSO', label: 'Recurso' },
  { value: 'GASTO', label: 'Gasto' },
  { value: 'PATRIMONIAL', label: 'Patrimonial' },
];

const CODIGO_REGEX = /^[0-9]+(\.[0-9]+)*$/;
const CODIGO_INPUT_ID = 'cuenta-form-codigo';
const PADRE_SEARCH_ID = 'cuenta-form-padre-search';
const SALDO_INPUT_ID = 'cuenta-form-saldo';

function emptyForm(): FormState {
  return {
    codigo: '',
    descripcion: '',
    tipo: 'RECURSO',
    saldo_inicial: '',
    estado: 'ACTIVA',
  };
}

function formFromCuenta(cuenta: Cuenta | CuentaTreeNode): FormState {
  return {
    codigo: cuenta.codigo,
    descripcion: cuenta.descripcion,
    tipo: cuenta.tipo,
    saldo_inicial: toImporteInput(Number(cuenta.saldo_inicial) || 0),
    estado: cuenta.estado,
  };
}

interface CuentaFormModalProps {
  open: boolean;
  onClose: () => void;
  editingCuenta?: Cuenta | CuentaTreeNode | null;
}

export function CuentaFormModal({
  open,
  onClose,
  editingCuenta = null,
}: CuentaFormModalProps) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState<FormState>(emptyForm);
  const [padre, setPadre] = useState<CuentaPadreOption | null>(null);
  const [formError, setFormError] = useState('');
  const [codigoSugerido, setCodigoSugerido] = useState(false);
  const [committedCodigo, setCommittedCodigo] = useState('');

  const codigoRef = useRef<HTMLInputElement>(null);
  const descripcionRef = useRef<HTMLTextAreaElement>(null);
  const tipoRef = useRef<HTMLSelectElement>(null);
  const estadoRef = useRef<HTMLSelectElement>(null);

  const isEdit = !!editingCuenta;
  const esCuentaPadre = isEdit && editingCuenta?.es_hoja === false;
  const codigoBloqueado =
    isEdit &&
    !!editingCuenta &&
    (Number(editingCuenta.saldo_afectado) > 0 || esCuentaPadre);

  const { data: padres = [], isLoading: loadingPadres } = useQuery({
    queryKey: ['cuentas-padres'],
    queryFn: getCuentasPadres,
    enabled: open,
  });

  useEffect(() => {
    if (!open) return;

    if (editingCuenta) {
      const nextForm = formFromCuenta(editingCuenta);
      setForm(nextForm);
      setCommittedCodigo(nextForm.codigo);
      setPadre(
        editingCuenta.cuenta_padre_id
          ? (padres.find((p) => p.id === editingCuenta.cuenta_padre_id) ??
              resolvePadreDesdeCodigo(nextForm.codigo, padres, editingCuenta.id))
          : resolvePadreDesdeCodigo(nextForm.codigo, padres, editingCuenta.id)
      );
      setCodigoSugerido(false);
    } else {
      setForm(emptyForm());
      setPadre(null);
      setCommittedCodigo('');
      setCodigoSugerido(false);
    }
    setFormError('');
  }, [open, editingCuenta]);

  useEffect(() => {
    if (!open || !committedCodigo) return;
    setPadre(resolvePadreDesdeCodigo(committedCodigo, padres, editingCuenta?.id));
  }, [open, padres, committedCodigo, editingCuenta?.id]);

  const commitCodigo = (raw: string) => {
    const typed = normalizeCodigoCuentaTyping(raw);
    const committed = normalizeCodigoCuenta(typed);
    setForm((prev) => ({ ...prev, codigo: committed || typed }));
    setCommittedCodigo(committed);
    setCodigoSugerido(false);
    if (codigoBloqueado) return null;
    const resolved = resolvePadreDesdeCodigo(committed, padres, editingCuenta?.id);
    setPadre(resolved);
    return resolved;
  };

  const focusField = (id: FieldId | 'submit') => {
    requestAnimationFrame(() => {
      if (id === 'codigo') {
        codigoRef.current?.focus();
        return;
      }
      if (id === 'descripcion') {
        descripcionRef.current?.focus();
        return;
      }
      if (id === 'tipo') {
        tipoRef.current?.focus();
        return;
      }
      if (id === 'padre') {
        document.getElementById(PADRE_SEARCH_ID)?.focus();
        return;
      }
      if (id === 'saldo') {
        document.getElementById(SALDO_INPUT_ID)?.focus();
        return;
      }
      if (id === 'estado') {
        estadoRef.current?.focus();
        return;
      }
      document.getElementById('cuenta-form-submit')?.focus();
    });
  };

  const goNextFrom = (from: FieldId, padreSet: boolean) => {
    const order: FieldId[] = ['codigo', 'descripcion', 'tipo', 'padre', 'saldo', 'estado'];
    const skip = new Set<FieldId>();
    if (padreSet) skip.add('padre');
    if (esCuentaPadre) skip.add('saldo');
    if (!isEdit) skip.add('estado');

    const start = order.indexOf(from);
    for (let i = start + 1; i < order.length; i++) {
      if (!skip.has(order[i])) {
        focusField(order[i]);
        return;
      }
    }
    focusField('submit');
  };

  const handleEnter = (from: FieldId, event: KeyboardEvent<HTMLElement>) => {
    if (event.key !== 'Enter') return;
    if (event.nativeEvent.isComposing) return;
    if (from === 'descripcion' && event.shiftKey) return;

    event.preventDefault();

    const resolved =
      from === 'codigo' ? commitCodigo((event.target as HTMLInputElement).value) : padre;
    goNextFrom(from, from === 'codigo' ? !!resolved : !!padre);
  };

  const handlePadreChange = (next: CuentaPadreOption | null) => {
    setPadre(next);
    if (isEdit) return;

    const shouldSuggest =
      !form.codigo.trim() || form.codigo.endsWith('.') || form.codigo.endsWith(' ') || codigoSugerido;
    if (shouldSuggest) {
      const suggested = next ? `${next.codigo}.` : '';
      setForm((prev) => ({
        ...prev,
        codigo: suggested,
      }));
      setCommittedCodigo('');
      setCodigoSugerido(!!next);
      requestAnimationFrame(() => {
        const el = codigoRef.current;
        if (!el) return;
        el.focus();
        const pos = el.value.length;
        el.setSelectionRange(pos, pos);
      });
    }
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      const saldoInicial = parseImporteAR(form.saldo_inicial || '0');
      const codigo = normalizeCodigoCuenta(form.codigo);
      const padreId =
        resolvePadreDesdeCodigo(codigo, padres, editingCuenta?.id)?.id ?? null;
      const base = {
        codigo,
        descripcion: form.descripcion.trim(),
        tipo: form.tipo,
        cuenta_padre_id: padreId,
      };
      const saldo = Number.isNaN(saldoInicial) ? 0 : saldoInicial;

      if (editingCuenta) {
        return updateCuenta(editingCuenta.id, {
          ...base,
          estado: form.estado,
          ...(esCuentaPadre ? {} : { saldo_inicial: saldo }),
        });
      }
      return createCuenta({ ...base, saldo_inicial: saldo });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['cuentas'] });
      queryClient.invalidateQueries({ queryKey: ['cuentas-arbol'] });
      queryClient.invalidateQueries({ queryKey: ['cuentas-padres'] });
      queryClient.invalidateQueries({ queryKey: ['cuentas-resumen'] });
      queryClient.invalidateQueries({ queryKey: ['cuentas-disponibles'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard-stats'] });
      onClose();
    },
    onError: (err) => {
      setFormError(err instanceof ApiClientError ? err.message : 'Error al guardar la cuenta');
    },
  });

  const codigoNormalizado = normalizeCodigoCuenta(form.codigo);
  const codigoValido = CODIGO_REGEX.test(codigoNormalizado);
  const padreEfectivo =
    resolvePadreDesdeCodigo(codigoNormalizado, padres, editingCuenta?.id) ?? padre;
  const jerarquiaValida =
    !padreEfectivo ||
    (codigoNormalizado.startsWith(`${padreEfectivo.codigo}.`) &&
      codigoNormalizado !== padreEfectivo.codigo);

  const saldoNumero = parseImporteAR(form.saldo_inicial || '0');
  const canSubmit =
    codigoNormalizado.length > 0 &&
    codigoValido &&
    jerarquiaValida &&
    form.descripcion.trim().length > 0 &&
    !!form.tipo &&
    !Number.isNaN(saldoNumero) &&
    saldoNumero >= 0;

  const validate = (): string | null => {
    if (!codigoNormalizado) return 'Indique el código de la cuenta';
    if (!codigoValido) {
      return 'El código debe ser numérico. Separe con punto o espacio (ej: 1.1.01 o 1 1 01)';
    }
    if (!jerarquiaValida) {
      return `El código debe continuar la jerarquía del padre (${padreEfectivo!.codigo}.*)`;
    }
    if (!form.descripcion.trim()) return 'Indique la descripción';
    if (Number.isNaN(saldoNumero) || saldoNumero < 0) {
      return 'El saldo inicial debe ser un importe válido (0 o mayor)';
    }
    return null;
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    commitCodigo(form.codigo);
    const error = validate();
    if (error) {
      setFormError(error);
      return;
    }
    setFormError('');
    saveMutation.mutate();
  };

  const previewCodigo = (form.codigo.trim() ? normalizeCodigoCuentaTyping(form.codigo) : '') || '—';
  const nivel = codigoNormalizado ? codigoNormalizado.split('.').length : 0;
  const fields: SpreadsheetField[] = [
      {
        label: 'Código',
        children: (
          <input
            id={CODIGO_INPUT_ID}
            ref={codigoRef}
            value={form.codigo}
            autoComplete="off"
            autoFocus={!isEdit}
            onChange={(e) => {
              setCodigoSugerido(false);
              setForm({
                ...form,
                codigo: normalizeCodigoCuentaTyping(e.target.value),
              });
            }}
            onBlur={(e) => {
              commitCodigo(e.target.value);
            }}
            onKeyDown={(e) => handleEnter('codigo', e)}
            placeholder={padre ? `${padre.codigo}.…` : 'Ej: 1 1 01 o 1.1.01'}
            disabled={codigoBloqueado}
            required
            className={`${cellInput} font-mono text-base font-semibold tracking-tight`}
          />
        ),
      },
      {
        label: 'Descripción',
        alignTop: true,
        children: (
          <textarea
            ref={descripcionRef}
            value={form.descripcion}
            onChange={(e) => setForm({ ...form, descripcion: e.target.value })}
            onKeyDown={(e) => handleEnter('descripcion', e)}
            rows={2}
            required
            placeholder="Nombre de la cuenta presupuestaria"
            className="w-full min-w-0 resize-none rounded-none border-0 bg-transparent px-2 py-2 text-sm text-slate-800 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-inset focus:ring-primary-500/40"
          />
        ),
      },
      {
        label: 'Tipo',
        children: (
          <select
            ref={tipoRef}
            value={form.tipo}
            onChange={(e) => setForm({ ...form, tipo: e.target.value })}
            onKeyDown={(e) => handleEnter('tipo', e)}
            required
            className={cellSelect}
          >
            {TIPO_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        ),
      },
      {
        label: 'Cuenta padre',
        alignTop: true,
        children: (
          <div className="py-0.5">
            <CuentaPadreCombobox
              value={padre}
              onChange={handlePadreChange}
              options={padres}
              loading={loadingPadres}
              excludeId={editingCuenta?.id}
              variant="cell"
              searchInputId={PADRE_SEARCH_ID}
              onAdvance={() => {
                if (!normalizeCodigoCuenta(form.codigo) || form.codigo.endsWith('.')) {
                  focusField('codigo');
                  return;
                }
                goNextFrom('padre', !!padre);
              }}
            />
          </div>
        ),
      },
      {
        label: 'Saldo inicial',
        children: esCuentaPadre ? (
          <p className="px-2 py-2 text-sm text-slate-600">
            {formatCurrency(Number(editingCuenta?.saldo_inicial) || 0)} — se calcula con las
            subcuentas
          </p>
        ) : (
          <ImporteInput
            id={SALDO_INPUT_ID}
            value={form.saldo_inicial}
            onChange={(saldo_inicial) => setForm({ ...form, saldo_inicial })}
            onKeyDown={(e) => handleEnter('saldo', e)}
            placeholder="0,00"
            className={`${cellInput} text-base font-semibold`}
          />
        ),
      },
      {
        label: 'Estado',
        hidden: !isEdit,
        children: (
          <select
            ref={estadoRef}
            value={form.estado}
            onChange={(e) => setForm({ ...form, estado: e.target.value })}
            onKeyDown={(e) => handleEnter('estado', e)}
            className={cellSelect}
          >
            <option value="ACTIVA">Activa</option>
            <option value="INACTIVA">Inactiva</option>
          </select>
        ),
      },
    ];

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isEdit ? 'Editar cuenta' : 'Nueva cuenta'}
      size="lg"
      flush
    >
      <form onSubmit={handleSubmit} className="flex flex-col">
        <div className="flex items-center justify-between gap-4 border-b border-slate-300 bg-[#e8eef4] px-4 py-3">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Código de cuenta
            </p>
            <p className="mt-0.5 truncate font-mono text-2xl font-bold tracking-tight text-primary-900 sm:text-3xl">
              {previewCodigo}
            </p>
          </div>
          <div className="shrink-0 text-right text-xs text-slate-500">
            <p>{TIPO_CUENTA_LABELS[form.tipo] ?? form.tipo}</p>
            <p className="font-mono tabular-nums">
              {nivel > 0 ? `Nivel ${nivel}` : '—'}
              {padre ? ` · hijo de ${padre.codigo}` : ' · raíz'}
            </p>
          </div>
        </div>

        {formError && <SpreadsheetFormError>{formError}</SpreadsheetFormError>}

        {codigoBloqueado && (
          <div className="border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-800">
            Esta cuenta ya tiene saldo afectado: el código no se puede modificar.
          </div>
        )}

        <SpreadsheetFieldGrid fields={fields} layout="stack" />

        <SpreadsheetFormFooter
          info={
            esCuentaPadre ? (
              <span className="text-slate-500">
                Cuenta padre: el importe es la suma de las hijas. Las afectaciones solo se hacen
                en cuentas finales.
              </span>
            ) : padre ? (
              <span className="text-slate-500">
                El código debe empezar con {padre.codigo}. Punto o espacio. · Este importe vale
                mientras no tenga subcuentas.
              </span>
            ) : undefined
          }
        >
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            id="cuenta-form-submit"
            type="submit"
            loading={saveMutation.isPending}
            disabled={!canSubmit}
          >
            {isEdit ? 'Guardar cambios' : 'Crear cuenta'}
          </Button>
        </SpreadsheetFormFooter>
      </form>
    </Modal>
  );
}
