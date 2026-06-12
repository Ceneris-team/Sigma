'use client';

import { useState } from 'react';
import { IconChevronLeft, IconChevronRight, IconBed } from '@tabler/icons-react';
import { parseFecha } from '@/modules/cronograma/cronograma.api';

export type TipoDiaCalendario = 'traslado' | 'induccion' | 'campo' | 'gabinete' | 'descanso';

export interface EventoCalendarioConsolidado {
  fechaInicio: string;        // 'YYYY-MM-DD'
  fechaFin: string;          // 'YYYY-MM-DD' (para días individuales, == fechaInicio)
  tipo: TipoDiaCalendario;
  titulo?: string;
  regimen?: { codigo: string; nombre: string } | null;
}

interface CalendarioJornadasConsolidadoProps {
  eventos: EventoCalendarioConsolidado[];
  fechaInicioProyecto: string;
  fechaFinProyecto: string;
  /** Mes inicial a mostrar. Por defecto el mes del proyecto o el actual. */
  mesInicial?: { anio: number; mes: number };
}

const DIAS = ['Lu', 'Ma', 'Mi', 'Ju', 'Vi', 'Sá', 'Do'];
const MESES = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
];

// Paleta minimalista: fondo claro + acento fuerte al centro
const COLORES: Record<TipoDiaCalendario, { bg: string; centro: string; border: string; label: string }> = {
  traslado: {
    bg: 'bg-orange-100 dark:bg-orange-950/40',
    centro: 'bg-orange-500 dark:bg-orange-500/90',
    border: 'border-orange-300 dark:border-orange-700',
    label: 'Traslado',
  },
  induccion: {
    bg: 'bg-violet-100 dark:bg-violet-950/40',
    centro: 'bg-violet-500 dark:bg-violet-500/90',
    border: 'border-violet-300 dark:border-violet-700',
    label: 'Inducción',
  },
  campo: {
    bg: 'bg-amber-100 dark:bg-amber-950/40',
    centro: 'bg-amber-500 dark:bg-amber-500/90',
    border: 'border-amber-300 dark:border-amber-700',
    label: 'Campo',
  },
  gabinete: {
    bg: 'bg-gray-100 dark:bg-gray-800/40',
    centro: 'bg-gray-500 dark:bg-gray-400/90',
    border: 'border-gray-300 dark:border-gray-600',
    label: 'Gabinete',
  },
  descanso: {
    bg: 'bg-green-100 dark:bg-green-950/40',
    centro: 'bg-green-500 dark:bg-green-500/90',
    border: 'border-green-300 dark:border-green-700',
    label: 'Descanso',
  },
};

