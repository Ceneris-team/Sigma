"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { IconChartHistogram, IconRefresh } from "@tabler/icons-react";
import { getErrorMessage } from "@/lib/api";
import {
  eliminarImportacion,
  guardarJustificacion,
  importarExcel,
  obtenerResumen,
  obtenerSerie,
  type AlertaImportacion,
  type HoraAgregada,
  type Resumen,
  type Serie,
  type SerieDisponible,
  type Umbral,
} from "@/modules/monitoreo/analisis-datos.api";
import { useTheme } from "@/modules/theme/ThemeContext";
import {
  CvEsqueleto,
  CvError,
  CvPanelHero,
  CvVacio,
} from "@/components/cerro-verde/CvPanelUi";
import { EChart, type EChartOption } from "@/components/cerro-verde/EChart";
import type { LineSeriesOption } from "echarts/charts";
import {
  aFecha,
  escaparHtml,
  fmtCambio,
  fmtDia,
  fmtEntero,
  fmtHora,
  fmtMinutos,
  fmtValor,
  gasLabel,
} from "./formato";
import {
  Aviso,
  Colapsable,
  Tarjeta,
  btnSecundario,
  type EscalaEje,
} from "./ui";
import { EstadoVacio } from "./EstadoVacio";
import { ListaImportaciones } from "./ListaImportaciones";
import { BarraFiltros } from "./BarraFiltros";
import { BannerPeligro } from "./BannerPeligro";
import { KpiGrid } from "./KpiGrid";
import { TablaHoras, type EdicionJust, type FilaTabla } from "./TablaHoras";
import { ModalAlertaImportacion } from "./ModalAlertaImportacion";
import {
  COLOR_MINIMO,
  COLOR_PELIGRO,
  COLOR_PICO,
  calloutPico,
  desviacion,
  serieAlertas,
  tooltipMarcadores,
  type ContextoMarcador,
  type MarkPointItem,
  type PuntoPeligro,
} from "./marcadores";

/**
 * "Análisis de datos" (Cerro Verde): seguimiento en el tiempo de las lecturas
 * de detectores de gases importadas del export de Blackline o Crowcon. El
 * backend lleva las lecturas a una malla de 5 min (12 puntos por hora) y
 * agrega hora a hora en SQL; aquí solo se elige la serie, se dibuja y se
 * editan los límites. La presentación vive en los archivos vecinos
 * (EstadoVacio, BarraFiltros, KpiGrid, BannerPeligro, TablaHoras, ui).
 */

/** Colores validados en ambos fondos (#ffffff y #192121); no cambiar a ojo. */
const COLORES = {
  light: {
    promedio: "#2a78d6",
    maximo: "#c2410c",
    minimo: "#0f766e",
    puntos: "#898781",
    limite: "#dc2626",
    exposicion: "#b45309",
    banda: "rgba(12, 163, 12, 0.08)",
    rango: "rgba(42, 120, 214, 0.14)",
    grid: "#e5e7eb",
    eje: "#6b7280",
    ink: "#111827",
    fondoTooltip: "#ffffff",
  },
  dark: {
    promedio: "#5aa2f0",
    maximo: "#fb923c",
    minimo: "#2dd4bf",
    puntos: "#8fa3a3",
    limite: "#f87171",
    exposicion: "#fbbf24",
    banda: "rgba(12, 163, 12, 0.12)",
    rango: "rgba(90, 162, 240, 0.18)",
    grid: "#2c3435",
    eje: "#8fa3a3",
    ink: "#dce4e4",
    fondoTooltip: "#232b2c",
  },
};

// ── Clave de lectura del gráfico ─────────────────────────────────────────────

/** Muestra de color/trazo para la clave. */
function Muestra({
  tipo,
  color,
}: {
  tipo:
    | "linea"
    | "pin"
    | "punto"
    | "raya"
    | "rayaPunteada"
    | "punteada"
    | "area";
  color: string;
}) {
  switch (tipo) {
    case "linea":
      return (
        <span
          className="inline-block h-0.5 w-5 rounded"
          style={{ background: color }}
        />
      );
    case "punteada":
      return (
        <span
          className="inline-block w-5 border-t-2 border-dashed"
          style={{ borderColor: color }}
        />
      );
    case "raya":
      return (
        <span
          className="inline-block h-4 w-0.5"
          style={{ background: color }}
        />
      );
    case "rayaPunteada":
      return (
        <span
          className="inline-block h-4 border-l-2 border-dotted"
          style={{ borderColor: color }}
        />
      );
    case "pin":
      return (
        <span
          className="inline-block h-3 w-3 rounded-full rounded-bl-none"
          style={{ background: color, transform: "rotate(-45deg)" }}
        />
      );
    case "punto":
      return (
        <span
          className="inline-block h-2.5 w-2.5 rounded-full"
          style={{ background: color }}
        />
      );
    case "area":
      return (
        <span
          className="inline-block h-3 w-5 rounded-sm border"
          style={{ background: color, borderColor: "rgba(12,163,12,0.5)" }}
        />
      );
  }
}

/** Qué significa cada color y trazo del gráfico, con los mismos colores del tema. */
function ClaveGrafico({
  vista,
  theme,
  umbral,
  aplicaExposicion,
}: {
  vista: Vista;
  theme: "light" | "dark";
  umbral: Umbral;
  aplicaExposicion: boolean;
}) {
  const c = COLORES[theme];
  const hayLimites =
    umbral.limiteInferior !== null || umbral.limiteSuperior !== null;
  const items: Array<{ muestra: React.ReactNode; texto: string }> =
    vista !== "horas"
      ? [
          {
            muestra: <Muestra tipo="linea" color={c.promedio} />,
            texto: "Concentración por intervalo de 5 min (12 por hora)",
          },
          {
            muestra: <Muestra tipo="pin" color={COLOR_PICO} />,
            texto: "▲ Máx: pico de la serie; picos locales solo con su valor",
          },
          ...(umbral.limiteInferior !== null
            ? [
                {
                  muestra: <Muestra tipo="pin" color={COLOR_MINIMO} />,
                  texto: "▼ Mín: intervalo mínimo de la serie",
                },
              ]
            : []),
          ...(hayLimites
            ? [
                {
                  muestra: <Muestra tipo="punto" color={COLOR_PELIGRO} />,
                  texto:
                    "Fuera de límite: punto pulsante; el más crítico con etiqueta ⚠ PELIGRO",
                },
              ]
            : []),
        ]
      : [
          {
            muestra: <Muestra tipo="linea" color={c.promedio} />,
            texto: "Promedio de la hora (de sus intervalos de 5 min)",
          },
          {
            muestra: <Muestra tipo="linea" color={c.maximo} />,
            texto: "Máximo de la hora",
          },
          {
            muestra: <Muestra tipo="punteada" color={c.minimo} />,
            texto: "Mínimo de la hora",
          },
          {
            muestra: <Muestra tipo="area" color={c.rango} />,
            texto: "Rango mín–máx de la hora",
          },
          {
            muestra: <Muestra tipo="linea" color={c.puntos} />,
            texto: "Trazo tenue: lecturas de 5 min detrás de las agregadas",
          },
          {
            muestra: <Muestra tipo="pin" color={COLOR_PICO} />,
            texto: "▲ Máx: pico de la serie; picos locales solo con su valor",
          },
          ...(umbral.limiteInferior !== null
            ? [
                {
                  muestra: <Muestra tipo="pin" color={COLOR_MINIMO} />,
                  texto: "▼ Mín: mínimo de la serie",
                },
              ]
            : []),
          ...(hayLimites
            ? [
                {
                  muestra: <Muestra tipo="punto" color={COLOR_PELIGRO} />,
                  texto:
                    "Hora fuera de límite: punto pulsante; la más crítica con etiqueta ⚠ PELIGRO",
                },
              ]
            : []),
          {
            muestra: <Muestra tipo="pin" color={c.exposicion} />,
            texto: "Punto de inflexión (Δ vs. hora previa)",
          },
        ];
  if (hayLimites)
    items.push({
      muestra: <Muestra tipo="punteada" color={c.limite} />,
      texto: "Límite inferior / superior",
    });
  if (umbral.stel !== null || umbral.twa !== null)
    items.push({
      muestra: <Muestra tipo="punteada" color={c.exposicion} />,
      texto: "STEL / TWA de referencia (límite)",
    });
  if (aplicaExposicion)
    items.push({
      muestra: <Muestra tipo="area" color={c.exposicion} />,
      texto:
        "Ventana medida: cuarto de hora del STEL y día del TWA, con su valor",
    });
  if (umbral.limiteInferior !== null && umbral.limiteSuperior !== null)
    items.push({
      muestra: <Muestra tipo="area" color={c.banda} />,
      texto: "Banda segura (entre límites)",
    });
  if (vista !== "horas") {
    items.push({
      muestra: <Muestra tipo="raya" color={c.eje} />,
      texto: "Cambio de día",
    });
    items.push({
      muestra: <Muestra tipo="rayaPunteada" color={c.eje} />,
      texto: "Periodo sin medición de más de 1 h (corta la línea)",
    });
  } else {
    items.push({
      muestra: <Muestra tipo="raya" color={c.eje} />,
      texto: "Cambio de día",
    });
    items.push({
      muestra: <Muestra tipo="rayaPunteada" color={c.eje} />,
      texto: "Horas sin medición (cortan la línea)",
    });
  }
  return (
    <ul className="flex flex-wrap gap-x-5 gap-y-1.5 text-[11px] text-[var(--lg-on-surface-variant)]">
      {items.map((i) => (
        <li key={i.texto} className="inline-flex items-center gap-2">
          <span className="inline-flex w-5 items-center justify-center">
            {i.muestra}
          </span>
          {i.texto}
        </li>
      ))}
    </ul>
  );
}

