"use client";

import type { Serie } from "@/modules/monitoreo/analisis-datos.api";
import { COLORES, type Tema } from "./grafico";
import { fmtValor } from "./formato";
import type { OrigenLimites } from "./limites";

/** Alto del SVG: el mismo del gráfico, para que se lean lado a lado. */
const ALTO = 440;
const ANCHO = 300;
const ARRIBA = 40;
const ABAJO = 22;
const X_EJE = 34;
/** Las dos columnas: estándar a la izquierda, equipo a la derecha. */
const COLUMNAS = [
  { x0: 40, x1: 166 },
  { x0: 174, x1: 300 },
] as const;
/** Alto de una línea de rótulo, en px. */
const LINEA_ROTULO = 11;
/** Caracteres que caben en una línea de la columna a 10 px. */
const MAX_CARACTERES = 19;

interface Raya {
  nombres: string[];
  valor: number;
  color: string;
}

/** Junta en una sola raya los límites que valen lo mismo (STEL y Evacuación). */
function agrupar(
  items: Array<{ nombre: string; valor: number | null; color: string }>,
): Raya[] {
  const porValor = new Map<number, Raya>();
  for (const { nombre, valor, color } of items) {
    if (valor === null) continue;
    const r = porValor.get(valor);
    if (r) r.nombres.push(nombre);
    else porValor.set(valor, { nombres: [nombre], valor, color });
  }
  return [...porValor.values()];
}

/** Paso "redondo" (1, 2 o 5 × 10ⁿ) para unas cinco marcas. */
function paso(span: number): number {
  const bruto = Math.max(span, 1e-6) / 5;
  const exp = 10 ** Math.floor(Math.log10(bruto));
  const n = bruto / exp;
  return (n <= 1.5 ? 1 : n <= 3 ? 2 : n <= 7 ? 5 : 10) * exp;
}

/**
 * Los dos juegos de límites uno al lado del otro, a la misma escala, con lo
 * medido cruzando las dos columnas. El gráfico no puede hacerlo: en H₂S del
 * 24-08 el pico fue 0.67 ppm y los límites empiezan en 10, así que estirar su
 * eje hasta ellos aplastaba la curva contra el suelo. Aquí la curva no está:
 * solo el rango medido, y sí se ve que el Low del export queda por encima de
 * su High.
 */
