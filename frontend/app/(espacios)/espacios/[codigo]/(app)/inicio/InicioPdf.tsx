'use client';

import Link from 'next/link';
import { IconArrowRight, IconClipboardList, IconTools } from '@tabler/icons-react';
import { useResumenCalibracion } from '@/modules/equipos/hooks';
import { enEspacio } from '@/modules/espacios/useRutaEspacio';
import { useEspacioActivo } from '@/modules/espacios/useEspacioActivo';
import type { ModuloEspacioId } from '@/modules/espacios/types';
import { useResumenProyecto } from '@/modules/informes/resumen-proyecto';
import { PanoramaGases } from './PanoramaGases';
import { PanoramaAvance } from './PanoramaProyecto';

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
    subtitle: 'Registrar y dar seguimiento por agente',
    accent: 'blue',
    modulo: 'campo',
  },
  {
    href: '/equipos',
    icon: <IconTools size={22} />,
    title: 'Equipos',
    subtitle: 'Inventario de equipos importados',
    accent: 'emerald',
    modulo: 'equipos',
  },
];

const ESTILO_ETIQUETA = {
  azul: 'bg-[#185FA5]/10 dark:bg-[#185FA5]/20 text-[#185FA5] dark:text-[#5ba3d9]',
  naranja: 'bg-orange-50 dark:bg-orange-950/30 text-orange-700 dark:text-orange-300',
  verde: 'bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-400',
} as const;

function Etiqueta({ tono, children }: { tono: keyof typeof ESTILO_ETIQUETA; children: React.ReactNode }) {
  return (
    <span className={`whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${ESTILO_ETIQUETA[tono]}`}>{children}</span>
  );
}

function ConteoEquipos() {
  const { resumen } = useResumenCalibracion();
  if (!resumen) return null;
  return <Etiqueta tono="verde">{resumen.total} {resumen.total === 1 ? 'equipo' : 'equipos'}</Etiqueta>;
}

// ── Página de inicio ──────────────────────────────────────────────────────────

export default function InicioPage() {
  const espacio = useEspacioActivo();
  // Mismo criterio que el menú: módulos encendidos en el espacio y visibles para el rol.
  const tiene = (modulo: ModuloEspacioId) => espacio.modulos.some((m) => m.clave === modulo);
  const accesos = ACCESOS.filter((a) => tiene(a.modulo));
  // El avance sale de los endpoints de Informes: sin ese módulo responderían 403.
  const conInformes = tiene('informes');
  const resumen = useResumenProyecto(conInformes);
  const porRevisar = resumen.avance?.pendientes.porRevisar.cantidad ?? 0;
  const observadas = resumen.avance?.pendientes.observadas.length ?? 0;

  const etiquetas: Partial<Record<ModuloEspacioId, React.ReactNode>> = {
    campo: (
      <>
        {porRevisar > 0 && <Etiqueta tono="azul">{porRevisar} por revisar</Etiqueta>}
        {observadas > 0 && <Etiqueta tono="naranja">{observadas} {observadas === 1 ? 'observada' : 'observadas'}</Etiqueta>}
      </>
    ),
    equipos: <ConteoEquipos />,
  };

  return (
    <div className="flex flex-col gap-8">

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
              >
                {etiquetas[a.modulo]}
              </QuickAccessCard>
            ))}
          </div>
        </section>
      )}

      {conInformes && <PanoramaAvance resumen={resumen} conCampo={tiene('campo')} />}
      {tiene('analisis_datos') && <PanoramaGases />}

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
  children,
}: {
  href: string;
  icon: React.ReactNode;
  title: string;
  subtitle: string;
  accent: keyof typeof ACCENTS;
  /** Conteos de lo que espera en el módulo. */
  children?: React.ReactNode;
}) {
  const a = ACCENTS[accent];
  return (
    <Link
      href={href}
      className={`group relative overflow-hidden flex items-center justify-between gap-3 px-5 py-3.5 rounded-2xl border bg-white dark:bg-[#0e1c2f] shadow-[0_1px_2px_rgba(11,35,65,0.04)] hover:shadow-[0_10px_30px_rgba(11,35,65,0.10)] hover:-translate-y-0.5 transition-all duration-200 ${a.border}`}
    >
      <div className={`pointer-events-none absolute -top-10 -right-8 h-32 w-32 rounded-full blur-2xl ${a.glow}`} />
      <div className="relative flex min-w-0 items-center gap-3.5">
        <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ring-1 ${a.iconWrap}`}>
          {icon}
        </div>
        <div className="min-w-0">
          <p className="text-[15px] font-semibold text-gray-800 dark:text-[#8ab4cc]">
            {title}
          </p>
          <p className="text-[12px] text-gray-500 dark:text-[#6f90a8]">
            {subtitle}
          </p>
        </div>
      </div>
      <div className="relative flex shrink-0 flex-wrap items-center justify-end gap-2">
        {children}
        <IconArrowRight
          size={18}
          className={`shrink-0 transition-transform duration-200 group-hover:translate-x-1 ${a.arrow}`}
        />
      </div>
    </Link>
  );
}