// ── Opción del gráfico ───────────────────────────────────────────────────────

type Vista = "intervalos" | "horas";

/**
 * Escala del eje Y:
 * - "limites": dato + límites del gas (se ve la banda completa).
 * - "datos": solo el dato medido.
 * - "variacion": el grueso del dato (percentiles 10–90) ampliado, para ver
 *   subidas y caídas pequeñas; lo que queda fuera se anuncia en el borde,
 *   salvo las lecturas fuera de límite, que siempre entran en el eje.
 */

/** Rango del eje Y según la escala elegida. */
function rangoEje(
  valores: number[],
  u: Umbral,
  escala: EscalaEje,
): { yMin: number; yMax: number } {
  if (escala === "variacion" && valores.length >= 4) {
    const orden = [...valores].sort((a, b) => a - b);
    const q = (pct: number) => orden[Math.round(pct * (orden.length - 1))];
    let lo = q(0.1);
    let hi = q(0.9);
    if (hi - lo < 0.05) {
      const m = (hi + lo) / 2;
      lo = m - 0.05;
      hi = m + 0.05;
    }
    const margen = (hi - lo) * 0.35;
    lo -= margen;
    hi += margen;
    // Una salida de la banda segura nunca se oculta: el eje se abre hasta la
    // lectura fuera de límite y el límite que cruza, para ver la caída o
    // subida completa (la variación fina queda para el zoom vertical).
    const bajo = valores.filter(
      (v) => u.limiteInferior !== null && v < u.limiteInferior,
    );
    const sobre = valores.filter(
      (v) => u.limiteSuperior !== null && v > u.limiteSuperior,
    );
    if (bajo.length) lo = Math.min(lo, Math.min(...bajo) - (hi - lo) * 0.08);
    if (sobre.length) hi = Math.max(hi, Math.max(...sobre) + (hi - lo) * 0.08);
    return {
      yMin: Math.floor(lo * 100) / 100,
      yMax: Math.ceil(hi * 100) / 100,
    };
  }
  let yMin = Math.min(...valores);
  let yMax = Math.max(...valores);
  if (escala === "limites") {
    for (const l of [u.limiteInferior, u.limiteSuperior, u.stel, u.twa]) {
      if (l !== null) {
        yMin = Math.min(yMin, l);
        yMax = Math.max(yMax, l);
      }
    }
  }
  const margen = Math.max((yMax - yMin) * 0.12, 0.1);
  return {
    yMin: Math.floor((yMin - margen) * 10) / 10,
    yMax: Math.ceil((yMax + margen) * 10) / 10,
  };
}

/**
 * Lo que la escala dejó fuera del eje (límites o el pico/mínimo de la serie),
 * anunciado en el borde para que nunca se pierda de vista.
 */
function avisosFueraDeEje(
  serie: Serie,
  unidad: string,
  yMin: number,
  yMax: number,
  colores: (typeof COLORES)["light"],
): MarkLineData {
  const u = serie.umbral;
  // Un solo rótulo por borde (los tramos van en rich text con su color) para
  // que límite y pico/mínimo no se pisen cuando ambos quedan fuera.
  const bordes: Record<
    "arriba" | "abajo",
    Array<{ texto: string; color: string }>
  > = { arriba: [], abajo: [] };
  const fuera = (v: number) =>
    (u.limiteSuperior !== null && v > u.limiteSuperior) ||
    (u.limiteInferior !== null && v < u.limiteInferior);
  if (u.limiteSuperior !== null && u.limiteSuperior > yMax)
    bordes.arriba.push({
      texto: `Límite superior ${fmtValor(u.limiteSuperior)} ${unidad}`,
      color: colores.limite,
    });
  const pico = serie.exposicion.pico;
  if (pico && pico.valor > yMax)
    bordes.arriba.push({
      texto: `${fuera(pico.valor) ? "PELIGRO" : "Pico"} ${fmtValor(pico.valor)} ${unidad} · ${fmtHora(pico.hora)}`,
      color: fuera(pico.valor) ? colores.limite : colores.maximo,
    });
  if (u.limiteInferior !== null && u.limiteInferior < yMin)
    bordes.abajo.push({
      texto: `Límite inferior ${fmtValor(u.limiteInferior)} ${unidad}`,
      color: colores.limite,
    });
  const minimo = serie.exposicion.minimo;
  if (minimo && minimo.valor < yMin)
    bordes.abajo.push({
      texto: `${fuera(minimo.valor) ? "PELIGRO" : "Mínimo"} ${fmtValor(minimo.valor)} ${unidad} · ${fmtHora(minimo.hora)}`,
      color: fuera(minimo.valor) ? colores.limite : colores.minimo,
    });

  const avisos: MarkLineData = [];
  for (const borde of ["arriba", "abajo"] as const) {
    const tramos = bordes[borde];
    if (tramos.length === 0) continue;
    const flecha = borde === "arriba" ? "▲" : "▼";
    const rich = Object.fromEntries(
      tramos.map((tr, k) => [
        `t${k}`,
        { color: tr.color, fontSize: 10, fontWeight: "bold" as const },
      ]),
    );
    avisos.push({
      name: "fuera del eje",
      yAxis: borde === "arriba" ? yMax : yMin,
      lineStyle: {
        color: tramos[0].color,
        type: "dotted",
        width: 1,
        opacity: 0.7,
      },
      label: {
        show: true,
        formatter:
          `{t0|${flecha} Fuera del eje: }` +
          tramos.map((tr, k) => `{t${k}|${tr.texto}}`).join("{t0| · }"),
        position: borde === "arriba" ? "insideEndBottom" : "insideEndTop",
        rich,
      },
    });
  }
  return avisos;
}

function lineasLimite(
  u: Umbral,
  unidad: string,
  colores: (typeof COLORES)["light"],
): MarkLineData {
  const limites: MarkLineData = [];
  const agregar = (nombre: string, valor: number | null, color: string) => {
    if (valor === null) return;
    limites.push({
      name: `${nombre} ${fmtValor(valor)} ${unidad}`,
      yAxis: valor,
      lineStyle: { color, type: "dashed", width: 1.5 },
      label: {
        show: true,
        formatter: "{b}",
        position: "insideEndTop",
        color,
        fontSize: 11,
      },
    });
  };
  agregar("Límite inferior", u.limiteInferior, colores.limite);
  agregar("Límite superior", u.limiteSuperior, colores.limite);
  agregar("STEL", u.stel, colores.exposicion);
  agregar("TWA", u.twa, colores.exposicion);
  return limites;
}