export function ReglaLimites({
  serie,
  origen,
  tema,
}: {
  /** La serie con los límites del estándar (sin `serieConLimites`). */
  serie: Serie;
  origen: OrigenLimites;
  tema: Tema;
}) {
  const u = serie.umbral;
  const eq = u.equipo;
  if (!eq) return null;
  const c = COLORES[tema];
  const unidad = serie.unidad || u.unidad;

  const estandar = agrupar([
    { nombre: "Acción mín.", valor: u.limiteInferior, color: c.exposicion },
    { nombre: "Acción máx.", valor: u.limiteSuperior, color: c.exposicion },
    { nombre: "Evacuación", valor: u.evacuacion, color: c.limite },
    { nombre: "STEL", valor: u.stel, color: c.exposicion },
    { nombre: "TWA", valor: u.twa, color: c.exposicion },
  ]);
  const equipo = agrupar([
    { nombre: "Low Limit (mín.)", valor: eq.limiteInferior, color: c.limite },
    {
      nombre: "High Limit (máx.)",
      valor: eq.limiteSuperior,
      color: c.exposicion,
    },
    { nombre: "STEL", valor: eq.stel, color: c.exposicion },
    { nombre: "TWA", valor: eq.twa, color: c.exposicion },
  ]);
  const invertido =
    eq.limiteInferior !== null &&
    eq.limiteSuperior !== null &&
    eq.limiteInferior > eq.limiteSuperior;

  const medMin = serie.exposicion.minimo?.valor ?? null;
  const medMax = serie.exposicion.pico?.valor ?? null;

  const valores = [
    ...estandar.map((r) => r.valor),
    ...equipo.map((r) => r.valor),
    ...[medMin, medMax].filter((v): v is number => v !== null),
  ];
  if (valores.length === 0) return null;
  const vMin = Math.min(...valores);
  const vMax = Math.max(...valores);
  const margen = Math.max((vMax - vMin) * 0.08, 0.1);
  // Si todo está lejos del 0 (O₂), el eje empieza cerca de lo que se dibuja.
  let lo = vMin >= 0 && vMin < (vMax - vMin) * 0.6 ? 0 : vMin - margen;
  let hi = vMax + margen;
  const p = paso(hi - lo);
  lo = Math.floor(lo / p) * p;
  hi = Math.ceil(hi / p) * p;
  const y = (v: number) =>
    ARRIBA + ((hi - v) / (hi - lo)) * (ALTO - ARRIBA - ABAJO);
  const marcas: number[] = [];
  for (let v = lo; v <= hi + p / 2; v += p) marcas.push(Number(v.toFixed(6)));

  /**
   * Rótulos de una columna, empujados hacia arriba para que no se pisen. Cada
   * nombre va en su línea, y el valor en la suya si no cabe: «High Limit
   * (máx.) · TWA 10» se salía de la columna.
   */
  const rotulos = (rayas: Raya[]) => {
    const orden = [...rayas].sort((a, b) => a.valor - b.valor);
    let tope = Infinity;
    return orden.map((r) => {
      const lineas = r.nombres.map((n, i) => (i === 0 ? n : `· ${n}`));
      const valor = fmtValor(r.valor);
      const ultima = lineas.length - 1;
      if (lineas[ultima].length + 1 + valor.length > MAX_CARACTERES)
        lineas.push(valor);
      else lineas[ultima] += ` ${valor}`;
      const base = Math.min(y(r.valor) - 3, tope - 3);
      tope = base - lineas.length * LINEA_ROTULO;
      return { ...r, lineas, yRotulo: base };
    });
  };

  const columna = (
    rayas: Raya[],
    col: (typeof COLUMNAS)[number],
    titulo: string,
    activa: boolean,
    extra?: React.ReactNode,
  ) => (
    <g opacity={activa ? 1 : 0.6}>
      <rect
        x={col.x0}
        y={ARRIBA - 4}
        width={col.x1 - col.x0}
        height={ALTO - ARRIBA - ABAJO + 8}
        rx={4}
        fill={activa ? c.rango : "transparent"}
        fillOpacity={activa ? 0.35 : 0}
        stroke={activa ? c.promedio : c.grid}
        strokeWidth={1}
      />
      <text
        x={(col.x0 + col.x1) / 2}
        y={ARRIBA - 12}
        textAnchor="middle"
        fontSize={11}
        fontWeight={activa ? 700 : 500}
        fill={c.ink}
      >
        {titulo}
      </text>
      {extra}
      {rotulos(rayas).map((r) => (
        <g key={r.valor}>
          <line
            x1={col.x0}
            x2={col.x1}
            y1={y(r.valor)}
            y2={y(r.valor)}
            stroke={r.color}
            strokeDasharray="4 3"
          />
          <text x={col.x0 + 4} y={r.yRotulo} fontSize={10} fill={r.color}>
            {r.lineas.map((texto, i) => (
              <tspan
                key={i}
                x={col.x0 + 4}
                y={r.yRotulo - (r.lineas.length - 1 - i) * LINEA_ROTULO}
              >
                {texto}
              </tspan>
            ))}
          </text>
        </g>
      ))}
    </g>
  );

  const [est, equ] = COLUMNAS;
  return (
    <figure className="flex w-full shrink-0 flex-col gap-1 lg:w-[300px]">
      <svg
        viewBox={`0 0 ${ANCHO} ${ALTO}`}
        className="h-auto w-full"
        role="img"
        aria-label={`Límites del estándar y del equipo a la misma escala, en ${unidad}`}
      >
        <text x={0} y={12} fontSize={10} fill={c.eje}>
          {unidad} · misma escala
        </text>
        {marcas.map((m) => (
          <g key={m}>
            <line
              x1={X_EJE}
              x2={ANCHO}
              y1={y(m)}
              y2={y(m)}
              stroke={c.grid}
              strokeWidth={1}
            />
            <text
              x={X_EJE - 4}
              y={y(m) + 3}
              textAnchor="end"
              fontSize={10}
              fill={c.eje}
            >
              {fmtValor(m)}
            </text>
          </g>
        ))}
        {/* Lo medido cruza las dos columnas: la distancia hasta cada raya es
            el margen que quedó con cada juego. Va debajo de las rayas y
            translúcido: en O₂ tapaba el rótulo de Acción mín. */}
        {medMin !== null && medMax !== null && (
          <g>
            <rect
              x={est.x0}
              y={y(medMax)}
              width={equ.x1 - est.x0}
              height={Math.max(2, y(medMin) - y(medMax))}
              fill={c.promedio}
              opacity={y(medMin) - y(medMax) > 4 ? 0.3 : 0.9}
            />
            {[medMax, medMin].map((v, i) => (
              <line
                key={i}
                x1={est.x0}
                x2={equ.x1}
                y1={y(v)}
                y2={y(v)}
                stroke={c.promedio}
                strokeWidth={1.5}
              />
            ))}
          </g>
        )}
        {columna(estandar, est, "Estándar de la mina", origen === "norma")}
        {columna(
          equipo,
          equ,
          "Equipo (export)",
          origen === "equipo",
          invertido && (
            <g>
              <rect
                x={equ.x0}
                y={y(eq.limiteInferior!)}
                width={equ.x1 - equ.x0}
                height={y(eq.limiteSuperior!) - y(eq.limiteInferior!)}
                fill={c.invertido}
                stroke={c.invertidoBorde}
                strokeDasharray="3 3"
              />
              <text
                x={(equ.x0 + equ.x1) / 2}
                y={(y(eq.limiteInferior!) + y(eq.limiteSuperior!)) / 2}
                textAnchor="middle"
                fontSize={10}
                fontWeight={700}
                fill={c.invertidoBorde}
              >
                <tspan x={(equ.x0 + equ.x1) / 2} dy={-4}>
                  Invertido:
                </tspan>
                <tspan x={(equ.x0 + equ.x1) / 2} dy={13}>
                  mín. sobre máx.
                </tspan>
              </text>
            </g>
          ),
        )}
      </svg>
      <figcaption className="text-[11px] leading-snug text-[var(--lg-on-surface-variant)]">
        <span
          className="mr-1 inline-block h-2 w-3 align-middle"
          style={{ background: c.promedio }}
        />
        Lo medido: {fmtValor(medMin)}–{fmtValor(medMax)} {unidad}. Los dos
        juegos de límites a la misma escala; el resaltado es el que dibuja el
        gráfico.
        {invertido && (
          <>
            {" "}
            La franja violeta es el tramo entre el High Limit y el Low Limit del
            export: el mínimo queda por encima del máximo.
          </>
        )}
      </figcaption>
    </figure>
  );
}
