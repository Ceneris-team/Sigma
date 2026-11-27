import type {
  AporteExport,
  OrigenLecturas,
  TipoExport,
} from "@/modules/monitoreo/analisis-datos.api";
import { nombreSigla } from "./siglas";

/** Formato y etiquetas compartidas entre la página y sus piezas de presentación. */

const GAS_LABEL: Record<string, string> = {
  O2: "O₂",
  H2S: "H₂S",
  SO2: "SO₂",
  CO: "CO",
  LEL: "LEL",
  CO2: "CO₂",
  NO2: "NO₂",
  PID: "COV (PID)",
};

export function gasLabel(gas: string): string {
  return GAS_LABEL[gas] ?? gas;
}

export const ORIGEN: Record<
  OrigenLecturas,
  {
    nombre: string;
    extension: string;
    detalle: string;
    /** Lo que se busca en el archivo, para decirlo cuando no se reconoce. */
    columnas: string;
    cadenciaMin: number;
  }
> = {
  blackline: {
    nombre: "Blackline",
    extension: ".xlsx",
    detalle:
      "Excel reconocido por sus columnas Sensor Type / Date/Time / Device ID / Sensor Reading. El detector reporta cada 5 min.",
    columnas: "Sensor Type, Date/Time, Device ID y Sensor Reading",
    cadenciaMin: 5,
  },
  crowcon: {
    nombre: "Crowcon",
    extension: ".csv",
    detalle:
      'CSV reconocido por su columna Time y una columna por gas (p. ej. "O2 (%vol)"). El detector reporta cada minuto; se promedia en intervalos de 5 min.',
    columnas: 'Time y una por gas, p. ej. "O2 (%vol)"',
    cadenciaMin: 1,
  },
  hanwei: {
    nombre: "Hanwei",
    extension: ".xls",
    detalle:
      "Excel 97-2003 reconocido por sus columnas Channel / Gas / Unit / Alarm / Value / Date. El detector reporta cada minuto; se promedia en intervalos de 5 min.",
    columnas: "Channel, Gas, Unit, Alarm, Value y Date",
    cadenciaMin: 1,
  },
};

/**
 * Qué es cada export de la consola y qué aporta. Los nombres de archivo son
 * orientativos a propósito: "PROMEDIO", "STEL" y "TWA" no son nombres de
 * Blackline sino los que alguien escribió al armar el pivot, así que la
 * plataforma reconoce el archivo por sus columnas, no por cómo se llame.
 */
export const TIPO_EXPORT: Record<
  TipoExport,
  { nombre: string; aporta: string }
> = {
  "device-log": {
    nombre: "Device Log",
    aporta: "El registro completo de la jornada con el tipo de evento.",
  },
  "device-report": {
    nombre: "Device Report",
    aporta:
      "Eventos del detector y la prueba con gas patrón, que se marca aparte.",
  },
  largo: {
    nombre: "Export con Sensor Reading",
    aporta: "El único que trae el STEL y el TWA de cada lectura.",
  },
  "pivot-promedio": {
    nombre: "Tabla de promedios",
    aporta:
      "Solo los límites del equipo: su serie está promediada por minuto y no es la del detector.",
  },
  "pivot-twa": {
    nombre: "Tabla de TWA",
    aporta: "Solo el TWA Limit del equipo: no trae lectura instantánea.",
  },
  crowcon: { nombre: "CSV de Crowcon", aporta: "Lecturas por minuto." },
  hanwei: {
    nombre: "Registro de Hanwei",
    aporta: "Lecturas por minuto y el estado de alarma de cada una.",
  },
  desconocido: { nombre: "Sin reconocer", aporta: "" },
};

/** Los cuatro aportes que el checklist de cobertura vigila. */
export const APORTE: Record<AporteExport, { nombre: string; falta: string }> = {
  lecturas: {
    nombre: "Lecturas",
    falta: "Sin lecturas no hay serie que dibujar.",
  },
  eventos: {
    nombre: "Eventos del detector",
    falta:
      "Faltan las alarmas que registró el propio equipo y no se puede separar la prueba con gas patrón.",
  },
  exposicion: {
    nombre: `${nombreSigla("STEL")} y ${nombreSigla("TWA", { enFrase: true })} por lectura`,
    falta:
      "La exposición se calcula solo con lo medido, sin el acumulado que traía el equipo.",
  },
  limites: {
    nombre: "Límites del equipo",
    falta:
      "No se puede comparar el límite configurado en la plataforma con el que trae el detector.",
  },
};

/**
 * Una casilla de la ventana de subida: un export concreto de la consola, con
 * el nombre con que suele llegar y si hace falta para armar el gráfico.
 */
export interface CasillaExport {
  tipo: TipoExport;
  nombre: string;
  /** Cómo se llama el archivo cuando se descarga de la consola. */
  archivo: string;
  obligatorio: boolean;
  /** Qué trae, en una frase. */
  trae: string;
}

/**
 * Qué sacar de cada consola, en el orden en que conviene subirlo.
 *
 * En Blackline son obligatorios los tres que arman el gráfico. Cada uno tapa
 * lo que a los otros les falta: el Device Log por sí solo deja tramos de 10 a
 * 30 min sin filas que el STEL cubre cada 5 min, y solo el Device Report trae
 * la prueba con gas patrón. Subir uno sin los otros dibuja huecos que no
 * existieron o deja pasar la prueba como exposición (así se leyó mal la
 * jornada del 2026-08-24). Los dos pivots solo traen límites del equipo.
 */
