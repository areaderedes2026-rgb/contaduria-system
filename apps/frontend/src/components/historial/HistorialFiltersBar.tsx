import { RotateCcw } from 'lucide-react';
import { spreadsheet } from '@/components/spreadsheet';
import {
  uniqueHistorialUsers,
  historialHasFilters,
  type HistorialFilterState,
  type HistorialItem,
} from '@/utils/historialFilters';

interface HistorialFiltersBarProps {
  items: HistorialItem[];
  filters: HistorialFilterState;
  onChange: (next: HistorialFilterState) => void;
  visibleCount: number;
}

export function HistorialFiltersBar({
  items,
  filters,
  onChange,
  visibleCount,
}: HistorialFiltersBarProps) {
  const users = uniqueHistorialUsers(items);
  const active = historialHasFilters(filters);

  return (
    <div className={`${spreadsheet.filterBar} flex-wrap`}>
      <label className="flex items-center gap-2 text-xs font-medium text-slate-600">
        Desde
        <input
          type="date"
          value={filters.desde}
          max={filters.hasta || undefined}
          onChange={(e) => onChange({ ...filters, desde: e.target.value })}
          className={spreadsheet.filterInput}
        />
      </label>
      <label className="flex items-center gap-2 text-xs font-medium text-slate-600">
        Hasta
        <input
          type="date"
          value={filters.hasta}
          min={filters.desde || undefined}
          onChange={(e) => onChange({ ...filters, hasta: e.target.value })}
          className={spreadsheet.filterInput}
        />
      </label>
      <label className="flex items-center gap-2 text-xs font-medium text-slate-600">
        Usuario
        <select
          value={filters.usuarioKey}
          onChange={(e) => onChange({ ...filters, usuarioKey: e.target.value })}
          className={spreadsheet.filterSelect}
        >
          <option value="">Todos los usuarios</option>
          {users.map((u) => (
            <option key={u.key} value={u.key}>
              {u.label}
            </option>
          ))}
        </select>
      </label>
      {active && (
        <button
          type="button"
          onClick={() => onChange({ desde: '', hasta: '', usuarioKey: '' })}
          className={spreadsheet.toolbarBtn}
        >
          <RotateCcw size={14} />
          Limpiar
        </button>
      )}
      <span className="ml-auto text-xs tabular-nums text-slate-500">
        {active ? (
          <>
            {visibleCount} de {items.length} registro{items.length !== 1 ? 's' : ''}
          </>
        ) : (
          <>
            {items.length} registro{items.length !== 1 ? 's' : ''}
          </>
        )}
      </span>
    </div>
  );
}
