'use client';

import { useState, type ReactNode } from 'react';
import { IconChevronLeft, IconChevronRight, IconCloudUpload } from '@tabler/icons-react';
import type { JornadaCampo } from '@/modules/personal/types';
import type { EventoCalendario } from '@/components/personal/CalendarioDisponibilidad';
import {
  ESTILOS_AUSENCIA,
  obtenerEventoCalendarioDia,
  tituloEventoCalendario,
} from '@/components/personal/CalendarioDisponibilidad';

export interface BloqueCronogramaCalendario {
  tipo: 'traslado' | 'induccion';
  fechaInicio: string;
  fechaFin: string;
  proyectoNombre?: string;
  proyectoCodigo?: string | null;
}

interface CalendarioJornadasProps {
  jornadas: JornadaCampo[];
  periodoDescanso: { fechaInicio: string; fechaFin: string } | null;
  /** Vacaciones, permisos, enfermedad, emergencia y asignación a proyecto. */
  eventosAusencia?: EventoCalendario[];
  /** Bloques de traslado e inducción de proyectos asignados. */
  bloquesCronograma?: BloqueCronogramaCalendario[];
}

const DIAS = ['Lu', 'Ma', 'Mi', 'Ju', 'Vi', 'Sá', 'Do'];
const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
               'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

