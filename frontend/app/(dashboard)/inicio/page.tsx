'use client';

import Link from 'next/link';
import {
  IconAlertTriangle,
  IconCircleX,
  IconCircleCheck,
  IconArrowRight,
  IconDeviceDesktopAnalytics,
  IconUsers,
  IconTarget,
  IconShieldCheck,
} from '@tabler/icons-react';
import { useAlertasCalibracion } from '../../../modules/equipos/hooks';

// ── Página de inicio ──────────────────────────────────────────────────────────

export default function InicioPage() {
  return (
    <div className="flex flex-col gap-6">

      {/* Header */}
      <div>
        <h1 className="text-[18px] font-semibold text-gray-800 dark:text-[#8ab4cc]">
          Inicio
        </h1>
        <p className="text-[12px] text-gray-400 dark:text-[#3d5a72] mt-0.5">
          Resumen operativo — Proyecto San Martín
        </p>
      </div>

      {/* Acceso rápido */}
      <Link
        href="/personal/habilitaciones"
        className="flex items-center justify-between p-4 rounded-xl border border-emerald-600/20 dark:border-emerald-500/25 bg-emerald-50/60 dark:bg-emerald-950/25 hover:border-emerald-600/40 dark:hover:border-emerald-500/50 transition-colors group"
      >
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-emerald-600/10 dark:bg-emerald-600/20 flex items-center justify-center">
            <IconShieldCheck size={20} className="text-emerald-700 dark:text-emerald-400" />
          </div>
          <div>
            <p className="text-[14px] font-medium text-gray-800 dark:text-[#8ab4cc]">
              Habilitaciones por persona
            </p>
            <p className="text-[12px] text-gray-400 dark:text-[#3d5a72] mt-0.5">
              Semáforo por sede y documento antes de movilizar personal (HU-08)
            </p>
          </div>
        </div>
        <IconArrowRight size={16} className="text-emerald-700 dark:text-emerald-400 group-hover:translate-x-0.5 transition-transform" />
      </Link>

      <Link
        href="/metas-monitoreo"
        className="flex items-center justify-between p-4 rounded-xl border border-[#185FA5]/20 dark:border-[#5ba3d9]/25 bg-blue-50/60 dark:bg-blue-950/25 hover:border-[#185FA5]/40 dark:hover:border-[#5ba3d9]/50 transition-colors group"
      >
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-[#185FA5]/10 dark:bg-[#185FA5]/20 flex items-center justify-center">
            <IconTarget size={20} className="text-[#185FA5] dark:text-[#5ba3d9]" />
          </div>
          <div>
            <p className="text-[14px] font-medium text-gray-800 dark:text-[#8ab4cc]">
              Metas de monitoreo
            </p>
            <p className="text-[12px] text-gray-400 dark:text-[#3d5a72] mt-0.5">
              Definir puntos por agente en cada proyecto (HU-48)
            </p>
          </div>
        </div>
        <IconArrowRight size={16} className="text-[#185FA5] dark:text-[#5ba3d9] group-hover:translate-x-0.5 transition-transform" />
      </Link>

      {/* Widgets de alertas */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <WidgetAlertasCalibracion />
        <WidgetAlertasEmo />
      </div>

    </div>
  );
}

// ── Widget alertas de calibración ─────────────────────────────────────────────

function WidgetAlertasCalibracion() {
  const { noLeidas, porVencer, vencidas, loading } = useAlertasCalibracion();

  const hayAlertas = noLeidas.length > 0;

  return (
    <div className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] dark:border-white/[0.07] rounded-xl overflow-hidden">

      {/* Header del widget */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-black/[0.06] dark:border-white/[0.06]">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-blue-50 dark:bg-blue-950/40 flex items-center justify-center">
            <IconDeviceDesktopAnalytics size={15} className="text-[#185FA5] dark:text-[#5ba3d9]" />
          </div>
          <span className="text-[13px] font-medium text-gray-700 dark:text-[#7a9ab5]">
            Calibración de equipos
          </span>
        </div>
        <Link
          href="/equipos/alertas"
          className="flex items-center gap-1 text-[11px] text-[#185FA5] dark:text-[#5ba3d9] hover:underline"
        >
          Ver todas <IconArrowRight size={11} />
        </Link>
      </div>

      {/* Cuerpo */}
      <div className="px-4 py-4">
        {loading ? (
          <div className="flex gap-3 animate-pulse">
            {[0, 1].map(i => (
              <div key={i} className="flex-1 h-16 bg-gray-100 dark:bg-white/[0.05] rounded-lg" />
            ))}
          </div>
        ) : !hayAlertas ? (
          <div className="flex items-center gap-2 text-green-600 dark:text-green-400 py-2">
            <IconCircleCheck size={16} />
            <span className="text-[13px]">Todos los equipos al día</span>
          </div>
        ) : (
          <div className="flex gap-3">

            {/* Por vencer */}
            <Link
              href="/equipos/alertas"
              className="flex-1 flex items-start gap-3 p-3 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-100 dark:border-amber-900/50 hover:border-amber-300 dark:hover:border-amber-700 transition-colors"
            >
              <IconAlertTriangle size={18} className="text-amber-600 dark:text-amber-400 flex-shrink-0 mt-0.5" />
              <div>
                <p className="text-[22px] font-bold text-amber-700 dark:text-amber-400 leading-none">
                  {porVencer.length}
                </p>
                <p className="text-[11px] text-amber-600/70 dark:text-amber-500 mt-0.5">
                  Por vencer
                </p>
              </div>
            </Link>

            {/* Vencidas */}
            <Link
              href="/equipos/alertas"
              className="flex-1 flex items-start gap-3 p-3 rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-100 dark:border-red-900/50 hover:border-red-300 dark:hover:border-red-700 transition-colors"
            >
              <IconCircleX size={18} className="text-red-600 dark:text-red-400 flex-shrink-0 mt-0.5" />
              <div>
                <p className="text-[22px] font-bold text-red-700 dark:text-red-400 leading-none">
                  {vencidas.length}
                </p>
                <p className="text-[11px] text-red-600/70 dark:text-red-500 mt-0.5">
                  Vencidas
                </p>
              </div>
            </Link>

          </div>
        )}
      </div>
    </div>
  );
}

// ── Widget alertas de EMO ─────────────────────────────────────────────────────
// Placeholder — se conecta cuando HU-11 esté completa en frontend

function WidgetAlertasEmo() {
  return (
    <div className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] dark:border-white/[0.07] rounded-xl overflow-hidden">

      <div className="flex items-center justify-between px-4 py-3 border-b border-black/[0.06] dark:border-white/[0.06]">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-blue-50 dark:bg-blue-950/40 flex items-center justify-center">
            <IconUsers size={15} className="text-[#185FA5] dark:text-[#5ba3d9]" />
          </div>
          <span className="text-[13px] font-medium text-gray-700 dark:text-[#7a9ab5]">
            Vencimiento de EMOs
          </span>
        </div>
        <Link
          href="/personal/alertas"
          className="flex items-center gap-1 text-[11px] text-[#185FA5] dark:text-[#5ba3d9] hover:underline"
        >
          Ver todas <IconArrowRight size={11} />
        </Link>
      </div>

      <div className="px-4 py-4">
        <div className="flex items-center gap-2 text-gray-400 dark:text-[#3d5a72] py-2">
          <IconCircleCheck size={16} className="text-green-500" />
          <span className="text-[13px]">Sin alertas activas</span>
        </div>
      </div>

    </div>
  );
}