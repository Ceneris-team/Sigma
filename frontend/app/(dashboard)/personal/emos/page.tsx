'use client';

import { useEffect, useState } from 'react';
import {
  IconUserCheck,
  IconAlertTriangle,
  IconAlertCircle,
  IconUsers,
  IconSearch,
  IconMoodEmpty,
  IconPlugConnectedX,
} from '@tabler/icons-react';

// ── Tipos ─────────────────────────────────────────────────────────────────────

type EstadoEmo = 'vigente' | 'por_vencer' | 'vencido' | 'sin_emo';
type EstadoAptitud = 'apto' | 'apto_con_restricciones' | 'no_apto' | null;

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
  const debouncedQuery          = useDebounce(query, 300);

  useEffect(() => {
    void cargarDatos();
  }, []);

  async function cargarDatos() {
    setLoading(true);
    setError(null);
    try {
      const token = localStorage.getItem('sigma_token') ?? '';
      const headers = token ? { Authorization: `Bearer ${token}` } : undefined;
      const [resEmos, resResumen] = await Promise.all([
        fetch(`${API}/personal/emos`, { headers }),
        fetch(`${API}/personal/emos/resumen`, { headers }),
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

  const filtrados = items.filter((item) => {
    if (!debouncedQuery) return true;
    const q = debouncedQuery.toLowerCase();
    const nombre = `${item.nombres} ${item.apellidos}`.toLowerCase();
    return nombre.includes(q) || item.dni.includes(q);
  });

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
          />
          <ResumenCard
            label="Aptos para campo"
            value={resumen.aptosCampo}
            icon={<IconUserCheck size={18} />}
            colorCls="text-green-700 dark:text-green-400"
            bgCls="bg-green-50 dark:bg-green-950/40"
          />
          <ResumenCard
            label="Por vencer (≤ 30 días)"
            value={resumen.porVencer}
            icon={<IconAlertTriangle size={18} />}
            colorCls="text-amber-700 dark:text-amber-400"
            bgCls="bg-amber-50 dark:bg-amber-950/40"
            badge={resumen.porVencer > 0 ? resumen.porVencer : undefined}
            badgeColor="amber"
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
        <EmptyState sinPersonal={items.length === 0} />
      )}

      {/* Tabla */}
      {!loading && !error && filtrados.length > 0 && (
        <div className="
          bg-white dark:bg-[#0e1c2f]
          border border-black/[0.07] dark:border-white/[0.07]
          rounded-xl overflow-hidden
        ">
          {/* Cabecera */}
          <div className="grid grid-cols-[1fr_100px_1fr_110px_110px_110px_140px] gap-2 px-4 py-2.5 bg-gray-50 dark:bg-white/[0.02] border-b border-black/[0.06] dark:border-white/[0.06]">
            {['Nombre', 'DNI', 'Cargo', 'Último EMO', 'Vencimiento', 'Estado', 'Aptitud'].map((h) => (
              <span key={h} className="text-[11px] font-semibold text-gray-400 dark:text-[#3d5a72] uppercase tracking-wide">
                {h}
              </span>
            ))}
          </div>

          {/* Filas */}
          <div className="divide-y divide-black/[0.04] dark:divide-white/[0.04]">
            {filtrados.map((item) => (
              <FilaEmo key={item.personalId} item={item} />
            ))}
          </div>

          {/* Footer con total filtrado */}
          {debouncedQuery && (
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
    </div>
  );
}

// ── Fila de tabla ─────────────────────────────────────────────────────────────

function FilaEmo({ item }: { item: EmoPersonalItem }) {
  const chip = EMO_CHIP[item.estadoEmo];
  const rowBorder = ROW_BG[item.estadoEmo];

  return (
    <div
      className={`grid grid-cols-[1fr_100px_1fr_110px_110px_110px_140px] gap-2 px-4 py-3 items-center ${rowBorder} hover:bg-gray-50/50 dark:hover:bg-white/[0.02] transition-colors`}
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
}

function ResumenCard({ label, value, icon, colorCls, bgCls, subtitle, badge, badgeColor }: ResumenCardProps) {
  const badgeCls =
    badgeColor === 'red'
      ? 'bg-red-500 text-white'
      : badgeColor === 'amber'
        ? 'bg-amber-500 text-white'
        : 'bg-gray-500 text-white';

  return (
    <div className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] dark:border-white/[0.07] rounded-xl p-4 flex items-start gap-3 relative">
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
    </div>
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

function EmptyState({ sinPersonal }: { sinPersonal: boolean }) {
  return (
    <div className="flex flex-col items-center justify-center h-48 gap-2 text-gray-400 dark:text-[#3d5a72]">
      <IconMoodEmpty size={36} className="opacity-30" />
      <p className="text-[13px]">
        {sinPersonal ? 'No hay personal activo registrado.' : 'No se encontraron resultados para la búsqueda.'}
      </p>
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