function fechaKeyLocal(anio: number, mes: number, dia: number): string {
  return `${anio}-${String(mes + 1).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
}

function primerDiaSemana(date: Date): number {
  return (date.getDay() + 6) % 7;
}

function enRango(fecha: string, inicio: string, fin: string): boolean {
  const ini = inicio.split('T')[0];
  const end = fin.split('T')[0];
  return fecha >= ini && fecha <= end;
}

function obtenerBloqueCronogramaDia(
  fecha: string,
  bloques: BloqueCronogramaCalendario[],
): BloqueCronogramaCalendario | null {
  for (const b of bloques) {
    if (enRango(fecha, b.fechaInicio, b.fechaFin)) return b;
  }
  return null;
}

function obtenerEventoAusenciaCritica(
  fecha: string,
  eventos: EventoCalendario[],
): EventoCalendario | null {
  const ev = obtenerEventoCalendarioDia(fecha, eventos);
  if (!ev || ev.categoria === 'asignacion') return null;
  return ev;
}

function obtenerAsignacionDia(
  fecha: string,
  eventos: EventoCalendario[],
): EventoCalendario | null {
  const candidatos = eventos.filter(
    (ev) => ev.categoria === 'asignacion' && enRango(fecha, ev.fechaInicio, ev.fechaFin),
  );
  return candidatos[0] ?? null;
}

function tituloBloqueCronograma(b: BloqueCronogramaCalendario): string {
  const tipo = b.tipo === 'traslado' ? 'Traslado' : 'Inducción';
  const proy = b.proyectoCodigo
    ? `${b.proyectoNombre} — ${b.proyectoCodigo}`
    : b.proyectoNombre ?? 'Proyecto';
  return `${tipo}: ${proy}`;
}

export default function CalendarioJornadas({
  jornadas,
  periodoDescanso,
  eventosAusencia = [],
  bloquesCronograma = [],
}: CalendarioJornadasProps) {
  const hoy = new Date();
  const [mes, setMes] = useState(hoy.getMonth());
  const [anio, setAnio] = useState(hoy.getFullYear());
  const [hoveredDia, setHoveredDia] = useState<string | null>(null);

  const jornadasMap = new Map<string, JornadaCampo>();
  for (const j of jornadas) {
    jornadasMap.set(j.fecha.split('T')[0], j);
  }

  const inicioDescanso = periodoDescanso?.fechaInicio?.split('T')[0] ?? null;
  const finDescanso = periodoDescanso?.fechaFin?.split('T')[0] ?? null;

  function enDescanso(isoFecha: string): boolean {
    if (!inicioDescanso || !finDescanso) return false;
    return isoFecha >= inicioDescanso && isoFecha <= finDescanso;
  }

  const primerDia = new Date(anio, mes, 1);
  const ultimoDia = new Date(anio, mes + 1, 0);
  const offsetInicio = primerDiaSemana(primerDia);
  const totalDias = ultimoDia.getDate();

  const celdas: (number | null)[] = [
    ...Array(offsetInicio).fill(null),
    ...Array.from({ length: totalDias }, (_, i) => i + 1),
  ];

  while (celdas.length % 7 !== 0) celdas.push(null);

  const navMes = (delta: number) => {
    const d = new Date(anio, mes + delta, 1);
    setMes(d.getMonth());
    setAnio(d.getFullYear());
  };

  const hoveredJornada = hoveredDia ? jornadasMap.get(hoveredDia) : null;
  const hoyKey = fechaKeyLocal(hoy.getFullYear(), hoy.getMonth(), hoy.getDate());

  return (
    <div className="rounded-xl border border-black/[0.06] dark:border-white/[0.06] bg-white dark:bg-project-panel overflow-hidden">
      <div className="px-5 py-3.5 border-b border-black/[0.04] dark:border-white/[0.04] flex items-center justify-between">
        <button
          type="button"
          onClick={() => navMes(-1)}
          className="p-1 rounded hover:bg-gray-100 dark:hover:bg-white/[0.05] transition-colors"
        >
          <IconChevronLeft size={15} className="text-gray-500 dark:text-[#5a8ca8]" />
        </button>
        <span className="text-[13px] font-semibold text-gray-700 dark:text-project-label">
          {MESES[mes]} {anio}
        </span>
        <button
          type="button"
          onClick={() => navMes(1)}
          className="p-1 rounded hover:bg-gray-100 dark:hover:bg-white/[0.05] transition-colors"
        >
          <IconChevronRight size={15} className="text-gray-500 dark:text-[#5a8ca8]" />
        </button>
      </div>

      <div className="grid grid-cols-7 border-b border-black/[0.04] dark:border-white/[0.04]">
        {DIAS.map((d) => (
          <div key={d} className="py-2 text-center text-[10px] font-semibold text-gray-400 dark:text-project-muted uppercase tracking-wide">
            {d}
          </div>
        ))}
      </div>

      <div className="grid grid-cols-7">
        {celdas.map((dia, idx) => {
          if (dia === null) {
            return <div key={idx} className="aspect-square" />;
          }

          const isoFecha = fechaKeyLocal(anio, mes, dia);
          const evCritica = obtenerEventoAusenciaCritica(isoFecha, eventosAusencia);
          const evAsignacion = obtenerAsignacionDia(isoFecha, eventosAusencia);
          const bloque = obtenerBloqueCronogramaDia(isoFecha, bloquesCronograma);
          const esJornada = !evCritica && jornadasMap.has(isoFecha);
          const esDescanso = !evCritica && !esJornada && !bloque && enDescanso(isoFecha);
          const esHoy = isoFecha === hoyKey;

          let title: string | undefined;
          if (evCritica) {
            title = tituloEventoCalendario(evCritica);
          } else if (bloque) {
            title = tituloBloqueCronograma(bloque);
          } else if (evAsignacion?.label) {
            title = `Asignado: ${evAsignacion.label}`;
          }

          if (evCritica) {
            const s = ESTILOS_AUSENCIA[evCritica.categoria];
            const ausenciaCls =
              evCritica.categoria === 'asignacion' || evCritica.aprobada
                ? s.aprobada
                : s.pendiente;

            return (
              <div
                key={idx}
                className="aspect-square flex items-center justify-center relative p-0.5"
                title={title}
              >
                <div
                  className={`w-full h-full rounded-md flex flex-col items-center justify-center text-[11px] font-medium relative ${ausenciaCls} ${esHoy ? 'ring-1 ring-project' : ''}`}
                >
                  <span>{dia}</span>
                  {evCritica.fuente === 'sync_rrhh' && (
                    <IconCloudUpload size={8} className="absolute bottom-0.5 right-0.5" aria-label="Sync RRHH" />
                  )}
                </div>
              </div>
            );
          }

          return (
            <div
              key={idx}
              className="aspect-square flex items-center justify-center relative p-0.5"
              onMouseEnter={() => setHoveredDia(esJornada ? isoFecha : null)}
              onMouseLeave={() => setHoveredDia(null)}
              title={title}
            >
              <div
                className={`relative w-full h-full rounded-md flex items-center justify-center overflow-hidden ${esHoy ? 'ring-1 ring-project' : ''}`}
              >
                {evAsignacion && (
                  <span
                    className="absolute inset-0 bg-violet-100/70 dark:bg-violet-950/35"
                    aria-hidden
                  />
                )}

                {esDescanso && (
                  <span
                    className="absolute inset-0 bg-sky-100/80 dark:bg-sky-950/30"
                    aria-hidden
                  />
                )}

                {bloque?.tipo === 'traslado' && (
                  <>
                    <span
                      className="absolute inset-0 bg-orange-100 dark:bg-orange-950/40 border-2 border-orange-300 dark:border-orange-700"
                      aria-hidden
                    />
                    <span
                      className="absolute inset-[18%] rounded-md bg-orange-500 dark:bg-orange-500/90 shadow-inner"
                      aria-hidden
                    />
                  </>
                )}

                {bloque?.tipo === 'induccion' && (
                  <>
                    <span
                      className="absolute inset-0 bg-violet-100 dark:bg-violet-950/40 border-2 border-violet-300 dark:border-violet-700"
                      aria-hidden
                    />
                    <span
                      className="absolute inset-[18%] rounded-md bg-violet-500 dark:bg-violet-500/90 shadow-inner"
                      aria-hidden
                    />
                  </>
                )}

                {esJornada ? (
                  <span className="relative z-10 w-7 h-7 rounded-full bg-yellow-400 text-yellow-900 font-bold flex items-center justify-center text-[11px] shadow-sm">
                    {dia}
                  </span>
                ) : (
                  <span
                    className={`relative z-10 text-[11px] font-semibold ${
                      bloque
                        ? 'text-white drop-shadow-sm'
                        : evAsignacion
                          ? 'text-violet-800 dark:text-violet-200'
                          : esDescanso
                            ? 'text-sky-800 dark:text-sky-300'
                            : 'text-gray-600 dark:text-[#5a8ca8]'
                    }`}
                  >
                    {dia}
                  </span>
                )}

                {bloque && !esJornada && (
                  <span className="absolute top-[2px] right-[3px] z-10 text-[7px] font-bold text-white/90 leading-none">
                    {bloque.tipo === 'traslado' ? 'T' : 'I'}
                  </span>
                )}
              </div>

              {esJornada && hoveredDia === isoFecha && hoveredJornada && (
                <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-1.5 z-20 w-48 bg-gray-900 dark:bg-[#0a1929] text-white text-[10px] rounded-lg p-2.5 shadow-lg pointer-events-none">
                  <p className="font-semibold mb-1">{hoveredJornada.proyectoNombre ?? 'Proyecto'}</p>
                  <p className="text-gray-300">{hoveredJornada.horasJornada}h jornada</p>
                  <p className="text-gray-300">{hoveredJornada.generaDescanso ? 'Genera descanso' : 'Sin descanso'}</p>
                  {hoveredJornada.notas && <p className="text-gray-400 mt-1 truncate">{hoveredJornada.notas}</p>}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="px-5 py-3 border-t border-black/[0.04] dark:border-white/[0.04] flex flex-wrap items-center gap-x-4 gap-y-2">
        <LeyendaSwatch
          swatch={
            <span className="relative w-3.5 h-3.5 rounded overflow-hidden border-2 border-orange-300 bg-orange-100">
              <span className="absolute inset-[18%] rounded-sm bg-orange-500" />
            </span>
          }
          label="Traslado"
        />
        <LeyendaSwatch
          swatch={
            <span className="relative w-3.5 h-3.5 rounded overflow-hidden border-2 border-violet-300 bg-violet-100">
              <span className="absolute inset-[18%] rounded-sm bg-violet-500" />
            </span>
          }
          label="Inducción"
        />
        <LeyendaSwatch swatch={<span className="w-3 h-3 rounded-full bg-yellow-400" />} label="Jornada de campo" />
        <LeyendaSwatch swatch={<span className="w-3 h-3 rounded-full bg-sky-300" />} label="Período de descanso" />
        <LeyendaSwatch swatch={<span className="w-3 h-3 rounded-sm bg-green-600" />} label="Enfermedad" />
        <LeyendaSwatch swatch={<span className="w-3 h-3 rounded-sm bg-red-500" />} label="Emergencia" />
        <LeyendaSwatch swatch={<span className="w-3 h-3 rounded-sm bg-emerald-500" />} label="Vacaciones" />
        <LeyendaSwatch swatch={<span className="w-3 h-3 rounded-sm bg-blue-500" />} label="Permiso" />
        <LeyendaSwatch swatch={<span className="w-3 h-3 rounded-sm bg-violet-300" />} label="Asignación a proyecto" />
        <LeyendaSwatch
          swatch={<span className="w-3 h-3 rounded-sm border border-dashed border-gray-400" />}
          label="Pendiente aprobación"
        />
      </div>
    </div>
  );
}

function LeyendaSwatch({ swatch, label }: { swatch: ReactNode; label: string }) {
  return (
    <div className="flex items-center gap-1.5">
      {swatch}
      <span className="text-[10px] text-gray-500 dark:text-[#5a8ca8]">{label}</span>
    </div>
  );
}