/** Máximos locales de una serie de valores (índices), los `n` más altos,
 *  separados al menos `separacion` puntos para que los pines no se encimen. */
/** Último índice cuya etiqueta ISO es ≤ `iso` (las etiquetas van ordenadas). */
function indiceHasta(etiquetas: string[], iso: string): number {
  let r = -1;
  for (let i = 0; i < etiquetas.length; i++) {
    if (etiquetas[i] <= iso) r = i;
    else break;
  }
  return r;
}

/**
 * Ventanas de exposición medidas en la serie: el cuarto de hora del STEL y el
 * día del TWA, sombreados con su valor. Solo si el gas se evalúa por
 * exposición y el backend las calculó.
 */
function areasExposicion(
  serie: Serie,
  etiquetas: string[],
  unidad: string,
  colores: (typeof COLORES)["light"],
): MarkAreaData {
  const expo = serie.exposicion;
  const areas: MarkAreaData = [];
  if (!expo.aplicaExposicion) return areas;
  const etiqueta = (texto: string) => ({
    show: true,
    formatter: texto,
    position: "insideTop" as const,
    color: colores.exposicion,
    fontSize: 10,
    fontWeight: "bold" as const,
  });
  if (expo.twa) {
    const i0 = etiquetas.findIndex((e) => e.startsWith(expo.twa!.fecha));
    const i1 = indiceHasta(etiquetas, `${expo.twa.fecha}T23:59:59`);
    if (i0 >= 0 && i1 >= i0)
      areas.push([
        {
          xAxis: i0,
          name: "TWA",
          itemStyle: { color: colores.exposicion, opacity: 0.06 },
          label: etiqueta(
            `TWA 8 h · ${fmtDia(expo.twa.fecha)} · ${fmtValor(expo.twa.valor)} ${unidad}${expo.twa.confiable ? "" : " (parcial)"}`,
          ),
        },
        { xAxis: i1 },
      ]);
  }
  if (expo.stel) {
    const fin = new Date(aFecha(expo.stel.inicio).getTime() + 15 * 60000 - 1);
    const i0 = Math.max(0, indiceHasta(etiquetas, expo.stel.inicio));
    const i1 = indiceHasta(etiquetas, isoLocal(fin));
    if (i1 >= i0)
      areas.push([
        {
          xAxis: i0,
          name: "STEL",
          itemStyle: { color: colores.exposicion, opacity: 0.22 },
          label: etiqueta(
            `STEL 15 min · ${fmtValor(expo.stel.valor)} ${unidad}${expo.stel.confiable ? "" : " (parcial)"}`,
          ),
        },
        { xAxis: i1 },
      ]);
  }
  return areas;
}

