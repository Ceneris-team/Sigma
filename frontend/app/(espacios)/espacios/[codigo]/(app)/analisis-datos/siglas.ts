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
      "El promedio más alto en 15 minutos seguidos. Vigila los golpes cortos de gas que irritan o marean aunque el promedio del turno salga bien.",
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
