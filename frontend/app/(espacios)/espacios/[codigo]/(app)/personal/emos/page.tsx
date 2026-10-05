'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  IconUserCheck,
  IconAlertTriangle,
  IconAlertCircle,
  IconUsers,
  IconSearch,
  IconMoodEmpty,
  IconPlugConnectedX,
  IconEye,
  IconX,
  IconLoader2,
} from '@tabler/icons-react';

// ── Tipos ─────────────────────────────────────────────────────────────────────

type EstadoEmo = 'vigente' | 'por_vencer' | 'vencido' | 'sin_emo';
type EstadoAptitud = 'apto' | 'apto_con_restricciones' | 'no_apto' | null;
type FiltroEmoResumen = 'todas' | 'aptos_campo' | 'por_vencer' | 'vencidos';

interface EmoPersonalItem {
  personalId: string;
  nombres: string;
  apellidos: string;
  dni: string;
  cargo: string | null;
  emoId: string | null;
  fechaEmision: string | null;
  fechaVencimiento: string | null;
  estadoAptitud: EstadoAptitud;
  estadoEmo: EstadoEmo;
  diasParaVencer: number | null;
  restricciones: string | null;
  vigente: boolean;
}

interface EmoHistorialItem {
  id: string;
  fechaVencimiento: string | null;
  fechaEmision: string | null;
  estadoAptitud: string | null;
  fuenteOrigen: string | null;
  vigente: boolean;
  restricciones: string | null;
  datosClinicosJson: { proyectoNombre?: string; tipoEmo?: string } | null;
}

interface ModalEmosData {
  emos: EmoHistorialItem[];
}

interface EmosResumen {
  totalPersonal: number;
  aptosCampo: number;
  porVencer: number;
  vencidos: number;
  sinEmo: number;
  ultimaSincronizacion: string | null;
}

// ── Constantes ────────────────────────────────────────────────────────────────

const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

const APTITUD_LABEL: Record<NonNullable<EstadoAptitud>, string> = {
  apto: 'Apto',
  apto_con_restricciones: 'Apto c/ restricciones',
  no_apto: 'No apto',
};

const EMO_CHIP: Record<EstadoEmo, { label: string; cls: string }> = {
  vigente: {
    label: 'Vigente',
    cls: 'bg-green-50 text-green-700 dark:bg-green-950 dark:text-green-400',
  },
  por_vencer: {
    label: 'Por vencer',
    cls: 'bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-400',
  },
  vencido: {
    label: 'Vencido',
    cls: 'bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-400',
  },
  sin_emo: {
    label: 'Sin EMO',
    cls: 'bg-gray-100 text-gray-500 dark:bg-white/[0.05] dark:text-gray-500',
  },
};

const ROW_BG: Record<EstadoEmo, string> = {
  vigente:    'border-l-2 border-l-green-400 dark:border-l-green-700',
  por_vencer: 'border-l-2 border-l-amber-400 dark:border-l-amber-600',
  vencido:    'border-l-2 border-l-red-400 dark:border-l-red-700',
  sin_emo:    'border-l-2 border-l-gray-300 dark:border-l-gray-700',
};

// ── Helpers ───────────────────────────────────────────────────────────────────