/** Date → `YYYY-MM-DDTHH:mm:ss` en hora local, el mismo formato que usa el backend. */
function isoLocal(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

function indicesPicos(
  valores: number[],
  n: number,
  separacion = 1,
  prominenciaMin = 0,
): number[] {
  const candidatos: number[] = [];
  for (let i = 0; i < valores.length; i++) {
    const v = valores[i];
    const prev = valores[i - 1] ?? -Infinity;
    const next = valores[i + 1] ?? -Infinity;
    if (
      v >= prev &&
      v >= next &&
      (v > prev || v > next || valores.length === 1)
    ) {
      // Prominencia: cuánto sobresale del punto más bajo a cada lado dentro
      // de la separación (un "pico" de 0.03 sobre una línea plana no se rotula).
      const ventana = valores
        .slice(Math.max(0, i - separacion), i + separacion + 1)
        .filter((x) => Number.isFinite(x));
      const base = Math.min(...ventana);
      if (v - base >= prominenciaMin) candidatos.push(i);
    }
  }
  candidatos.sort((a, b) => valores[b] - valores[a]);
  const picos: number[] = [];
  for (const i of candidatos) {
    if (picos.length >= n) break;
    if (picos.every((p) => Math.abs(p - i) >= separacion)) picos.push(i);
  }
  return picos;
}

/**
 * Vista "Cada 5 min": la gráfica de Blackline sobre su malla de 5 min (12
 * puntos por hora); cada punto es el promedio de las lecturas de su intervalo.
 * Los intervalos sin lectura no ocupan sitio; un periodo sin medición > 1 h
 * corta la línea y se marca con raya punteada. Rotula los límites y pone el
 * valor sobre los picos.
 */
function construirOpcionIntervalos(
  serie: Serie,
  theme: "light" | "dark",
  unidad: string,
  escala: EscalaEje,
): EChartOption {
  const colores = COLORES[theme];
  const u = serie.umbral;
  const cadencia = serie.cadenciaMin;

  // Solo los intervalos con dato ocupan sitio, igual que en el gráfico de
  // Blackline.
  const fuente: Array<[string, number]> = serie.intervalos.filter(
    (p): p is [string, number] => p[1] !== null,
  );

  // Un periodo sin medición > 1 h corta la línea (un null) y se marca con
  // raya punteada. Las etiquetas se espacian para que no se solapen.
  const puntos: Array<[string, number | null]> = [];
  const huecos: MarkLineData = [];
  const separacionEtiqueta = Math.max(3, Math.round(fuente.length * 0.03));
  let ultimaEtiqueta = -Infinity;
  for (let i = 0; i < fuente.length; i++) {
    const [iso, v] = fuente[i];
    if (i > 0) {
      const dif =
        (aFecha(iso).getTime() - aFecha(fuente[i - 1][0]).getTime()) / 60000;
      const sinMedicion = dif - cadencia;
      if (sinMedicion > 60) {
        puntos.push([iso, null]);
        const conEtiqueta =
          puntos.length - ultimaEtiqueta >= separacionEtiqueta;
        if (conEtiqueta) ultimaEtiqueta = puntos.length;
        huecos.push({
          xAxis: puntos.length,
          name: `sin medición ${fmtMinutos(sinMedicion)}`,
          lineStyle: { color: colores.eje, type: "dotted", width: 1 },
          label: {
            show: conEtiqueta,
            formatter: "{b}",
            position: "insideStartTop",
            color: colores.eje,
            fontSize: 10,
          },
        });
      }
    }
    puntos.push([iso, v]);
  }

  // Cada categoría es el inicio del intervalo (único); la etiqueta visible se
  // reduce a HH:mm y la fecha va en los divisores de día.
  const etiquetas = puntos.map(([iso]) => iso);
  const soloHora = (iso: string) => iso.slice(11, 16);

  // Divisor de día: raya vertical en el primer intervalo de cada día, con la
  // fecha corta como etiqueta en el extremo superior.
  const divisoresDia: MarkLineData = [];
  for (let i = 0; i < puntos.length; i++) {
    if (
      i === 0 ||
      puntos[i][0].slice(0, 10) !== puntos[i - 1][0].slice(0, 10)
    ) {
      divisoresDia.push({
        xAxis: i,
        name: aFecha(puntos[i][0]).toLocaleDateString("es-PE", {
          day: "2-digit",
          month: "short",
        }),
        lineStyle: {
          color: colores.eje,
          type: "solid",
          width: 1,
          opacity: 0.6,
        },
        label: {
          show: true,
          formatter: "{b}",
          position: "end",
          color: colores.ink,
          fontSize: 11,
          fontWeight: "bold",
        },
      });
    }
  }
  const valores = puntos.map(([, v]) => v);
  const conDato = valores.filter((v): v is number => v !== null);
  const { yMin, yMax } = rangoEje(conDato, u, escala);

  // Pines de pico separados al menos un 4 % del ancho de la serie (los nulls
  // se tratan como -∞ para que no cuenten como máximo local).
  const valoresPicos = valores.map((v) =>
    v === null ? Number.NEGATIVE_INFINITY : v,
  );
  const etiquetasIntervalos = puntos.map(([iso]) => iso);
  const ctxMarcador: ContextoMarcador = {
    theme,
    ink: colores.ink,
    yMin,
    yMax,
    largo: puntos.length,
    umbral: u,
    unidad,
  };
  // Los intervalos fuera de límite van a la serie de alertas (anillo
  // pulsante; callout solo en el más crítico); picos y mínimo dentro de
  // límites llevan callout informativo.
  const dentro = (v: number) => desviacion(v, u) === null;
  const puntosPeligro: PuntoPeligro[] = valores.flatMap((v, i) =>
    v !== null && !dentro(v)
      ? [{ coord: [i, v], valor: v, hora: puntos[i][0] }]
      : [],
  );
  const pico = serie.exposicion.pico;
  const indicePicoGlobal = pico
    ? indiceHasta(etiquetasIntervalos, pico.hora)
    : -1;
  const callouts: MarkPointItem[] = [];
  const valoresVistos = new Set<string>(pico ? [fmtValor(pico.valor)] : []);
  if (
    pico &&
    indicePicoGlobal >= 0 &&
    valores[indicePicoGlobal] !== null &&
    dentro(pico.valor)
  )
    callouts.push(
      ...calloutPico(
        ctxMarcador,
        [indicePicoGlobal, valores[indicePicoGlobal] as number],
        pico.valor,
        {
          titulo: "Máx",
          hora: pico.hora,
        },
      ),
    );
  indicesPicos(
    valoresPicos,
    3,
    Math.max(2, Math.round(valores.length * 0.04)),
    (yMax - yMin) * 0.03,
  )
    .filter(
      (i) =>
        i !== indicePicoGlobal &&
        valores[i] !== null &&
        dentro(valores[i] as number) &&
        // Un pico local con el mismo valor mostrado que otro callout no aporta.
        !valoresVistos.has(fmtValor(valores[i] as number)) &&
        valoresVistos.add(fmtValor(valores[i] as number)),
    )
    .forEach((i) =>
      callouts.push(
        ...calloutPico(
          ctxMarcador,
          [i, valores[i] as number],
          valores[i] as number,
          {
            titulo: null,
            hora: puntos[i][0],
          },
        ),
      ),
    );
  if (u.limiteInferior !== null && conDato.length > 0) {
    const i = valores.indexOf(Math.min(...conDato));
    const v = valores[i] as number;
    if (dentro(v))
      callouts.push(
        ...calloutPico(ctxMarcador, [i, v], v, {
          titulo: "Mín",
          hora: puntos[i][0],
        }),
      );
  }
  const alertas = serieAlertas(ctxMarcador, puntosPeligro);

  const areasIntervalos: MarkAreaData = [
    ...(u.limiteInferior !== null && u.limiteSuperior !== null
      ? [
          [
            {
              yAxis: u.limiteInferior,
              name: "Banda segura",
              itemStyle: { color: colores.banda },
              label: {
                position: "insideBottomLeft",
                color: colores.eje,
                fontSize: 10,
              },
            },
            { yAxis: u.limiteSuperior },
          ] as MarkAreaData[number],
        ]
      : []),
    ...areasExposicion(serie, etiquetasIntervalos, unidad, colores),
  ];

  // Intervalos fuera de límite en rojo.
  const fuera = (v: number | null) =>
    v !== null &&
    ((u.limiteSuperior !== null && v > u.limiteSuperior) ||
      (u.limiteInferior !== null && v < u.limiteInferior));

  const nombreSerie = `${gasLabel(serie.gas)} (${unidad}) · cada ${cadencia} min`;

  return {
    animation: false,
    grid: { left: 56, right: 40, top: 64, bottom: 64 },
    legend: {
      data: [nombreSerie],
      top: 4,
      textStyle: { color: colores.ink, fontSize: 12 },
      icon: "circle",
      itemWidth: 8,
      itemHeight: 8,
    },
    tooltip: {
      trigger: "axis",
      backgroundColor: colores.fondoTooltip,
      borderColor: colores.grid,
      textStyle: { color: colores.ink, fontSize: 12 },
      axisPointer: {
        type: "cross",
        label: {
          backgroundColor: colores.eje,
          formatter: (p: { axisDimension: string; value: unknown }) =>
            p.axisDimension === "x"
              ? fmtHora(String(p.value))
              : fmtValor(Number(p.value)),
        },
      },
      formatter: (params: unknown) => {
        const lista = (Array.isArray(params) ? params : [params]) as Array<{
          dataIndex: number;
        }>;
        if (lista.length === 0) return "";
        const [iso, v] = puntos[lista[0].dataIndex];
        const inicio = aFecha(iso);
        const fecha = inicio.toLocaleString("es-PE", {
          day: "2-digit",
          month: "short",
          year: "numeric",
          hour: "2-digit",
          minute: "2-digit",
          hour12: false,
        });
        const finIntervalo = new Date(
          inicio.getTime() + cadencia * 60000,
        ).toLocaleTimeString("es-PE", {
          hour: "2-digit",
          minute: "2-digit",
          hour12: false,
        });
        const cabecera = `${fecha} – ${finIntervalo}`;
        if (v === null) return `<b>${cabecera}</b><br/>Periodo sin medición`;
        const estado = fuera(v)
          ? '<br/><span style="color:#dc2626">Fuera de límite</span>'
          : "";
        return `<b>${cabecera}</b><br/>${gasLabel(serie.gas)}: <b>${fmtValor(v)} ${unidad}</b>${estado}`;
      },
    },
    xAxis: {
      type: "category",
      data: etiquetas,
      boundaryGap: false,
      axisLine: { lineStyle: { color: colores.grid } },
      axisTick: { alignWithLabel: true },
      // Horizontal, solo HH:mm; ECharts decide cuántas caben sin solaparse.
      axisLabel: {
        color: colores.eje,
        fontSize: 11,
        rotate: 0,
        interval: "auto",
        hideOverlap: true,
        formatter: (v: string) => soloHora(v),
      },
      splitLine: { show: false },
    },
    yAxis: {
      type: "value",
      min: yMin,
      max: yMax,
      name: unidad,
      nameTextStyle: { color: colores.eje, fontSize: 11, align: "right" },
      axisLabel: { color: colores.eje, fontSize: 11 },
      splitLine: { lineStyle: { color: colores.grid, type: "dashed" } },
    },
    dataZoom: [
      { type: "inside", xAxisIndex: 0 },
      {
        type: "slider",
        xAxisIndex: 0,
        height: 22,
        bottom: 12,
        borderColor: colores.grid,
        textStyle: { color: colores.eje, fontSize: 10 },
      },
      // Eje Y: rueda con Shift, o la barra vertical de la derecha, para ver la
      // variación fina cuando la serie es casi plana frente a los límites.
      {
        type: "inside",
        yAxisIndex: 0,
        zoomOnMouseWheel: "shift",
        moveOnMouseMove: false,
        moveOnMouseWheel: false,
      },
      {
        type: "slider",
        yAxisIndex: 0,
        width: 14,
        right: 8,
        borderColor: colores.grid,
        textStyle: { color: colores.eje, fontSize: 10 },
        showDetail: false,
      },
    ],
    series: [
      {
        name: nombreSerie,
        type: "line",
        connectNulls: false,
        data: valores.map((v) => ({
          value: v,
          itemStyle: fuera(v)
            ? { color: colores.limite, borderColor: colores.limite }
            : undefined,
        })),
        showSymbol: true,
        symbolSize: 4,
        lineStyle: { width: 1.5, color: colores.promedio },
        itemStyle: { color: colores.promedio },
        areaStyle: { color: colores.promedio, opacity: 0.08 },
        markLine: {
          silent: true,
          symbol: "none",
          data: [
            ...lineasLimite(u, unidad, colores),
            ...avisosFueraDeEje(serie, unidad, yMin, yMax, colores),
            ...divisoresDia,
            ...huecos,
          ],
        },
        markArea: areasIntervalos.length
          ? { silent: true, data: areasIntervalos }
          : undefined,
        markPoint: callouts.length
          ? { data: callouts, tooltip: tooltipMarcadores }
          : undefined,
      },
      ...(alertas ? [alertas] : []),
    ],
  };
}

/** Vista "Por hora": mínimo, promedio y máximo por hora; los huecos cortan la línea. */
function construirOpcionHoras(
  serie: Serie,
  theme: "light" | "dark",
  unidad: string,
  escala: EscalaEje,
  verLecturas: boolean,
): EChartOption {
  const colores = COLORES[theme];
  const u = serie.umbral;
  // Solo las horas con dato ocupan sitio; una racha de horas vacías se
  // comprime a una posición nula (corte) con raya punteada y su duración.
  const filas: Array<HoraAgregada | null> = [];
  const huecos: MarkLineData = [];
  const conDato = serie.horas.filter((h) => h.lecturas > 0);
  const separacionEtiqueta = Math.max(3, Math.round(conDato.length * 0.03));
  let ultimaEtiqueta = -Infinity;
  for (let i = 0; i < conDato.length; i++) {
    if (i > 0) {
      const vacias =
        Math.round(
          (aFecha(conDato[i].hora).getTime() -
            aFecha(conDato[i - 1].hora).getTime()) /
            3600000,
        ) - 1;
      if (vacias > 0) {
        filas.push(null);
        const conEtiqueta =
          vacias >= 2 && filas.length - ultimaEtiqueta >= separacionEtiqueta;
        if (conEtiqueta) ultimaEtiqueta = filas.length;
        huecos.push({
          xAxis: filas.length - 1,
          name: `sin medición ${fmtMinutos(vacias * 60)}`,
          lineStyle: { color: colores.eje, type: "dotted", width: 1 },
          label: {
            show: conEtiqueta,
            formatter: "{b}",
            position: "insideStartTop",
            color: colores.eje,
            fontSize: 10,
          },
        });
      }
    }
    filas.push(conDato[i]);
  }
  const etiquetas = filas.map((h, i) => h?.hora ?? `hueco-${i}`);
  const indice = new Map(
    filas.flatMap((h, i) => (h ? [[h.hora, i] as const] : [])),
  );
  const datosMin = filas.map((h) => h?.minimo ?? null);
  const datosProm = filas.map((h) => h?.promedio ?? null);
  const datosMax = filas.map((h) => h?.maximo ?? null);

  const divisoresDia: MarkLineData = [];
  let ultimoDivisor = -Infinity;
  for (let i = 0; i < filas.length; i++) {
    const h = filas[i];
    if (!h) continue;
    const previa = filas
      .slice(0, i)
      .reverse()
      .find((f) => f !== null);
    if (!previa || previa.hora.slice(0, 10) !== h.hora.slice(0, 10)) {
      const conEtiqueta =
        i - ultimoDivisor >= Math.max(4, Math.round(filas.length * 0.05));
      if (conEtiqueta) ultimoDivisor = i;
      divisoresDia.push({
        xAxis: i,
        name: aFecha(h.hora).toLocaleDateString("es-PE", {
          day: "2-digit",
          month: "short",
        }),
        lineStyle: {
          color: colores.eje,
          type: "solid",
          width: 1,
          opacity: 0.6,
        },
        label: {
          show: conEtiqueta,
          formatter: "{b}",
          position: "end",
          color: colores.ink,
          fontSize: 11,
          fontWeight: "bold",
        },
      });
    }
  }

  const valores = conDato
    .flatMap((h) => [h.minimo, h.maximo])
    .filter((v): v is number => v !== null);
  const { yMin, yMax } = rangoEje(valores, u, escala);

  const limites = lineasLimite(u, unidad, colores);

  const banda: MarkAreaData = [];
  if (u.limiteInferior !== null && u.limiteSuperior !== null) {
    banda.push([
      {
        yAxis: u.limiteInferior,
        name: "Banda segura",
        itemStyle: { color: colores.banda },
        label: {
          position: "insideBottomLeft",
          color: colores.eje,
          fontSize: 10,
        },
      },
      { yAxis: u.limiteSuperior },
    ]);
  }

  banda.push(...areasExposicion(serie, etiquetas, unidad, colores));

  const ctxMarcador: ContextoMarcador = {
    theme,
    ink: colores.ink,
    yMin,
    yMax,
    largo: filas.length,
    umbral: u,
    unidad,
  };
  const dentro = (v: number) => desviacion(v, u) === null;

  // Horas fuera de límite: anillo pulsante en el extremo que infringe el
  // límite (máximo si se pasa por arriba, mínimo si por abajo); callout
  // completo solo en la más crítica.
  const puntosPeligro: PuntoPeligro[] = filas.flatMap((h, i) => {
    if (!h || !h.fueraLimite) return [];
    const extremo = [h.maximo, h.minimo].find(
      (v): v is number => v !== null && !dentro(v),
    );
    return extremo === undefined
      ? []
      : [{ coord: [i, extremo], valor: extremo, hora: h.hora }];
  });
  const alertas = serieAlertas(ctxMarcador, puntosPeligro);

  // Pico global (valor crudo) y picos locales de la línea de máximos, solo
  // dentro de límites; fuera de ellos ya los cubre la serie de alertas.
  const pico = serie.exposicion.pico;
  const indicePicoGlobalHoras = pico ? indiceHasta(etiquetas, pico.hora) : -1;
  const calloutsMax: MarkPointItem[] = [];
  const valoresVistos = new Set<string>(pico ? [fmtValor(pico.valor)] : []);
  const horasPico = new Set<number>();
  if (
    pico &&
    indicePicoGlobalHoras >= 0 &&
    filas[indicePicoGlobalHoras]?.maximo != null &&
    dentro(pico.valor)
  ) {
    horasPico.add(indicePicoGlobalHoras);
    calloutsMax.push(
      ...calloutPico(
        ctxMarcador,
        [indicePicoGlobalHoras, filas[indicePicoGlobalHoras]!.maximo!],
        pico.valor,
        { titulo: "Máx", hora: pico.hora },
      ),
    );
  }
  const maximosPicos = filas.map((h) => h?.maximo ?? Number.NEGATIVE_INFINITY);
  indicesPicos(
    maximosPicos,
    3,
    Math.max(2, Math.round(filas.length * 0.04)),
    (yMax - yMin) * 0.03,
  )
    .filter(
      (i) =>
        i !== indicePicoGlobalHoras &&
        dentro(filas[i]!.maximo!) &&
        !valoresVistos.has(fmtValor(filas[i]!.maximo!)) &&
        valoresVistos.add(fmtValor(filas[i]!.maximo!)),
    )
    .forEach((i) => {
      horasPico.add(i);
      calloutsMax.push(
        ...calloutPico(ctxMarcador, [i, filas[i]!.maximo!], filas[i]!.maximo!, {
          titulo: null,
          hora: filas[i]!.hora,
        }),
      );
    });

  // Inflexiones como rombo pequeño con el Δ debajo, para no tapar los picos.
  const inflexiones = conDato
    .filter(
      (h) =>
        h.inflexion &&
        h.promedio !== null &&
        !horasPico.has(indice.get(h.hora)!),
    )
    .map((h) => ({
      name: "Inflexión",
      coord: [indice.get(h.hora)!, h.promedio!],
      value: `Δ ${fmtCambio(h.cambio)}`,
      symbol: "diamond",
      symbolSize: 12,
      itemStyle: { color: colores.exposicion },
      label: {
        color: colores.exposicion,
        fontSize: 10,
        position: "bottom" as const,
        fontWeight: "bold" as const,
      },
    }));

  // Mínimo global (valor crudo) sobre la línea de mínimos, solo si hay límite
  // inferior que lo haga relevante y está dentro de límites.
  const minimoGlobal = serie.exposicion.minimo;
  const indiceMinimo = minimoGlobal
    ? (indice.get(minimoGlobal.hora.slice(0, 13) + ":00:00") ?? -1)
    : -1;
  const calloutMin: MarkPointItem[] =
    minimoGlobal &&
    u.limiteInferior !== null &&
    indiceMinimo >= 0 &&
    filas[indiceMinimo]?.minimo != null &&
    dentro(minimoGlobal.valor)
      ? calloutPico(
          ctxMarcador,
          [indiceMinimo, filas[indiceMinimo]!.minimo!],
          minimoGlobal.valor,
          { titulo: "Mín", hora: minimoGlobal.hora },
        )
      : [];

  // Posición fraccionaria de cada lectura dentro de su hora (eje de categorías).
  const posicionLectura = (iso: string): number | undefined => {
    const i = indice.get(iso.slice(0, 13) + ":00:00");
    return i === undefined
      ? undefined
      : i + (Number(iso.slice(14, 16)) + Number(iso.slice(17, 19)) / 60) / 60;
  };

  // Curva suave que no sobrepasa los valores reales (importa en mín/máx).
  const suave = { smooth: 0.3, smoothMonotone: "x" as const };

  const series: NonNullable<EChartOption["series"]> = [
    // Trazo tenue de las lecturas crudas: da forma a la vista aunque haya
    // pocas horas, sin competir con las agregadas.
    {
      name: "Trazo",
      type: "line",
      data: serie.puntos.flatMap(([iso, v]) => {
        const x = posicionLectura(iso);
        return x === undefined ? [] : [[x, v]];
      }),
      showSymbol: false,
      silent: true,
      sampling: "lttb",
      lineStyle: { width: 1, color: colores.puntos, opacity: 0.4 },
      z: 0,
    },
    // Banda mín–máx: base invisible en el mínimo + relleno apilado hasta el
    // máximo. No entran en la leyenda ni en el tooltip.
    {
      name: "_base",
      type: "line",
      data: datosMin,
      stack: "rango",
      connectNulls: false,
      showSymbol: false,
      silent: true,
      lineStyle: { opacity: 0 },
      ...suave,
      z: 1,
    },
    {
      name: "_rango",
      type: "line",
      data: filas.map((h) =>
        h && h.minimo !== null && h.maximo !== null
          ? h.maximo - h.minimo
          : null,
      ),
      stack: "rango",
      connectNulls: false,
      showSymbol: false,
      silent: true,
      lineStyle: { opacity: 0 },
      areaStyle: { color: colores.rango },
      ...suave,
      z: 1,
    },
    {
      name: "Máximo",
      type: "line",
      data: datosMax,
      connectNulls: false,
      showSymbol: true,
      symbolSize: 5,
      ...suave,
      lineStyle: { width: 1.5, color: colores.maximo },
      itemStyle: { color: colores.maximo },
      markPoint: calloutsMax.length
        ? { data: calloutsMax, tooltip: tooltipMarcadores }
        : undefined,
    },
    {
      name: "Promedio",
      type: "line",
      data: datosProm,
      connectNulls: false,
      showSymbol: true,
      symbolSize: 5,
      ...suave,
      lineStyle: { width: 2.5, color: colores.promedio },
      itemStyle: { color: colores.promedio },
      markLine: {
        silent: true,
        symbol: "none",
        data: [
          ...limites,
          ...avisosFueraDeEje(serie, unidad, yMin, yMax, colores),
          ...divisoresDia,
          ...huecos,
        ],
      },
      markArea: banda.length ? { silent: true, data: banda } : undefined,
      markPoint: inflexiones.length ? { data: inflexiones } : undefined,
    },
    {
      name: "Mínimo",
      type: "line",
      data: datosMin,
      connectNulls: false,
      showSymbol: true,
      symbolSize: 5,
      ...suave,
      lineStyle: { width: 1.5, color: colores.minimo, type: "dashed" },
      itemStyle: { color: colores.minimo },
      markPoint:
        calloutMin.length > 0
          ? { data: calloutMin, tooltip: tooltipMarcadores }
          : undefined,
    },
  ];
  if (verLecturas) {
    // Cada lectura se sitúa dentro de su hora según el minuto (posición
    // fraccionaria en el eje de categorías).
    series.push({
      name: "Lecturas",
      type: "scatter",
      data: serie.puntos.flatMap(([iso, v]) => {
        const x = posicionLectura(iso);
        return x === undefined ? [] : [[x, v]];
      }),
      symbolSize: 4,
      itemStyle: { color: colores.puntos, opacity: 0.55 },
      z: 2,
    });
  }

  if (alertas) series.push(alertas);

  const auxiliares = new Set([
    "Trazo",
    "_base",
    "_rango",
    "Lecturas",
    "Alertas",
  ]);

  return {
    animation: false,
    grid: { left: 56, right: 40, top: 64, bottom: 72 },
    legend: {
      data: ["Máximo", "Promedio", "Mínimo"],
      top: 4,
      textStyle: { color: colores.ink, fontSize: 12 },
      icon: "circle",
      itemWidth: 8,
      itemHeight: 8,
    },
    tooltip: {
      trigger: "axis",
      backgroundColor: colores.fondoTooltip,
      borderColor: colores.grid,
      textStyle: { color: colores.ink, fontSize: 12 },
      axisPointer: {
        type: "cross",
        label: {
          backgroundColor: colores.eje,
          formatter: (p: { axisDimension: string; value: unknown }) =>
            p.axisDimension === "x"
              ? fmtHora(String(p.value))
              : fmtValor(Number(p.value)),
        },
      },
      formatter: (params: unknown) => {
        const lista = (Array.isArray(params) ? params : [params]) as Array<{
          seriesName: string;
          dataIndex: number;
          value: number | null | [number, number];
          color: string;
        }>;
        const lineas = lista.filter((p) => !auxiliares.has(p.seriesName));
        if (lineas.length === 0) return "";
        const h = filas[lineas[0].dataIndex];
        if (!h) return "Periodo sin medición";
        const cab = `<b>${fmtHora(h.hora)}</b> · ${h.intervalos}/${serie.puntosPorHora} intervalos · ${h.lecturas} lect.`;
        const filasTip = lineas
          .filter((p) => typeof p.value === "number")
          .map(
            (p) =>
              `<span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${p.color};margin-right:6px"></span>${p.seriesName}: <b>${fmtValor(p.value as number)} ${unidad}</b>`,
          )
          .join("<br/>");
        const extra =
          h?.cambio !== null && h?.cambio !== undefined
            ? `<br/>Δ vs hora previa: <b>${fmtCambio(h.cambio)}</b>`
            : "";
        const estado = h?.fueraLimite
          ? '<br/><span style="color:#dc2626;font-weight:bold">⚠ PELIGRO: fuera de límite</span>'
          : h?.inflexion
            ? '<br/><span style="color:#b45309">Punto de inflexión</span>'
            : "";
        const just = h?.justificacion
          ? `<br/><span style="opacity:.8">Justificación: ${escaparHtml(h.justificacion)}</span>`
          : "";
        return `${cab}<br/>${filasTip}${extra}${estado}${just}`;
      },
    },
    xAxis: {
      type: "category",
      data: etiquetas,
      boundaryGap: false,
      axisLine: { lineStyle: { color: colores.grid } },
      axisTick: { alignWithLabel: true },
      axisLabel: {
        color: colores.eje,
        fontSize: 11,
        rotate: 0,
        interval: "auto",
        hideOverlap: true,
        formatter: (v: string) =>
          v.startsWith("hueco") ? "" : v.slice(11, 16),
      },
      splitLine: { show: false },
    },
    yAxis: {
      type: "value",
      min: yMin,
      max: yMax,
      name: unidad,
      nameTextStyle: { color: colores.eje, fontSize: 11, align: "right" },
      axisLabel: { color: colores.eje, fontSize: 11 },
      splitLine: { lineStyle: { color: colores.grid, type: "dashed" } },
    },
    dataZoom: [
      // El eje es de categorías (una por hora): la ventana se redondea a
      // índices enteros, así que no se filtra (se perderían las lecturas con
      // posición fraccionaria y el segmento que entra desde fuera) y se exige
      // un mínimo de dos horas visibles para que siempre haya algo que trazar.
      { type: "inside", xAxisIndex: 0, filterMode: "none", minValueSpan: 1 },
      {
        type: "slider",
        xAxisIndex: 0,
        filterMode: "none",
        minValueSpan: 1,
        height: 22,
        bottom: 12,
        borderColor: colores.grid,
        textStyle: { color: colores.eje, fontSize: 10 },
      },
      // Eje Y: rueda con Shift, o la barra vertical de la derecha, para ver la
      // variación fina cuando la serie es casi plana frente a los límites.
      {
        type: "inside",
        yAxisIndex: 0,
        zoomOnMouseWheel: "shift",
        moveOnMouseMove: false,
        moveOnMouseWheel: false,
      },
      {
        type: "slider",
        yAxisIndex: 0,
        width: 14,
        right: 8,
        borderColor: colores.grid,
        textStyle: { color: colores.eje, fontSize: 10 },
        showDetail: false,
      },
    ],
    series,
  };
}

// ── Página ───────────────────────────────────────────────────────────────────

export default function AnalisisDatosPage() {
  const { theme } = useTheme();

  const [resumen, setResumen] = useState<Resumen | null>(null);
  const [cargandoResumen, setCargandoResumen] = useState(true);
  const [errorResumen, setErrorResumen] = useState<string | null>(null);

  const [equipo, setEquipo] = useState<string>("");
  const [gas, setGas] = useState<string>("");
  const [desde, setDesde] = useState("");
  const [hasta, setHasta] = useState("");
  const [vista, setVista] = useState<Vista>("intervalos");
  const [escala, setEscala] = useState<EscalaEje>("limites");
  const [verLecturas, setVerLecturas] = useState(false);

  const [serie, setSerie] = useState<Serie | null>(null);
  // Justificación en edición: hora + texto; null cuando no se edita ninguna.
  const [edicionJust, setEdicionJust] = useState<EdicionJust>(null);
  const [guardandoJust, setGuardandoJust] = useState(false);
  const [errorJust, setErrorJust] = useState<string | null>(null);

  const guardarJust = (hora: string, texto: string) => {
    if (!serie) return;
    setGuardandoJust(true);
    setErrorJust(null);
    guardarJustificacion({ equipo: serie.equipo, gas: serie.gas, hora, texto })
      .then((j) => {
        setSerie((prev) =>
          prev
            ? {
                ...prev,
                horas: prev.horas.map((h) =>
                  h.hora === hora ? { ...h, justificacion: j.texto } : h,
                ),
              }
            : prev,
        );
        setEdicionJust(null);
      })
      .catch((e) =>
        setErrorJust(
          getErrorMessage(e, "No se pudo guardar la justificación."),
        ),
      )
      .finally(() => setGuardandoJust(false));
  };
  /** Clave de parámetros de la última serie cargada; si difiere de la actual, está cargando. */
  const [claveCargada, setClaveCargada] = useState("");
  const [errorSerie, setErrorSerie] = useState<string | null>(null);

  const [importando, setImportando] = useState(false);
  const [mensajeImport, setMensajeImport] = useState<{
    tono: "info" | "red";
    texto: string;
  } | null>(null);
  const inputArchivo = useRef<HTMLInputElement>(null);
  // Ventana emergente tras importar: series del archivo fuera de límite.
  const [alertaImport, setAlertaImport] = useState<{
    nombreArchivo: string;
    alertas: AlertaImportacion[];
  } | null>(null);

  // `cargandoResumen` arranca en true, así que la carga inicial no necesita
  // ningún setState síncrono dentro del efecto.
  const traerResumen = useCallback(
    () =>
      obtenerResumen()
        .then((r) => {
          setResumen(r);
          setErrorResumen(null);
        })
        .catch((e) =>
          setErrorResumen(getErrorMessage(e, "No se pudo cargar el resumen.")),
        )
        .finally(() => setCargandoResumen(false)),
    [],
  );

  const cargarResumen = useCallback(() => {
    setCargandoResumen(true);
    return traerResumen();
  }, [traerResumen]);

  useEffect(() => {
    void traerResumen();
  }, [traerResumen]);

  // Selección por defecto (durante el render): si la combinación actual no
  // existe, el primer gas del equipo elegido o, si no, la serie con más lecturas.
  if (
    resumen &&
    resumen.series.length > 0 &&
    !resumen.series.some((s) => s.equipo === equipo && s.gas === gas)
  ) {
    const delEquipo = resumen.series
      .filter((s) => s.equipo === equipo)
      .sort((a, b) => b.lecturas - a.lecturas)[0];
    const mejor =
      delEquipo ??
      [...resumen.series].sort((a, b) => b.lecturas - a.lecturas)[0];
    setEquipo(mejor.equipo);
    setGas(mejor.gas);
  }

  const equipos = useMemo(() => {
    const m = new Map<string, SerieDisponible>();
    for (const s of resumen?.series ?? []) {
      const prev = m.get(s.equipo);
      if (!prev || s.lecturas > prev.lecturas) m.set(s.equipo, s);
    }
    return [...m.values()].sort((a, b) => a.equipo.localeCompare(b.equipo));
  }, [resumen]);

  const gasesDelEquipo = useMemo(
    () =>
      (resumen?.series ?? [])
        .filter((s) => s.equipo === equipo)
        .sort((a, b) => b.lecturas - a.lecturas),
    [resumen, equipo],
  );

  const claveSerie = equipo && gas ? [equipo, gas, desde, hasta].join("|") : "";
  const cargandoSerie = claveSerie !== "" && claveSerie !== claveCargada;

  const cargarSerie = useCallback(() => {
    if (!claveSerie) return Promise.resolve();
    return obtenerSerie({
      equipo,
      gas,
      desde: desde || undefined,
      hasta: hasta || undefined,
    })
      .then((s) => {
        setSerie(s);
        setErrorSerie(null);
      })
      .catch((e) =>
        setErrorSerie(getErrorMessage(e, "No se pudo cargar la serie.")),
      )
      .finally(() => setClaveCargada(claveSerie));
  }, [claveSerie, equipo, gas, desde, hasta]);

  useEffect(() => {
    void cargarSerie();
  }, [cargarSerie]);

  const importar = async (archivo: File) => {
    setImportando(true);
    setMensajeImport(null);
    try {
      const r = await importarExcel(archivo);
      const i = r.importacion;
      setMensajeImport({
        tono: "info",
        texto:
          `${archivo.name}: ${fmtEntero(i.filasImportadas)} lecturas nuevas de ${fmtEntero(i.filasTotal)} filas` +
          (i.filasDuplicadas
            ? ` · ${fmtEntero(i.filasDuplicadas)} ya estaban`
            : "") +
          (i.filasOmitidas
            ? ` · ${fmtEntero(i.filasOmitidas)} sin lectura válida`
            : "") +
          ".",
      });
      await cargarResumen();
      await cargarSerie();
      if (r.alertas.length > 0) {
        setAlertaImport({ nombreArchivo: archivo.name, alertas: r.alertas });
      }
    } catch (e) {
      setMensajeImport({
        tono: "red",
        texto: getErrorMessage(e, "No se pudo importar el archivo."),
      });
    } finally {
      setImportando(false);
      if (inputArchivo.current) inputArchivo.current.value = "";
    }
  };

  const borrarImportacion = async (id: string, nombre: string) => {
    if (
      !window.confirm(
        `¿Limpiar la importación "${nombre}"? Se quitarán todas sus lecturas.`,
      )
    )
      return;
    try {
      await eliminarImportacion(id);
      await cargarResumen();
      await cargarSerie();
    } catch (e) {
      setMensajeImport({
        tono: "red",
        texto: getErrorMessage(e, "No se pudo limpiar la importación."),
      });
    }
  };

  const onUmbralGuardado = async (u: Umbral) => {
    setResumen((r) =>
      r
        ? { ...r, umbrales: r.umbrales.map((x) => (x.gas === u.gas ? u : x)) }
        : r,
    );
    await cargarSerie();
  };

  const serieActual = gasesDelEquipo.find((s) => s.gas === gas) ?? null;
  const unidad = serie?.unidad || serieActual?.unidad || "";

  // Sin useMemo manual: el React Compiler memoiza la llamada por sus dependencias.
  const opcion = !serie
    ? null
    : vista === "horas"
      ? construirOpcionHoras(serie, theme, unidad, escala, verLecturas)
      : construirOpcionIntervalos(serie, theme, unidad, escala);

  // ── Filas de la tabla, con separadores en los huecos ──────────────────────
  const filasTabla = useMemo(() => {
    if (!serie) return [];
    const out: FilaTabla[] = [];
    for (const h of serie.horas) {
      if (h.lecturas === 0) continue;
      if (h.horasDesdeAnterior !== null && h.horasDesdeAnterior > 1) {
        out.push({
          tipo: "hueco",
          horas: h.horasDesdeAnterior - 1,
          clave: `hueco-${h.hora}`,
        });
      }
      out.push({ tipo: "hora", h });
    }
    return out;
  }, [serie]);

  const expo = serie?.exposicion ?? null;
  const cobertura =
    expo && expo.periodoMin > 0
      ? Math.min(100, Math.round((expo.coberturaMin / expo.periodoMin) * 100))
      : null;
  const horasConDatos = serie ? serie.horas.filter((h) => h.lecturas > 0) : [];
  const horasFuera = horasConDatos.filter((h) => h.fueraLimite);
  const horasInflexion = horasConDatos.filter((h) => h.inflexion).length;
  const sinDatos = !cargandoResumen && !!resumen && resumen.series.length === 0;

  return (
    <div className="flex flex-col gap-6">
      {alertaImport && (
        <ModalAlertaImportacion
          nombreArchivo={alertaImport.nombreArchivo}
          alertas={alertaImport.alertas}
          onCerrar={() => setAlertaImport(null)}
          onVerSerie={(a) => {
            setEquipo(a.equipo);
            setGas(a.gas);
            setDesde("");
            setHasta("");
            setAlertaImport(null);
          }}
        />
      )}
      <CvPanelHero
        icon={<IconChartHistogram size={28} />}
        titulo="Análisis de datos"
        descripcion="Lecturas de detectores Blackline y Crowcon, hora a hora."
        acciones={
          <button
            type="button"
            onClick={() => void cargarResumen().then(cargarSerie)}
            disabled={cargandoResumen || cargandoSerie}
            className={btnSecundario}
          >
            <IconRefresh
              size={16}
              className={cargandoResumen || cargandoSerie ? "animate-spin" : ""}
            />
            Actualizar
          </button>
        }
      />

      {errorResumen && <CvError>{errorResumen}</CvError>}

      <input
        ref={inputArchivo}
        type="file"
        accept=".xlsx,.csv"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void importar(f);
        }}
      />

      {cargandoResumen && !resumen && <CvEsqueleto filas={2} alto="h-10" />}

      {resumen && resumen.importaciones.length === 0 && (
        <EstadoVacio
          importando={importando}
          mensaje={mensajeImport}
          onElegir={() => inputArchivo.current?.click()}
          onArchivo={(f) => void importar(f)}
        />
      )}

      {resumen && resumen.importaciones.length > 0 && (
        <ListaImportaciones
          importaciones={resumen.importaciones}
          importando={importando}
          mensaje={mensajeImport}
          onElegir={() => inputArchivo.current?.click()}
          onLimpiar={(id, nombre) => void borrarImportacion(id, nombre)}
        />
      )}

      {sinDatos && resumen.importaciones.length > 0 && (
        <CvVacio>
          Los archivos importados no contienen lecturas válidas.
        </CvVacio>
      )}

      {resumen && resumen.series.length > 0 && (
        <>
          <BarraFiltros
            equipos={equipos}
            gases={gasesDelEquipo}
            equipo={equipo}
            gas={gas}
            desde={desde}
            hasta={hasta}
            serieActual={serieActual}
            escala={escala}
            verLecturas={verLecturas}
            mostrarVerLecturas={vista === "horas"}
            onEquipo={setEquipo}
            onGas={setGas}
            onDesde={setDesde}
            onHasta={setHasta}
            onEscala={setEscala}
            onVerLecturas={setVerLecturas}
          />

          {errorSerie && <CvError>{errorSerie}</CvError>}
          {cargandoSerie && !serie && <CvEsqueleto filas={3} alto="h-28" />}

          {serie && expo && (
            <>
              {horasFuera.length > 0 && (
                <BannerPeligro
                  gas={gas}
                  unidad={unidad}
                  umbral={serie.umbral}
                  expo={expo}
                  horasFuera={horasFuera}
                />
              )}

              {/* Avisos sobre la calidad del dato */}
              {(expo.negativas > 0 ||
                (cobertura !== null && cobertura < 50) ||
                !expo.aplicaExposicion) && (
                <div className="flex flex-col gap-2">
                  {expo.negativas > 0 && (
                    <Aviso tono="red">
                      El sensor de {gasLabel(gas)} del equipo {serie.equipo}{" "}
                      reporta <b>{expo.negativas}</b> lecturas negativas
                      {expo.minimo
                        ? ` (mínimo ${fmtValor(expo.minimo.valor)} ${unidad} el ${fmtHora(expo.minimo.hora)})`
                        : ""}
                      : señal de deriva de cero. Conviene calibrarlo antes de
                      usar su dato.
                    </Aviso>
                  )}
                  {cobertura !== null && cobertura < 50 && (
                    <Aviso tono="amber">
                      Muestreo irregular: solo el <b>{cobertura}%</b> de los
                      intervalos de {serie.cadenciaMin} min del periodo tiene
                      lectura ({fmtMinutos(expo.coberturaMin)} de{" "}
                      {fmtMinutos(expo.periodoMin)}).
                      {expo.aplicaExposicion
                        ? " STEL y TWA se calculan sobre el tiempo muestreado y solo son orientativos."
                        : ""}
                    </Aviso>
                  )}
                  {!expo.aplicaExposicion && (
                    <Aviso tono="info">
                      {gasLabel(gas)} se evalúa por mínimo y máximo instantáneo,
                      no por media de exposición: TWA y STEL no aplican.
                    </Aviso>
                  )}
                </div>
              )}

              <KpiGrid
                serie={serie}
                expo={expo}
                unidad={unidad}
                cobertura={cobertura}
                horasConDatos={horasConDatos.length}
                horasFuera={horasFuera.length}
                horasInflexion={horasInflexion}
                onUmbralGuardado={(u) => void onUmbralGuardado(u)}
              />

              {/* Gráfico */}
              <Tarjeta
                titulo={`${gasLabel(gas)} · ${serie.equipo}`}
                extra={
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="text-[12px] text-[var(--lg-on-surface-variant)]">
                      {vista === "intervalos"
                        ? `Concentración cada ${serie.cadenciaMin} min · ${serie.puntosPorHora} pts/h`
                        : "Mín / prom / máx por hora"}
                    </span>
                    <div
                      role="tablist"
                      className="inline-flex rounded-lg bg-[var(--lg-overlay-soft)] p-0.5 text-xs"
                    >
                      {(
                        [
                          ["intervalos", "Cada 5 min"],
                          ["horas", "Por hora"],
                        ] as Array<[Vista, string]>
                      ).map(([v, etiqueta]) => (
                        <button
                          key={v}
                          type="button"
                          role="tab"
                          aria-selected={vista === v}
                          onClick={() => setVista(v)}
                          className={`rounded-md px-2.5 py-1 transition-colors ${
                            vista === v
                              ? "bg-[var(--lg-surface-container-highest)] font-semibold text-[var(--lg-on-surface)] shadow-sm"
                              : "text-[var(--lg-on-surface-variant)] hover:text-[var(--lg-on-surface)]"
                          }`}
                        >
                          {etiqueta}
                        </button>
                      ))}
                    </div>
                  </div>
                }
              >
                {opcion && horasConDatos.length > 0 ? (
                  <>
                    <EChart option={opcion} alto={440} />
                    <div className="mt-3 border-t border-[var(--lg-overlay-border)] pt-3">
                      <Colapsable titulo="¿Cómo leer este gráfico?">
                        <ClaveGrafico
                          vista={vista}
                          theme={theme}
                          umbral={serie.umbral}
                          aplicaExposicion={expo.aplicaExposicion}
                        />
                      </Colapsable>
                    </div>
                  </>
                ) : (
                  <CvVacio>Sin lecturas en el rango elegido.</CvVacio>
                )}
              </Tarjeta>

              <TablaHoras
                serie={serie}
                filas={filasTabla}
                edicion={edicionJust}
                guardando={guardandoJust}
                error={errorJust}
                onEditar={setEdicionJust}
                onGuardar={guardarJust}
              />
            </>
          )}
        </>
      )}
    </div>
  );
}

type MarkLineData = NonNullable<
  NonNullable<LineSeriesOption["markLine"]>["data"]
>;
type MarkAreaData = NonNullable<
  NonNullable<LineSeriesOption["markArea"]>["data"]
>;