function fechaKeyLocal(anio: number, mes: number, dia: number): string {
  return `${anio}-${String(mes + 1).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
}

function primerDiaSemana(date: Date): number {
  // Lunes = 0
  return (date.getDay() + 6) % 7;
}

function enRango(fecha: string, inicio: string, fin: string): boolean {
  const f = fecha.split('T')[0];
  const ini = inicio.split('T')[0];
  const end = fin.split('T')[0];
  return f >= ini && f <= end;
}

function eventoEnFecha(
  isoFecha: string,
  eventos: EventoCalendarioConsolidado[],
): { evento: EventoCalendarioConsolidado; tipo: TipoDiaCalendario } | null {
  // Prioridad: días individuales (evento de 1 día) sobre bloques multi-día
  // Si un día cae en 2 eventos del mismo tipo, devuelve el primero
  // (todos los días individuales de un tipo se renderizan igual)
  for (const ev of eventos) {
    if (enRango(isoFecha, ev.fechaInicio, ev.fechaFin)) {
      // Para días individuales (fechaInicio == fechaFin == isoFecha) o bloques
      return { evento: ev, tipo: ev.tipo };
    }
  }
  return null;
}

export default function CalendarioJornadasConsolidado({
  eventos,
  fechaInicioProyecto,
  fechaFinProyecto,
  mesInicial,
}: CalendarioJornadasConsolidadoProps) {
  const hoy = new Date();
  const [mes, setMes] = useState(
    mesInicial?.mes ?? parseFecha(fechaInicioProyecto).getMonth(),
  );
  const [anio, setAnio] = useState(
    mesInicial?.anio ?? parseFecha(fechaInicioProyecto).getFullYear(),
  );
  const [hoveredDia, setHoveredDia] = useState<string | null>(null);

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

  const irHoy = () => {
    setMes(hoy.getMonth());
    setAnio(hoy.getFullYear());
  };

  // Estadísticas del mes actual
  const eventosDelMes = eventos.filter(
    (e) => enRango(`${anio}-${String(mes + 1).padStart(2, '0')}-01`,
                  e.fechaInicio.split('T')[0], e.fechaFin.split('T')[0]) ||
          enRango(`${anio}-${String(new Date(anio, mes + 1, 0).getDate()).padStart(2, '0')}-${String(mes + 1).padStart(2, '0')}`,
                  e.fechaInicio.split('T')[0], e.fechaFin.split('T')[0]) ||
          // Evento que cruza el mes
          (e.fechaInicio.split('T')[0] < `${anio}-${String(mes + 1).padStart(2, '0')}-01` &&
           e.fechaFin.split('T')[0] >= `${anio}-${String(mes + 1).padStart(2, '0')}-01`),
  );

  const conteoPorTipo: Record<TipoDiaCalendario, number> = {
    traslado: 0, induccion: 0, campo: 0, gabinete: 0, descanso: 0,
  };
  for (const ev of eventosDelMes) conteoPorTipo[ev.tipo]++;

  const hoveredInfo = hoveredDia
    ? eventoEnFecha(hoveredDia, eventos)
    : null;

  const esHoyVisible = anio === hoy.getFullYear() && mes === hoy.getMonth();
  const hoyKey = fechaKeyLocal(hoy.getFullYear(), hoy.getMonth(), hoy.getDate());

  return (
    <div className="rounded-xl border border-black/[0.06] dark:border-white/[0.06] bg-white dark:bg-[#0d1f2d] overflow-hidden">
      {/* Header con navegación */}
      <div className="px-5 py-3.5 border-b border-black/[0.04] dark:border-white/[0.04] flex items-center justify-between">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => navMes(-1)}
            className="p-1 rounded hover:bg-gray-100 dark:hover:bg-white/[0.05] transition-colors"
            aria-label="Mes anterior"
          >
            <IconChevronLeft size={15} className="text-gray-500 dark:text-[#5a8ca8]" />
          </button>
          <button
            type="button"
            onClick={() => navMes(1)}
            className="p-1 rounded hover:bg-gray-100 dark:hover:bg-white/[0.05] transition-colors"
            aria-label="Mes siguiente"
          >
            <IconChevronRight size={15} className="text-gray-500 dark:text-[#5a8ca8]" />
          </button>
          {!esHoyVisible && (
            <button
              type="button"
              onClick={irHoy}
              className="ml-1.5 px-2 py-0.5 text-[10.5px] font-medium text-[#185FA5] dark:text-[#5ba3d9] hover:underline"
            >
              Ir a hoy
            </button>
          )}
        </div>
        <span className="text-[13px] font-semibold text-gray-700 dark:text-[#8ab4cc]">
          {MESES[mes]} {anio}
        </span>
        <span className="text-[10.5px] text-gray-400 dark:text-[#3d5a72]">
          {Object.entries(conteoPorTipo)
            .filter(([, n]) => n > 0)
            .map(([t]) => COLORES[t as TipoDiaCalendario].label)
            .join(' · ') || 'Sin días'}
        </span>
      </div>

      {/* Encabezado de días */}
      <div className="grid grid-cols-7 border-b border-black/[0.04] dark:border-white/[0.04]">
        {DIAS.map((d) => (
          <div key={d} className="py-2 text-center text-[10px] font-semibold text-gray-400 dark:text-[#3d5a72] uppercase tracking-wide">
            {d}
          </div>
        ))}
      </div>

      {/* Grilla del mes */}
      <div className="grid grid-cols-7">
        {celdas.map((dia, idx) => {
          if (dia === null) {
            return <div key={idx} className="aspect-square" />;
          }

          const isoFecha = fechaKeyLocal(anio, mes, dia);
          const encontrado = eventoEnFecha(isoFecha, eventos);
          const bloque = encontrado?.evento;
          const tipo = encontrado?.tipo;
          const esJornada = !!bloque && tipo === 'campo';
          const esDescanso = tipo === 'descanso';
          const esHoy = isoFecha === hoyKey;
          const enRangoProyecto = enRango(isoFecha, fechaInicioProyecto, fechaFinProyecto);

          // Tooltip
          let title: string | undefined;
          if (bloque) {
            if (bloque.titulo) {
              title = bloque.titulo;
            } else {
              const fechas =
                bloque.fechaInicio === bloque.fechaFin
                  ? isoFecha
                  : `${bloque.fechaInicio} → ${bloque.fechaFin}`;
              const regimen = bloque.regimen ? ` (${bloque.regimen.codigo})` : '';
              title = `${COLORES[tipo!].label}: ${fechas}${regimen}`;
            }
          }

          // No tiene nada en el rango del proyecto
          if (!enRangoProyecto) {
            return (
              <div
                key={idx}
                className="aspect-square flex items-center justify-center p-0.5"
                title="Fuera del rango del proyecto"
              >
                <div className="w-full h-full rounded-md flex items-center justify-center text-[11px] text-gray-300 dark:text-white/15">
                  {dia}
                </div>
              </div>
            );
          }

          return (
            <div
              key={idx}
              className="aspect-square flex items-center justify-center relative p-0.5"
              onMouseEnter={() => setHoveredDia(isoFecha)}
              onMouseLeave={() => setHoveredDia(null)}
              title={title}
            >
              <div
                className={`relative w-full h-full rounded-md flex items-center justify-center overflow-hidden ${
                  esHoy ? 'ring-1 ring-[#185FA5]' : ''
                }`}
              >
                {/* Traslado: marco naranja + centro más oscuro */}
                {tipo === 'traslado' && (
                  <>
                    <span
                      className={`absolute inset-0 ${COLORES.traslado.bg} border-2 ${COLORES.traslado.border}`}
                      aria-hidden
                    />
                    <span
                      className={`absolute inset-[18%] rounded-md ${COLORES.traslado.centro} shadow-inner`}
                      aria-hidden
                    />
                  </>
                )}

                {/* Inducción: marco violeta + centro más oscuro */}
                {tipo === 'induccion' && (
                  <>
                    <span
                      className={`absolute inset-0 ${COLORES.induccion.bg} border-2 ${COLORES.induccion.border}`}
                      aria-hidden
                    />
                    <span
                      className={`absolute inset-[18%] rounded-md ${COLORES.induccion.centro} shadow-inner`}
                      aria-hidden
                    />
                  </>
                )}

                {/* Campo: círculo amarillo (jornada) */}
                {esJornada && (
                  <span className="absolute inset-0 bg-amber-50/80 dark:bg-amber-950/20" aria-hidden />
                )}

                {/* Gabinete: marco gris + centro más oscuro */}
                {tipo === 'gabinete' && (
                  <>
                    <span
                      className={`absolute inset-0 ${COLORES.gabinete.bg} border-2 ${COLORES.gabinete.border}`}
                      aria-hidden
                    />
                    <span
                      className={`absolute inset-[18%] rounded-md ${COLORES.gabinete.centro} shadow-inner`}
                      aria-hidden
                    />
                  </>
                )}

                {/* Descanso: fondo verde claro + centro verde oscuro */}
                {esDescanso && (
                  <>
                    <span
                      className={`absolute inset-0 ${COLORES.descanso.bg} border-2 ${COLORES.descanso.border}`}
                      aria-hidden
                    />
                    <span
                      className={`absolute inset-[18%] rounded-md ${COLORES.descanso.centro} shadow-inner`}
                      aria-hidden
                    />
                  </>
                )}

                {/* Día disponible del proyecto (sin asignar tipo) */}
                {tipo === undefined && enRangoProyecto && (
                  <span
                    className="absolute inset-0 border border-dashed border-gray-300 dark:border-white/15"
                    aria-hidden
                  />
                )}

                {/* Número del día */}
                {esJornada ? (
                  <span className="relative z-10 w-7 h-7 rounded-full bg-amber-400 text-amber-900 font-bold flex items-center justify-center text-[11px] shadow-sm">
                    {dia}
                  </span>
                ) : (
                  <span
                    className={`relative z-10 text-[11px] font-semibold ${
                      tipo
                        ? 'text-white drop-shadow-sm'
                        : enRangoProyecto
                          ? 'text-gray-500 dark:text-[#5a8ca8]'
                          : 'text-gray-300 dark:text-white/15'
                    }`}
                  >
                    {dia}
                  </span>
                )}

                {/* Indicador de día con tipo (chip pequeño) para mejor visibilidad */}
                {tipo && !esJornada && (
                  <span className="absolute bottom-1 left-1/2 -translate-x-1/2 z-10 w-1.5 h-1.5 rounded-full bg-white shadow" />
                )}

                {/* Badge T/I si es bloque (no día) */}
                {bloque && !esJornada && (bloque.fechaInicio !== bloque.fechaFin) && (
                  <span className="absolute top-[2px] right-[3px] z-10 text-[7px] font-bold text-white/90 leading-none">
                    {tipo === 'traslado' ? 'T' : tipo === 'induccion' ? 'I' : tipo === 'gabinete' ? 'G' : ''}
                  </span>
                )}

                {/* Icono de descanso */}
                {esDescanso && (
                  <IconBed
                    size={8}
                    className="absolute top-[2px] right-[3px] z-10 text-green-700/70 dark:text-green-300/70"
                  />
                )}
              </div>

              {/* Tooltip on hover */}
              {hoveredDia === isoFecha && hoveredInfo && (
                <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-1.5 z-20 w-52 bg-gray-900 dark:bg-[#0a1929] text-white text-[10px] rounded-lg p-2.5 shadow-lg pointer-events-none">
                  <p className="font-semibold mb-1">
                    {COLORES[hoveredInfo.tipo].label}
                  </p>
                  <p className="text-gray-300">
                    {hoveredInfo.evento.fechaInicio === hoveredInfo.evento.fechaFin
                      ? hoveredInfo.evento.fechaInicio
                      : `${hoveredInfo.evento.fechaInicio} → ${hoveredInfo.evento.fechaFin}`}
                  </p>
                  {hoveredInfo.evento.regimen && (
                    <p className="text-gray-300">
                      Régimen: {hoveredInfo.evento.regimen.codigo} — {hoveredInfo.evento.regimen.nombre}
                    </p>
                  )}
                  {hoveredInfo.evento.titulo && hoveredInfo.evento.titulo !== COLORES[hoveredInfo.tipo].label && (
                    <p className="text-gray-400 mt-0.5">{hoveredInfo.evento.titulo}</p>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Leyenda minimalista */}
      <div className="px-5 py-2.5 border-t border-black/[0.04] dark:border-white/[0.04] flex flex-wrap items-center gap-x-4 gap-y-1.5">
        {(['traslado', 'induccion', 'campo', 'gabinete', 'descanso'] as TipoDiaCalendario[]).map((t) => {
          const c = COLORES[t];
          return (
            <div key={t} className="flex items-center gap-1.5">
              <span className={`relative w-3.5 h-3.5 rounded ${c.bg} border ${c.border} overflow-hidden`}>
                {t === 'descanso' ? (
                  <IconBed size={7} className="absolute inset-0 m-auto text-green-700 dark:text-green-300" />
                ) : (
                  <span className={`absolute inset-[18%] rounded-sm ${c.centro}`} />
                )}
              </span>
              <span className="text-[10px] text-gray-500 dark:text-[#5a8ca8]">{c.label}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
