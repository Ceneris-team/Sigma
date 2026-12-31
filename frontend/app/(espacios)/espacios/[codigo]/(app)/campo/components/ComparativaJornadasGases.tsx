'use client';

import { useMemo, useState } from 'react';
import {
  Area,
  CartesianGrid,
  ComposedChart,
  LabelList,
  Legend,
  Line,
  LineChart,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { limiteDeGas } from '../gases-data.parser';
import { type FechaXlsx, type LecturaGasXlsx, resumirLecturasGases } from '../gases-xlsx.parser';

interface ComparativaJornadasGasesProps {
  lecturas: LecturaGasXlsx[];
  dispositivo: string;
  fechas: FechaXlsx[];
  fechaSeleccionada: string;
  onSeleccionarFecha: (fecha: string) => void;
}

interface Jornada {
  fecha: string;
  etiqueta: string;
  duracionMin: number;
  duracionHoras: number;
  horaInicio: string;
  horaFin: string;
  tiempoExposicion: string;
  lecturas: number;
  /** Lecturas del gas comparado en esa fecha (0 si el equipo no lo registró ese día). */
  lecturasGas: number;
  minimo: number | null;
  promedio: number | null;
  maximo: number | null;
  /** Otros gases registrados ese día, para el tooltip y la tabla. */
  otrosGases: string;
  fueraDeLimite: boolean;
}

const COLOR_GRID = '#1e2d40';
const COLOR_TEXTO = '#94a3b8';
const COLOR_ETIQUETA = '#cbd5e1';
const COLOR_SELECCION = '#22d3ee';
const COLOR_MAX = '#f59e0b';
const COLOR_MIN = '#60a5fa';
const COLOR_ALERTA = '#f87171';
const FONDO = '#0e1c2f';

function minutosDesde(hora: string | null): number {
  const m = /^(\d{1,2}):(\d{2})/.exec(hora ?? '');
  return m ? parseInt(m[1], 10) * 60 + parseInt(m[2], 10) : 0;
}

function etiquetaFecha(fecha: string): string {
  const [y, m, d] = fecha.split('-');
  return `${d}/${m}/${y.slice(2)}`;
}

function formatearNivel(v: number): string {
  const abs = Math.abs(v);
  if (abs >= 100) return v.toFixed(0);
  if (abs >= 10) return v.toFixed(1);
  return v.toFixed(2).replace(/\.?0+$/, '') || '0';
}

function formatearHoras(h: number): string {
  const total = Math.round(h * 60);
  const hh = Math.floor(total / 60);
  const mm = total % 60;
  return hh > 0 ? `${hh}h ${mm > 0 ? `${mm}m` : ''}`.trim() : `${mm}m`;
}

/** Paso "redondo" (1, 2, 5 × 10^n) para dividir un rango en ~5 marcas. */
function pasoBonito(rango: number, marcas = 5): number {
  const bruto = rango / marcas;
  const magnitud = 10 ** Math.floor(Math.log10(bruto));
  const f = bruto / magnitud;
  const paso = f < 1.5 ? 1 : f < 3.5 ? 2 : f < 7.5 ? 5 : 10;
  return paso * magnitud;
}

/**
 * Dominio y marcas del eje Y con valores redondos que cubren [lo, hi]. Las
 * marcas se formatean todas con los mismos decimales (los que pida el paso).
 */
function ejeBonito(lo: number, hi: number): { dominio: [number, number]; marcas: number[]; formato: (v: number) => string } {
  const paso = pasoBonito(hi - lo || Math.abs(hi) || 1);
  const inicio = Math.floor(lo / paso) * paso;
  const fin = Math.ceil(hi / paso) * paso;
  const marcas: number[] = [];
  for (let v = inicio; v <= fin + paso / 2; v += paso) marcas.push(Number(v.toFixed(6)));
  const decimales = Math.max(0, -Math.floor(Math.log10(paso)));
  return { dominio: [inicio, fin], marcas, formato: (v) => v.toFixed(decimales) };
}

/**
 * Compara todas las jornadas (fechas) del archivo Excel para el equipo elegido,
 * con las fechas en el eje X: una gráfica con el tiempo de exposición de cada
 * jornada y otra con el mín/promedio/máx del gas comparado (el que más lecturas
 * tiene en el archivo, o el que elija el usuario) frente a su límite, más una
 * tabla con el detalle. Hacer clic en una fecha cambia la que se vuelca en la ficha.
 */
export function ComparativaJornadasGases({
  lecturas,
  dispositivo,
  fechas,
  fechaSeleccionada,
  onSeleccionarFecha,
}: ComparativaJornadasGasesProps) {
  // Gases disponibles para el equipo (ordenados por cantidad de lecturas).
  const gasesDisponibles = useMemo(() => {
    const conteo = new Map<string, number>();
    for (const l of lecturas) {
      if (dispositivo && l.dispositivo !== dispositivo) continue;
      conteo.set(l.sensor, (conteo.get(l.sensor) ?? 0) + 1);
    }
    return Array.from(conteo.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([nombre, total]) => ({ nombre, total }));
  }, [lecturas, dispositivo]);

  const [gasElegido, setGasElegido] = useState('');
  const gasComparado =
    gasesDisponibles.find((g) => g.nombre === gasElegido)?.nombre ?? gasesDisponibles[0]?.nombre ?? '';
  const limite = limiteDeGas(gasComparado);

  const unidad = useMemo(
    () => lecturas.find((l) => l.sensor === gasComparado && l.unidad)?.unidad ?? '',
    [lecturas, gasComparado],
  );

  const jornadas = useMemo<Jornada[]>(() => {
    return fechas.map(({ fecha, total }) => {
      const r = resumirLecturasGases(lecturas, dispositivo, fecha);
      const gas = r.gases.find((g) => g.nombre === gasComparado) ?? null;
      const inicioMin = minutosDesde(r.horaInicio);
      const finMin = Math.max(minutosDesde(r.horaFin), inicioMin + 1);
      const duracionMin = finMin - inicioMin;
      const lecturasGas = lecturas.filter(
        (l) => (!dispositivo || l.dispositivo === dispositivo) && l.fecha === fecha && l.sensor === gasComparado,
      ).length;
      const fueraDeLimite =
        gas != null &&
        ((limite?.minimo != null && gas.minimo < limite.minimo) ||
          (limite?.maximo != null && gas.maximo > limite.maximo));
      return {
        fecha,
        etiqueta: etiquetaFecha(fecha),
        duracionMin,
        duracionHoras: Math.round((duracionMin / 60) * 10) / 10,
        horaInicio: r.horaInicio ?? '',
        horaFin: r.horaFin ?? '',
        tiempoExposicion: r.tiempoExposicion ?? '',
        lecturas: total,
        lecturasGas,
        minimo: gas?.minimo ?? null,
        promedio: gas?.promedio ?? null,
        maximo: gas?.maximo ?? null,
        otrosGases: r.gases
          .filter((g) => g.nombre !== gasComparado)
          .map((g) => `${g.nombre} ${formatearNivel(g.promedio)} ${g.unidad}`)
          .join(' · '),
        fueraDeLimite,
      };
    });
  }, [lecturas, dispositivo, fechas, gasComparado, limite]);

  if (jornadas.length < 2) return null;

  const masLarga = jornadas.reduce((a, b) => (b.duracionMin > a.duracionMin ? b : a));
  const totalMin = jornadas.reduce((acc, j) => acc + j.duracionMin, 0);
  const conGas = jornadas.filter((j) => j.promedio != null);
  const promedioGeneral =
    conGas.length > 0 ? conGas.reduce((acc, j) => acc + (j.promedio ?? 0), 0) / conGas.length : null;
  const jornadasFuera = jornadas.filter((j) => j.fueraDeLimite).length;

  // Ejes Y con valores redondos.
  const ejeHoras = ejeBonito(0, Math.max(...jornadas.map((j) => j.duracionHoras), 1));
  const niveles = jornadas.flatMap((j) => [j.minimo, j.maximo]).filter((v): v is number => v != null);
  let yLo = niveles.length ? Math.min(...niveles) : 0;
  let yHi = niveles.length ? Math.max(...niveles) : 1;
  if (limite?.minimo != null) yLo = Math.min(yLo, limite.minimo);
  if (limite?.maximo != null) yHi = Math.max(yHi, limite.maximo);
  const margen = (yHi - yLo || Math.abs(yHi) * 0.1 || 1) * 0.1;
  yLo -= margen;
  yHi += margen;
  if (niveles.length && Math.min(...niveles) >= 0 && yLo < 0 && limite?.minimo == null) yLo = 0;
  const ejeNivel = ejeBonito(yLo, yHi);

  const ejeX = (cantidadFechas: number) => {
    const muchasFechas = cantidadFechas > 8;
    return (
      <XAxis
        dataKey="etiqueta"
        tick={{ fontSize: 10, fill: COLOR_TEXTO }}
        stroke={COLOR_GRID}
        interval={0}
        angle={muchasFechas ? -30 : 0}
        textAnchor={muchasFechas ? 'end' : 'middle'}
        height={muchasFechas ? 42 : 30}
      />
    );
  };
  const estiloTooltip = {
    contentStyle: { backgroundColor: FONDO, border: `1px solid ${COLOR_GRID}`, fontSize: 11, borderRadius: 6 },
    labelStyle: { color: COLOR_ETIQUETA, fontWeight: 600 },
    wrapperStyle: { zIndex: 20 },
    cursor: { stroke: COLOR_TEXTO, strokeDasharray: '3 3' },
  };
  // Clic en cualquier punto de la gráfica: se toma la jornada bajo el cursor.
  // Cada gráfica recibe su propio arreglo porque la de nivel solo lista las
  // fechas con lecturas del gas comparado.
  const alClicEn =
    (filas: Jornada[]) =>
    ({ activeIndex }: { activeIndex: number | string | null | undefined }) => {
      const j = activeIndex != null ? filas[Number(activeIndex)] : undefined;
      if (j) onSeleccionarFecha(j.fecha);
    };
  const alClic = alClicEn(jornadas);
  const alClicNivel = alClicEn(conGas);
  const puntoActivo = (color: string) =>
    function Punto(p: { cx?: number; cy?: number; payload?: Jornada; value?: number | null }) {
      if (p.cx == null || p.cy == null || p.value == null) return <g key={p.payload?.fecha} />;
      const activa = p.payload?.fecha === fechaSeleccionada;
      return (
        <circle
          key={p.payload?.fecha}
          cx={p.cx}
          cy={p.cy}
          r={activa ? 5.5 : 3.5}
          fill={activa ? '#ffffff' : color}
          stroke={color}
          strokeWidth={activa ? 2.5 : 1}
        />
      );
    };

  const resumenTiles: { etiqueta: string; valor: string }[] = [
    { etiqueta: 'Jornadas', valor: String(jornadas.length) },
    { etiqueta: 'Exposición acumulada', valor: `${Math.floor(totalMin / 60)}h ${totalMin % 60}min` },
    { etiqueta: 'Jornada más larga', valor: `${masLarga.etiqueta} · ${masLarga.tiempoExposicion}` },
    {
      etiqueta: `Promedio ${gasComparado}`,
      valor: promedioGeneral != null ? `${formatearNivel(promedioGeneral)} ${unidad}` : '—',
    },
    {
      etiqueta: 'Jornadas fuera de límite',
      valor: limite ? `${jornadasFuera} de ${conGas.length}` : 'Sin límite',
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[12px] font-semibold text-gray-700 dark:text-gray-200">Comparativa de jornadas</p>
          <p className="text-[10.5px] text-gray-400">
            Fechas del archivo para el equipo seleccionado. Haga clic en una fecha para cargarla en la ficha.
          </p>
        </div>
        {gasesDisponibles.length > 1 && (
          <label className="text-[10.5px] text-gray-500 flex items-center gap-2">
            Gas comparado
            <select
              value={gasComparado}
              onChange={(e) => setGasElegido(e.target.value)}
              className="px-2 py-1 rounded-lg text-[11px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-project-input text-gray-900 dark:text-gray-100"
            >
              {gasesDisponibles.map((g) => (
                <option key={g.nombre} value={g.nombre}>
                  {g.nombre} ({g.total} lecturas)
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
        {resumenTiles.map((t) => (
          <div
            key={t.etiqueta}
            className="rounded-lg border border-black/[0.06] dark:border-white/[0.06] bg-gray-50 dark:bg-project-input/60 px-2.5 py-1.5"
          >
            <p className="text-[9.5px] uppercase tracking-wide text-gray-400">{t.etiqueta}</p>
            <p className="text-[12px] font-semibold text-gray-800 dark:text-gray-100 tabular-nums">{t.valor}</p>
          </div>
        ))}
      </div>

      <div>
        <p className="text-[11px] font-semibold text-gray-600 dark:text-gray-300 mb-1">
          Tiempo de exposición por jornada
        </p>
        <div className="relative h-72 rounded-lg" style={{ backgroundColor: FONDO }}>
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={jornadas} margin={{ top: 22, right: 24, left: 4, bottom: 4 }} onClick={alClic}>
              <defs>
                <linearGradient id="gradExposicion" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={COLOR_SELECCION} stopOpacity={0.35} />
                  <stop offset="100%" stopColor={COLOR_SELECCION} stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid stroke={COLOR_GRID} vertical={false} />
              {ejeX(jornadas.length)}
              <YAxis
                domain={ejeHoras.dominio}
                ticks={ejeHoras.marcas}
                tick={{ fontSize: 10, fill: COLOR_TEXTO }}
                tickFormatter={(v: number) => `${ejeHoras.formato(v)} h`}
                width={44}
                stroke={COLOR_GRID}
              />
              <Tooltip
                {...estiloTooltip}
                formatter={(_v, _n, item) => {
                  const j = item.payload as Jornada;
                  return [
                    `${j.horaInicio}–${j.horaFin} · ${j.tiempoExposicion} · ${j.lecturas} lecturas`,
                    'Exposición',
                  ];
                }}
              />
              <Area
                type="monotone"
                dataKey="duracionHoras"
                stroke="none"
                fill="url(#gradExposicion)"
                isAnimationActive={false}
                tooltipType="none"
                legendType="none"
              />
              <Line
                type="monotone"
                dataKey="duracionHoras"
                name="Tiempo de exposición"
                stroke={COLOR_SELECCION}
                strokeWidth={2.5}
                isAnimationActive={false}
                dot={puntoActivo(COLOR_SELECCION)}
                activeDot={{ r: 6 }}
              >
                <LabelList
                  dataKey="duracionHoras"
                  position="top"
                  offset={10}
                  formatter={(v) => formatearHoras(Number(v))}
                  style={{ fontSize: 10, fill: COLOR_ETIQUETA, fontWeight: 600 }}
                />
              </Line>
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div>
        <p className="text-[11px] font-semibold text-gray-600 dark:text-gray-300 mb-1">
          Nivel de {gasComparado} por jornada ({unidad}){limite ? ` · ${limite.norma}` : ''}
          <span className="font-normal text-gray-400">
            {' '}— mínimo, promedio y máximo de cada fecha con lecturas de {gasComparado} ({conGas.length} de{' '}
            {jornadas.length}); zona roja = fuera de límite
          </span>
        </p>
        {conGas.length < 2 ? (
          <div className="rounded-lg border border-dashed border-black/[0.1] dark:border-white/[0.1] px-3 py-3 text-[11px] text-gray-600 dark:text-gray-300">
            {conGas.length === 0 ? (
              <>El equipo no registró {gasComparado} en ninguna de las fechas del archivo.</>
            ) : (
              <>
                {gasComparado} solo tiene lecturas el <span className="font-semibold">{conGas[0].etiqueta}</span> (
                {conGas[0].lecturasGas} {conGas[0].lecturasGas === 1 ? 'lectura' : 'lecturas'}):{' '}
                <span className="font-semibold tabular-nums">
                  {formatearNivel(conGas[0].promedio!)} {unidad}
                </span>
                {conGas[0].minimo !== conGas[0].maximo && (
                  <>
                    {' '}(mín {formatearNivel(conGas[0].minimo!)}, máx {formatearNivel(conGas[0].maximo!)})
                  </>
                )}
                {limite?.maximo != null && (
                  <>
                    {' '}frente a un límite de {limite.maximo} {unidad} —{' '}
                    <span className={conGas[0].fueraDeLimite ? 'text-red-600 font-medium' : 'text-green-600 font-medium'}>
                      {conGas[0].fueraDeLimite ? 'fuera de límite' : 'dentro del límite'}
                    </span>
                  </>
                )}
                . No hay otras jornadas con este gas para comparar.
              </>
            )}
          </div>
        ) : (
          <div className="relative h-80 rounded-lg" style={{ backgroundColor: FONDO }}>
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={conGas} margin={{ top: 8, right: 24, left: 4, bottom: 4 }} onClick={alClicNivel}>
                <CartesianGrid stroke={COLOR_GRID} vertical={false} />
                {ejeX(conGas.length)}
                <YAxis
                  domain={ejeNivel.dominio}
                  ticks={ejeNivel.marcas}
                  tick={{ fontSize: 10, fill: COLOR_TEXTO }}
                  tickFormatter={ejeNivel.formato}
                  width={48}
                  stroke={COLOR_GRID}
                />
                <Tooltip
                  {...estiloTooltip}
                  formatter={(v, nombre, item) => {
                    const j = item.payload as Jornada;
                    const texto = `${formatearNivel(Number(v))} ${unidad}`;
                    return nombre === 'Promedio'
                      ? [`${texto} (${j.lecturasGas} lecturas${j.otrosGases ? ` · también: ${j.otrosGases}` : ''})`, String(nombre)]
                      : [texto, String(nombre)];
                  }}
                />
                <Legend
                  verticalAlign="top"
                  align="right"
                  wrapperStyle={{ fontSize: 10.5, color: COLOR_TEXTO, paddingBottom: 8 }}
                  iconType="plainline"
                />
                {limite?.minimo != null && (
                  <ReferenceArea y1={ejeNivel.dominio[0]} y2={limite.minimo} fill={COLOR_ALERTA} fillOpacity={0.1} />
                )}
                {limite?.maximo != null && (
                  <ReferenceArea y1={limite.maximo} y2={ejeNivel.dominio[1]} fill={COLOR_ALERTA} fillOpacity={0.1} />
                )}
                {limite?.minimo != null && (
                  <ReferenceLine
                    y={limite.minimo}
                    stroke={COLOR_ALERTA}
                    strokeDasharray="6 4"
                    label={{ value: `Mín ${limite.minimo} ${unidad}`, position: 'insideBottomLeft', fontSize: 10, fill: COLOR_ALERTA }}
                  />
                )}
                {limite?.maximo != null && (
                  <ReferenceLine
                    y={limite.maximo}
                    stroke={COLOR_ALERTA}
                    strokeDasharray="6 4"
                    label={{ value: `Límite ${limite.maximo} ${unidad}`, position: 'insideTopLeft', fontSize: 10, fill: COLOR_ALERTA }}
                  />
                )}
                <Line
                  type="monotone"
                  dataKey="maximo"
                  name="Máximo"
                  stroke={COLOR_MAX}
                  strokeWidth={2}
                  dot={puntoActivo(COLOR_MAX)}
                  isAnimationActive={false}
                >
                  <LabelList
                    dataKey="maximo"
                    position="top"
                    offset={8}
                    formatter={(v) => formatearNivel(Number(v))}
                    style={{ fontSize: 9.5, fill: COLOR_MAX }}
                  />
                </Line>
                <Line
                  type="monotone"
                  dataKey="promedio"
                  name="Promedio"
                  stroke={COLOR_SELECCION}
                  strokeWidth={2.5}
                  dot={puntoActivo(COLOR_SELECCION)}
                  isAnimationActive={false}
                />
                <Line
                  type="monotone"
                  dataKey="minimo"
                  name="Mínimo"
                  stroke={COLOR_MIN}
                  strokeWidth={2}
                  dot={puntoActivo(COLOR_MIN)}
                  isAnimationActive={false}
                >
                  <LabelList
                    dataKey="minimo"
                    position="bottom"
                    offset={8}
                    formatter={(v) => formatearNivel(Number(v))}
                    style={{ fontSize: 9.5, fill: COLOR_MIN }}
                  />
                </Line>
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      <div className="overflow-x-auto rounded-lg border border-black/[0.06] dark:border-white/[0.06]">
        <table className="w-full text-[11px]">
          <thead className="bg-gray-50 dark:bg-project-input/60 text-gray-500">
            <tr>
              <th className="text-left px-2.5 py-1.5 font-medium">Fecha</th>
              <th className="text-left px-2.5 py-1.5 font-medium">Intervalo</th>
              <th className="text-right px-2.5 py-1.5 font-medium">Duración</th>
              <th className="text-right px-2.5 py-1.5 font-medium">Lecturas</th>
              <th className="text-right px-2.5 py-1.5 font-medium">Mín {gasComparado}</th>
              <th className="text-right px-2.5 py-1.5 font-medium">Prom. {gasComparado}</th>
              <th className="text-right px-2.5 py-1.5 font-medium">Máx {gasComparado}</th>
              <th className="text-left px-2.5 py-1.5 font-medium">Otros gases</th>
              <th className="text-left px-2.5 py-1.5 font-medium">Estado</th>
            </tr>
          </thead>
          <tbody>
            {jornadas.map((j) => {
              const activa = j.fecha === fechaSeleccionada;
              const celda = 'px-2.5 py-1.5 text-gray-600 dark:text-gray-300 tabular-nums';
              return (
                <tr
                  key={j.fecha}
                  onClick={() => onSeleccionarFecha(j.fecha)}
                  className={`cursor-pointer border-t border-black/[0.05] dark:border-white/[0.05] ${
                    activa ? 'bg-project/10' : 'hover:bg-gray-50 dark:hover:bg-white/[0.03]'
                  }`}
                >
                  <td className="px-2.5 py-1.5 font-medium text-gray-800 dark:text-gray-100 tabular-nums">{j.etiqueta}</td>
                  <td className={celda}>
                    {j.horaInicio}–{j.horaFin}
                  </td>
                  <td className={`${celda} text-right`}>{j.tiempoExposicion}</td>
                  <td className={`${celda} text-right`}>{j.lecturas}</td>
                  <td className={`${celda} text-right`}>{j.minimo == null ? '—' : formatearNivel(j.minimo)}</td>
                  <td className={`${celda} text-right`}>{j.promedio == null ? '—' : formatearNivel(j.promedio)}</td>
                  <td className={`${celda} text-right`}>{j.maximo == null ? '—' : formatearNivel(j.maximo)}</td>
                  <td className={`${celda} text-[10px]`}>{j.otrosGases || '—'}</td>
                  <td className="px-2.5 py-1.5">
                    {j.promedio == null ? (
                      <span className="text-[10px] text-gray-400">Sin {gasComparado}</span>
                    ) : (
                      <span
                        className={`text-[10px] font-medium px-1.5 py-0.5 rounded-full ${
                          j.fueraDeLimite
                            ? 'bg-red-50 text-red-700 dark:bg-red-900/30 dark:text-red-300'
                            : 'bg-green-50 text-green-700 dark:bg-green-900/30 dark:text-green-300'
                        }`}
                      >
                        {!limite ? 'Sin límite' : j.fueraDeLimite ? 'Fuera de límite' : 'Dentro del límite'}
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
