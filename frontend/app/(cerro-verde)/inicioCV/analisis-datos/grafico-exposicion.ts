import type { Serie } from "@/modules/monitoreo/analisis-datos.api";
import type { EChartOption } from "@/components/cerro-verde/EChart";
import { COLORES, type Tema } from "./grafico";
import { aFecha, escaparHtml, fmtValor, gasLabel } from "./formato";

/**
 * Gráficos de exposición: los tres trazos que responden "qué pasó y cómo va la
 * jornada", cada uno por separado y luego los tres juntos.
 *
 * A diferencia de `grafico.ts`, que dibuja la malla fija de 5 min sobre un eje
 * de categorías, aquí el eje X es de tiempo real. Es la diferencia entre ver
 * la alarma de O₂ como lo que fue —catorce segundos dentro de una ráfaga
 * muestreada cada 10 s— y verla estirada al mismo ancho que los tramos de
 * cinco minutos que la rodean. El precio es que los tramos sin lecturas quedan
 * vacíos, que es justamente lo que hay que mostrar.
 */

export type Trazo = "lectura" | "media15" | "acumulado";

/** Qué es cada trazo para este gas, en palabras del ingeniero. */
export interface DefTrazo {
  trazo: Trazo;
  titulo: string;
  descripcion: string;
  /** Límite aplicable, si el gas lo tiene configurado. */
  limite: number | null;
  etiquetaLimite: string | null;
  color: string;
}

const MS_MIN = 60_000;

export function definirTrazos(serie: Serie, tema: Tema): DefTrazo[] {
  const c = COLORES[tema];
  const u = serie.unidad;
  const { umbral, tipoAcumulado, jornadaHoras } = serie;
  const porExposicion = tipoAcumulado === "twa";

  return [
    {
      trazo: "lectura",
      titulo: "Lectura instantánea",
      descripcion:
        "Lo que marcó el sensor en cada transmisión. El detector envía cada ~5 min y baja a 10 s durante una alarma o cuando se mueve, así que la línea tiene detalle de segundos solo dentro de las ráfagas sombreadas.",
      limite: umbral.limiteSuperior ?? umbral.limiteInferior,
      etiquetaLimite:
        umbral.limiteSuperior !== null
          ? `Límite ${fmtValor(umbral.limiteSuperior)} ${u}`
          : umbral.limiteInferior !== null
            ? `Mínimo ${fmtValor(umbral.limiteInferior)} ${u}`
            : null,
      color: c.promedio,
    },
    {
      trazo: "media15",
      titulo: porExposicion
        ? "STEL · media móvil de 15 min"
        : "Media móvil de 15 min",
      descripcion: porExposicion
        ? "Promedio de los últimos 15 minutos en cada instante. Es como la norma evalúa una exposición corta: un pico de segundos casi no lo mueve, pero un cuarto de hora sostenido sí."
        : `Promedio de los últimos 15 minutos. ${gasLabel(serie.gas)} se evalúa por valor instantáneo, así que esto no es un STEL: solo deja ver la tendencia por debajo del ruido del sensor.`,
      limite: porExposicion ? umbral.stel : null,
      etiquetaLimite:
        porExposicion && umbral.stel !== null
          ? `STEL ${fmtValor(umbral.stel)} ${u}`
          : null,
      color: c.exposicion,
    },
    {
      trazo: "acumulado",
      titulo: porExposicion
        ? `TWA acumulado · jornada de ${jornadaHoras} h`
        : tipoAcumulado === "minimo"
          ? "Peor valor de la jornada"
          : "Máximo de la jornada",
      descripcion: porExposicion
        ? `Dosis acumulada desde el inicio, repartida sobre la jornada de ${jornadaHoras} h. Es el número que se compara con el límite legal: sube según cuánto tiempo se estuvo expuesto, no según lo alto que fue el pico. El valor de la jornada es el último de la línea.`
        : `El ${tipoAcumulado === "minimo" ? "valor más bajo" : "valor más alto"} registrado hasta ese momento. En ${gasLabel(serie.gas)} no importa la media sino si en algún instante se cruzó el límite, y esta línea no lo olvida.`,
      limite: porExposicion
        ? umbral.twa
        : tipoAcumulado === "minimo"
          ? umbral.limiteInferior
          : umbral.limiteSuperior,
      etiquetaLimite: porExposicion
        ? umbral.twa !== null
          ? `TWA ${fmtValor(umbral.twa)} ${u}`
          : null
        : tipoAcumulado === "minimo"
          ? umbral.limiteInferior !== null
            ? `Mínimo ${fmtValor(umbral.limiteInferior)} ${u}`
            : null
          : umbral.limiteSuperior !== null
            ? `Límite ${fmtValor(umbral.limiteSuperior)} ${u}`
            : null,
      color: tipoAcumulado === "minimo" ? c.limite : "#7c3aed",
    },
  ];
}

