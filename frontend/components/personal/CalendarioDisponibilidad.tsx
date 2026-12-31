'use client';

// HU-10 — Calendario con colores por tipo y asignaciones a proyecto
import { useState, useMemo } from 'react';
import { IconChevronLeft, IconChevronRight, IconCloudUpload } from '@tabler/icons-react';

export type CategoriaAusenciaCalendario =
  | 'permiso'
  | 'vacaciones'
  | 'enfermedad'
  | 'emergencia'
  | 'asignacion';

export interface EventoCalendario {
  fechaInicio: string;
  fechaFin: string;
  categoria: CategoriaAusenciaCalendario;
  aprobada: boolean;
  fuente?: 'manual' | 'sync_rrhh'; // HU-10
  label?: string;
}

interface CalendarioDisponibilidadProps {
  eventos: EventoCalendario[];
}

function getDiasDelMes(anio: number, mes: number) {
  const primerDia = new Date(anio, mes, 1);
  const ultimoDia = new Date(anio, mes + 1, 0);
  const diasEnMes = ultimoDia.getDate();
  const diaSemanaInicio = primerDia.getDay();

  const dias: (number | null)[] = [];
  for (let i = 0; i < diaSemanaInicio; i++) dias.push(null);
  for (let i = 1; i <= diasEnMes; i++) dias.push(i);
  return dias;
}

function formatearFechaKey(anio: number, mes: number, dia: number) {
  const m = String(mes + 1).padStart(2, '0');
  const d = String(dia).padStart(2, '0');
  return `${anio}-${m}-${d}`;
}

/** Mayor número = mayor prioridad visual en el día. Enfermedad gana sobre emergencia en solapes. */
export const PRIORIDAD_AUSENCIA: Record<CategoriaAusenciaCalendario, number> = {
  enfermedad: 5,
  emergencia: 4,
  permiso: 3,
  vacaciones: 2,
  asignacion: 1,
};

export const ESTILOS_AUSENCIA: Record<
  CategoriaAusenciaCalendario,
  { aprobada: string; pendiente: string; leyenda: string }
> = {
  permiso: {
    aprobada: 'bg-blue-500 text-white',
    pendiente:
      'bg-blue-50 text-blue-700 border border-dashed border-blue-300 dark:bg-blue-950/30 dark:text-blue-300',
    leyenda: 'bg-blue-500',
  },
  vacaciones: {
    aprobada: 'bg-emerald-500 text-white',
    pendiente:
      'bg-emerald-50 text-emerald-700 border border-dashed border-emerald-300 dark:bg-emerald-950/30 dark:text-emerald-300',
    leyenda: 'bg-emerald-500',
  },
  enfermedad: {
    aprobada: 'bg-green-600 text-white',
    pendiente:
      'bg-green-50 text-green-800 border border-dashed border-green-400 dark:bg-green-950/30 dark:text-green-300',
    leyenda: 'bg-green-600',
  },
  emergencia: {
    aprobada: 'bg-red-500 text-white',
    pendiente:
      'bg-red-50 text-red-700 border border-dashed border-red-300 dark:bg-red-950/30 dark:text-red-300',
    leyenda: 'bg-red-500',
  },
  asignacion: {
    aprobada: 'bg-violet-500 text-white',
    pendiente: 'bg-violet-500 text-white',
    leyenda: 'bg-violet-500',
  },
};

export const LABEL_AUSENCIA: Record<CategoriaAusenciaCalendario, string> = {
  permiso: 'Permiso personal',
  vacaciones: 'Vacaciones',
  enfermedad: 'Enfermedad',
  emergencia: 'Emergencia',
  asignacion: 'Asignación a proyecto',
};

export function tituloEventoCalendario(ev: EventoCalendario): string {
  if (ev.categoria === 'asignacion') {
    return ev.label ? `Asignado: ${ev.label}` : LABEL_AUSENCIA.asignacion;
  }
  const sync = ev.fuente === 'sync_rrhh' ? ' · RRHH' : ev.fuente === 'manual' ? ' · manual' : '';
  const estado = ev.aprobada ? '' : ' (pendiente)';
  return `${LABEL_AUSENCIA[ev.categoria]}${estado}${sync}`;
}

