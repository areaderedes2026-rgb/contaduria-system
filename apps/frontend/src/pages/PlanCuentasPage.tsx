import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Search, RotateCcw, Filter, ArrowLeft } from 'lucide-react';
import {
  getCuentasArbol,
  getCuentasResumen,
  deleteCuenta,
  updateCuenta,
  exportCuentasCsv,
} from '@/services/cuentas.service';
import { getFondoARendirConfig } from '@/services/configuracion.service';
import { CuentaBajaModal } from '@/components/cuentas/CuentaBajaModal';
import { ApiClientError } from '@/services/api';
import {
  CuentaTreeView,
  countTreeNodes,
  filterCuentaTree,
} from '@/components/cuentas/CuentaTreeView';
import { CuentaFormModal } from '@/components/cuentas/CuentaFormModal';
import { PageListLayout } from '@/components/layout/PageListLayout';
import {
  SpreadsheetShell,
  SpreadsheetStatusBar,
  SpreadsheetStatCards,
  SpreadsheetTitleActions,
  SpreadsheetReloadButton,
  spreadsheet,
} from '@/components/spreadsheet';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { useAuthStore } from '@/stores/authStore';
import { formatCurrency } from '@/utils/format';
import {
  clearPlanCuentasListQuery,
  PLAN_CUENTAS_LIST_QUERY_KEY,
  savePlanCuentasListQuery,
} from '@/utils/planCuentasListState';
import { getNavigationReturn } from '@/utils/navigationReturn';
import type { CuentaTreeNode } from '@/types';

const TIPO_OPTIONS = [
  { value: '', label: 'Todos los tipos' },
  { value: 'RECURSO', label: 'Recurso' },
  { value: 'GASTO', label: 'Gasto' },
  { value: 'PATRIMONIAL', label: 'Patrimonial' },
];

const ESTADO_OPTIONS = [
  { value: '', label: 'Todos los estados' },
  { value: 'ACTIVA', label: 'Activa' },
  { value: 'INACTIVA', label: 'Inactiva' },
];

function getListParamsFrom(source: URLSearchParams) {
  return {
    q: source.get('q') ?? '',
    exact: source.get('exact') === '1',
    tipo: source.get('tipo') ?? '',
    estado: source.get('estado') ?? '',
  };
}

function resolveInitialListParams(searchParams: URLSearchParams) {
  if ([...searchParams.keys()].length > 0) {
    return getListParamsFrom(searchParams);
  }
  try {
    const saved = sessionStorage.getItem(PLAN_CUENTAS_LIST_QUERY_KEY);
    if (saved) return getListParamsFrom(new URLSearchParams(saved));
  } catch {
    /* ignore */
  }
  return getListParamsFrom(new URLSearchParams());
}