function datos(serie: Serie, trazo: Trazo): Array<[number, number]> {
  const fuente =
    trazo === "lectura"
      ? serie.puntos
      : trazo === "media15"
        ? serie.media15
        : serie.acumulado;
  return fuente.map(([t, v]) => [aFecha(t).getTime(), v]);
}

/** `HH:MM:SS` del instante, en el reloj del detector. */
function hhmmss(ms: number): string {
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

/**
 * Sombreado de los tramos de cadencia alta. Sin esto la alarma parece un pico
 * aislado, en vez de tres minutos muestreados cada 10 s.
 */
function areasRafaga(serie: Serie, tema: Tema) {
  const c = COLORES[tema];
  return serie.rafagas.map((r) => [
    { xAxis: aFecha(r.inicio).getTime(), itemStyle: { color: c.rango } },
    { xAxis: aFecha(r.fin).getTime() },
  ]);
}

/**
 * Eventos de rutina que no dicen nada del gas: 'Location' es el latido del
 * GPS, 'Check-in' el de conectividad. La calibración sí se marca —en gris y
 * con su nombre— precisamente porque no es exposición y el ingeniero tiene que
 * poder descartarla de un vistazo.
 */
const EVENTOS_RUTINA = /^(location|check-in|device status)$/i;

/**
 * Lo que sí es una alarma: el umbral al cruzarse y el pico del episodio. Se
 * dejan fuera los eventos "…ended", que marcan el final de lo mismo y
 * duplicarían el pin, y "Secondary mode peak reading", que es el pico que el
 * equipo guarda al cambiar de modo y no tiene nada que ver con una alarma.
 */
const EVENTOS_ALARMA = /^(high|low) threshold detected$|alarm|^peak reading$/i;

export interface EventoMarcado {
  t: number;
  texto: string;
  valor: number;
  esPrueba: boolean;
  esAlarma: boolean;
}

export function eventosMarcados(serie: Serie): EventoMarcado[] {
  const { limiteInferior: inf, limiteSuperior: sup } = serie.umbral;
  // El export ancho repite cada evento en las tres columnas de sensor, así que
  // la alarma de O₂ llega también en las filas de H2S y SO2. Solo es alarma
  // *de este gas* si la lectura de ese instante tocó su propio límite: el
  // detector disparó a 19.5 %vol de O₂ mientras el H2S marcaba 0.0 ppm.
  const enAlarma = (v: number) =>
    (inf !== null && v <= inf) || (sup !== null && v >= sup);

  return serie.eventos
    .filter((e) => !EVENTOS_RUTINA.test(e.evento))
    .map((e) => ({
      t: aFecha(e.t).getTime(),
      texto: e.evento,
      valor: e.valor,
      esPrueba: e.esPrueba,
      esAlarma:
        EVENTOS_ALARMA.test(e.evento) && !e.esPrueba && enAlarma(e.valor),
    }));
}

/** Pines de alarma sobre el trazo de lectura: su valor sí está en la serie. */
function puntosEvento(serie: Serie, tema: Tema) {
  const c = COLORES[tema];
  return eventosMarcados(serie)
    .filter((e) => e.esAlarma)
    .map((e) => ({
      xAxis: e.t,
      yAxis: e.valor,
      value: "!",
      itemStyle: { color: c.limite },
      label: { show: false },
    }));
}

/**
 * La calibración va como línea vertical, no como pin. Su lectura queda fuera
 * de la serie a propósito (es gas patrón), así que dibujarla a su altura la
 * pondría fuera del eje y ECharts la pegaría a un borde cualquiera: parecería
 * un dato que no es.
 */
function lineasCalibracion(serie: Serie, tema: Tema) {
  const c = COLORES[tema];
  return eventosMarcados(serie)
    .filter((e) => e.esPrueba)
    .map((e) => ({
      xAxis: e.t,
      lineStyle: { color: c.eje, type: "dotted" as const, width: 1 },
      label: {
        formatter: "calibración",
        color: c.eje,
        fontSize: 9,
        position: "insideEndBottom" as const,
      },
    }));
}

interface OpcionesTrazo {
  serie: Serie;
  def: DefTrazo;
  tema: Tema;
  /** Los gráficos individuales son compactos: sin nombre de eje ni holgura. */
  compacto: boolean;
}

/** Un solo trazo, para verlo aislado. */
export function opcionTrazo({
  serie,
  def,
  tema,
  compacto,
}: OpcionesTrazo): EChartOption {
  const c = COLORES[tema];
  const u = serie.unidad;
  const eventos = eventosMarcados(serie);

  const lineasLimite =
    def.limite !== null
      ? [
          {
            yAxis: def.limite,
            lineStyle: { color: c.limite, type: "dashed" as const, width: 1 },
            label: {
              formatter: def.etiquetaLimite ?? "",
              color: c.limite,
              fontSize: 10,
              position: "insideEndTop" as const,
            },
          },
        ]
      : [];

  return {
    animation: false,
    grid: {
      left: 52,
      right: 16,
      top: compacto ? 18 : 28,
      bottom: compacto ? 26 : 40,
    },
    tooltip: {
      trigger: "axis",
      backgroundColor: c.fondoTooltip,
      borderColor: c.grid,
      textStyle: { color: c.ink, fontSize: 12 },
      formatter: (params: unknown) => {
        const arr = params as Array<{ value: [number, number] }>;
        if (!arr.length) return "";
        const [ms, v] = arr[0].value;
        const ev = eventos.find((e) => Math.abs(e.t - ms) < 1000);
        return [
          `<b>${hhmmss(ms)}</b>`,
          `${escaparHtml(def.titulo)}: <b>${fmtValor(v)} ${escaparHtml(u)}</b>`,
          ev
            ? `<span style="color:${ev.esPrueba ? c.eje : c.limite}">${escaparHtml(ev.texto)}${ev.esPrueba ? " · no es exposición" : ""}</span>`
            : "",
        ]
          .filter(Boolean)
          .join("<br/>");
      },
    },
    xAxis: {
      type: "time",
      axisLine: { lineStyle: { color: c.grid } },
      axisLabel: { color: c.eje, fontSize: 10, hideOverlap: true },
      splitLine: { show: false },
    },
    yAxis: {
      type: "value",
      scale: true,
      name: compacto ? "" : u,
      nameTextStyle: { color: c.eje, fontSize: 10 },
      axisLabel: { color: c.eje, fontSize: 10 },
      splitLine: { lineStyle: { color: c.grid } },
    },
    series: [
      {
        type: "line",
        name: def.titulo,
        data: datos(serie, def.trazo),
        showSymbol: false,
        symbolSize: 4,
        lineStyle: {
          color: def.color,
          width: def.trazo === "lectura" ? 1.2 : 2,
        },
        itemStyle: { color: def.color },
        // El área solo bajo la dosis, porque ahí sí significa algo: lo
        // acumulado. Bajo un mínimo corriente sería una mancha sin sentido.
        areaStyle:
          def.trazo === "acumulado" && serie.tipoAcumulado === "twa"
            ? { color: def.color, opacity: 0.12 }
            : undefined,
        markLine: { silent: true, symbol: "none", data: [...lineasLimite, ...lineasCalibracion(serie, tema)] },
        markArea: { silent: true, data: areasRafaga(serie, tema) },
        markPoint:
          def.trazo === "lectura"
            ? {
                symbol: "pin",
                symbolSize: 22,
                data: puntosEvento(serie, tema),
              }
            : undefined,
      },
    ],
  } as EChartOption;
}

/**
 * Los tres juntos.
 *
 * La dosis acumulada necesita su propio eje: en una jornada limpia vale
 * centésimas de lo que marca un pico y con un solo eje quedaría pegada al
 * suelo. El mínimo/máximo corriente de O₂ y LEL, en cambio, es la misma
 * magnitud que la lectura, así que comparte el eje izquierdo — con dos ejes
 * saldrían dos escalas idénticas, una al lado de la otra.
 */
export function opcionCombinada({
  serie,
  tema,
  defs,
}: {
  serie: Serie;
  tema: Tema;
  defs: DefTrazo[];
}): EChartOption {
  const c = COLORES[tema];
  const u = serie.unidad;
  const [dLectura, dMedia, dAcum] = defs;
  const eventos = eventosMarcados(serie);
  const ejePropio = serie.tipoAcumulado === "twa";

  const limitesIzq = [dLectura, dMedia]
    .filter((d) => d.limite !== null)
    .map((d) => ({
      yAxis: d.limite as number,
      lineStyle: { color: c.limite, type: "dashed" as const, width: 1 },
      label: {
        formatter: d.etiquetaLimite ?? "",
        color: c.limite,
        fontSize: 10,
        position: "insideEndTop" as const,
      },
    }));

  return {
    animation: false,
    grid: { left: 58, right: ejePropio ? 64 : 20, top: 34, bottom: 58 },
    legend: {
      top: 0,
      textStyle: { color: c.ink, fontSize: 11 },
      data: defs.map((d) => d.titulo),
    },
    tooltip: {
      trigger: "axis",
      backgroundColor: c.fondoTooltip,
      borderColor: c.grid,
      textStyle: { color: c.ink, fontSize: 12 },
      formatter: (params: unknown) => {
        const arr = params as Array<{
          seriesName: string;
          value: [number, number];
          color: string;
        }>;
        if (!arr.length) return "";
        const ms = arr[0].value[0];
        const ev = eventos.find((e) => Math.abs(e.t - ms) < 1000);
        const filas = arr.map(
          (p) =>
            `<span style="color:${p.color}">●</span> ${escaparHtml(p.seriesName)}: <b>${fmtValor(p.value[1])} ${escaparHtml(u)}</b>`,
        );
        return [
          `<b>${hhmmss(ms)}</b>`,
          ...filas,
          ev
            ? `<span style="color:${ev.esPrueba ? c.eje : c.limite}">${escaparHtml(ev.texto)}${ev.esPrueba ? " · no es exposición" : ""}</span>`
            : "",
        ]
          .filter(Boolean)
          .join("<br/>");
      },
    },
    dataZoom: [
      { type: "inside", filterMode: "none" },
      {
        type: "slider",
        height: 18,
        bottom: 8,
        filterMode: "none",
        borderColor: c.grid,
        textStyle: { color: c.eje, fontSize: 9 },
      },
    ],
    xAxis: {
      type: "time",
      axisLine: { lineStyle: { color: c.grid } },
      axisLabel: { color: c.eje, fontSize: 10, hideOverlap: true },
      splitLine: { show: false },
    },
    yAxis: [
      {
        type: "value",
        scale: true,
        name: `Concentración (${u})`,
        nameTextStyle: { color: c.eje, fontSize: 10 },
        axisLabel: { color: c.eje, fontSize: 10 },
        splitLine: { lineStyle: { color: c.grid } },
      },
      ...(ejePropio
        ? [
            {
              type: "value" as const,
              scale: true,
              name: dAcum.titulo.split(" · ")[0],
              nameTextStyle: { color: dAcum.color, fontSize: 10 },
              axisLabel: { color: dAcum.color, fontSize: 10 },
              splitLine: { show: false },
            },
          ]
        : []),
    ],
    series: [
      {
        type: "line",
        name: dLectura.titulo,
        data: datos(serie, "lectura"),
        showSymbol: false,
        lineStyle: { color: dLectura.color, width: 1.1, opacity: 0.75 },
        itemStyle: { color: dLectura.color },
        markArea: { silent: true, data: areasRafaga(serie, tema) },
        markLine: { silent: true, symbol: "none", data: [...limitesIzq, ...lineasCalibracion(serie, tema)] },
        markPoint: {
          symbol: "pin",
          symbolSize: 22,
          data: puntosEvento(serie, tema),
        },
      },
      {
        type: "line",
        name: dMedia.titulo,
        data: datos(serie, "media15"),
        showSymbol: false,
        lineStyle: { color: dMedia.color, width: 2 },
        itemStyle: { color: dMedia.color },
      },
      {
        type: "line",
        name: dAcum.titulo,
        yAxisIndex: ejePropio ? 1 : 0,
        data: datos(serie, "acumulado"),
        showSymbol: false,
        lineStyle: { color: dAcum.color, width: 2 },
        itemStyle: { color: dAcum.color },
        areaStyle: ejePropio ? { color: dAcum.color, opacity: 0.1 } : undefined,
      },
    ],
  } as EChartOption;
}

/** Minutos entre la primera y la última lectura de la serie. */
export function duracionJornadaMin(serie: Serie): number {
  if (serie.puntos.length < 2) return 0;
  const a = aFecha(serie.puntos[0][0]).getTime();
  const b = aFecha(serie.puntos[serie.puntos.length - 1][0]).getTime();
  return Math.round((b - a) / MS_MIN);
}
