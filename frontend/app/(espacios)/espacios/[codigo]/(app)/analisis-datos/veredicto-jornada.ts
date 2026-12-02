import type {
  GasCriticoJornada,
  VeredictoJornada,
} from "@/modules/monitoreo/analisis-datos.api";
import { fmtValor, gasLabel } from "./formato";

/**
 * HU-08: lo que dice el asistente de una jornada, en una frase, para decidir
 * sin abrir los gráficos. Sale de reglas sobre las mismas cifras de la lista
 * (no llama a la IA): una llamada por jornada sería lenta y gastaría la cuota
 * que comparte toda la plataforma, y la frase no puede citar nada que la
 * pantalla no muestre.
 */

const NOMBRE_LIMITE: Record<
  NonNullable<GasCriticoJornada["tipoLimite"]>,
  string
> = {
  evacuacion: "nivel de evacuación",
  twa: "límite TWA ajustado a la jornada",
  superior: "punto de ajuste",
  inferior: "límite inferior",
};

const conUnidad = (v: number, unidad: string) =>
  `${fmtValor(v)}${unidad ? ` ${unidad}` : ""}`;

const hora = (iso: string) => iso.slice(11, 16);

/** «16,5 ppm frente a 15 ppm (nivel de evacuación)». */
export function textoValorLimite(g: GasCriticoJornada): string {
  const valor = conUnidad(g.valor, g.unidad);
  if (g.limite === null || g.tipoLimite === null)
    return `${valor}, sin límite configurado`;
  return `${valor} frente a ${conUnidad(g.limite, g.unidad)} (${NOMBRE_LIMITE[g.tipoLimite]})`;
}

const cuantas = (n: number, uno: string, varios: string) =>
  n === 1 ? `1 ${uno}` : `${n} ${varios}`;

export function fraseVeredicto(j: VeredictoJornada): string {
  const g = j.gasCritico;
  if (!g) return "La jornada no tiene lecturas con valor para evaluar.";
  const nombre = gasLabel(g.gas);
  const valor = conUnidad(g.valor, g.unidad);
  const limite = g.limite === null ? "" : conUnidad(g.limite, g.unidad);
  const verbo = g.sentido === "bajo" ? "bajó a" : "llegó a";

  switch (j.estado) {
    case "no_conforme": {
      // Sobreexposición de todo el turno sin alarma de evacuación.
      if (g.tipoLimite === "twa") {
        const alarmas =
          j.alarmas > 0
            ? ` Además hubo ${cuantas(j.alarmas, "alarma", "alarmas")} en el punto de ajuste.`
            : " Ninguna lectura hizo saltar la alarma.";
        return `El TWA de ${nombre} fue ${valor}, por encima de su límite de ${limite} ajustado a la jornada: hubo sobreexposición y la jornada no es conforme.${alarmas}`;
      }
      const otras =
        j.alarmas > 1
          ? ` Hubo ${cuantas(j.alarmas, "alarma", "alarmas")} en la jornada, ${cuantas(j.alarmasEvacuacion, "de evacuación", "de evacuación")}.`
          : "";
      const twa =
        j.gasesTwaExcedido.length > 0
          ? ` Además, el TWA de ${j.gasesTwaExcedido.map(gasLabel).join(", ")} superó su límite ajustado a la jornada.`
          : "";
      return `${nombre} ${verbo} ${valor} a las ${hora(g.hora)}, más allá del nivel de evacuación de ${limite}: la jornada no es conforme.${otras}${twa}`;
    }
    case "con_alarmas": {
      const donde =
        g.sentido === "bajo"
          ? `por debajo del límite inferior de ${limite}`
          : `sobre el punto de ajuste de ${limite}`;
      return `${nombre} ${verbo} ${valor} a las ${hora(g.hora)}, ${donde}. ${cuantas(j.alarmas, "alarma", "alarmas")} en la jornada, ninguna de evacuación.`;
    }
    case "incompleta": {
      const faltan = j.gasesIncompletos.map(gasLabel).join(", ");
      return `Sin alarmas, pero la medición de ${faltan} no alcanza para decidir: revisa los avisos de cobertura y cadencia de la jornada. Para confiar en el promedio de jornada (TWA) se requieren al menos 360 min medidos y una cadencia adecuada; ese criterio no aplica a O₂ ni LEL. Lo más cerca de un límite fue ${nombre}, con ${textoValorLimite(g)}.`;
    }
    case "conforme":
      return g.porcentaje === null
        ? `Todos los gases quedaron dentro de límite. ${nombre} no tiene límite configurado; su máximo fue ${valor}.`
        : `Todos los gases quedaron dentro de límite. El más cercano fue ${nombre}: ${valor}, el ${fmtValor(g.porcentaje, 0)} % de su ${NOMBRE_LIMITE[g.tipoLimite!]} de ${limite}.`;
  }
}
