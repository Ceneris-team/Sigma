import type {
  FuenteSerie,
  Serie,
} from "@/modules/monitoreo/analisis-datos.api";
import type { EChartOption } from "@/components/fichas-plantilla/EChart";
import { COLORES, type Tema } from "./grafico";
import { aFecha, escaparHtml, fmtValor } from "./formato";

/**
 * "Comparar orígenes": una curva por archivo importado, sobre el mismo eje de
 * tiempo.
 *
 * Los 5 exports de Blackline no son 5 mediciones sino el mismo stream de
 * sensores contado con distinto detalle, así que la pantalla los fusiona en
 * una sola serie. Esto deshace esa fusión a propósito: dibuja lo que trae cada
 * archivo por separado para ver dónde uno aplana lo que otro sí registró —el
 * pivot por minuto de PROMEDIO.xlsx contra las ráfagas de 10 s de STEL.xlsx— y
 * qué le quedaría a la serie si se borrara uno.
 */

/**
 * Paleta de archivos. Evita el rojo y el ámbar, que en esta pantalla están
 * reservados a los límites, y se ordena para que los dos primeros archivos
 * —los que más lecturas traen— sean los más separados entre sí.
 */
const PALETA: Record<Tema, string[]> = {
  light: ["#2a78d6", "#7c3aed", "#0f766e", "#be185d", "#4d7c0f", "#0369a1"],
  dark: ["#5aa2f0", "#a78bfa", "#2dd4bf", "#f472b6", "#a3e635", "#38bdf8"],
};

export function colorFuente(tema: Tema, i: number): string {
  const paleta = PALETA[tema];
  return paleta[i % paleta.length];
}

/**
 * Cómo muestrea un archivo, dicho en palabras. La mediana del salto entre
 * lecturas es lo que separa al que conserva el detalle del que lo promedia:
 * un pivot por minuto da exactamente 60 s midiendo lo mismo que otro archivo
 * registró cada 10.
 */
export function cadenciaFuente(f: FuenteSerie): string {
  const s = f.intervaloMedianoSeg;
  if (s === null) return "una sola lectura";
  if (s <= 15) return `${fmtValor(s, 0)} s entre lecturas`;
  if (s < 90) return `${fmtValor(s, 0)} s (aplana las ráfagas)`;
  return `${fmtValor(s / 60, 1)} min entre lecturas`;
}

function hhmmss(ms: number): string {
  return new Date(ms).toLocaleTimeString("es-PE", { hour12: false });
}

/**
 * Un `line` por archivo con sus lecturas crudas. Sin símbolos salvo cuando la
 * curva trae muy pocos puntos: un archivo con 40 lecturas en toda la jornada
 * —el pivot, o un export parcial— se vería como una recta engañosa si no se
 * marcara dónde midió de verdad.
 */
export function opcionComparacion({
  serie,
  tema,
}: {
  serie: Serie;
  tema: Tema;
}): EChartOption {
  const c = COLORES[tema];
  const u = serie.unidad;
  const curvas = serie.comparacion ?? [];
  const nombre = new Map(
    serie.fuentes.map((f) => [f.importacionId, f.nombreArchivo]),
  );

  return {
    animation: false,
    grid: { left: 52, right: 16, top: 34, bottom: 40 },
    legend: {
      top: 0,
      textStyle: { color: c.eje, fontSize: 11 },
      itemWidth: 18,
      itemHeight: 2,
    },
    tooltip: {
      trigger: "axis",
      backgroundColor: c.fondoTooltip,
      borderColor: c.grid,
      textStyle: { color: c.ink, fontSize: 12 },
      formatter: (params: unknown) => {
        const arr = params as Array<{
          value: [number, number];
          seriesName: string;
          color: string;
        }>;
        if (!arr.length) return "";
        return [
          `<b>${hhmmss(arr[0].value[0])}</b>`,
          ...arr.map(
            (p) =>
              `<span style="color:${p.color}">■</span> ${escaparHtml(p.seriesName)}: <b>${fmtValor(p.value[1])} ${escaparHtml(u)}</b>`,
          ),
        ].join("<br/>");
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
      name: u,
      nameTextStyle: { color: c.eje, fontSize: 10 },
      axisLabel: { color: c.eje, fontSize: 10 },
      splitLine: { lineStyle: { color: c.grid } },
    },
    series: curvas
      .filter((curva) => curva.puntos.length > 0)
      .map((curva, i) => {
        const color = colorFuente(tema, i);
        const datos = curva.puntos.map(([t, v]): [number, number] => [
          aFecha(t).getTime(),
          v,
        ]);
        return {
          type: "line",
          name: nombre.get(curva.importacionId) ?? "Archivo",
          data: datos,
          // Escalonado: entre dos lecturas el archivo no dice nada, y una
          // recta diagonal inventaría una transición suave que nadie midió.
          step: "end",
          showSymbol: datos.length <= 60,
          symbolSize: 4,
          lineStyle: { color, width: 1.4 },
          itemStyle: { color },
        };
      }),
  } as EChartOption;
}
