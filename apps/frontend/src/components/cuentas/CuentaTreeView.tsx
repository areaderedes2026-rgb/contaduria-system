import { useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, Trash2 } from 'lucide-react';
import { spreadsheet, StatusBadge } from '@/components/spreadsheet';
import type { CuentaTreeNode } from '@/types';
import { formatCurrency, TIPO_CUENTA_LABELS, ESTADO_CUENTA_LABELS } from '@/utils/format';
import { normalizeCodigoCuenta } from '@/utils/cuentaCodigo';

interface CuentaTreeViewProps {
  nodes: CuentaTreeNode[];
  canWrite: boolean;
  onOpen: (cuenta: CuentaTreeNode) => void;
  onDelete: (cuenta: CuentaTreeNode) => void;
  highlightCodigo?: string;
  /** Si hay búsqueda, expandir las ramas visibles */
  expandMatching?: boolean;
}

function TipoBadge({ tipo }: { tipo: string }) {
  const variants: Record<string, 'success' | 'warning' | 'info'> = {
    RECURSO: 'success',
    GASTO: 'warning',
    PATRIMONIAL: 'info',
  };
  return (
    <StatusBadge
      label={TIPO_CUENTA_LABELS[tipo] ?? tipo}
      variant={variants[tipo] ?? 'neutral'}
    />
  );
}

export function countTreeNodes(nodes: CuentaTreeNode[]): number {
  return nodes.reduce((sum, node) => sum + 1 + countTreeNodes(node.hijos), 0);
}

export function filterCuentaTree(
  nodes: CuentaTreeNode[],
  query: string,
  exact: boolean
): CuentaTreeNode[] {
  const raw = query.trim();
  if (!raw) return nodes;
  const needle = raw.toLowerCase();
  const codigoNeedle = normalizeCodigoCuenta(raw).toLowerCase();

  const matches = (node: CuentaTreeNode) => {
    const codigo = node.codigo.toLowerCase();
    const desc = node.descripcion.toLowerCase();
    if (exact) return codigo === codigoNeedle || codigo === needle;
    return (
      codigo.includes(codigoNeedle) ||
      codigo.includes(needle) ||
      desc.includes(needle)
    );
  };

  const walk = (list: CuentaTreeNode[]): CuentaTreeNode[] => {
    const out: CuentaTreeNode[] = [];
    for (const node of list) {
      const hijos = walk(node.hijos);
      if (hijos.length > 0 || matches(node)) {
        out.push({ ...node, hijos });
      }
    }
    return out;
  };

  return walk(nodes);
}

function collectExpandableIds(nodes: CuentaTreeNode[], depth = 0, maxDepth?: number): number[] {
  const ids: number[] = [];
  for (const node of nodes) {
    if (node.hijos.length === 0) continue;
    if (maxDepth === undefined || depth < maxDepth) {
      ids.push(node.id);
      ids.push(...collectExpandableIds(node.hijos, depth + 1, maxDepth));
    }
  }
  return ids;
}

