'use client';

import Link from 'next/link';
import { IconClipboardList, IconLink, IconArrowRight } from '@tabler/icons-react';
import { useAuth } from '@/modules/auth/hooks/useAuth';
import { useEspacioActivo } from '@/modules/espacios/useEspacioActivo';
import { PorCompletarWidget } from '@/components/cerro-verde/PorCompletarWidget';
import { acento } from '@/modules/theme/acento';
import { useTheme } from '@/modules/theme/ThemeContext';
import type { ModuloEspacioId } from '@/modules/espacios/types';
import { enEspacio } from '@/modules/espacios/useRutaEspacio';
import { PanoramaGases } from './PanoramaGases';
import { InventarioCalibracion } from './PanoramaProyecto';

interface ModuloCard {
  href: string;
  titulo: string;
  descripcion: string;
  icon: React.ReactNode;
  /** Módulo del catálogo: la tarjeta solo sale si el espacio lo tiene encendido y el rol lo ve. */
  modulo: ModuloEspacioId;
}

const MODULOS: ModuloCard[] = [
  {
    href: '/cadenas',
    titulo: 'Fichas de campo',
    descripcion: 'Registrar una ficha de campo por agente de higiene',
    icon: <IconClipboardList size={24} />,
    modulo: 'cadenas',
  },
  {
    href: '/cadena-multiple',
    titulo: 'Cadena múltiple',
    descripcion: 'Generar una cadena de custodia para varias muestras',
    icon: <IconLink size={24} />,
    modulo: 'cadena_multiple',
  },
];

export default function InicioExcelPage() {
  const { usuario } = useAuth();
  const esMonitorista = usuario?.rol?.nombre === 'monitorista';
  const espacio = useEspacioActivo();

  const { theme } = useTheme();
  const color = acento(espacio.colorRgb, theme === 'light');
  const ACENTO = color.solido;
  // Mismo criterio que el menú: módulos encendidos en el espacio y visibles para el rol.
  const tiene = (modulo: ModuloEspacioId) => espacio.modulos.some((v) => v.clave === modulo);
  const modulos = MODULOS.filter((m) => tiene(m.modulo));

  return (
    <div className="flex flex-col gap-8">
      {esMonitorista && <PorCompletarWidget />}
      {/* Hero */}
      <section
        className="relative overflow-hidden rounded-3xl border px-7 py-5 md:px-9"
        style={{
          borderColor: color.alfa(0.18),
          background:
            `radial-gradient(circle at top left, ${color.alfa(0.08)} 0%, transparent 55%), var(--lg-surface-container)`,
        }}
      >
        <div className="pointer-events-none absolute -top-16 -right-10 h-56 w-56 rounded-full blur-3xl" style={{ background: color.alfa(0.1) }} />
        <span
          className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[10.5px] font-semibold uppercase tracking-[0.14em]"
          style={{ color: ACENTO, background: color.alfa(0.1) }}
        >
          Sitio operativo
        </span>
        <h2 className="mt-2 text-[24px] md:text-[26px] font-bold leading-none tracking-tight text-[var(--lg-on-surface)]">
          Resumen operativo
        </h2>
        <p className="mt-1.5 text-[13px] text-[var(--lg-on-surface-variant)]">
          {modulos.length > 0
            ? 'Accesos rápidos del monitoreo de higiene.'
            : 'Detectores, alarmas y calibración de los gases medidos en el proyecto.'}
        </p>
      </section>

      {/* Módulos */}
      {modulos.length > 0 && (
      <section>
        <h3 className="mb-3 px-0.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--lg-on-surface-variant)]">
          Módulos
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {modulos.map((m) => (
            <Link
              key={m.href}
              href={enEspacio(m.href)}
              className="group relative overflow-hidden flex items-center justify-between gap-3 rounded-2xl border border-[var(--lg-overlay-border)] bg-[var(--lg-surface-container)] p-6 transition-all duration-200 hover:-translate-y-0.5 hover:bg-[var(--lg-overlay-medium)]"
              style={{ boxShadow: '0 4px 14px rgba(0,0,0,0.10)' }}
            >
              <div
                className="pointer-events-none absolute -top-10 -right-8 h-32 w-32 rounded-full blur-2xl opacity-0 transition-opacity group-hover:opacity-100"
                style={{ background: color.alfa(0.1) }}
              />
              <div className="relative flex items-center gap-4">
                <div
                  className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl"
                  style={{
                    color: ACENTO,
                    background: color.alfa(0.1),
                    border: `1px solid ${color.alfa(0.3)}`,
                  }}
                >
                  {m.icon}
                </div>
                <div>
                  <p className="text-[16px] font-semibold text-[var(--lg-on-surface)]">{m.titulo}</p>
                  <p className="mt-0.5 text-[13px] text-[var(--lg-on-surface-variant)]">{m.descripcion}</p>
                </div>
              </div>
              <IconArrowRight
                size={18}
                className="relative shrink-0 text-[var(--lg-on-surface-variant)] transition-transform duration-200 group-hover:translate-x-1"
                style={{ color: ACENTO }}
              />
            </Link>
          ))}
        </div>
      </section>
      )}

      {/* Cada resumen depende de su módulo: los endpoints responderían 403 sin él.
          El avance por evaluaciones programadas es solo de la familia PDF. */}
      {tiene('analisis_datos') && <PanoramaGases />}
      {tiene('equipos') && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <InventarioCalibracion />
        </div>
      )}
    </div>
  );
}
