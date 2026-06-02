'use client';

import { useState } from 'react';
import { IconChevronLeft, IconChevronRight, IconCloudUpload } from '@tabler/icons-react';
import type { JornadaCampo } from '@/modules/personal/types';
import type { EventoCalendario } from '@/components/personal/CalendarioDisponibilidad';
import {
  ESTILOS_AUSENCIA,
  obtenerEventoCalendarioDia,
  tituloEventoCalendario,
} from '@/components/personal/CalendarioDisponibilidad';

interface CalendarioJornadasProps {
  jornadas: JornadaCampo[];
  periodoDescanso: { fechaInicio: string; fechaFin: string } | null;
  /** Vacaciones, permisos, enfermedad y emergencia (mismo origen que el drawer). */
  eventosAusencia?: EventoCalendario[];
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

export default function CalendarioJornadas({
  jornadas,
  periodoDescanso,
  eventosAusencia = [],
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
    <div className="rounded-xl border border-black/[0.06] dark:border-white/[0.06] bg-white dark:bg-[#0d1f2d] overflow-hidden">
      <div className="px-5 py-3.5 border-b border-black/[0.04] dark:border-white/[0.04] flex items-center justify-between">
        <button
          type="button"
          onClick={() => navMes(-1)}
          className="p-1 rounded hover:bg-gray-100 dark:hover:bg-white/[0.05] transition-colors"
        >
          <IconChevronLeft size={15} className="text-gray-500 dark:text-[#5a8ca8]" />
        </button>
        <span className="text-[13px] font-semibold text-gray-700 dark:text-[#8ab4cc]">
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
          <div key={d} className="py-2 text-center text-[10px] font-semibold text-gray-400 dark:text-[#3d5a72] uppercase tracking-wide">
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
          const evAusencia = obtenerEventoCalendarioDia(isoFecha, eventosAusencia);
          const esJornada = !evAusencia && jornadasMap.has(isoFecha);
          const esDescanso = !evAusencia && !esJornada && enDescanso(isoFecha);
          const esHoy = isoFecha === hoyKey;

          let ausenciaCls = '';
          let ausenciaTitle: string | undefined;
          if (evAusencia) {
            const s = ESTILOS_AUSENCIA[evAusencia.categoria];
            ausenciaCls =
              evAusencia.categoria === 'asignacion' || evAusencia.aprobada
                ? s.aprobada
                : s.pendiente;
            ausenciaTitle = tituloEventoCalendario(evAusencia);
          }

          return (
            <div
              key={idx}
              className="aspect-square flex items-center justify-center relative p-0.5"
              onMouseEnter={() => setHoveredDia(esJornada ? isoFecha : null)}
              onMouseLeave={() => setHoveredDia(null)}
              title={ausenciaTitle}
            >
              {evAusencia ? (
                <div
                  className={`w-full h-full rounded-md flex flex-col items-center justify-center text-[11px] font-medium relative ${ausenciaCls} ${esHoy ? 'ring-1 ring-[#185FA5]' : ''}`}
                >
                  <span>{dia}</span>
                  {evAusencia.fuente === 'sync_rrhh' && (
                    <IconCloudUpload size={8} className="absolute bottom-0.5 right-0.5" aria-label="Sync RRHH" />
                  )}
                </div>
              ) : (
                <div className={`
                  w-7 h-7 rounded-full flex items-center justify-center text-[11px] font-medium transition-colors cursor-default
                  ${esJornada
                    ? 'bg-yellow-400 text-yellow-900 font-bold'
                    : esDescanso
                      ? 'bg-blue-400 text-blue-900 font-semibold'
                      : esHoy
                        ? 'ring-1 ring-[#185FA5] text-[#185FA5] dark:text-[#60a5fa]'
                        : 'text-gray-600 dark:text-[#5a8ca8]'
                  }
                `}>
                  {dia}
                </div>
              )}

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
        <div className="flex items-center gap-1.5">
          <div className="w-3 h-3 rounded-full bg-yellow-400" />
          <span className="text-[10px] text-gray-500 dark:text-[#5a8ca8]">Jornada de campo</span>
        </div>
        <div className="flex items-center gap-1.5">
          <div className="w-3 h-3 rounded-full bg-blue-400" />
          <span className="text-[10px] text-gray-500 dark:text-[#5a8ca8]">Período de descanso</span>
        </div>
        <div className="flex items-center gap-1.5">
          <div className="w-3 h-3 rounded-sm bg-green-600" />
          <span className="text-[10px] text-gray-500 dark:text-[#5a8ca8]">Enfermedad</span>
        </div>
        <div className="flex items-center gap-1.5">
          <div className="w-3 h-3 rounded-sm bg-red-500" />
          <span className="text-[10px] text-gray-500 dark:text-[#5a8ca8]">Emergencia</span>
        </div>
        <div className="flex items-center gap-1.5">
          <div className="w-3 h-3 rounded-sm bg-emerald-500" />
          <span className="text-[10px] text-gray-500 dark:text-[#5a8ca8]">Vacaciones</span>
        </div>
        <div className="flex items-center gap-1.5">
          <div className="w-3 h-3 rounded-sm bg-blue-500" />
          <span className="text-[10px] text-gray-500 dark:text-[#5a8ca8]">Permiso</span>
        </div>
        <div className="flex items-center gap-1.5">
          <div className="w-3 h-3 rounded-sm bg-violet-500" />
          <span className="text-[10px] text-gray-500 dark:text-[#5a8ca8]">Asignación a proyecto</span>
        </div>
        <div className="flex items-center gap-1.5">
          <div className="w-3 h-3 rounded-sm border border-dashed border-gray-400" />
          <span className="text-[10px] text-gray-500 dark:text-[#5a8ca8]">Pendiente aprobación</span>
        </div>
      </div>
    </div>
  );
}
