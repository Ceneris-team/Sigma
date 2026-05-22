'use client';

import { IconCalendarStats, IconLoader2, IconTarget } from '@tabler/icons-react';
import type { ImpactoProyecto } from '../ausencias.types';

function fmtFecha(iso: string | null) {
  if (!iso) return '—';
  try {
    return new Date(iso + 'T12:00:00').toLocaleDateString('es-PE', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return iso;
  }
}

export function PanelImpactoEntrega({
  proyectos,
  loading,
  personalNombre,
  listo,
  intentado = false,
}: {
  proyectos: ImpactoProyecto[];
  loading: boolean;
  personalNombre?: string;
  listo: boolean;
  intentado?: boolean;
}) {
  const principal = proyectos[0];
  const totalPuntos = proyectos.reduce((a, p) => a + p.puntosPendientes, 0);
  const maxHoras = proyectos.reduce((m, p) => Math.max(m, p.horasRetrasoEstimadas), 0);

  return (
    <div className="rounded-2xl border border-amber-200/80 bg-gradient-to-br from-amber-50/95 to-amber-100/40 p-4 dark:border-amber-900/40 dark:from-amber-950/40 dark:to-amber-950/20">
      <h3 className="flex items-center gap-2 text-[13px] font-semibold text-slate-800 dark:text-amber-200">
        <IconCalendarStats size={17} />
        Impacto en entrega
      </h3>

      {loading && (
        <div className="mt-4 flex items-center gap-2 text-[12px] text-slate-500">
          <IconLoader2 size={16} className="animate-spin" />
          Calculando impacto…
        </div>
      )}

      {!loading && !listo && (
        <p className="mt-3 text-[12px] leading-relaxed text-slate-500 dark:text-amber-100/70">
          Seleccione al monitorista afectado y el rango de fechas para proyectar el impacto en el
          cronograma.
        </p>
      )}

      {!loading && listo && intentado && proyectos.length === 0 && (
        <div className="mt-3 rounded-xl bg-white/70 px-3 py-3 text-[12px] text-slate-600 dark:bg-black/20 dark:text-amber-100/90">
          <strong>{personalNombre}</strong> no tiene proyectos <em>activos</em> asignados en esas
          fechas. No hay puntos de monitoreo comprometidos en este momento.
        </div>
      )}

      {!loading && listo && principal && (
        <>
          <div className="mt-3 rounded-xl border border-amber-300/50 bg-white/80 px-3 py-3 dark:border-amber-800/40 dark:bg-black/25">
            <p className="text-[15px] font-bold text-red-700 dark:text-red-400">
              Recálculo automático: +{maxHoras || principal.horasRetrasoEstimadas} horas de retraso
            </p>
            <p className="mt-1.5 text-[11px] text-slate-600 dark:text-amber-100/85">
              La capacidad del mix operativo se redujo al quitar a{' '}
              <strong>{personalNombre ?? 'el monitorista'}</strong>. Cierre proyectado:{' '}
              <strong>{fmtFecha(principal.fechaFinProyectada)}</strong>
              {proyectos.length > 1 && ` (+${proyectos.length - 1} proyecto(s) más)`}.
            </p>
            {totalPuntos > 0 && (
              <p className="mt-2 flex items-center gap-1 text-[11px] font-medium text-amber-800 dark:text-amber-300">
                <IconTarget size={14} />
                {totalPuntos} puntos de monitoreo pendientes en total
              </p>
            )}
          </div>

          <ul className="mt-3 max-h-[220px] space-y-2 overflow-y-auto">
            {proyectos.map((p) => (
              <li
                key={p.proyectoId}
                className="rounded-lg border border-amber-200/60 bg-white/90 px-3 py-2.5 dark:border-amber-900/30 dark:bg-black/20"
              >
                <p className="text-[12px] font-semibold text-slate-800 dark:text-amber-100">
                  {p.proyectoNombre}
                </p>
                <p className="mt-1 text-[11px] text-slate-600 dark:text-amber-100/80">
                  {p.mensajeAlerta}
                </p>
                <div className="mt-2 flex flex-wrap gap-2 text-[10px] text-slate-500 dark:text-amber-200/70">
                  <span className="rounded-md bg-amber-100/80 px-1.5 py-0.5 dark:bg-amber-900/40">
                    {p.puntosPendientes} pts pendientes
                  </span>
                  <span className="rounded-md bg-amber-100/80 px-1.5 py-0.5 dark:bg-amber-900/40">
                    Mix restante: {p.monitoristasRestantes}
                  </span>
                  <span className="rounded-md bg-amber-100/80 px-1.5 py-0.5 dark:bg-amber-900/40">
                    +{p.diasRetrasoEstimados} día(s)
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
