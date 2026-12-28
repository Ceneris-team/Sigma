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
  /** La tarjeta solo sale si el espacio tiene el módulo encendido y el rol lo ve. */
  modulo: ModuloEspacioId;
}

const ACCESOS: AccesoRapido[] = [
  {
    href: '/campo',
    icon: <IconClipboardList size={22} />,
    title: 'Fichas de campo',
    subtitle: 'Registrar y dar seguimiento por agente',
    modulo: 'campo',
  },
  {
    href: '/equipos',
    icon: <IconTools size={22} />,
    title: 'Equipos',
    subtitle: 'Inventario de equipos importados',
    modulo: 'equipos',
  },
];

function Metrica({ cantidad, children }: { cantidad: number; children: React.ReactNode }) {
  return (
    <span className="flex items-baseline gap-2 text-sm font-medium">
      <strong className="text-4xl tracking-tight tabular-nums">{cantidad}</strong>
      {children}
    </span>
  );
}

function ConteoEquipos() {
  const { resumen } = useResumenCalibracion();
  if (!resumen) return null;
  return <Metrica cantidad={resumen.total}> {resumen.total === 1 ? 'equipo' : 'equipos'}</Metrica>;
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
        {porRevisar > 0 && <Metrica cantidad={porRevisar}> por revisar</Metrica>}
        {observadas > 0 && <Metrica cantidad={observadas}> {observadas === 1 ? 'observada' : 'observadas'}</Metrica>}
      </>
    ),
    equipos: <ConteoEquipos />,
  };

  return (
    <div className="flex flex-col gap-8">

      {/* Accesos rápidos */}
      {accesos.length > 0 && (
        <section>
          <h2 className="mb-3 px-0.5 text-xs font-bold tracking-[0.14em] text-gray-900 dark:text-slate-300">
            Accesos rápidos
          </h2>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {accesos.map((a, index) => (
              <Link
                key={a.href}
                href={enEspacio(a.href)}
                style={{ animationDelay: `${80 + index * 70}ms` }}
                className={`group flex flex-col justify-between gap-7 rounded-2xl border border-black/10 bg-white p-6 outline-offset-4 focus-visible:outline-2 focus-visible:outline-amber-500 dark:border-white/10 dark:bg-white/[0.04] motion-safe:animate-fade-in-up motion-safe:transition-all motion-safe:duration-200 motion-safe:hover:-translate-y-1 hover:border-current hover:shadow-[0_4px_24px_color-mix(in_srgb,currentColor_10%,transparent)] ${
                  a.modulo === 'campo' ? 'text-amber-800 dark:text-[#ffca60]' : 'text-emerald-800 dark:text-emerald-300'
                }`}
              >
                <div className="flex items-start gap-3">
                  <span className="rounded-xl bg-current/10 p-3">{a.icon}</span>
                  <div className="flex-1">
                    <h3 className="text-xl font-semibold tracking-tight text-slate-950 dark:text-white">{a.title}</h3>
                    <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{a.subtitle}</p>
                  </div>
                  <IconArrowRight className="shrink-0 motion-safe:transition-transform motion-safe:group-hover:translate-x-1" />
                </div>
                <div className="flex flex-wrap gap-x-6 gap-y-2">{etiquetas[a.modulo]}</div>
              </Link>
            ))}
          </div>
        </section>
      )}

      {conInformes && <PanoramaAvance resumen={resumen} conCampo={tiene('campo')} />}
      {tiene('analisis_datos') && <PanoramaGases />}

    </div>
  );
}
