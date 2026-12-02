/**
 * HU-11 (SIG-614): las siglas del módulo de gases se leen con su nombre simple
 * delante —«Promedio de la jornada (TWA)»— y su definición aparece al pasar el
 * mouse. Un usuario nuevo no tiene por qué saber qué es un STEL; el que ya lo
 * sabe sigue encontrando la sigla entre paréntesis.
 *
 * Este diccionario es la única fuente de esos nombres: la pantalla, la
 * configuración y los textos sueltos (encabezados, avisos) lo leen de aquí
 * para que una sigla no se llame distinto en dos sitios.
 */

export interface DefinicionSigla {
  /** Nombre simple, sin jerga: lo que se lee primero. */
  nombre: string;
  /** Qué significa, en una o dos frases. */
  definicion: string;
  /** Lo que la sigla abrevia, en su idioma original. */
  original?: string;
}

export const SIGLAS = {
  TWA: {
    nombre: "Promedio de la jornada",
    original: "Time-Weighted Average",
    definicion:
      "La concentración media que respiró el trabajador durante su turno, la «dosis» del día. Se compara con un límite escrito para 8 horas; si el turno fue más largo, ese límite baja en proporción.",
  },
  STEL: {
    nombre: "Promedio de 15 minutos",
    original: "Short-Term Exposure Limit",
    definicion:
      "El valor mostrado es el promedio medido más alto en 15 minutos seguidos; se compara con el límite STEL (límite de exposición de corta duración). STEL designa el límite de referencia, no la medición.",
  },
  EPP: {
    nombre: "Equipo de protección personal",
    definicion:
      "Lo que lleva puesto el trabajador para protegerse del gas, como el respirador con filtro o el equipo autónomo. Al nivel de evacuación sale del área quien no lo lleva.",
  },
  LEL: {
    nombre: "Límite inferior de explosividad",
    original: "Lower Explosive Limit",
    definicion:
      "La menor cantidad de gas combustible en el aire con la que una chispa ya puede encenderlo. El detector lo da en % de ese límite: 10 %LEL es una décima parte del camino a una mezcla explosiva.",
  },
  PPM: {
    nombre: "Partes por millón",
    definicion:
      "Unidad de los gases tóxicos: cuántas moléculas del gas hay en cada millón de moléculas de aire. 10 ppm = 0,001 % del aire.",
  },
  COV: {
    nombre: "Compuestos orgánicos volátiles",
    definicion: "Grupo de sustancias orgánicas que pueden estar presentes como vapores en el aire. COV es el nombre de un grupo, no de un gas único.",
  },
  PID: {
    nombre: "Detector de fotoionización",
    original: "Photoionization Detector",
    definicion: "Tipo de sensor que responde a determinados compuestos orgánicos volátiles (COV). PID identifica el canal del detector, no una sustancia concreta.",
  },
  IA: {
    nombre: "Inteligencia artificial",
    definicion: "Asistente que ayuda a explicar los datos. Sus respuestas requieren revisión y no sustituyen la norma configurada ni las decisiones del responsable.",
  },
  "O₂": {
    nombre: "Oxígeno",
    definicion: "Símbolo del oxígeno molecular. En los archivos también aparece como O2; el detector muestra su concentración como porcentaje del aire.",
  },
  "H₂S": {
    nombre: "Sulfuro de hidrógeno",
    definicion: "Fórmula del sulfuro de hidrógeno, un gas tóxico. En los archivos aparece también como H2S.",
  },
  "SO₂": {
    nombre: "Dióxido de azufre",
    definicion: "Fórmula del dióxido de azufre, un gas irritante. En los archivos aparece también como SO2.",
  },
  CO: {
    nombre: "Monóxido de carbono",
    definicion: "Fórmula del monóxido de carbono, un gas tóxico. Es una sustancia distinta del dióxido de carbono (CO₂).",
  },
  "CO₂": {
    nombre: "Dióxido de carbono",
    definicion: "Fórmula del dióxido de carbono. En los archivos aparece también como CO2; es una sustancia distinta del monóxido de carbono (CO).",
  },
  "NO₂": {
    nombre: "Dióxido de nitrógeno",
    definicion: "Fórmula del dióxido de nitrógeno, un gas irritante. En los archivos aparece también como NO2.",
  },
  "D.S.": {
    nombre: "Decreto Supremo",
    definicion: "Tipo de disposición normativa. La referencia aplicada debe indicar su número y la sección que corresponde a la evaluación.",
  },
  ACGIH: {
    nombre: "Organización de higienistas industriales",
    original: "American Conference of Governmental Industrial Hygienists",
    definicion: "Organización que publica referencias de higiene ocupacional. Una cita debe identificar la edición y el valor utilizado; su nombre por sí solo no especifica el límite aplicado.",
  },
} satisfies Record<string, DefinicionSigla>;

export type ClaveSigla = keyof typeof SIGLAS;

/**
 * «Promedio de la jornada (TWA)», para textos planos: encabezados, `title`,
 * avisos. `enFrase` baja la inicial para usarlo a media oración: «supera el
 * promedio de la jornada (TWA)».
 */
export function nombreSigla(
  clave: ClaveSigla,
  { enFrase = false }: { enFrase?: boolean } = {},
): string {
  const n = SIGLAS[clave].nombre;
  return `${enFrase ? n.charAt(0).toLowerCase() + n.slice(1) : n} (${clave})`;
}