export function PlanCuentasPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const canWrite = useAuthStore((s) => s.hasPermission('cuentas:write'));
  const initial = useRef(resolveInitialListParams(searchParams)).current;
  const returnTo = getNavigationReturn(location.state);

  const [searchInput, setSearchInput] = useState(initial.q);
  const [exactCodigo, setExactCodigo] = useState(initial.exact);
  const search = useDebouncedValue(searchInput.trim(), 350);
  const [tipoFilter, setTipoFilter] = useState(initial.tipo);
  const [estadoFilter, setEstadoFilter] = useState(initial.estado);

  const [modalOpen, setModalOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<CuentaTreeNode | null>(null);
  const [bajaError, setBajaError] = useState('');
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    const next = new URLSearchParams();
    if (searchInput.trim()) next.set('q', searchInput.trim());
    if (exactCodigo && searchInput.trim()) next.set('exact', '1');
    if (tipoFilter) next.set('tipo', tipoFilter);
    if (estadoFilter) next.set('estado', estadoFilter);

    const serialized = next.toString();
    if (!exactCodigo) {
      savePlanCuentasListQuery(serialized);
    }

    if (serialized !== searchParams.toString()) {
      setSearchParams(next, { replace: true, state: location.state });
    }
  }, [
    searchInput,
    exactCodigo,
    tipoFilter,
    estadoFilter,
    setSearchParams,
    searchParams,
    location.state,
  ]);

  useEffect(() => {
    const params = getListParamsFrom(searchParams);
    if (!params.exact || !params.q) return;
    if (searchInput === params.q && exactCodigo) return;
    setSearchInput(params.q);
    setExactCodigo(true);
    setTipoFilter('');
    setEstadoFilter('');
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo reaccionar a la URL de entrada
  }, [searchParams.toString()]);

  const { data: arbol, isLoading, isFetching, refetch } = useQuery({
    queryKey: ['cuentas-arbol', tipoFilter, estadoFilter],
    queryFn: () =>
      getCuentasArbol({
        tipo: tipoFilter || undefined,
        estado: estadoFilter || undefined,
      }),
  });

  const visibleTree = useMemo(
    () => filterCuentaTree(arbol ?? [], search, exactCodigo),
    [arbol, search, exactCodigo]
  );

  const totalCuentas = useMemo(() => countTreeNodes(arbol ?? []), [arbol]);
  const visibleCuentas = useMemo(() => countTreeNodes(visibleTree), [visibleTree]);

  const { data: resumen } = useQuery({
    queryKey: ['cuentas-resumen'],
    queryFn: getCuentasResumen,
  });

  const { data: fondoConfig } = useQuery({
    queryKey: ['config-fondo-a-rendir'],
    queryFn: getFondoARendirConfig,
    enabled: canWrite,
  });

  const invalidateCuentas = () => {
    queryClient.invalidateQueries({ queryKey: ['cuentas'] });
    queryClient.invalidateQueries({ queryKey: ['cuentas-arbol'] });
    queryClient.invalidateQueries({ queryKey: ['cuentas-padres'] });
    queryClient.invalidateQueries({ queryKey: ['cuentas-resumen'] });
    queryClient.invalidateQueries({ queryKey: ['dashboard-stats'] });
  };

  const closeBaja = () => {
    setConfirmDelete(null);
    setBajaError('');
  };

  const deleteMutation = useMutation({
    mutationFn: (id: number) => deleteCuenta(id),
    onSuccess: () => {
      invalidateCuentas();
      closeBaja();
    },
    onError: (err) => {
      setBajaError(err instanceof ApiClientError ? err.message : 'No se pudo eliminar la cuenta');
    },
  });

  const deactivateMutation = useMutation({
    mutationFn: (id: number) => updateCuenta(id, { estado: 'INACTIVA' }),
    onSuccess: () => {
      invalidateCuentas();
      closeBaja();
    },
    onError: (err) => {
      setBajaError(
        err instanceof ApiClientError ? err.message : 'No se pudo desactivar la cuenta'
      );
    },
  });

  const openCuenta = (cuenta: CuentaTreeNode) => {
    navigate(`/plan-cuentas/${cuenta.id}`, {
      state: returnTo ? { from: returnTo } : undefined,
    });
  };

  const handleClearFilters = () => {
    setSearchInput('');
    setExactCodigo(false);
    setTipoFilter('');
    setEstadoFilter('');
    clearPlanCuentasListQuery();
  };

  const handleExport = async () => {
    try {
      setExporting(true);
      await exportCuentasCsv({
        search: exactCodigo ? undefined : search || undefined,
        tipo: tipoFilter || undefined,
        estado: estadoFilter || undefined,
      });
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Error al exportar');
    } finally {
      setExporting(false);
    }
  };

  return (
    <>
      {returnTo && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-md border border-primary-200 bg-primary-50 px-3 py-2">
          <Link
            to={returnTo.to}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-primary-800 hover:underline"
          >
            <ArrowLeft size={16} />
            {returnTo.label}
          </Link>
          {exactCodigo && searchInput.trim() && (
            <span className="text-xs text-primary-700">
              Cuenta{' '}
              <span className="font-mono font-semibold">{searchInput.trim()}</span> en el árbol
            </span>
          )}
        </div>
      )}
      {!returnTo && exactCodigo && searchInput.trim() && (
        <div className="mb-3 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
          Mostrando la rama de{' '}
          <span className="font-mono font-semibold text-slate-800">{searchInput.trim()}</span>.{' '}
          <button
            type="button"
            onClick={handleClearFilters}
            className="font-medium text-primary-700 hover:underline"
          >
            Ver todas
          </button>
        </div>
      )}
      <PageListLayout
        collapsibleStats
        stats={
          resumen ? (
            <SpreadsheetStatCards
              cards={[
                {
                  id: 'activas',
                  label: 'Cuentas activas',
                  value: resumen.totalActivas,
                  valueClassName: 'text-slate-800',
                },
                {
                  id: 'inicial',
                  label: 'Saldo inicial',
                  value: resumen.totalInicial,
                  displayValue: formatCurrency(resumen.totalInicial),
                  valueClassName: 'text-primary-700',
                },
                {
                  id: 'afectado',
                  label: 'Afectado',
                  value: resumen.totalAfectado,
                  displayValue: formatCurrency(resumen.totalAfectado),
                  valueClassName: 'text-amber-600',
                },
                {
                  id: 'disponible',
                  label: 'Disponible',
                  value: resumen.totalDisponible,
                  displayValue: formatCurrency(resumen.totalDisponible),
                  valueClassName: 'text-emerald-600',
                },
              ]}
            />
          ) : undefined
        }
      >
        <SpreadsheetShell
          fillHeight
          title="Plan de Cuentas"
          actions={
            <SpreadsheetTitleActions
              onExport={handleExport}
              exporting={exporting}
              exportLabel="Exportar CSV"
              onNew={() => setModalOpen(true)}
              newLabel="Nueva cuenta"
              canWrite={canWrite}
            />
          }
          filters={
            <div className="flex w-full flex-wrap items-center gap-2.5">
              <Filter size={16} className="shrink-0 text-slate-400" />
              <div className="relative min-w-[200px] flex-1">
                <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  value={searchInput}
                  onChange={(e) => {
                    setSearchInput(e.target.value);
                    if (exactCodigo) setExactCodigo(false);
                  }}
                  placeholder="Buscar por código o descripción (punto o espacio)..."
                  className={`${spreadsheet.filterInput} w-full pl-9`}
                />
              </div>
              <select
                value={tipoFilter}
                onChange={(e) => setTipoFilter(e.target.value)}
                className={spreadsheet.filterSelect}
                title="Tipo"
              >
                {TIPO_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
              <select
                value={estadoFilter}
                onChange={(e) => setEstadoFilter(e.target.value)}
                className={spreadsheet.filterSelect}
                title="Estado"
              >
                {ESTADO_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
              <SpreadsheetReloadButton onReload={() => refetch()} loading={isFetching} />
              <button type="button" onClick={handleClearFilters} className={spreadsheet.toolbarBtn}>
                <RotateCcw size={15} />
                Limpiar
              </button>
            </div>
          }
          footer={
            <SpreadsheetStatusBar
              left={
                <span>
                  {search || exactCodigo ? (
                    <>
                      <strong>{visibleCuentas}</strong> de {totalCuentas} cuenta
                      {totalCuentas !== 1 ? 's' : ''}
                    </>
                  ) : (
                    <>
                      <strong>{totalCuentas}</strong> cuenta{totalCuentas !== 1 ? 's' : ''} en el
                      árbol
                    </>
                  )}
                </span>
              }
            />
          }
        >
          {isLoading ? (
            <div className="px-4 py-10 text-center text-sm text-slate-500">Cargando árbol...</div>
          ) : (
            <CuentaTreeView
              nodes={visibleTree}
              canWrite={canWrite}
              onOpen={openCuenta}
              onDelete={(cuenta) => {
                setBajaError('');
                setConfirmDelete(cuenta);
              }}
              highlightCodigo={exactCodigo ? search : undefined}
              expandMatching={!!search}
            />
          )}
        </SpreadsheetShell>
      </PageListLayout>

      <CuentaFormModal open={modalOpen} onClose={() => setModalOpen(false)} />

      <CuentaBajaModal
        open={!!confirmDelete}
        cuenta={confirmDelete}
        fondoCuentaId={fondoConfig?.cuenta_id}
        onClose={closeBaja}
        onDelete={() => confirmDelete && deleteMutation.mutate(confirmDelete.id)}
        onDeactivate={() => confirmDelete && deactivateMutation.mutate(confirmDelete.id)}
        deleting={deleteMutation.isPending}
        deactivating={deactivateMutation.isPending}
        error={bajaError}
      />
    </>
  );
}
