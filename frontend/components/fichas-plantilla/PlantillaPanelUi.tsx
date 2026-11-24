'use client';

/**
 * Piezas de presentación que repetían las 6 bandejas de cadenas de Cerro Verde
 * carácter por carácter (el mismo hero de 14×14 con el glow amarillo, el mismo
 * esqueleto de carga, el mismo recuadro punteado de "no hay nada", la misma
 * caja de error roja). Están aquí para que un cambio de estilo se haga una vez.
 */

import { useEspacioActivo } from '@/modules/espacios/useEspacioActivo';
import { acento } from '@/modules/theme/acento';
import { useTheme } from '@/modules/theme/ThemeContext';

export const PLANTILLA_ACCENT ='rgb(255, 225, 108)';

/** Cabecera de un panel: ícono con glow + título + bajada. */
export function PlantillaPanelHero({
  icon,
  titulo,
  descripcion,
  acciones,
}: {
  icon: React.ReactNode;
  titulo: string;
  descripcion: React.ReactNode;
  /** Botones alineados a la derecha (refrescar, sincronizar…). */
  acciones?: React.ReactNode;
}) {
  // El ícono lleva el color del proyecto (blanco en Minsur) y se oscurece solo en modo día.
  const espacio = useEspacioActivo();
  const { theme } = useTheme();
  const color = acento(espacio.colorRgb, theme === 'light');
  return (
    <div className="flex items-start justify-between gap-4 flex-wrap">
      <div className="flex items-start gap-4">
        <div
          className="w-14 h-14 rounded-2xl flex items-center justify-center shrink-0"
          style={{
            border: `1px solid ${color.alfa(0.45)}`,
            color: color.solido,
            boxShadow: `0 0 24px ${color.alfa(0.25)}`,
            background: color.alfa(0.06),
          }}
        >
          {icon}
        </div>
        <div>
          <h1 className="text-2xl md:text-3xl font-semibold text-[var(--lg-on-surface)] leading-tight">
            {titulo}
          </h1>
          <p className="text-sm text-[var(--lg-on-surface-variant)] mt-1">{descripcion}</p>
        </div>
      </div>
      {acciones && <div className="flex items-center gap-2">{acciones}</div>}
    </div>
  );
}

export function PlantillaError({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-red-400/40 bg-red-400/10 px-4 py-3 text-sm text-red-300">
      {children}
    </div>
  );
}

export function PlantillaVacio({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-dashed border-[var(--lg-overlay-border-strong)] bg-[var(--lg-overlay-soft)] px-4 py-3 text-sm text-[var(--lg-on-surface-variant)]">
      {children}
    </div>
  );
}

export function PlantillaEsqueleto({ filas = 2, alto = 'h-14' }: { filas?: number; alto?: string }) {
  return (
    <div className="flex flex-col gap-2">
      {Array.from({ length: filas }, (_, i) => (
        <div key={i} className={`${alto} rounded-xl animate-pulse`} style={{ background: 'var(--lg-skeleton)' }} />
      ))}
    </div>
  );
}

/** Tarjeta con el rótulo en versalitas que envuelve cada listado. */
export function PlantillaSeccion({
  titulo,
  children,
  icon,
  extra,
}: {
  titulo: string;
  children: React.ReactNode;
  /** Ícono a la izquierda del rótulo. */
  icon?: React.ReactNode;
  /** Contenido a la derecha del rótulo (contadores). */
  extra?: React.ReactNode;
}) {
  return (
    <section className="glass-card rounded-2xl p-6">
      <div className="flex items-center gap-2 mb-4">
        {icon}
        <span className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--lg-on-surface-variant)]">
          {titulo}
        </span>
        {extra}
      </div>
      {children}
    </section>
  );
}
