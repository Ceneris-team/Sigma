'use client';

import Link from 'next/link';
import {
  IconAlertTriangle,
  IconCircleX,
  IconCircleCheck,
  IconArrowRight,
  IconDeviceDesktopAnalytics,
  IconUsers,
  IconClipboardList,
  IconTools,
  IconChartHistogram,
} from '@tabler/icons-react';
import { useAlertasCalibracion } from '@/modules/equipos/hooks';
import { enEspacio } from '@/modules/espacios/useRutaEspacio';
import { useEspacioActivo } from '@/modules/espacios/useEspacioActivo';
import type { ModuloEspacioId } from '@/modules/espacios/types';

// ── Accesos rápidos ───────────────────────────────────────────────────────────

interface AccesoRapido {
  href: string;
  icon: React.ReactNode;
  title: string;
  subtitle: string;
  accent: keyof typeof ACCENTS;
  /** La tarjeta solo sale si el espacio tiene el módulo encendido y el rol lo ve. */
  modulo: ModuloEspacioId;
}

const ACCESOS: AccesoRapido[] = [
  {
    href: '/campo',
    icon: <IconClipboardList size={22} />,
    title: 'Fichas de campo',
    subtitle: 'Registrar y dar seguimiento a las fichas de monitoreo por agente',
    accent: 'blue',
    modulo: 'campo',
  },
  {
    href: '/equipos',
    icon: <IconTools size={22} />,
    title: 'Equipos',
    subtitle: 'Inventario de equipos y estado de calibración',
    accent: 'emerald',
    modulo: 'equipos',
  },
  {
    href: '/analisis-datos',
    icon: <IconChartHistogram size={22} />,
    title: 'Análisis de datos',
    subtitle: 'Concentración de gases en el tiempo a partir del export de los detectores Blackline, Crowcon y Hanwei',
    accent: 'blue',
    modulo: 'analisis_datos',
  },
];

// ── Página de inicio ──────────────────────────────────────────────────────────

export default function InicioPage() {
  const espacio = useEspacioActivo();
  // Mismo criterio que el menú: módulos encendidos en el espacio y visibles para el rol.
  const tiene = (modulo: ModuloEspacioId) => espacio.modulos.some((m) => m.clave === modulo);
  const accesos = ACCESOS.filter((a) => tiene(a.modulo));
  // Cada alerta depende de su módulo: calibración ⇒ equipos, EMOs ⇒ personal.
  const alertaCalibracion = tiene('equipos');
  const alertaEmo = tiene('personal');
  const descripcion = tiene('campo')
    ? 'Resumen operativo y accesos rápidos del monitoreo de higiene.'
    : 'Accesos rápidos a los módulos habilitados en el proyecto.';

  return (
    <div className="flex flex-col gap-8">

      {/* Hero */}
      <section className="relative overflow-hidden rounded-3xl border border-[#185FA5]/15 dark:border-white/[0.06] bg-gradient-to-br from-[#EAF2FB] via-white to-[#F4F8FD] dark:from-[#0e1c2f] dark:via-[#0b1626] dark:to-[#0a1420] px-6 py-7 md:px-9 md:py-8">
        {/* Glow decorativo — solo visual */}
        <div className="pointer-events-none absolute -top-16 -right-10 h-56 w-56 rounded-full bg-[#185FA5]/10 dark:bg-[#5ba3d9]/10 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-20 left-1/3 h-48 w-48 rounded-full bg-emerald-400/10 blur-3xl" />

        <div className="relative flex items-center gap-4">
          <div className="hidden sm:flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-[#185FA5]/10 dark:bg-[#185FA5]/20 text-[#185FA5] dark:text-[#5ba3d9] ring-1 ring-[#185FA5]/15 dark:ring-[#5ba3d9]/20">
            <IconDeviceDesktopAnalytics size={28} />
          </div>
          <div>
            {espacio.resuelta && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#185FA5]/10 dark:bg-[#5ba3d9]/15 px-2.5 py-0.5 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-[#185FA5] dark:text-[#5ba3d9]">
                Proyecto {espacio.nombre}
              </span>
            )}
            <h1 className="mt-2 text-[26px] md:text-[30px] font-bold leading-none tracking-tight text-[#0B2341] dark:text-white">
              Sitio operativo
            </h1>
            <p className="mt-1.5 text-[13px] text-gray-500 dark:text-[#6f90a8]">
              {descripcion}
            </p>
          </div>
        </div>
      </section>

      {/* Accesos rápidos */}
      {accesos.length > 0 && (
        <section>
          <h2 className="mb-3 px-0.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-gray-400 dark:text-[#3d5a72]">
            Accesos rápidos
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {accesos.map((a) => (
              <QuickAccessCard
                key={a.href}
                href={enEspacio(a.href)}
                icon={a.icon}
                title={a.title}
                subtitle={a.subtitle}
                accent={a.accent}
              />
            ))}
          </div>
        </section>
      )}

      {/* Widgets de alertas */}
      {(alertaCalibracion || alertaEmo) && (
        <section>
          <h2 className="mb-3 px-0.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-gray-400 dark:text-[#3d5a72]">
            Alertas
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {alertaCalibracion && <WidgetAlertasCalibracion />}
            {alertaEmo && <WidgetAlertasEmo />}
          </div>
        </section>
      )}

    </div>
  );
}