export const EXPORTS_CONSOLA: Record<OrigenLecturas, CasillaExport[]> = {
  blackline: [
    {
      tipo: "largo",
      nombre: "STEL",
      archivo: "STEL.xlsx",
      obligatorio: true,
      trae: "La lectura del sensor cada 5 minutos, el pico y el STEL y TWA que calculó el equipo. Es la línea principal del gráfico y cubre los tramos en que el Device Log no graba.",
    },
    {
      tipo: "device-log",
      nombre: "Device Log",
      archivo: "DeviceLog.xlsx",
      obligatorio: true,
      trae: "Las alarmas con su hora exacta, cuándo se encendió y apagó el equipo y las ráfagas de lecturas cada 10 segundos.",
    },
    {
      tipo: "device-report",
      nombre: "Device Report",
      archivo: "DATA <n.º de serie>.xlsx",
      obligatorio: true,
      trae: "La prueba con gas patrón (Gas bump), para que no se cuente como exposición, y lecturas que no vienen en los otros dos.",
    },
    {
      tipo: "pivot-promedio",
      nombre: "Promedio",
      archivo: "PROMEDIO.xlsx",
      obligatorio: false,
      trae: "Los límites configurados en el equipo, para compararlos con los de la mina. Sus lecturas vienen promediadas por minuto y no se dibujan.",
    },
    {
      tipo: "pivot-twa",
      nombre: "TWA",
      archivo: "TWA.xlsx",
      obligatorio: false,
      trae: "El límite TWA configurado en el equipo. No trae lecturas.",
    },
  ],
  crowcon: [
    {
      tipo: "crowcon",
      nombre: "Export CSV",
      archivo: "<equipo>.csv",
      obligatorio: true,
      trae: "Una columna por gas con la lectura de cada minuto; el nombre del archivo da el equipo.",
    },
  ],
  hanwei: [
    {
      tipo: "hanwei",
      nombre: "Registro XLS",
      archivo: "<equipo>.xls",
      obligatorio: true,
      trae: "Una fila por gas y por minuto con la lectura y el estado de alarma. El archivo no dice qué equipo lo grabó: se elige al importar.",
    },
  ],
};

export function escaparHtml(t: string): string {
  return t.replace(
    /[&<>"]/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] ?? c,
  );
}

/** `YYYY-MM-DDTHH:mm:ss` (wall-clock) → Date en la zona del navegador, sin desplazar. */
export function aFecha(iso: string): Date {
  return new Date(iso);
}

export function fmtHora(iso: string): string {
  const d = aFecha(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("es-PE", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

export function fmtDia(iso: string): string {
  const d = aFecha(iso.length === 10 ? `${iso}T12:00:00` : iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("es-PE", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

/**
 * Dos decimales, salvo que el valor sea menor que 0.1: ahí dos cifras
 * significativas. Un TWA de 0.0092 ppm salía como "0 ppm" en el tooltip,
 * sobre una línea que claramente no estaba en 0.
 */
export function fmtValor(
  v: number | null | undefined,
  decimales?: number,
): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  if (decimales === undefined && v !== 0 && Math.abs(v) < 0.1)
    return v.toLocaleString("es-PE", { maximumSignificantDigits: 2 });
  decimales ??= 2;
  return v.toLocaleString("es-PE", {
    minimumFractionDigits: 0,
    maximumFractionDigits: decimales,
  });
}

export function fmtCambio(v: number | null): string {
  if (v === null) return "—";
  const s = fmtValor(Math.abs(v));
  return v > 0 ? `+${s}` : v < 0 ? `−${s}` : s;
}

export function fmtMinutos(min: number): string {
  if (min < 60) return `${fmtValor(min, 0)} min`;
  // Se redondea antes de partir: 719.7 min son "12 h", no "11 h 60 min".
  const total = Math.round(min);
  const h = Math.floor(total / 60);
  const m = total % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

/**
 * Cuánto duró, en la unidad que se lee sin calcular. Las alarmas reales duran
 * segundos, así que los minutos solo aparecen cuando de verdad los hubo. Un
 * tramo de duración cero no se imprime: el número de lecturas ya lo dice.
 */
export function fmtDuracion(segundos: number): string {
  if (segundos <= 0) return "";
  if (segundos < 60) return `${segundos} s`;
  const min = Math.floor(segundos / 60);
  const seg = segundos % 60;
  if (min < 60) return seg ? `${min} min ${seg} s` : `${min} min`;
  return `${Math.floor(min / 60)} h ${min % 60} min`;
}

/** Lo que significa cada unidad de los detectores, para quien no la conoce. */
const UNIDAD_LARGA: Record<string, string> = {
  ppm: "partes por millón",
  "%vol": "porcentaje del volumen de aire",
  "%lel": "porcentaje del límite inferior de explosividad",
  "mg/m³": "miligramos por metro cúbico",
  "mg/m3": "miligramos por metro cúbico",
};

/** "ppm = partes por millón"; la unidad tal cual si no se conoce. */
export function explicarUnidad(unidad: string): string {
  const larga = UNIDAD_LARGA[unidad.trim().toLowerCase()];
  return larga ? `${unidad} = ${larga}` : unidad;
}

export function fmtEntero(n: number): string {
  return n.toLocaleString("es-PE");
}
