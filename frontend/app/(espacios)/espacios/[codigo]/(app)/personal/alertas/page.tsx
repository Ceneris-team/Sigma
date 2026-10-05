'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  IconBell,
  IconCheck,
  IconAlertTriangle,
  IconMoodEmpty,
  IconPlugConnectedX,
} from '@tabler/icons-react';

interface AlertaItem {
  alertaId: string;
  tipoEntidad: string;
  entidadId: string;
  diasAnticipacion: number;
  enviadaEn: string | null;
  leida: boolean;
  createdAt: string;
  personalId: string;
  nombres: string;
  apellidos: string;
  dni: string;
  cargo: string | null;
  fechaVencimiento: string | null;
  estadoAptitud: string | null;
}

type FiltroAlertas = 'todas' | 'no_leidas' | 'atendidas';

const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

export default function AlertasPage() {
  const [alertas, setAlertas] = useState<AlertaItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filtro, setFiltro] = useState<FiltroAlertas>('todas');

  useEffect(() => {
    void cargarAlertas();
  }, []);

  async function cargarAlertas() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`${API}/personal/alertas`, { credentials: 'include' });

      if (!res.ok) {
        throw new Error('Error al obtener alertas del servidor.');
      }

      const data = (await res.json()) as AlertaItem[];
      setAlertas(Array.isArray(data) ? data : []);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error desconocido.');
    } finally {
      setLoading(false);
    }
  }

  const noLeidas = useMemo(() => alertas.filter((a) => !a.leida), [alertas]);
  const atendidas = useMemo(() => alertas.filter((a) => a.leida), [alertas]);

  const alertasFiltradas = useMemo(() => {
    if (filtro === 'no_leidas') return noLeidas;
    if (filtro === 'atendidas') return atendidas;
    return alertas;
  }, [alertas, atendidas, filtro, noLeidas]);

  const etiquetaFiltro =
    filtro === 'no_leidas'
      ? 'no leídas'
      : filtro === 'atendidas'
        ? 'atendidas'
        : null;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-[18px] font-semibold text-gray-800 dark:text-[#8ab4cc]">
          Alertas de Vencimiento EMO
        </h1>
        <p className="text-[12px] text-gray-400 dark:text-[#3d5a72] mt-0.5">
          Historial de alertas enviadas a Liliana — Gestión de renovaciones de EMO.
        </p>
      </div>

      {!loading && !error && (
        <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
          <ResumenCard
            label="Total alertas"
            value={alertas.length}
            icon={<IconBell size={18} />}
            colorCls="text-[#185FA5] dark:text-[#5ba3d9]"
            bgCls="bg-blue-50 dark:bg-blue-950/40"
            active={filtro === 'todas'}
            onClick={() => setFiltro('todas')}
          />
          <ResumenCard
            label="No leídas"
            value={noLeidas.length}
            icon={<IconAlertTriangle size={18} />}
            colorCls="text-amber-700 dark:text-amber-400"
            bgCls="bg-amber-50 dark:bg-amber-950/40"
            active={filtro === 'no_leidas'}
            onClick={() => setFiltro('no_leidas')}
          />
          <ResumenCard
            label="Atendidas"
            value={atendidas.length}
            icon={<IconCheck size={18} />}
            colorCls="text-green-700 dark:text-green-400"
            bgCls="bg-green-50 dark:bg-green-950/40"
            active={filtro === 'atendidas'}
            onClick={() => setFiltro('atendidas')}
          />
        </div>
      )}

      {loading && <LoadingTable />}
      {!loading && error && <ErrorState mensaje={error} onReintentar={cargarAlertas} />}
      {!loading && !error && alertas.length === 0 && <EmptyState />}

      {!loading && !error && alertas.length > 0 && alertasFiltradas.length === 0 && (
        <EmptyFilterState filtro={etiquetaFiltro!} onVerTodas={() => setFiltro('todas')} />
      )}

      {!loading && !error && alertasFiltradas.length > 0 && (
        <div className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] dark:border-white/[0.07] rounded-xl overflow-hidden">
          {filtro !== 'todas' && (
            <div className="px-4 py-2 border-b border-black/[0.06] dark:border-white/[0.06] bg-gray-50/80 dark:bg-white/[0.02]">
              <p className="text-[11px] text-gray-500 dark:text-[#5a8ca8]">
                Mostrando {alertasFiltradas.length} alerta{alertasFiltradas.length !== 1 ? 's' : ''}{' '}
                {etiquetaFiltro}
                {' · '}
                <button
                  type="button"
                  onClick={() => setFiltro('todas')}
                  className="text-[#185FA5] dark:text-[#5ba3d9] hover:underline font-medium"
                >
                  Ver todas
                </button>
              </p>
            </div>
          )}

          <div className="grid grid-cols-[1fr_100px_120px_100px_100px_110px_80px] gap-2 px-4 py-2.5 bg-gray-50 dark:bg-white/[0.02] border-b border-black/[0.06] dark:border-white/[0.06]">
            {['Monitorista', 'DNI', 'Vencimiento', 'Alerta', 'Enviada', 'Aptitud', 'Estado'].map((h) => (
              <span
                key={h}
                className="text-[11px] font-semibold text-gray-400 dark:text-[#3d5a72] uppercase tracking-wide"
              >
                {h}
              </span>
            ))}
          </div>

          <div className="divide-y divide-black/[0.04] dark:divide-white/[0.04]">
            {alertasFiltradas.map((item) => (
              <FilaAlerta key={item.alertaId} item={item} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function FilaAlerta({ item }: { item: AlertaItem }) {
  const estadoCls = item.leida
    ? 'bg-green-50 text-green-700 dark:bg-green-950 dark:text-green-400'
    : 'bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-400';

  const estadoLabel = item.leida ? 'Atendida' : 'Pendiente';

  return (
    <div className="grid grid-cols-[1fr_100px_120px_100px_100px_110px_80px] gap-2 px-4 py-3 items-center hover:bg-gray-50/50 dark:hover:bg-white/[0.02] transition-colors">
      <span className="text-[13px] text-gray-800 dark:text-[#8ab4cc] font-medium truncate">
        {item.apellidos}, {item.nombres}
      </span>
      <span className="text-[12px] text-gray-500 dark:text-[#4a6278] font-mono">{item.dni}</span>
      <span className="text-[12px] text-gray-500 dark:text-[#4a6278]">
        {item.fechaVencimiento
          ? new Date(item.fechaVencimiento + 'T00:00:00').toLocaleDateString('es-PE')
          : '—'}
      </span>
      <span className="text-[12px] font-medium text-amber-600 dark:text-amber-400">
        {item.diasAnticipacion} días antes
      </span>
      <span className="text-[12px] text-gray-500 dark:text-[#4a6278]">
        {item.enviadaEn
          ? new Date(item.enviadaEn).toLocaleDateString('es-PE', { day: '2-digit', month: 'short' })
          : '—'}
      </span>
      <span className="text-[12px] text-gray-500 dark:text-[#4a6278]">{item.estadoAptitud ?? '—'}</span>
      <span
        className={`inline-flex items-center justify-center px-2 py-0.5 rounded-full text-[10px] font-medium w-fit ${estadoCls}`}
      >
        {estadoLabel}
      </span>
    </div>
  );
}

interface ResumenCardProps {
  label: string;
  value: number;
  icon: React.ReactNode;
  colorCls: string;
  bgCls: string;
  active?: boolean;
  onClick?: () => void;
}

function ResumenCard({
  label,
  value,
  icon,
  colorCls,
  bgCls,
  active = false,
  onClick,
}: ResumenCardProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`
        text-left w-full bg-white dark:bg-[#0e1c2f] border rounded-xl p-4 flex items-start gap-3
        transition-all hover:shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-[#185FA5]/50
        ${active
          ? 'border-[#185FA5] dark:border-[#5ba3d9] ring-2 ring-[#185FA5]/20 dark:ring-[#5ba3d9]/20'
          : 'border-black/[0.07] dark:border-white/[0.07] hover:border-[#185FA5]/30'
        }
      `}
    >
      <div className={`w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0 ${bgCls} ${colorCls}`}>
        {icon}
      </div>
      <div className="min-w-0">
        <p className="text-[11px] text-gray-400 dark:text-[#3d5a72] leading-tight">{label}</p>
        <p className={`text-[22px] font-bold leading-tight ${colorCls}`}>{value}</p>
      </div>
    </button>
  );
}

function LoadingTable() {
  return (
    <div className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] dark:border-white/[0.07] rounded-xl overflow-hidden animate-pulse">
      {[0, 1, 2, 3, 4].map((i) => (
        <div
          key={i}
          className="h-12 border-b border-black/[0.04] dark:border-white/[0.04] flex items-center px-4 gap-4"
        >
          <div className="h-3 bg-gray-100 dark:bg-white/[0.06] rounded flex-1" />
          <div className="h-3 bg-gray-100 dark:bg-white/[0.06] rounded w-20" />
          <div className="h-3 bg-gray-100 dark:bg-white/[0.06] rounded w-28" />
          <div className="h-5 bg-gray-100 dark:bg-white/[0.06] rounded-full w-16" />
        </div>
      ))}
    </div>
  );
}

function EmptyState() {
  return (
    <div className="flex flex-col items-center justify-center h-48 gap-2 text-gray-400 dark:text-[#3d5a72]">
      <IconMoodEmpty size={36} className="opacity-30" />
      <p className="text-[13px]">No hay alertas registradas todavía.</p>
      <p className="text-[11px] text-gray-300 dark:text-[#2a4a62]">
        Las alertas se generan automáticamente cuando un EMO está próximo a vencer.
      </p>
    </div>
  );
}

function EmptyFilterState({
  filtro,
  onVerTodas,
}: {
  filtro: string;
  onVerTodas: () => void;
}) {
  return (
    <div className="flex flex-col items-center justify-center h-40 gap-2 text-gray-400 dark:text-[#3d5a72]">
      <IconMoodEmpty size={32} className="opacity-30" />
      <p className="text-[13px]">No hay alertas {filtro} en este momento.</p>
      <button
        type="button"
        onClick={onVerTodas}
        className="text-[12px] text-[#185FA5] dark:text-[#5ba3d9] hover:underline font-medium"
      >
        Ver todas las alertas
      </button>
    </div>
  );
}

function ErrorState({ mensaje, onReintentar }: { mensaje: string; onReintentar: () => void }) {
  return (
    <div className="flex flex-col items-center justify-center h-48 gap-3 text-gray-400 dark:text-[#3d5a72]">
      <IconPlugConnectedX size={36} className="opacity-40 text-red-400" />
      <p className="text-[13px] text-red-500 dark:text-red-400">{mensaje}</p>
      <button
        type="button"
        onClick={onReintentar}
        className="px-4 py-1.5 rounded-lg text-[12px] bg-[#185FA5] text-white hover:bg-[#145089] transition-colors"
      >
        Reintentar
      </button>
    </div>
  );
}