// ── Tarjeta de acceso rápido (solo visual) ────────────────────────────────────

const ACCENTS = {
  emerald: {
    border: 'border-emerald-600/20 dark:border-emerald-500/25 hover:border-emerald-600/45 dark:hover:border-emerald-500/50',
    glow: 'bg-emerald-400/[0.07]',
    iconWrap: 'bg-emerald-600/10 dark:bg-emerald-600/20 text-emerald-700 dark:text-emerald-400 ring-emerald-600/15',
    arrow: 'text-emerald-700 dark:text-emerald-400',
  },
  blue: {
    border: 'border-[#185FA5]/20 dark:border-[#5ba3d9]/25 hover:border-[#185FA5]/45 dark:hover:border-[#5ba3d9]/50',
    glow: 'bg-[#185FA5]/[0.07]',
    iconWrap: 'bg-[#185FA5]/10 dark:bg-[#185FA5]/20 text-[#185FA5] dark:text-[#5ba3d9] ring-[#185FA5]/15',
    arrow: 'text-[#185FA5] dark:text-[#5ba3d9]',
  },
} as const;

function QuickAccessCard({
  href,
  icon,
  title,
  subtitle,
  accent,
}: {
  href: string;
  icon: React.ReactNode;
  title: string;
  subtitle: string;
  accent: keyof typeof ACCENTS;
}) {
  const a = ACCENTS[accent];
  return (
    <Link
      href={href}
      className={`group relative overflow-hidden flex items-center justify-between gap-3 p-5 rounded-2xl border bg-white dark:bg-[#0e1c2f] shadow-[0_1px_2px_rgba(11,35,65,0.04)] hover:shadow-[0_10px_30px_rgba(11,35,65,0.10)] hover:-translate-y-0.5 transition-all duration-200 ${a.border}`}
    >
      <div className={`pointer-events-none absolute -top-10 -right-8 h-32 w-32 rounded-full blur-2xl ${a.glow}`} />
      <div className="relative flex items-center gap-4">
        <div className={`flex h-12 w-12 items-center justify-center rounded-xl ring-1 ${a.iconWrap}`}>
          {icon}
        </div>
        <div>
          <p className="text-[14.5px] font-semibold text-gray-800 dark:text-[#8ab4cc]">
            {title}
          </p>
          <p className="text-[12px] text-gray-400 dark:text-[#3d5a72] mt-0.5">
            {subtitle}
          </p>
        </div>
      </div>
      <IconArrowRight
        size={18}
        className={`relative shrink-0 transition-transform duration-200 group-hover:translate-x-1 ${a.arrow}`}
      />
    </Link>
  );
}

// ── Widget alertas de calibración ─────────────────────────────────────────────

