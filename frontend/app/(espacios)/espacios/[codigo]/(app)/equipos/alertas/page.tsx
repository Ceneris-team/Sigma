'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  IconBell,
  IconAlertTriangle,
  IconCircleX,
  IconCheck,
  IconMoodEmpty,
  IconPlugConnectedX,
  IconExternalLink,
} from '@tabler/icons-react';
import { useAlertasCalibracion, tipoAlertaEfectivo } from '@/modules/equipos/hooks';
import type { AlertaCalibracion } from '@/modules/equipos/types';
import { enEspacio } from '@/modules/espacios/useRutaEspacio';

type FiltroAlertaCalibracion = 'todas' | 'por_vencer' | 'vencida';

const ALERTA_CONFIG = {
  por_vencer: {
    label: 'Por vencer',
    color: 'bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-400',
    icon: <IconAlertTriangle size={11} />,
  },
  vencida: {
    label: 'Vencida',
    color: 'bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-400',
    icon: <IconCircleX size={11} />,
  },
} as const;

function formatFecha(fecha: string) {
  return new Date(fecha + 'T00:00:00').toLocaleDateString('es-PE', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function diasRestantes(fechaVencimiento: string): number {
  const hoy = new Date();
  hoy.setHours(0, 0, 0, 0);
  const venc = new Date(fechaVencimiento + 'T00:00:00');
  return Math.ceil((venc.getTime() - hoy.getTime()) / (1000 * 60 * 60 * 24));
}

function coincideFiltro(alerta: AlertaCalibracion, filtro: FiltroAlertaCalibracion): boolean {
  if (filtro === 'por_vencer') return tipoAlertaEfectivo(alerta) === 'por_vencer';
  if (filtro === 'vencida') return tipoAlertaEfectivo(alerta) === 'vencida';
  return true;
}

export default function AlertasCalibracionPage() {
  const { alertas, noLeidas, porVencer, vencidas, loading, error, cargar, marcarLeida } =
    useAlertasCalibracion();
  const [filtro, setFiltro] = useState<FiltroAlertaCalibracion>('todas');

  const alertasFiltradas = useMemo(
    () => alertas.filter((a) => coincideFiltro(a, filtro)),
    [alertas, filtro],
  );

  const etiquetaFiltro =
    filtro === 'por_vencer' ? 'por vencer' : filtro === 'vencida' ? 'con calibración vencida' : null;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-[18px] font-semibold text-gray-800 dark:text-[#8ab4cc]">
          Alertas de calibración
        </h1>
        <p className="text-[12px] text-gray-400 dark:text-[#3d5a72] mt-0.5">
          Equipos con calibración próxima a vencer o vencida — requieren atención.
        </p>
      </div>

      {!loading && !error && (
        <div className="grid grid-cols-3 gap-3">
          <ResumenCard
            label="Total alertas activas"
            value={noLeidas.length}
            icon={<IconBell size={18} />}
            colorCls="text-[#185FA5] dark:text-[#5ba3d9]"
            bgCls="bg-blue-50 dark:bg-blue-950/40"
            active={filtro === 'todas'}
            onClick={() => setFiltro('todas')}
          />
          <ResumenCard
            label="Por vencer (≤30 días)"
            value={porVencer.length}
            icon={<IconAlertTriangle size={18} />}
            colorCls="text-amber-700 dark:text-amber-400"
            bgCls="bg-amber-50 dark:bg-amber-950/40"
            active={filtro === 'por_vencer'}
            onClick={() => setFiltro('por_vencer')}
          />
          <ResumenCard
            label="Calibración vencida"
            value={vencidas.length}
            icon={<IconCircleX size={18} />}
            colorCls="text-red-700 dark:text-red-400"
            bgCls="bg-red-50 dark:bg-red-950/40"
            active={filtro === 'vencida'}
            onClick={() => setFiltro('vencida')}
          />
        </div>
      )}

      {loading && <LoadingState />}
      {!loading && error && <ErrorState mensaje={error} onReintentar={cargar} />}
      {!loading && !error && alertas.length === 0 && <EmptyState />}

      {!loading && !error && alertas.length > 0 && alertasFiltradas.length === 0 && (
        <EmptyFilterState
          filtro={etiquetaFiltro!}
          onVerTodas={() => setFiltro('todas')}
        />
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

          <div className="grid grid-cols-[1fr_120px_130px_110px_100px_90px] gap-2 px-4 py-2.5 bg-gray-50 dark:bg-white/[0.02] border-b border-black/[0.06] dark:border-white/[0.06]">
            {['Equipo', 'Tipo', 'Vencimiento', 'Estado alerta', 'Enviada', 'Acción'].map((h) => (
              <span
                key={h}
                className="text-[11px] font-semibold text-gray-400 dark:text-[#3d5a72] uppercase tracking-wide"
              >
                {h}
              </span>
            ))}
          </div>

          <div className="divide-y divide-black/[0.04] dark:divide-white/[0.04]">
            {alertasFiltradas.map((alerta) => (
              <FilaAlerta key={alerta.id} alerta={alerta} onMarcarLeida={marcarLeida} />
            ))}
          </div>

          {filtro !== 'todas' && (
            <div className="px-4 py-2 border-t border-black/[0.06] dark:border-white/[0.06] text-[11px] text-gray-400 dark:text-[#3d5a72]">
              {alertasFiltradas.length} de {alertas.length} alertas
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function FilaAlerta({
  alerta,
  onMarcarLeida,
}: {
  alerta: AlertaCalibracion;
  onMarcarLeida: (id: string) => Promise<void>;
}) {
  const router = useRouter();
  const cfg = ALERTA_CONFIG[tipoAlertaEfectivo(alerta)];
  const dias = alerta.fechaVencimiento ? diasRestantes(alerta.fechaVencimiento) : null;

  const diasTexto =
    dias === null
      ? '—'
      : dias > 0
        ? `Faltan ${dias} días`
        : dias === 0
          ? 'Vence hoy'
          : `Vencida hace ${Math.abs(dias)} días`;

  const diasColor =
    dias === null
      ? 'text-gray-400'
      : dias <= 0
        ? 'text-red-500 dark:text-red-400 font-medium'
        : dias <= 10
          ? 'text-amber-600 dark:text-amber-400 font-medium'
          : 'text-gray-500 dark:text-[#4a6278]';

  return (
    <div
      className={`
      grid grid-cols-[1fr_120px_130px_110px_100px_90px] gap-2 px-4 py-3 items-center
      transition-colors
      ${alerta.leida
        ? 'opacity-50 bg-gray-50/50 dark:bg-white/[0.01]'
        : 'hover:bg-gray-50/50 dark:hover:bg-white/[0.02]'
      }
    `}
    >
      <div className="min-w-0">
        <p className="text-[13px] font-medium text-gray-800 dark:text-[#8ab4cc] truncate">
          {alerta.numeroSerie}
        </p>
        {alerta.nombreModelo && (
          <p className="text-[11px] text-gray-400 dark:text-[#3d5a72] truncate">{alerta.nombreModelo}</p>
        )}
      </div>

      <span className="text-[12px] text-gray-500 dark:text-[#4a6278] truncate">{alerta.tipoEquipo}</span>

      <div>
        <p className="text-[12px] text-gray-500 dark:text-[#4a6278]">
          {alerta.fechaVencimiento ? formatFecha(alerta.fechaVencimiento) : '—'}
        </p>
        <p className={`text-[11px] ${diasColor}`}>{diasTexto}</p>
      </div>

      <span
        className={`inline-flex items-center gap-1 px-2 py-[3px] rounded-full text-[10px] font-medium w-fit ${cfg.color}`}
      >
        {cfg.icon} {cfg.label}
      </span>

      <span className="text-[12px] text-gray-400 dark:text-[#3d5a72]">
        {new Date(alerta.enviadaEn).toLocaleDateString('es-PE', {
          day: '2-digit',
          month: 'short',
        })}
      </span>

      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => {
            router.push(enEspacio(`/equipos?q=${encodeURIComponent(alerta.numeroSerie)}`));
          }}
          title="Ver equipo en el listado"
          className="w-7 h-7 rounded-lg flex items-center justify-center text-gray-400 dark:text-[#3d5a72] hover:bg-gray-100 dark:hover:bg-white/[0.06] hover:text-[#185FA5] dark:hover:text-[#5ba3d9] transition-colors"
        >
          <IconExternalLink size={13} />
        </button>

        {!alerta.leida && (
          <button
            type="button"
            onClick={() => void onMarcarLeida(alerta.id)}
            title="Marcar como atendida"
            className="w-7 h-7 rounded-lg flex items-center justify-center text-gray-400 dark:text-[#3d5a72] hover:bg-green-50 dark:hover:bg-green-950/30 hover:text-green-600 dark:hover:text-green-400 transition-colors"
          >
            <IconCheck size={13} />
          </button>
        )}
      </div>
    </div>
  );
}

function ResumenCard({
  label,
  value,
  icon,
  colorCls,
  bgCls,
  active = false,
  onClick,
}: {
  label: string;
  value: number;
  icon: React.ReactNode;
  colorCls: string;
  bgCls: string;
  active?: boolean;
  onClick?: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`
        text-left w-full rounded-xl p-4 flex items-start gap-3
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
      <div>
        <p className="text-[11px] text-gray-400 dark:text-[#3d5a72] leading-tight">{label}</p>
        <p className={`text-[22px] font-bold leading-tight ${colorCls}`}>{value}</p>
      </div>
    </button>
  );
}

function LoadingState() {
  return (
    <div className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] dark:border-white/[0.07] rounded-xl overflow-hidden animate-pulse">
      {[0, 1, 2, 3].map((i) => (
        <div
          key={i}
          className="h-14 border-b border-black/[0.04] dark:border-white/[0.04] flex items-center px-4 gap-4"
        >
          <div className="h-3 bg-gray-100 dark:bg-white/[0.06] rounded flex-1" />
          <div className="h-3 bg-gray-100 dark:bg-white/[0.06] rounded w-24" />
          <div className="h-3 bg-gray-100 dark:bg-white/[0.06] rounded w-28" />
          <div className="h-5 bg-gray-100 dark:bg-white/[0.06] rounded-full w-20" />
        </div>
      ))}
    </div>
  );
}

function EmptyState() {
  return (
    <div className="flex flex-col items-center justify-center h-48 gap-2 text-gray-400 dark:text-[#3d5a72]">
      <IconMoodEmpty size={36} className="opacity-30" />
      <p className="text-[13px]">No hay alertas de calibración pendientes.</p>
      <p className="text-[11px] text-gray-300 dark:text-[#2a4a62]">
        Las alertas se generan automáticamente cuando un equipo está a 30 días o menos de vencer.
      </p>
    </div>
  );
}

function EmptyFilterState({ filtro, onVerTodas }: { filtro: string; onVerTodas: () => void }) {
  return (
    <div className="flex flex-col items-center justify-center h-40 gap-2 text-gray-400 dark:text-[#3d5a72]">
      <IconMoodEmpty size={32} className="opacity-30" />
      <p className="text-[13px]">No hay alertas {filtro}.</p>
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
    <div className="flex flex-col items-center justify-center h-48 gap-3">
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