function TreeNode({
  node,
  depth,
  canWrite,
  expanded,
  highlightCodigo,
  onToggle,
  onOpen,
  onDelete,
}: {
  node: CuentaTreeNode;
  depth: number;
  canWrite: boolean;
  expanded: Set<number>;
  highlightCodigo?: string;
  onToggle: (id: number) => void;
  onOpen: (cuenta: CuentaTreeNode) => void;
  onDelete: (cuenta: CuentaTreeNode) => void;
}) {
  const hasChildren = node.hijos.length > 0;
  const isOpen = expanded.has(node.id);
  const highlighted =
    !!highlightCodigo &&
    (node.codigo.toLowerCase() === highlightCodigo.toLowerCase() ||
      node.codigo.toLowerCase() === normalizeCodigoCuenta(highlightCodigo).toLowerCase());

  return (
    <>
      <tr
        data-cuenta-codigo={node.codigo}
        className={`${spreadsheet.row} cursor-pointer ${depth % 2 === 1 ? spreadsheet.rowAlt : ''} ${
          highlighted ? 'bg-primary-50 ring-1 ring-inset ring-primary-300' : ''
        }`}
        onClick={() => onOpen(node)}
      >
        <td className={spreadsheet.bodyCell} style={{ paddingLeft: `${12 + depth * 20}px` }}>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                if (hasChildren) onToggle(node.id);
              }}
              className="flex h-6 w-6 shrink-0 items-center justify-center rounded text-slate-400 hover:bg-slate-200 disabled:hover:bg-transparent"
              disabled={!hasChildren}
              aria-label={hasChildren ? (isOpen ? 'Contraer' : 'Expandir') : undefined}
            >
              {hasChildren ? (
                isOpen ? <ChevronDown size={16} /> : <ChevronRight size={16} />
              ) : (
                <span className="w-4" />
              )}
            </button>
            <span className="font-mono font-semibold text-primary-800">{node.codigo}</span>
            <span className="min-w-0 truncate text-slate-700">{node.descripcion}</span>
            {hasChildren && (
              <span className="shrink-0 text-[10px] font-medium uppercase tracking-wide text-slate-400">
                {node.hijos.length} sub
              </span>
            )}
          </div>
        </td>
        <td className={`${spreadsheet.bodyCell} w-28`}>
          <TipoBadge tipo={node.tipo} />
        </td>
        <td className={`${spreadsheet.bodyCell} w-32 text-right tabular-nums text-slate-600`}>
          {formatCurrency(node.saldo_inicial)}
        </td>
        <td className={`${spreadsheet.bodyCell} w-32 text-right tabular-nums text-amber-600`}>
          {formatCurrency(node.saldo_afectado)}
        </td>
        <td className={`${spreadsheet.bodyCell} w-32 text-right font-medium tabular-nums text-emerald-700`}>
          {formatCurrency(node.saldo_disponible)}
        </td>
        <td className={`${spreadsheet.bodyCell} w-24`}>
          <StatusBadge
            label={ESTADO_CUENTA_LABELS[node.estado]}
            variant={node.estado === 'ACTIVA' ? 'success' : 'danger'}
          />
        </td>
        {canWrite && (
          <td className={`${spreadsheet.bodyCell} w-16 text-right`}>
            <div className="flex justify-end" onClick={(e) => e.stopPropagation()}>
              <button
                type="button"
                onClick={() => onDelete(node)}
                className="rounded p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600"
                title="Eliminar"
                aria-label={`Eliminar cuenta ${node.codigo}`}
              >
                <Trash2 size={15} />
              </button>
            </div>
          </td>
        )}
      </tr>

      {isOpen &&
        node.hijos.map((hijo) => (
          <TreeNode
            key={hijo.id}
            node={hijo}
            depth={depth + 1}
            canWrite={canWrite}
            expanded={expanded}
            highlightCodigo={highlightCodigo}
            onToggle={onToggle}
            onOpen={onOpen}
            onDelete={onDelete}
          />
        ))}
    </>
  );
}

export function CuentaTreeView({
  nodes,
  canWrite,
  onOpen,
  onDelete,
  highlightCodigo,
  expandMatching = false,
}: CuentaTreeViewProps) {
  const defaultIds = useMemo(() => collectExpandableIds(nodes, 0, 2), [nodes]);
  const allIds = useMemo(() => collectExpandableIds(nodes), [nodes]);
  const [expanded, setExpanded] = useState<Set<number>>(() => new Set(defaultIds));

  useEffect(() => {
    setExpanded(new Set(expandMatching || highlightCodigo ? allIds : defaultIds));
  }, [allIds, defaultIds, expandMatching, highlightCodigo]);

  useEffect(() => {
    if (!highlightCodigo) return;
    const codigo = normalizeCodigoCuenta(highlightCodigo) || highlightCodigo;
    const frame = window.requestAnimationFrame(() => {
      const safe = codigo.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
      const el = document.querySelector(`[data-cuenta-codigo="${safe}"]`);
      el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [highlightCodigo, nodes]);

  const toggle = (id: number) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  if (nodes.length === 0) {
    return (
      <div className="px-4 py-10 text-center text-sm text-slate-500">
        No hay cuentas para mostrar en el árbol
      </div>
    );
  }

  return (
    <>
      <div className="sticky top-0 z-20 flex flex-wrap items-center gap-2 border-b border-slate-200 bg-slate-50 px-3 py-1.5">
        <button
          type="button"
          className="rounded px-2 py-1 text-xs font-medium text-primary-800 hover:bg-white"
          onClick={() => setExpanded(new Set(allIds))}
        >
          Expandir todo
        </button>
        <button
          type="button"
          className="rounded px-2 py-1 text-xs font-medium text-slate-600 hover:bg-white"
          onClick={() => setExpanded(new Set())}
        >
          Contraer todo
        </button>
      </div>
      <table className={spreadsheet.table}>
        <thead>
          <tr>
            <th className={spreadsheet.headerCell}>Código / Descripción</th>
            <th className={`${spreadsheet.headerCell} w-28`}>Tipo</th>
            <th className={`${spreadsheet.headerCell} w-32 text-right`}>Inicial</th>
            <th className={`${spreadsheet.headerCell} w-32 text-right`}>Afectado</th>
            <th className={`${spreadsheet.headerCell} w-32 text-right`}>Disponible</th>
            <th className={`${spreadsheet.headerCell} w-24`}>Estado</th>
            {canWrite && <th className={`${spreadsheet.headerCell} w-16 text-right`}> </th>}
          </tr>
        </thead>
        <tbody>
          {nodes.map((node) => (
            <TreeNode
              key={node.id}
              node={node}
              depth={0}
              canWrite={canWrite}
              expanded={expanded}
              highlightCodigo={highlightCodigo}
              onToggle={toggle}
              onOpen={onOpen}
              onDelete={onDelete}
            />
          ))}
        </tbody>
      </table>
    </>
  );
}