function WidgetAlertasCalibracion() {
  const { noLeidas, porVencer, vencidas, loading } = useAlertasCalibracion();

  const hayAlertas = noLeidas.length > 0;

  return (
    <div className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] dark:border-white/[0.07] rounded-2xl overflow-hidden shadow-[0_1px_2px_rgba(11,35,65,0.04)]">

      {/* Header del widget */}
      <div className="flex items-center justify-between px-5 py-3.5 border-b border-black/[0.06] dark:border-white/[0.06]">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-blue-50 dark:bg-blue-950/40 flex items-center justify-center">
            <IconDeviceDesktopAnalytics size={16} className="text-[#185FA5] dark:text-[#5ba3d9]" />
          </div>
          <span className="text-[13px] font-semibold text-gray-700 dark:text-[#7a9ab5]">
            Calibración de equipos
          </span>
        </div>
        <Link
          href={enEspacio("/equipos/alertas")}
          className="flex items-center gap-1 text-[11px] font-medium text-[#185FA5] dark:text-[#5ba3d9] hover:gap-1.5 transition-all"
        >
          Ver todas <IconArrowRight size={11} />
        </Link>
      </div>

      {/* Cuerpo */}
      <div className="px-5 py-4">
        {loading ? (
          <div className="flex gap-3 animate-pulse">
            {[0, 1].map(i => (
              <div key={i} className="flex-1 h-16 bg-gray-100 dark:bg-white/[0.05] rounded-xl" />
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
              href={enEspacio("/equipos/alertas")}
              className="flex-1 flex items-start gap-3 p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-100 dark:border-amber-900/50 hover:border-amber-300 dark:hover:border-amber-700 hover:-translate-y-0.5 transition-all"
            >
              <IconAlertTriangle size={18} className="text-amber-600 dark:text-amber-400 flex-shrink-0 mt-0.5" />
              <div>
                <p className="text-[22px] font-bold text-amber-700 dark:text-amber-400 leading-none">
                  {porVencer.length}
                </p>
                <p className="text-[11px] text-amber-600/70 dark:text-amber-500 mt-1">
                  Por vencer
                </p>
              </div>
            </Link>

            {/* Vencidas */}
            <Link
              href={enEspacio("/equipos/alertas")}
              className="flex-1 flex items-start gap-3 p-3.5 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-100 dark:border-red-900/50 hover:border-red-300 dark:hover:border-red-700 hover:-translate-y-0.5 transition-all"
            >
              <IconCircleX size={18} className="text-red-600 dark:text-red-400 flex-shrink-0 mt-0.5" />
              <div>
                <p className="text-[22px] font-bold text-red-700 dark:text-red-400 leading-none">
                  {vencidas.length}
                </p>
                <p className="text-[11px] text-red-600/70 dark:text-red-500 mt-1">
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
    <div className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] dark:border-white/[0.07] rounded-2xl overflow-hidden shadow-[0_1px_2px_rgba(11,35,65,0.04)]">

      <div className="flex items-center justify-between px-5 py-3.5 border-b border-black/[0.06] dark:border-white/[0.06]">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-blue-50 dark:bg-blue-950/40 flex items-center justify-center">
            <IconUsers size={16} className="text-[#185FA5] dark:text-[#5ba3d9]" />
          </div>
          <span className="text-[13px] font-semibold text-gray-700 dark:text-[#7a9ab5]">
            Vencimiento de EMOs
          </span>
        </div>
        <Link
          href={enEspacio("/personal/alertas")}
          className="flex items-center gap-1 text-[11px] font-medium text-[#185FA5] dark:text-[#5ba3d9] hover:gap-1.5 transition-all"
        >
          Ver todas <IconArrowRight size={11} />
        </Link>
      </div>

      <div className="px-5 py-4">
        <div className="flex items-center gap-2 text-gray-400 dark:text-[#3d5a72] py-2">
          <IconCircleCheck size={16} className="text-green-500" />
          <span className="text-[13px]">Sin alertas activas</span>
        </div>
      </div>

    </div>
  );
}