export function obtenerEventoCalendarioDia(
  fechaKey: string,
  eventos: EventoCalendario[],
): EventoCalendario | null {
  const f = new Date(fechaKey + 'T00:00:00');
  let mejor: EventoCalendario | null = null;
  let pMax = 0;
  for (const ev of eventos) {
    const ini = new Date(ev.fechaInicio + 'T00:00:00');
    const fin = new Date(ev.fechaFin + 'T00:00:00');
    if (f < ini || f > fin) continue;
    const p = PRIORIDAD_AUSENCIA[ev.categoria];
    if (p >= pMax) {
      pMax = p;
      mejor = ev;
    }
  }
  return mejor;
}

/** @deprecated Usar obtenerEventoCalendarioDia */
export const obtenerEventoAusenciaDia = obtenerEventoCalendarioDia;

const NOMBRES_MESES = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
];
const DIAS_SEMANA = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];

export function CalendarioDisponibilidad({ eventos }: CalendarioDisponibilidadProps) {
  const hoy = new Date();
  const [anio, setAnio] = useState(hoy.getFullYear());
  const [mes, setMes] = useState(hoy.getMonth());
  const dias = useMemo(() => getDiasDelMes(anio, mes), [anio, mes]);

  return (
    <div className="rounded-xl border border-black/[0.07] dark:border-white/[0.07] p-3">
      <div className="flex items-center justify-between mb-3">
        <button
          type="button"
          onClick={() => (mes === 0 ? (setMes(11), setAnio((a) => a - 1)) : setMes((m) => m - 1))}
          className="w-6 h-6 rounded flex items-center justify-center text-gray-400 hover:bg-gray-100 dark:hover:bg-white/[0.06]"
        >
          <IconChevronLeft size={14} />
        </button>
        <span className="text-[12px] font-semibold text-gray-700 dark:text-project-label">
          {NOMBRES_MESES[mes]} {anio}
        </span>
        <button
          type="button"
          onClick={() => (mes === 11 ? (setMes(0), setAnio((a) => a + 1)) : setMes((m) => m + 1))}
          className="w-6 h-6 rounded flex items-center justify-center text-gray-400 hover:bg-gray-100 dark:hover:bg-white/[0.06]"
        >
          <IconChevronRight size={14} />
        </button>
      </div>

      <div className="grid grid-cols-7 gap-1 mb-1">
        {DIAS_SEMANA.map((d) => (
          <div key={d} className="text-center text-[9px] font-medium text-gray-400 uppercase">
            {d}
          </div>
        ))}
      </div>

      <div className="grid grid-cols-7 gap-1">
        {dias.map((dia, idx) => {
          if (dia === null) return <div key={`e-${idx}`} />;
          const fechaKey = formatearFechaKey(anio, mes, dia);
          const ev = obtenerEventoCalendarioDia(fechaKey, eventos);
          const base =
            'relative aspect-square rounded-md flex flex-col items-center justify-center text-[10px] font-medium';
          let cls =
            'text-gray-600 dark:text-project-muted hover:bg-gray-50 dark:hover:bg-white/[0.02]';
          let title: string | undefined;
          if (ev) {
            const s = ESTILOS_AUSENCIA[ev.categoria];
            cls =
              ev.categoria === 'asignacion' || ev.aprobada ? s.aprobada : s.pendiente;
            title = tituloEventoCalendario(ev);
          }
          const isHoy =
            fechaKey ===
            formatearFechaKey(hoy.getFullYear(), hoy.getMonth(), hoy.getDate());
          return (
            <div
              key={fechaKey}
              className={`${base} ${cls} ${isHoy ? 'ring-1 ring-project' : ''}`}
              title={title}
            >
              <span>{dia}</span>
              {ev?.fuente === 'sync_rrhh' && (
                <IconCloudUpload
                  size={8}
                  className="absolute bottom-0.5 right-0.5"
                  aria-label="Sync RRHH"
                />
              )}
            </div>
          );
        })}
      </div>

      <div className="mt-3 pt-2 border-t border-black/[0.05] flex flex-wrap gap-x-3 gap-y-1">
        {(Object.keys(LABEL_AUSENCIA) as CategoriaAusenciaCalendario[]).map((cat) => (
          <div key={cat} className="flex items-center gap-1">
            <div className={`w-2.5 h-2.5 rounded-sm ${ESTILOS_AUSENCIA[cat].leyenda}`} />
            <span className="text-[9px] text-gray-400">{LABEL_AUSENCIA[cat]}</span>
          </div>
        ))}
        <div className="flex items-center gap-1">
          <IconCloudUpload size={10} className="text-indigo-500" />
          <span className="text-[9px] text-gray-400">Sync RRHH</span>
        </div>
      </div>
    </div>
  );
}
