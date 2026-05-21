'use client';

import { useState, useMemo } from 'react';
import { IconChevronLeft, IconChevronRight } from '@tabler/icons-react';

interface EventoCalendario {
  fechaInicio: string;
  fechaFin: string;
  tipo: 'ausencia_aprobada' | 'ausencia_pendiente' | 'campo' | 'traslado' | 'descanso';
  label?: string;
}

interface CalendarioDisponibilidadProps {
  eventos: EventoCalendario[];
}

function getDiasDelMes(anio: number, mes: number) {
  const primerDia = new Date(anio, mes, 1);
  const ultimoDia = new Date(anio, mes + 1, 0);
  const diasEnMes = ultimoDia.getDate();
  const diaSemanaInicio = primerDia.getDay(); // 0 = domingo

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

function obtenerTipoDia(fechaKey: string, eventos: EventoCalendario[]): EventoCalendario['tipo'] | null {
  const f = new Date(fechaKey + 'T00:00:00');
  for (const ev of eventos) {
    const ini = new Date(ev.fechaInicio + 'T00:00:00');
    const fin = new Date(ev.fechaFin + 'T00:00:00');
    if (f >= ini && f <= fin) return ev.tipo;
  }
  return null;
}

const NOMBRES_MESES = [
  'Enero','Febrero','Marzo','Abril','Mayo','Junio',
  'Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre',
];

const DIAS_SEMANA = ['Dom','Lun','Mar','Mié','Jue','Vie','Sáb'];

export function CalendarioDisponibilidad({ eventos }: CalendarioDisponibilidadProps) {
  const hoy = new Date();
  const [anio, setAnio] = useState(hoy.getFullYear());
  const [mes, setMes] = useState(hoy.getMonth());

  const dias = useMemo(() => getDiasDelMes(anio, mes), [anio, mes]);

  const irMesAnterior = () => {
    if (mes === 0) { setMes(11); setAnio(a => a - 1); }
    else setMes(m => m - 1);
  };
  const irMesSiguiente = () => {
    if (mes === 11) { setMes(0); setAnio(a => a + 1); }
    else setMes(m => m + 1);
  };

  return (
    <div className="rounded-xl border border-black/[0.07] dark:border-white/[0.07] p-3">
      {/* Cabecera navegación */}
      <div className="flex items-center justify-between mb-3">
        <button onClick={irMesAnterior} className="w-6 h-6 rounded flex items-center justify-center text-gray-400 hover:bg-gray-100 dark:hover:bg-white/[0.06] transition-colors">
          <IconChevronLeft size={14} />
        </button>
        <span className="text-[12px] font-semibold text-gray-700 dark:text-[#8ab4cc]">
          {NOMBRES_MESES[mes]} {anio}
        </span>
        <button onClick={irMesSiguiente} className="w-6 h-6 rounded flex items-center justify-center text-gray-400 hover:bg-gray-100 dark:hover:bg-white/[0.06] transition-colors">
          <IconChevronRight size={14} />
        </button>
      </div>

      {/* Días de la semana */}
      <div className="grid grid-cols-7 gap-1 mb-1">
        {DIAS_SEMANA.map(d => (
          <div key={d} className="text-center text-[9px] font-medium text-gray-400 dark:text-[#3d5a72] uppercase">
            {d}
          </div>
        ))}
      </div>

      {/* Grilla de días */}
      <div className="grid grid-cols-7 gap-1">
        {dias.map((dia, idx) => {
          if (dia === null) return <div key={`empty-${idx}`} />;
          const fechaKey = formatearFechaKey(anio, mes, dia);
          const tipo = obtenerTipoDia(fechaKey, eventos);

          const baseCls = 'aspect-square rounded-md flex items-center justify-center text-[10px] font-medium transition-colors';
          const tipoCls =
            tipo === 'ausencia_aprobada' ? 'bg-gray-400 text-white'
            : tipo === 'ausencia_pendiente' ? 'bg-gray-100 text-gray-500 border border-dashed border-gray-300 dark:border-gray-600 dark:bg-gray-800/30 dark:text-gray-400'
            : tipo === 'campo' ? 'bg-amber-100 text-amber-700 dark:bg-amber-950/30 dark:text-amber-400'
            : tipo === 'traslado' ? 'bg-orange-100 text-orange-700 dark:bg-orange-950/30 dark:text-orange-400'
            : tipo === 'descanso' ? 'bg-sky-100 text-sky-700 dark:bg-sky-950/30 dark:text-sky-400'
            : 'text-gray-600 dark:text-[#7a9ab5] hover:bg-gray-50 dark:hover:bg-white/[0.02]';

          const isHoy = fechaKey === formatearFechaKey(hoy.getFullYear(), hoy.getMonth(), hoy.getDate());

          return (
            <div
              key={fechaKey}
              className={`${baseCls} ${tipoCls} ${isHoy ? 'ring-1 ring-[#185FA5]' : ''}`}
              title={tipo ? `${tipo.replace('_', ' ')}` : undefined}
            >
              {dia}
            </div>
          );
        })}
      </div>

      {/* Leyenda */}
      <div className="mt-3 pt-2 border-t border-black/[0.05] dark:border-white/[0.05] flex flex-wrap gap-2">
        {[
          { label: 'Ausencia aprobada', cls: 'bg-gray-400' },
          { label: 'Ausencia pendiente', cls: 'border border-dashed border-gray-300 bg-gray-50' },
          { label: 'Campo', cls: 'bg-amber-100' },
          { label: 'Traslado', cls: 'bg-orange-100' },
          { label: 'Descanso', cls: 'bg-sky-100' },
        ].map(item => (
          <div key={item.label} className="flex items-center gap-1">
            <div className={`w-2.5 h-2.5 rounded-sm ${item.cls}`} />
            <span className="text-[9px] text-gray-400 dark:text-[#3d5a72]">{item.label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