function formatFecha(fecha: string | null): string {
  if (!fecha) return '—';
  return new Date(fecha + 'T00:00:00').toLocaleDateString('es-PE', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function itemCoincideFiltro(item: EmoPersonalItem, filtro: FiltroEmoResumen): boolean {
  switch (filtro) {
    case 'aptos_campo':
      return (
        (item.estadoAptitud === 'apto' || item.estadoAptitud === 'apto_con_restricciones') &&
        item.estadoEmo === 'vigente'
      );
    case 'por_vencer':
      return item.estadoEmo === 'por_vencer';
    case 'vencidos':
      return item.estadoEmo === 'vencido' || item.estadoEmo === 'sin_emo';
    default:
      return true;
  }
}

function useDebounce<T>(value: T, delay: number): T {
  const [debounced, setDebounced] = useState<T>(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

// ── Página principal ──────────────────────────────────────────────────────────

export default function EmoPersonalPage() {
  const [items, setItems]       = useState<EmoPersonalItem[]>([]);
  const [resumen, setResumen]   = useState<EmosResumen | null>(null);
  const [loading, setLoading]   = useState(true);
  const [error, setError]       = useState<string | null>(null);
  const [query, setQuery]       = useState('');
  const [filtroResumen, setFiltroResumen] = useState<FiltroEmoResumen>('todas');
  const debouncedQuery          = useDebounce(query, 300);

  const [modalOpen, setModalOpen]     = useState(false);
  const [modalData, setModalData]     = useState<ModalEmosData | null>(null);
  const [modalLoading, setModalLoading] = useState(false);
  const [modalNombre, setModalNombre] = useState('');

  useEffect(() => {
    void cargarDatos();
  }, []);

  async function cargarDatos() {
    setLoading(true);
    setError(null);
    try {
      const [resEmos, resResumen] = await Promise.all([
        fetch(`${API}/personal/emos`, { credentials: 'include' }),
        fetch(`${API}/personal/emos/resumen`, { credentials: 'include' }),
      ]);

      if (!resEmos.ok || !resResumen.ok) {
        throw new Error('Error al obtener datos del servidor.');
      }

      const [dataEmos, dataResumen] = await Promise.all([
        resEmos.json() as Promise<EmoPersonalItem[]>,
        resResumen.json() as Promise<EmosResumen>,
      ]);

      setItems(Array.isArray(dataEmos) ? dataEmos : []);
      setResumen(dataResumen);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error desconocido.');
    } finally {
      setLoading(false);
    }
  }

  async function abrirModalEmos(personalId: string, nombre: string) {
    setModalOpen(true);
    setModalLoading(true);
    setModalData(null);
    setModalNombre(nombre);
    try {
      const res = await fetch(`${API}/personal/${personalId}/emos`, {
        credentials: 'include',
      });
      if (!res.ok) throw new Error('Error al cargar EMOs');
      const data = await res.json();
      setModalData(data);
    } catch (e) {
      console.error(e);
    } finally {
      setModalLoading(false);
    }
  }

  const filtrados = useMemo(() => {
    return items.filter((item) => {
      if (!itemCoincideFiltro(item, filtroResumen)) return false;
      if (!debouncedQuery) return true;
      const q = debouncedQuery.toLowerCase();
      const nombre = `${item.nombres} ${item.apellidos}`.toLowerCase();
      return nombre.includes(q) || item.dni.includes(q);
    });
  }, [items, filtroResumen, debouncedQuery]);

  const etiquetaFiltro =
    filtroResumen === 'aptos_campo'
      ? 'aptos para campo'
      : filtroResumen === 'por_vencer'
        ? 'por vencer'
        : filtroResumen === 'vencidos'
          ? 'vencidos o sin EMO'
          : null;

  return (
    <div className="flex flex-col gap-6">

      {/* Header */}
      <div>
        <h1 className="text-[18px] font-semibold text-gray-800 dark:text-[#8ab4cc]">
          EMOs del Personal
        </h1>
        <p className="text-[12px] text-gray-400 dark:text-[#3d5a72] mt-0.5">
          Estado de Exámenes Médicos Ocupacionales — solo fecha de vencimiento y aptitud.
        </p>
      </div>

      {/* Panel superior: contadores */}
      {loading ? (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {[0, 1, 2, 3].map((i) => (
            <SkeletonCard key={i} />
          ))}
        </div>
      ) : resumen ? (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <ResumenCard
            label="Total personal activo"
            value={resumen.totalPersonal}
            icon={<IconUsers size={18} />}
            colorCls="text-[#185FA5] dark:text-[#5ba3d9]"
            bgCls="bg-blue-50 dark:bg-blue-950/40"
            active={filtroResumen === 'todas'}
            onClick={() => setFiltroResumen('todas')}
          />
          <ResumenCard
            label="Aptos para campo"
            value={resumen.aptosCampo}
            icon={<IconUserCheck size={18} />}
            colorCls="text-green-700 dark:text-green-400"
            bgCls="bg-green-50 dark:bg-green-950/40"
            active={filtroResumen === 'aptos_campo'}
            onClick={() => setFiltroResumen('aptos_campo')}
          />
          <ResumenCard
            label="Por vencer (≤ 30 días)"
            value={resumen.porVencer}
            icon={<IconAlertTriangle size={18} />}
            colorCls="text-amber-700 dark:text-amber-400"
            bgCls="bg-amber-50 dark:bg-amber-950/40"
            badge={resumen.porVencer > 0 ? resumen.porVencer : undefined}
            badgeColor="amber"
            active={filtroResumen === 'por_vencer'}
            onClick={() => setFiltroResumen('por_vencer')}
          />
          <ResumenCard
            label="Vencidos"
            value={resumen.vencidos + resumen.sinEmo}
            icon={<IconAlertCircle size={18} />}
            colorCls="text-red-700 dark:text-red-400"
            bgCls="bg-red-50 dark:bg-red-950/40"
            subtitle={`${resumen.vencidos} vencidos · ${resumen.sinEmo} sin EMO`}
            badge={resumen.vencidos > 0 ? resumen.vencidos : undefined}
            badgeColor="red"
            active={filtroResumen === 'vencidos'}
            onClick={() => setFiltroResumen('vencidos')}
          />
        </div>
      ) : null}

      {/* Buscador */}
      {!loading && !error && (
        <div className="relative max-w-sm">
          <IconSearch
            size={14}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 dark:text-[#3d5a72] pointer-events-none"
          />
          <input
            type="text"
            placeholder="Buscar por nombre o DNI..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="
              w-full pl-8 pr-3 py-2 rounded-lg text-[13px] border outline-none transition-colors
              text-gray-700 dark:text-[#7a9ab5]
              placeholder:text-gray-300 dark:placeholder:text-[#2a4a62]
              border-black/[0.1] dark:border-white/[0.08]
              bg-white dark:bg-[#0a1828]
              focus:border-[#185FA5] dark:focus:border-[#5ba3d9]
            "
          />
        </div>
      )}

      {/* Estados */}
      {loading && <LoadingTable />}
      {!loading && error && <ErrorState mensaje={error} onReintentar={cargarDatos} />}
      {!loading && !error && filtrados.length === 0 && (
        <EmptyState
          sinPersonal={items.length === 0}
          filtroActivo={filtroResumen !== 'todas' ? etiquetaFiltro : null}
          conBusqueda={!!debouncedQuery}
          onVerTodos={() => {
            setFiltroResumen('todas');
            setQuery('');
          }}
        />
      )}

      {/* Tabla */}
      {!loading && !error && filtrados.length > 0 && (
        <div className="
          bg-white dark:bg-[#0e1c2f]
          border border-black/[0.07] dark:border-white/[0.07]
          rounded-xl overflow-hidden
        ">
          {filtroResumen !== 'todas' && (
            <div className="px-4 py-2 border-b border-black/[0.06] dark:border-white/[0.06] bg-gray-50/80 dark:bg-white/[0.02]">
              <p className="text-[11px] text-gray-500 dark:text-[#5a8ca8]">
                Mostrando {filtrados.length} trabajador{filtrados.length !== 1 ? 'es' : ''}{' '}
                {etiquetaFiltro}
                {' · '}
                <button
                  type="button"
                  onClick={() => setFiltroResumen('todas')}
                  className="text-[#185FA5] dark:text-[#5ba3d9] hover:underline font-medium"
                >
                  Ver todos
                </button>
              </p>
            </div>
          )}

          {/* Cabecera */}
          <div className="grid grid-cols-[1fr_100px_1fr_110px_110px_110px_140px_100px] gap-2 px-4 py-2.5 bg-gray-50 dark:bg-white/[0.02] border-b border-black/[0.06] dark:border-white/[0.06]">
            {['Nombre', 'DNI', 'Cargo', 'Último EMO', 'Vencimiento', 'Estado', 'Aptitud', 'Acciones'].map((h) => (
              <span key={h} className="text-[11px] font-semibold text-gray-400 dark:text-[#3d5a72] uppercase tracking-wide">
                {h}
              </span>
            ))}
          </div>

          {/* Filas */}
          <div className="divide-y divide-black/[0.04] dark:divide-white/[0.04]">
            {filtrados.map((item) => (
              <FilaEmo key={item.personalId} item={item} onVerEmos={abrirModalEmos} />
            ))}
          </div>

          {/* Footer con total filtrado */}
          {(debouncedQuery || filtroResumen !== 'todas') && (
            <div className="px-4 py-2 border-t border-black/[0.06] dark:border-white/[0.06] text-[11px] text-gray-400 dark:text-[#3d5a72]">
              {filtrados.length} de {items.length} trabajadores
            </div>
          )}
        </div>
      )}

      {/* Última sincronización */}
      {resumen?.ultimaSincronizacion && (
        <p className="text-[11px] text-gray-300 dark:text-[#2a4a62]">
          Última sincronización:{' '}
          {new Date(resumen.ultimaSincronizacion).toLocaleString('es-PE')}
        </p>
      )}

      {/* Modal de historial EMOs */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 dark:bg-black/60" onClick={() => setModalOpen(false)}>
          <div className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] dark:border-white/[0.07] rounded-xl shadow-xl w-full max-w-2xl mx-4 max-h-[80vh] flex flex-col" onClick={e => e.stopPropagation()}>
            {/* Header */}
            <div className="flex items-center justify-between px-5 py-4 border-b border-black/[0.07] dark:border-white/[0.07]">
              <div>
                <h2 className="text-[15px] font-semibold text-gray-800 dark:text-[#8ab4cc]">Historial de EMOs</h2>
                <p className="text-[11px] text-gray-400 dark:text-[#3d5a72]">{modalNombre}</p>
              </div>
              <button onClick={() => setModalOpen(false)} className="p-1.5 rounded-lg text-gray-400 dark:text-[#3d5a72] hover:bg-gray-100 dark:hover:bg-white/6 transition-colors">
                <IconX size={16} />
              </button>
            </div>

            {/* Contenido */}
            <div className="flex-1 overflow-y-auto p-5">
              {modalLoading && (
                <div className="flex items-center justify-center h-32 text-gray-400 dark:text-[#3d5a72]">
                  <IconLoader2 size={20} className="animate-spin mr-2" /> Cargando EMOs...
                </div>
              )}
              {!modalLoading && !modalData?.emos?.length && (
                <div className="flex flex-col items-center justify-center h-32 gap-2 text-gray-400 dark:text-[#3d5a72]">
                  <IconMoodEmpty size={32} className="opacity-30" />
                  <p className="text-[13px]">No hay EMOs registrados.</p>
                </div>
              )}
              {!modalLoading && (modalData?.emos?.length ?? 0) > 0 && (
                <div className="border border-black/[0.07] dark:border-white/[0.07] rounded-xl overflow-hidden">
                  {/* Header tablita */}
                  <div className="grid grid-cols-[120px_120px_70px_80px_80px_100px_90px] gap-2 px-4 py-2.5 bg-gray-50 dark:bg-white/[0.02] border-b border-black/[0.06] dark:border-white/[0.06]">
                    {['Emisión', 'Vencimiento', 'Días', 'Estado', 'Aptitud', 'Origen', ''].map((h) => (
                      <span key={h} className="text-[10px] font-semibold text-gray-400 dark:text-[#3d5a72] uppercase tracking-wide">{h}</span>
                    ))}
                  </div>
                  {/* Filas */}
                  <div className="divide-y divide-black/[0.04] dark:divide-white/[0.04]">
                    {modalData?.emos.map((emo: EmoHistorialItem) => {
                      const venc = emo.fechaVencimiento ? new Date(emo.fechaVencimiento + 'T00:00:00') : null;
                      const hoy = new Date(); hoy.setHours(0,0,0,0);
                      const diff = venc ? Math.ceil((venc.getTime() - hoy.getTime()) / (1000*60*60*24)) : null;
                      const estado = diff === null ? 'programado' : diff < 0 ? 'vencido' : diff <= 30 ? 'por_vencer' : 'vigente';
                      const estadoCls = estado === 'vencido'
                        ? 'bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-400'
                        : estado === 'por_vencer'
                          ? 'bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-400'
                          : estado === 'programado'
                            ? 'bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-400'
                            : 'bg-green-50 text-green-700 dark:bg-green-950 dark:text-green-400';
                      const estadoLabel = estado === 'vencido' ? 'Vencido' : estado === 'por_vencer' ? `${diff}d` : estado === 'programado' ? 'Programado' : 'Vigente';
                      const diasLabel = diff === null ? '—' : diff < 0 ? `${diff}d` : `${diff}d`;
                      return (
                        <div key={emo.id} className="grid grid-cols-[120px_120px_70px_80px_80px_100px_90px] gap-2 px-4 py-2.5 items-center hover:bg-gray-50/50 dark:hover:bg-white/[0.02]">
                          {/* Emisión */}
                          <span className="text-[11px] text-gray-500 dark:text-[#4a6278]">
                            {emo.fechaEmision
                              ? new Date(emo.fechaEmision + 'T00:00:00').toLocaleDateString('es-PE', {day:'2-digit', month:'short', year:'numeric'})
                              : '—'}
                          </span>
                          {/* Vencimiento */}
                          <span className="text-[11px] text-gray-500 dark:text-[#4a6278]">
                            {emo.fechaVencimiento
                              ? new Date(emo.fechaVencimiento + 'T00:00:00').toLocaleDateString('es-PE', {day:'2-digit', month:'short', year:'numeric'})
                              : '—'}
                          </span>
                          {/* Días restantes */}
                          <span className={`text-[11px] font-medium ${diff !== null && diff < 0 ? 'text-red-600' : diff !== null && diff <= 30 ? 'text-amber-600' : 'text-gray-500 dark:text-[#4a6278]'}`}>
                            {diasLabel}
                          </span>
                          {/* Estado EMO */}
                          <span className={`inline-flex items-center justify-center px-1.5 py-0.5 rounded-full text-[9px] font-medium w-fit ${estadoCls}`}>{estadoLabel}</span>
                          {/* Aptitud */}
                          <span className="text-[11px] text-gray-500 dark:text-[#4a6278] capitalize">{emo.estadoAptitud ?? '—'}</span>
                          {/* Origen — proyecto desde Ceneris */}
                          <span className="text-[11px] text-gray-500 dark:text-[#4a6278] truncate" title={emo.datosClinicosJson?.proyectoNombre ?? ''}>
                            {emo.datosClinicosJson?.proyectoNombre ?? (emo.fuenteOrigen === 'sistema_externo' ? 'Ceneris' : 'Manual')}
                          </span>
                          {/* Vigente / Actual */}
                          <span className="text-[11px]">{emo.vigente ? <span className="text-blue-600 dark:text-blue-400 font-medium">Actual</span> : <span className="text-gray-300 dark:text-[#2a4a62]">—</span>}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="px-5 py-3 border-t border-black/[0.07] dark:border-white/[0.07] flex justify-end">
              <button onClick={() => setModalOpen(false)} className="px-4 py-1.5 rounded-lg text-[12px] bg-[#185FA5] text-white hover:bg-[#145089] transition-colors">Cerrar</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Fila de tabla ─────────────────────────────────────────────────────────────

function FilaEmo({ item, onVerEmos }: { item: EmoPersonalItem; onVerEmos: (id: string, nombre: string) => void }) {
  const chip = EMO_CHIP[item.estadoEmo];
  const rowBorder = ROW_BG[item.estadoEmo];

  return (
    <div
      className={`grid grid-cols-[1fr_100px_1fr_110px_110px_110px_140px_100px] gap-2 px-4 py-3 items-center ${rowBorder} hover:bg-gray-50/50 dark:hover:bg-white/[0.02] transition-colors`}
    >
      <span className="text-[13px] text-gray-800 dark:text-[#8ab4cc] font-medium truncate">
        {item.apellidos}, {item.nombres}
      </span>

      <span className="text-[12px] text-gray-500 dark:text-[#4a6278] font-mono">
        {item.dni}
      </span>

      <span className="text-[12px] text-gray-500 dark:text-[#4a6278] truncate">
        {item.cargo ?? '—'}
      </span>

      <span className="text-[12px] text-gray-500 dark:text-[#4a6278]">
        {formatFecha(item.fechaEmision)}
      </span>

      <span className={`text-[12px] ${item.estadoEmo === 'vencido' ? 'text-red-600 dark:text-red-400 font-medium' : 'text-gray-500 dark:text-[#4a6278]'}`}>
        {formatFecha(item.fechaVencimiento)}
        {item.diasParaVencer !== null && item.estadoEmo === 'por_vencer' && (
          <span className="block text-[10px] text-amber-500">
            {item.diasParaVencer}d restantes
          </span>
        )}
      </span>

      <span className={`inline-flex items-center justify-center px-2 py-0.5 rounded-full text-[10px] font-medium w-fit ${chip.cls}`}>
        {chip.label}
      </span>

      <span className="text-[12px] text-gray-500 dark:text-[#4a6278]">
        {item.estadoAptitud ? APTITUD_LABEL[item.estadoAptitud] : '—'}
      </span>

      <button
        onClick={() => onVerEmos(item.personalId, `${item.apellidos}, ${item.nombres}`)}
        className="inline-flex items-center gap-1 text-[10px] font-medium px-2 py-1 rounded-lg bg-rose-50 text-rose-700 dark:bg-rose-950 dark:text-rose-400 hover:bg-rose-100 dark:hover:bg-rose-900 transition-colors w-fit"
        title="Ver todos los EMOs"
      >
        <IconEye size={12} /> Ver EMOs
      </button>
    </div>
  );
}

// ── Componentes auxiliares ────────────────────────────────────────────────────

interface ResumenCardProps {
  label: string;
  value: number;
  icon: React.ReactNode;
  colorCls: string;
  bgCls: string;
  subtitle?: string;
  badge?: number;
  badgeColor?: 'amber' | 'red';
  active?: boolean;
  onClick?: () => void;
}

function ResumenCard({
  label,
  value,
  icon,
  colorCls,
  bgCls,
  subtitle,
  badge,
  badgeColor,
  active = false,
  onClick,
}: ResumenCardProps) {
  const badgeCls =
    badgeColor === 'red'
      ? 'bg-red-500 text-white'
      : badgeColor === 'amber'
        ? 'bg-amber-500 text-white'
        : 'bg-gray-500 text-white';

  return (
    <button
      type="button"
      onClick={onClick}
      className={`
        text-left w-full relative rounded-xl p-4 flex items-start gap-3
        transition-all hover:shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-[#185FA5]/50
        ${active
          ? 'border border-[#185FA5] dark:border-[#5ba3d9] ring-2 ring-[#185FA5]/20 dark:ring-[#5ba3d9]/20 bg-white dark:bg-[#0e1c2f]'
          : 'border border-black/[0.07] dark:border-white/[0.07] bg-white dark:bg-[#0e1c2f] hover:border-[#185FA5]/30'
        }
      `}
    >
      <div className={`w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0 ${bgCls} ${colorCls}`}>
        {icon}
      </div>
      <div className="min-w-0">
        <p className="text-[11px] text-gray-400 dark:text-[#3d5a72] leading-tight">{label}</p>
        <p className={`text-[22px] font-bold leading-tight ${colorCls}`}>{value}</p>
        {subtitle && (
          <p className="text-[10px] text-gray-400 dark:text-[#3d5a72] mt-0.5">{subtitle}</p>
        )}
      </div>
      {badge !== undefined && badge > 0 && (
        <span
          className={`absolute top-3 right-3 min-w-[20px] h-5 px-1.5 rounded-full text-[10px] font-bold flex items-center justify-center ${badgeCls}`}
        >
          {badge}
        </span>
      )}
    </button>
  );
}

function SkeletonCard() {
  return (
    <div className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] dark:border-white/[0.07] rounded-xl p-4 flex items-start gap-3 animate-pulse">
      <div className="w-9 h-9 rounded-lg bg-gray-100 dark:bg-white/[0.06] flex-shrink-0" />
      <div className="flex flex-col gap-2 flex-1">
        <div className="h-3 bg-gray-100 dark:bg-white/[0.06] rounded w-3/4" />
        <div className="h-6 bg-gray-100 dark:bg-white/[0.06] rounded w-1/2" />
      </div>
    </div>
  );
}

function LoadingTable() {
  return (
    <div className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] dark:border-white/[0.07] rounded-xl overflow-hidden animate-pulse">
      {[0, 1, 2, 3, 4].map((i) => (
        <div key={i} className="h-12 border-b border-black/[0.04] dark:border-white/[0.04] flex items-center px-4 gap-4">
          <div className="h-3 bg-gray-100 dark:bg-white/[0.06] rounded flex-1" />
          <div className="h-3 bg-gray-100 dark:bg-white/[0.06] rounded w-20" />
          <div className="h-3 bg-gray-100 dark:bg-white/[0.06] rounded w-28" />
          <div className="h-5 bg-gray-100 dark:bg-white/[0.06] rounded-full w-16" />
        </div>
      ))}
    </div>
  );
}

function EmptyState({
  sinPersonal,
  filtroActivo,
  conBusqueda,
  onVerTodos,
}: {
  sinPersonal: boolean;
  filtroActivo: string | null;
  conBusqueda: boolean;
  onVerTodos: () => void;
}) {
  let mensaje = 'No se encontraron resultados.';
  if (sinPersonal) mensaje = 'No hay personal activo registrado.';
  else if (filtroActivo && conBusqueda) {
    mensaje = `No hay trabajadores ${filtroActivo} que coincidan con la búsqueda.`;
  } else if (filtroActivo) {
    mensaje = `No hay trabajadores ${filtroActivo} en este momento.`;
  } else if (conBusqueda) {
    mensaje = 'No se encontraron resultados para la búsqueda.';
  }

  return (
    <div className="flex flex-col items-center justify-center h-48 gap-2 text-gray-400 dark:text-[#3d5a72]">
      <IconMoodEmpty size={36} className="opacity-30" />
      <p className="text-[13px]">{mensaje}</p>
      {(filtroActivo || conBusqueda) && !sinPersonal && (
        <button
          type="button"
          onClick={onVerTodos}
          className="text-[12px] text-[#185FA5] dark:text-[#5ba3d9] hover:underline font-medium"
        >
          Ver todo el personal
        </button>
      )}
    </div>
  );
}

function ErrorState({ mensaje, onReintentar }: { mensaje: string; onReintentar: () => void }) {
  return (
    <div className="flex flex-col items-center justify-center h-48 gap-3 text-gray-400 dark:text-[#3d5a72]">
      <IconPlugConnectedX size={36} className="opacity-40 text-red-400" />
      <p className="text-[13px] text-red-500 dark:text-red-400">{mensaje}</p>
      <button
        onClick={onReintentar}
        className="px-4 py-1.5 rounded-lg text-[12px] bg-[#185FA5] text-white hover:bg-[#145089] transition-colors"
      >
        Reintentar
      </button>
    </div>
  );
}
