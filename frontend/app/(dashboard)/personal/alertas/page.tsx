'use client';

import { useEffect, useState } from 'react';
import {
  IconBell,
  IconCheck,
  IconMail,
  IconAlertTriangle,
  IconMoodEmpty,
  IconPlugConnectedX,
} from '@tabler/icons-react';

// ── Tipos ─────────────────────────────────────────────────────────────────────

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

// ── Constantes ────────────────────────────────────────────────────────────────

const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

// ── Página principal ──────────────────────────────────────────────────────────

export default function AlertasPage() {
  const [alertas, setAlertas] = useState<AlertaItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void cargarAlertas();
  }, []);

  async function cargarAlertas() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`${API}/personal/alertas`, {
        headers: {
          Authorization: `Bearer ${localStorage.getItem('sigma_token') ?? ''}`,
        },
      });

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

  const noLeidas = alertas.filter((a) => !a.leida);
  const leidas = alertas.filter((a) => a.leida);

  return (
    <div className="flex flex-col gap-6">
      {/* Header */}
      <div>
        <h1 className="text-[18px] font-semibold text-gray-800 dark:text-[#8ab4cc]">
          Alertas de Vencimiento EMO
        </h1>
        <p className="text-[12px] text-gray-400 dark:text-[#3d5a72] mt-0.5">
          Historial de alertas enviadas a Liliana — Gestión de renovaciones de EMO.
        </p>
      </div>

      {/* Resumen */}
      {!loading && !error && (
        <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
          <ResumenCard
            label="Total alertas"
            value={alertas.length}
            icon={<IconBell size={18} />}
            colorCls="text-[#185FA5] dark:text-[#5ba3d9]"
            bgCls="bg-blue-50 dark:bg-blue-950/40"
          />
          <ResumenCard
            label="No leídas"
            value={noLeidas.length}
            icon={<IconAlertTriangle size={18} />}
            colorCls="text-amber-700 dark:text-amber-400"
            bgCls="bg-amber-50 dark:bg-amber-950/40"
          />
          <ResumenCard
            label="Atendidas"
            value={leidas.length}
            icon={<IconCheck size={18} />}
            colorCls="text-green-700 dark:text-green-400"
            bgCls="bg-green-50 dark:bg-green-950/40"
          />
        </div>
      )}

      {/* Estados */}
      {loading && <LoadingTable />}
      {!loading && error && <ErrorState mensaje={error} onReintentar={cargarAlertas} />}
      {!loading && !error && alertas.length === 0 && (
        <EmptyState />
      )}

      {/* Tabla */}
      {!loading && !error && alertas.length > 0 && (
        <div className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] dark:border-white/[0.07] rounded-xl overflow-hidden">
          {/* Cabecera */}
          <div className="grid grid-cols-[1fr_100px_120px_100px_100px_110px_80px] gap-2 px-4 py-2.5 bg-gray-50 dark:bg-white/[0.02] border-b border-black/[0.06] dark:border-white/[0.06]">
            {['Monitorista', 'DNI', 'Vencimiento', 'Alerta', 'Enviada', 'Aptitud', 'Estado'].map((h) => (
              <span key={h} className="text-[11px] font-semibold text-gray-400 dark:text-[#3d5a72] uppercase tracking-wide">
                {h}
              </span>
            ))}
          </div>

          {/* Filas */}
          <div className="divide-y divide-black/[0.04] dark:divide-white/[0.04]">
            {alertas.map((item) => (
              <FilaAlerta key={item.alertaId} item={item} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// ── Fila de tabla ─────────────────────────────────────────────────────────────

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

      <span className="text-[12px] text-gray-500 dark:text-[#4a6278] font-mono">
        {item.dni}
      </span>

      <span className="text-[12px] text-gray-500 dark:text-[#4a6278]">
        {item.fechaVencimiento ? new Date(item.fechaVencimiento + 'T00:00:00').toLocaleDateString('es-PE') : '—'}
      </span>

      <span className="text-[12px] font-medium text-amber-600 dark:text-amber-400">
        {item.diasAnticipacion} días antes
      </span>

      <span className="text-[12px] text-gray-500 dark:text-[#4a6278]">
        {item.enviadaEn
          ? new Date(item.enviadaEn).toLocaleDateString('es-PE', { day: '2-digit', month: 'short' })
          : '—'}
      </span>

      <span className="text-[12px] text-gray-500 dark:text-[#4a6278]">
        {item.estadoAptitud ?? '—'}
      </span>

      <span className={`inline-flex items-center justify-center px-2 py-0.5 rounded-full text-[10px] font-medium w-fit ${estadoCls}`}>
        {estadoLabel}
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
}

function ResumenCard({ label, value, icon, colorCls, bgCls }: ResumenCardProps) {
  return (
    <div className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] dark:border-white/[0.07] rounded-xl p-4 flex items-start gap-3">
      <div className={`w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0 ${bgCls} ${colorCls}`}>
        {icon}
      </div>
      <div className="min-w-0">
        <p className="text-[11px] text-gray-400 dark:text-[#3d5a72] leading-tight">{label}</p>
        <p className={`text-[22px] font-bold leading-tight ${colorCls}`}>{value}</p>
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
