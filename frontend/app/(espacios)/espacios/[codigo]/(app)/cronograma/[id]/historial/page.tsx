'use client';

// app/(dashboard)/cronograma/[id]/historial/page.tsx
// HU-49: Línea de tiempo de cambios del proyecto (reprogramaciones, cambios de estado, ediciones)

import { useEffect, useState, use, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import {
  IconArrowLeft,
  IconClock,
  IconHistory,
  IconLoader2,
  IconAlertTriangle,
  IconChevronDown,
  IconChevronRight,
  IconUser,
  IconCalendar,
  IconArrowsExchange,
  IconRefresh,
} from '@tabler/icons-react';
import {
  fetchHistorial,
  ESTADO_LABEL,
  ESTADO_COLOR,
  TIPO_CAMBIO_LABEL,
  type EstadoProyecto,
  type HistorialItem,
  type TipoCambioProyecto,
} from '@/modules/proyectos/historial.api';
import { enEspacio } from '@/modules/espacios/useRutaEspacio';

const TIPOS_FILTRO: { value: TipoCambioProyecto | ''; label: string }[] = [
  { value: '', label: 'Todos' },
  { value: 'reprogramacion', label: 'Reprogramaciones' },
  { value: 'cambio_estado', label: 'Cambios de estado' },
  { value: 'reactivacion', label: 'Reactivaciones' },
  { value: 'edicion_basica', label: 'Ediciones' },
];

function fmtFechaHora(iso: string) {
  try {
    const d = new Date(iso);
    return d.toLocaleString('es-PE', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

function fmtFecha(iso: string | null | undefined) {
  if (!iso) return '—';
  return new Date(iso + 'T12:00:00').toLocaleDateString('es-PE', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function tryParseJson(s: string | null) {
  if (!s) return null;
  try {
    return JSON.parse(s);
  } catch {
    return s;
  }
}

interface DetalleItemProps {
  label: string;
  anterior: string | null;
  nuevo: string | null;
}

function DetalleItem({ label, anterior, nuevo }: DetalleItemProps) {
  const a = tryParseJson(anterior);
  const n = tryParseJson(nuevo);
  if (a === n) return null;
  return (
    <div className="grid grid-cols-2 gap-3 px-3 py-2 rounded-lg bg-gray-50 dark:bg-project-input">
      <div>
        <p className="text-[10px] uppercase tracking-wide text-gray-400 dark:text-project-muted mb-0.5">{label} · antes</p>
        <p className="text-[11.5px] text-gray-600 dark:text-project-muted font-mono break-all">
          {a === null ? '—' : typeof a === 'object' ? JSON.stringify(a) : String(a)}
        </p>
      </div>
      <div>
        <p className="text-[10px] uppercase tracking-wide text-gray-400 dark:text-project-muted mb-0.5">{label} · después</p>
        <p className="text-[11.5px] text-gray-700 dark:text-project-label font-mono break-all">
          {n === null ? '—' : typeof n === 'object' ? JSON.stringify(n) : String(n)}
        </p>
      </div>
    </div>
  );
}

interface ItemProps {
  item: HistorialItem;
  defaultOpen?: boolean;
}

function Item({ item, defaultOpen = false }: ItemProps) {
  const [open, setOpen] = useState(defaultOpen);
  const esRepro = item.tipoCambio === 'reprogramacion';
  const esCambio = item.tipoCambio === 'cambio_estado' || item.tipoCambio === 'reactivacion';

  return (
    <div className="relative pl-10">
      <div className="absolute left-3 top-3 w-3 h-3 rounded-full border-2 border-white dark:border-[#0a1828] shadow"
        style={{
          background:
            item.tipoCambio === 'reprogramacion' ? '#f59e0b' :
            item.tipoCambio === 'reactivacion' ? '#3b82f6' :
            item.tipoCambio === 'cambio_estado' ? '#10b981' :
            '#94a3b8',
        }}
      />
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full text-left p-3 rounded-xl border border-black/[0.06] dark:border-white/[0.06] bg-white dark:bg-project-panel hover:border-black/[0.12] dark:hover:border-white/[0.12] transition-colors"
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            {open ? <IconChevronDown size={14} className="text-gray-400 flex-shrink-0" /> : <IconChevronRight size={14} className="text-gray-400 flex-shrink-0" />}
            <span className="text-[12px] font-semibold text-gray-700 dark:text-project-label">
              {TIPO_CAMBIO_LABEL[item.tipoCambio]}
            </span>
            {esCambio && item.estadoAnterior && item.estadoNuevo && (
              <span className="flex items-center gap-1.5 text-[11px]">
                <span className={`px-1.5 py-0.5 rounded text-[10.5px] font-medium ${ESTADO_COLOR[item.estadoAnterior as EstadoProyecto] || 'bg-gray-100 text-gray-700'}`}>
                  {ESTADO_LABEL[item.estadoAnterior as EstadoProyecto] || item.estadoAnterior}
                </span>
                <IconArrowsExchange size={11} className="text-gray-400" />
                <span className={`px-1.5 py-0.5 rounded text-[10.5px] font-medium ${ESTADO_COLOR[item.estadoNuevo as EstadoProyecto] || 'bg-gray-100 text-gray-700'}`}>
                  {ESTADO_LABEL[item.estadoNuevo as EstadoProyecto] || item.estadoNuevo}
                </span>
              </span>
            )}
          </div>
          <span className="text-[10.5px] text-gray-400 dark:text-project-muted flex-shrink-0">
            {fmtFechaHora(item.createdAt)}
          </span>
        </div>
        {item.motivo && (
          <p className="mt-1.5 text-[11.5px] text-gray-500 dark:text-project-muted italic">
            &quot;{item.motivo}&quot;
          </p>
        )}
        <div className="mt-1 flex items-center gap-2 text-[10.5px] text-gray-400 dark:text-project-muted">
          <IconUser size={10} />
          {item.registradoPorUsuario
            ? `${item.registradoPorUsuario.nombres} ${item.registradoPorUsuario.apellidos}`
            : 'Sistema'}
          {esRepro && item.fechaInicioAnterior && item.fechaFinAnterior && (
            <span className="ml-2 flex items-center gap-1">
              <IconCalendar size={10} />
              {fmtFecha(item.fechaInicioAnterior)} → {fmtFecha(item.fechaFinAnterior)}
            </span>
          )}
        </div>
      </button>

      {open && (
        <div className="mt-2 space-y-1.5">
          {item.tipoCambio === 'edicion_basica' && item.campoModificado && (
            <p className="px-3 text-[10.5px] uppercase tracking-wide text-gray-400 dark:text-project-muted">
              Campos modificados: {item.campoModificado}
            </p>
          )}
          <DetalleItem
            label={item.tipoCambio === 'edicion_basica' ? 'Valores' : 'Fechas'}
            anterior={item.valorAnterior}
            nuevo={item.valorNuevo}
          />
          {esRepro && item.snapshotOriginal && item.snapshotOriginal.bloques && (
            <div className="px-3 py-2 rounded-lg bg-amber-50/40 dark:bg-amber-950/20 border border-amber-200/40 dark:border-amber-900/30">
              <p className="text-[10px] uppercase tracking-wide text-amber-700 dark:text-amber-400 mb-1 font-semibold">
                Foto del cronograma original ({item.snapshotOriginal.bloques.length} bloque(s))
              </p>
              <ul className="text-[11px] text-gray-600 dark:text-project-muted space-y-0.5">
                {item.snapshotOriginal.bloques.map((b: Record<string, unknown>, i: number) => (
                  <li key={i}>
                    {(b.tipoBloque as string) ?? (b.tipo_bloque as string)}: {fmtFecha(b.fechaInicio as string)} → {fmtFecha(b.fechaFin as string)}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function HistorialProyectoPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id: proyectoId } = use(params);
  const router = useRouter();

  const [items, setItems] = useState<HistorialItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [limit] = useState(20);
  const [tipoFiltro, setTipoFiltro] = useState<TipoCambioProyecto | ''>('');
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cargar = useCallback(async (nextPage = page, nextTipo = tipoFiltro) => {
    setCargando(true);
    setError(null);
    try {
      const data = await fetchHistorial(proyectoId, {
        page: nextPage,
        limit,
        tipoCambio: nextTipo || undefined,
      });
      setItems(data.items);
      setTotal(data.total);
      setPage(data.page);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setCargando(false);
    }
  }, [proyectoId, limit, page, tipoFiltro]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void cargar(1, tipoFiltro);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tipoFiltro, proyectoId]);

  const totalPages = Math.max(1, Math.ceil(total / limit));

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-project-input p-6">
      <div className="max-w-3xl mx-auto">
        <div className="flex items-center justify-between mb-4">
          <button
            type="button"
            onClick={() => router.push(enEspacio(`/cronograma/${proyectoId}`))}
            className="flex items-center gap-1.5 text-[12px] text-gray-500 dark:text-project-muted hover:text-gray-700 dark:hover:text-project-label"
          >
            <IconArrowLeft size={14} /> Volver al proyecto
          </button>
          <button
            type="button"
            onClick={() => void cargar(page, tipoFiltro)}
            className="flex items-center gap-1.5 text-[11.5px] text-gray-500 dark:text-project-muted hover:text-gray-700 dark:hover:text-project-label disabled:opacity-50"
            disabled={cargando}
          >
            <IconRefresh size={12} /> Actualizar
          </button>
        </div>

        <div className="flex items-center gap-2 mb-4">
          <IconHistory size={18} className="text-project" />
          <h1 className="text-[15px] font-semibold text-gray-800 dark:text-project-label">
            Historial de cambios
          </h1>
          <span className="text-[10.5px] text-gray-400 dark:text-project-muted">({total})</span>
        </div>

        {/* Filtros */}
        <div className="flex flex-wrap gap-1.5 mb-4">
          {TIPOS_FILTRO.map((opt) => (
            <button
              key={opt.value || 'all'}
              type="button"
              onClick={() => setTipoFiltro(opt.value as TipoCambioProyecto | '')}
              className={`px-2.5 py-1 rounded-full text-[10.5px] font-medium border transition-colors ${
                tipoFiltro === opt.value
                  ? 'bg-project text-on-project border-project'
                  : 'bg-white dark:bg-project-panel text-gray-600 dark:text-project-muted border-black/[0.08] dark:border-white/[0.08] hover:border-project'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {/* Lista */}
        {error && (
          <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-[11.5px] text-red-600 dark:text-red-400 mb-3">
            <IconAlertTriangle size={12} className="inline mr-1" />
            {error}
          </div>
        )}

        {cargando && items.length === 0 ? (
          <div className="flex items-center justify-center py-12 text-gray-400 text-[12px]">
            <IconLoader2 size={14} className="animate-spin mr-2" /> Cargando historial…
          </div>
        ) : items.length === 0 ? (
          <div className="p-8 text-center text-gray-400 dark:text-project-muted text-[12px]">
            <IconClock size={20} className="mx-auto mb-2 opacity-40" />
            <p>No hay cambios registrados en este proyecto.</p>
          </div>
        ) : (
          <div className="relative">
            <div className="absolute left-4 top-2 bottom-2 w-px bg-gray-200 dark:bg-white/10" />
            <div className="space-y-3">
              {items.map((it, i) => (
                <Item key={it.id} item={it} defaultOpen={i === 0 && it.tipoCambio === 'reprogramacion'} />
              ))}
            </div>
          </div>
        )}

        {/* Paginación */}
        {total > limit && (
          <div className="mt-4 flex items-center justify-between text-[11.5px] text-gray-500 dark:text-project-muted">
            <span>Página {page} de {totalPages}</span>
            <div className="flex gap-1">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => void cargar(page - 1, tipoFiltro)}
                className="px-2.5 py-1 rounded border border-black/[0.08] dark:border-white/[0.08] disabled:opacity-40"
              >
                Anterior
              </button>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => void cargar(page + 1, tipoFiltro)}
                className="px-2.5 py-1 rounded border border-black/[0.08] dark:border-white/[0.08] disabled:opacity-40"
              >
                Siguiente
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
