import { Inject, Injectable, Logger } from '@nestjs/common';
import { and, eq, sql } from 'drizzle-orm';
import { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import { createHash } from 'crypto';
import * as schema from '../../../db/schema';
import { gasAnalisisIa } from '../../../db/schema/monitoreo';
import { programas } from '../../../db/schema/proyectos';
import { DB } from '../../../db/tokens';
import type { JwtPayload } from '../../auth/jwt-payload.interface';
import { MedicionGasesService } from '../../configuracion-espacio/medicion-gases.service';
import { AnalisisDatosService } from '../analisis-datos.service';
import { CORTE_ALARMA_MIN } from '../jornadas/analisis-datos-alarmas';
import { cruzaInferior, cruzaSuperior } from '../umbrales/analisis-datos-cruce';
import { origenGuardado } from '../importacion/parsers/analisis-datos-parsers';
import type {
  AnalisisAsistente as Analisis,
  HoraAgregada,
  JornadaSeguridad,
  MensajeChat,
  NivelRiesgo,
  ParamsSerie,
  PrioridadRecomendacion,
  Recomendacion,
  RespuestaChat,
  Serie,
} from '../analisis-datos.contrato';
import { PROVEEDOR_IA } from './ia/crear-proveedor-ia';
import { EstadoIA, estadoIA, letraDe } from './ia/estado-ia';
import {
  declararHerramientas,
  ejecutarHerramienta,
} from './ia/herramientas-analisis';
import {
  ErrorProveedorIA,
  ProveedorIA,
  ResultadoHerramienta,
  TurnoIA,
  avisoDeError,
} from './ia/proveedor-ia';
import { Seudonimos } from './ia/seudonimos';
import type { CalidadMedicion } from '../calidad-medicion';

/**
 * Asistente de decisiones de "Análisis de datos": a partir de la
 * serie ya calculada en SQL (`AnalisisDatosService.serie`) y del registro de
 * las jornadas arma un paquete de hechos compacto (nunca las lecturas crudas)
 * y pide a la IA un resumen, hallazgos, recomendaciones y una decisión, en
 * JSON. Las recomendaciones van solo de comunicación: a quién se avisa y en
 * qué momento; las medidas de control las decide el área.
 *
 * Además conversa (`conversar`): responde preguntas sobre el equipo pidiendo
 * las cifras de la pantalla mediante herramientas de solo lectura.
 * El código calcula; la IA interpreta y redacta.
 *
 * Los proveedores (Gemini, Groq o Anthropic) llegan por `PROVEEDOR_IA` y
 * `IA_RESPALDO`, en cadena. Sin proveedor, o si fallan todos (límite, red,
 * clave), el análisis sale de un motor de reglas
 * local con la misma forma (`motor: 'reglas'`) y un aviso que dice por qué.
 *
 * Privacidad: lo que sale hacia la IA va con seudónimos (`PERSONA-1`,
 * `EQUIPO-1`) y sin coordenadas absolutas; la respuesta se devuelve con los
 * nombres reales. El nivel gratuito de Gemini puede usar lo enviado para
 * mejorar sus productos: solo para datos de prueba.
 *
 * Lo que redacta la IA se guarda en `gas_analisis_ia` y se reutiliza mientras
 * los hechos no cambien y no se pida refrescar: cada llamada gasta cuota o tokens.
 */

// ── Tipos que viajan al frontend ──────────────────────────────────────────────
// Viven en analisis-datos.contrato.ts, compartido con el frontend.

export type {
  AnalisisAsistente as Analisis,
  MensajeChat,
  NivelRiesgo,
  PrioridadRecomendacion,
  Recomendacion,
  RespuestaChat,
} from '../analisis-datos.contrato';

// ── Hechos que ve el modelo ───────────────────────────────────────────────────

interface HoraFuera {
  hora: string;
  promedio: number | null;
  minimo: number | null;
  maximo: number | null;
  justificacion: string | null;
}

/**
 * Una jornada vista desde la comunicación: cuándo se cruzó la alarma, si se
 * evacuó y a quién se avisó. `demoraComunicacionMin` es lo que más pesa en el
 * sustento: SSOst0026 pide comunicar al cruzar la alarma alta, y una hora de
 * desfase entre el cruce y el aviso es justo lo que hay que corregir.
 */
interface JornadaComunicacion {
  fecha: string;
  /** Alarmas del gas ese día y cuántas siguen sin explicación escrita. */
  alarmas: number;
  alarmasSinJustificar: number;
  /** Primera alarma del gas analizado ese día, por nivel. `HH:MM:SS`. */
  alarmaAlta: { hora: string; valor: number } | null;
  alarmaBaja: { hora: string; valor: number } | null;
  evacuacion: boolean;
  evacuacionHora: string | null;
  comunicadoA: string | null;
  comunicacionHora: string | null;
  /** Minutos entre el cruce de alarma alta y el aviso. Null si falta alguno de los dos. */
  demoraComunicacionMin: number | null;
  /** Quién llevó el detector; el acompañante solo si además lo hubo. */
  monitorista: string | null;
  acompanante: string | null;
}

interface Hechos {
  calidad?: CalidadMedicion;
  /** False: el rol solo puede consultar mediciones, sin registro de seguridad. */
  contextoSeguridad: boolean;
  equipo: string;
  origen: string;
  gas: string;
  unidad: string;
  evaluacion: 'exposicion (TWA/STEL)' | 'instantaneo (min/max)';
  periodo: {
    desde: string | null;
    hasta: string | null;
    minutos: number;
    dias: number;
  };
  /** Jornada calculada por el detector; nunca se supone un turno de 8 h. */
  jornada: {
    horas: number | null;
    horasReparto: number | null;
    factorLimiteTwa: number | null;
  };
  jornadas: Array<{
    fecha: string;
    horas: number;
    coberturaMin: number;
    twa: number | null;
    limiteTwa: number | null;
    factor: number;
    confiable: boolean;
  }>;
  cobertura: { minutos: number; porcentaje: number | null };
  lecturas: { total: number; negativas: number };
  limites: {
    inferior: number | null;
    superior: number | null;
    stel: number | null;
    twa: number | null;
  };
  pico: { valor: number; hora: string } | null;
  minimo: { valor: number; hora: string } | null;
  stel: {
    valor: number;
    inicio: string;
    confiable: boolean;
    porcentajeDelLimite: number | null;
  } | null;
  twa: {
    valor: number;
    fecha: string;
    confiable: boolean;
    porcentajeDelLimite: number | null;
  } | null;
  horas: {
    conDatos: number;
    fueraLimite: number;
    porcentajeFuera: number;
    rachaMaximaFuera: number;
    inflexiones: number;
    justificadas: number;
    sinJustificar: number;
  };
  /** Hasta 24 horas fuera de límite, las más severas primero. */
  detalleFuera: HoraFuera[];
  huecos: { cantidad: number; horasSinMedir: number; mayorHoras: number };
  /** Promedio por día (para tendencia). */
  porDia: Array<{
    fecha: string;
    promedio: number;
    maximo: number;
    minimo: number;
    horasFuera: number;
  }>;
  tendencia: 'sube' | 'baja' | 'estable' | 'sin dato';
  justificaciones: Array<{ hora: string; texto: string }>;
  /**
   * Alarmas que registró el propio detector, separando las pruebas de equipo
   * (bump test, calibración) de lo que vivió el trabajador.
   */
  alarmas: {
    total: number;
    pruebas: number;
    /**
     * `evento` es el nombre que pone Blackline y no dice el sentido: el O₂ que
     * baja a 19.5 llega como "High threshold detected". `sentido` lo dice.
     */
    detalle: Array<{
      hora: string;
      evento: string;
      valor: number;
      sentido: 'bajo el limite inferior' | 'sobre el limite superior' | null;
    }>;
  };
  /**
   * Tramos en los que el detector bajó a cadencia alta: es donde de verdad
   * pasó algo y donde el minuto a minuto tiene detalle.
   */
  rafagas: {
    cantidad: number;
    detalle: Array<{ inicio: string; minutos: number; lecturas: number }>;
  };
  /**
   * Lo que la persona registró de cada jornada: si evacuó y a quién comunicó.
   * Es la materia prima de las recomendaciones, que van solo de comunicar.
   */
  comunicacion: {
    /**
     * Destinatarios ya usados en este equipo. El asistente solo puede nombrar
     * a estos: quién es el jefe de guardia no está en ningún dato, así que
     * inventarlo sería peor que no decirlo.
     */
    destinatariosUsados: string[];
    /** Jornadas con cruce de alarma alta y sin evacuación declarada. */
    sinEvacuar: number;
    /** Jornadas con cruce de alarma alta y sin destinatario registrado. */
    sinComunicar: number;
    /**
     * Alarmas del gas sin explicación escrita, contadas sobre todo el periodo
     * y no solo sobre las jornadas que caben en `jornadas`.
     */
    alarmasSinJustificar: number;
    jornadas: JornadaComunicacion[];
  };
}

const MAX_DETALLE_FUERA = 24;
const MAX_JUSTIFICACIONES = 12;
const MAX_ALARMAS = 20;
const MAX_RAFAGAS = 12;
const MAX_JORNADAS = 20;
const MAX_DESTINATARIOS = 10;
const MAX_RECOMENDACIONES = 6;
/** A partir de aquí el aviso llega tarde respecto al cruce de alarma alta. */
const DEMORA_ACEPTABLE_MIN = 15;
/** Vueltas de herramientas por pregunta: cada una es una petición y el nivel gratuito las cuenta. */
const MAX_VUELTAS_CHAT = 5;
/**
 * Tiempo total que se le da a la IA por petición, reintentos y vueltas de
 * herramientas incluidos. Por debajo de lo que cortan los proxies (nginx a
 * los 60 s): pasado esto responde el motor de reglas en vez de un 500.
 */
const PLAZO_IA_MS = 45_000;
const AVISO_PRIVACIDAD =
  'Proveedor de IA en nivel gratuito: puede usar lo enviado para mejorar sus productos. Se envían seudónimos y cifras, sin nombres ni coordenadas, pero úsalo solo con datos de prueba.';

function redondear(v: number, dec = 2): number {
  const f = 10 ** dec;
  return Math.round(v * f) / f;
}

/**
 * Minutos entre dos horas de reloj `HH:MM` del mismo día. Negativo si el aviso
 * es anterior al cruce, que también es información: significa que se comunicó
 * por otra cosa.
 */
function minutosEntre(desde: string, hasta: string): number | null {
  const a = /^(\d{1,2}):(\d{2})/.exec(desde);
  const b = /^(\d{1,2}):(\d{2})/.exec(hasta);
  if (!a || !b) return null;
  return Number(b[1]) * 60 + Number(b[2]) - (Number(a[1]) * 60 + Number(a[2]));
}
function porcentajeDe(valor: number, limite: number | null): number | null {
  return limite === null || limite === 0
    ? null
    : Math.round((valor / limite) * 100);
}

/** Cuánto se sale una hora de los límites (para ordenar las más severas). */
function severidad(
  h: HoraAgregada,
  inf: number | null,
  sup: number | null,
): number {
  let s = 0;
  if (sup !== null && h.maximo !== null && h.maximo > sup)
    s = Math.max(s, (h.maximo - sup) / (Math.abs(sup) || 1));
  if (inf !== null && h.minimo !== null && h.minimo < inf)
    s = Math.max(s, (inf - h.minimo) / (Math.abs(inf) || 1));
  return s;
}

/**
 * Eventos con los que el detector dice que sonó. Blackline no escribe
 * "alarm" en ninguno: anota "High threshold detected" / "Low threshold
 * detected" al cruzar el punto de ajuste y "Peak reading" en el peor valor.
 * Con el viejo `/alarm/i` el O₂ de las 06:39:14 del 3571044063 salía con cero
 * alarmas (HT-87). "…threshold ended" no cuenta: es el final de la misma.
 */
const EVENTO_ALARMA = /alarm|threshold detected|peak reading/i;

/**
 * Alarmas propias del detector, una por episodio. El mismo cruce llega como
 * "High threshold detected" a las 06:39:14 y "Peak reading" a las 06:39:24 y
 * 06:39:28: contados uno a uno serían tres alarmas. Un evento de alarma a
 * menos de `CORTE_ALARMA_MIN` del anterior es la misma, igual que en la
 * pantalla y en el PDF. Las pruebas de equipo quedan fuera.
 *
 * Blackline anota el evento en todos los sensores del equipo a la vez: a las
 * 06:39:14 el "High threshold detected" del O₂ (19.5 %vol) llega también en
 * H₂S y SO₂ con 0 ppm, y el "Secondary mode peak reading" de las 05:57:10 trae
 * O₂ 20.8 %vol. Por eso un evento solo es alarma de este gas si su lectura
 * está fuera de su límite. Sin límites configurados no hay cómo atribuirlo y
 * se cuenta.
 */
export function alarmasDelDetector(
  eventos: Serie['eventos'],
  umbral: Pick<Serie['umbral'], 'limiteInferior' | 'limiteSuperior'>,
): Serie['eventos'] {
  const { limiteInferior: inf, limiteSuperior: sup } = umbral;
  const esDeEsteGas = (v: number) =>
    (inf === null && sup === null) ||
    (sup !== null && v >= sup) ||
    (inf !== null && v <= inf);
  const alarmas: Serie['eventos'] = [];
  let ultima = -Infinity;
  for (const ev of eventos) {
    if (ev.esPrueba || !EVENTO_ALARMA.test(ev.evento) || !esDeEsteGas(ev.valor))
      continue;
    const t = new Date(ev.t).getTime();
    if (t - ultima >= CORTE_ALARMA_MIN * 60_000) alarmas.push(ev);
    ultima = t;
  }
  return alarmas;
}

export function construirHechos(
  serie: Serie,
  jornadas: JornadaSeguridad[] = [],
): Hechos {
  const { umbral, exposicion: e } = serie;
  const conDatos = serie.horas.filter((h) => h.lecturas > 0);
  const fuera = conDatos.filter((h) => h.fueraLimite);

  // Racha más larga de horas contiguas fuera de límite.
  let racha = 0;
  let mejorRacha = 0;
  for (const h of conDatos) {
    racha =
      h.fueraLimite &&
      (h.horasDesdeAnterior === null || h.horasDesdeAnterior <= 1)
        ? racha + 1
        : h.fueraLimite
          ? 1
          : 0;
    mejorRacha = Math.max(mejorRacha, racha);
  }

  // Huecos entre horas con datos.
  let huecos = 0;
  let horasSinMedir = 0;
  let mayorHueco = 0;
  for (const h of conDatos) {
    if (h.horasDesdeAnterior !== null && h.horasDesdeAnterior > 1) {
      huecos++;
      const n = h.horasDesdeAnterior - 1;
      horasSinMedir += n;
      mayorHueco = Math.max(mayorHueco, n);
    }
  }

  // Promedio por día, ponderado por intervalos con dato.
  const dias = new Map<
    string,
    { suma: number; peso: number; max: number; min: number; fuera: number }
  >();
  for (const h of conDatos) {
    if (h.promedio === null) continue;
    const fecha = h.hora.slice(0, 10);
    const d = dias.get(fecha) ?? {
      suma: 0,
      peso: 0,
      max: -Infinity,
      min: Infinity,
      fuera: 0,
    };
    d.suma += h.promedio * h.intervalos;
    d.peso += h.intervalos;
    d.max = Math.max(d.max, h.maximo ?? h.promedio);
    d.min = Math.min(d.min, h.minimo ?? h.promedio);
    if (h.fueraLimite) d.fuera++;
    dias.set(fecha, d);
  }
  const porDia = [...dias.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([fecha, d]) => ({
      fecha,
      promedio: redondear(d.suma / (d.peso || 1)),
      maximo: redondear(d.max),
      minimo: redondear(d.min),
      horasFuera: d.fuera,
    }));

  let tendencia: Hechos['tendencia'] = 'sin dato';
  if (porDia.length >= 2) {
    const a = porDia[0].promedio;
    const b = porDia[porDia.length - 1].promedio;
    const ref = Math.abs(a) || Math.abs(b) || 1;
    const delta = (b - a) / ref;
    tendencia = delta > 0.1 ? 'sube' : delta < -0.1 ? 'baja' : 'estable';
  }

  const justificadas = fuera.filter((h) => h.justificacion).length;
  const primera = conDatos[0]?.hora ?? null;
  const ultima = conDatos[conDatos.length - 1]?.hora ?? null;

  // ── Alarmas del detector ───────────────────────────────────────────────────
  // El export marca con `esPrueba` los bump test y calibraciones: esas no son
  // exposición de nadie y no se comunican, así que van contadas aparte.
  const alarmasReales = alarmasDelDetector(serie.eventos, umbral);
  const alarmas = {
    total: alarmasReales.length,
    pruebas: serie.eventos.filter((ev) => ev.esPrueba).length,
    detalle: alarmasReales.slice(0, MAX_ALARMAS).map((ev) => ({
      hora: ev.t,
      evento: ev.evento,
      valor: redondear(ev.valor),
      sentido: cruzaInferior(ev.valor, umbral.limiteInferior)
        ? ('bajo el limite inferior' as const)
        : cruzaSuperior(ev.valor, umbral.limiteSuperior)
          ? ('sobre el limite superior' as const)
          : null,
    })),
  };

  // ── Ráfagas ────────────────────────────────────────────────────────────────
  const rafagas = {
    cantidad: serie.rafagas.length,
    detalle: serie.rafagas.slice(0, MAX_RAFAGAS).map((r) => ({
      inicio: r.inicio,
      minutos: Math.max(
        1,
        Math.round(
          (new Date(r.fin).getTime() - new Date(r.inicio).getTime()) / 60000,
        ),
      ),
      lecturas: r.lecturas,
    })),
  };

  // ── Comunicación: lo que registró la persona, no el sensor ─────────────────
  const jornadasGas = jornadas.map((j): JornadaComunicacion => {
    // Las alarmas vienen ordenadas por hora, así que el primer `find` de cada
    // nivel es la más temprana del día: la que marca la demora del aviso.
    const delGas = j.alarmas.filter((a) => a.gas === serie.gas);
    const alta = delGas.find((a) => a.nivel === 'alta') ?? null;
    const baja = delGas.find((a) => a.nivel === 'baja') ?? null;
    const horaDe = (a: { inicio: string }) => a.inicio.slice(11, 19);
    const r = j.registro;
    return {
      fecha: j.fecha,
      alarmas: delGas.length,
      alarmasSinJustificar: delGas.filter((a) => !a.justificacion).length,
      alarmaAlta: alta
        ? { hora: horaDe(alta), valor: redondear(alta.pico) }
        : null,
      alarmaBaja: baja
        ? { hora: horaDe(baja), valor: redondear(baja.pico) }
        : null,
      evacuacion: r?.evacuacion ?? false,
      evacuacionHora: r?.evacuacionHora ?? null,
      comunicadoA: r?.comunicadoA ?? null,
      comunicacionHora: r?.comunicacionHora ?? null,
      demoraComunicacionMin:
        alta && r?.comunicacionHora
          ? minutosEntre(horaDe(alta), r.comunicacionHora)
          : null,
      monitorista: r?.monitorista ?? null,
      acompanante: r?.acompanante ?? null,
    };
  });
  const conAlta = jornadasGas.filter((j) => j.alarmaAlta !== null);
  const comunicacion = {
    destinatariosUsados: [
      ...new Set(
        jornadas
          .map((j) => j.registro?.comunicadoA?.trim())
          .filter((d): d is string => !!d),
      ),
    ].slice(0, MAX_DESTINATARIOS),
    sinEvacuar: conAlta.filter((j) => !j.evacuacion).length,
    sinComunicar: conAlta.filter((j) => !j.comunicadoA).length,
    alarmasSinJustificar: jornadasGas.reduce(
      (n, j) => n + j.alarmasSinJustificar,
      0,
    ),
    // Las jornadas con alarma alta primero: son las que obligan a comunicar.
    jornadas: [
      ...conAlta,
      ...jornadasGas.filter((j) => j.alarmaAlta === null),
    ].slice(0, MAX_JORNADAS),
  };

  return {
    contextoSeguridad: true,
    equipo: serie.equipo,
    calidad: serie.calidad,
    origen: serie.origen,
    gas: serie.gas,
    unidad: serie.unidad,
    evaluacion: e.aplicaExposicion
      ? 'exposicion (TWA/STEL)'
      : 'instantaneo (min/max)',
    periodo: {
      desde: primera,
      hasta: ultima,
      minutos: e.periodoMin,
      dias: porDia.length,
    },
    jornada: {
      horas: serie.jornadaHoras ?? null,
      horasReparto: serie.horasReparto ?? null,
      factorLimiteTwa: serie.factorJornada ?? null,
    },
    jornadas: (serie.jornadas ?? []).map((j) => ({
      fecha: j.fecha,
      horas: j.jornadaHoras,
      coberturaMin: j.coberturaMin,
      twa: j.twa,
      limiteTwa: j.limiteTwa,
      factor: j.factorJornada,
      confiable: j.confiable,
    })),
    cobertura: {
      minutos: e.coberturaMin,
      porcentaje:
        e.periodoMin > 0
          ? Math.min(100, Math.round((e.coberturaMin / e.periodoMin) * 100))
          : null,
    },
    lecturas: { total: e.lecturas, negativas: e.negativas },
    limites: {
      inferior: umbral.limiteInferior,
      superior: umbral.limiteSuperior,
      stel: umbral.stel,
      twa: umbral.twa,
    },
    pico: e.pico ? { valor: redondear(e.pico.valor), hora: e.pico.hora } : null,
    minimo: e.minimo
      ? { valor: redondear(e.minimo.valor), hora: e.minimo.hora }
      : null,
    stel:
      e.stel && e.aplicaExposicion
        ? {
            valor: redondear(e.stel.valor),
            inicio: e.stel.inicio,
            confiable: e.stel.confiable,
            porcentajeDelLimite: porcentajeDe(e.stel.valor, umbral.stel),
          }
        : null,
    twa:
      e.twa && e.aplicaExposicion
        ? {
            valor: redondear(e.twa.valor),
            fecha: e.twa.fecha,
            confiable: e.twa.confiable,
            porcentajeDelLimite: porcentajeDe(e.twa.valor, umbral.twa),
          }
        : null,
    horas: {
      conDatos: conDatos.length,
      fueraLimite: fuera.length,
      porcentajeFuera: conDatos.length
        ? Math.round((fuera.length / conDatos.length) * 100)
        : 0,
      rachaMaximaFuera: mejorRacha,
      inflexiones: conDatos.filter((h) => h.inflexion).length,
      justificadas,
      sinJustificar: fuera.length - justificadas,
    },
    detalleFuera: [...fuera]
      .sort(
        (a, b) =>
          severidad(b, umbral.limiteInferior, umbral.limiteSuperior) -
          severidad(a, umbral.limiteInferior, umbral.limiteSuperior),
      )
      .slice(0, MAX_DETALLE_FUERA)
      .map((h) => ({
        hora: h.hora,
        promedio: h.promedio === null ? null : redondear(h.promedio),
        minimo: h.minimo === null ? null : redondear(h.minimo),
        maximo: h.maximo === null ? null : redondear(h.maximo),
        justificacion: h.justificacion,
      })),
    huecos: { cantidad: huecos, horasSinMedir, mayorHoras: mayorHueco },
    porDia,
    tendencia,
    justificaciones: conDatos
      .filter(
        (h): h is HoraAgregada & { justificacion: string } => !!h.justificacion,
      )
      .slice(0, MAX_JUSTIFICACIONES)
      .map((h) => ({ hora: h.hora, texto: h.justificacion })),
    alarmas,
    rafagas,
    comunicacion,
  };
}

// ── Motor de reglas (sin IA) ──────────────────────────────────────────────────

const NOMBRE_GAS: Record<string, string> = {
  O2: 'oxígeno (O₂)',
  H2S: 'sulfuro de hidrógeno (H₂S)',
  SO2: 'dióxido de azufre (SO₂)',
  CO: 'monóxido de carbono (CO)',
  CO2: 'dióxido de carbono (CO₂)',
  NO2: 'dióxido de nitrógeno (NO₂)',
  LEL: 'gases inflamables (LEL)',
  PID: 'compuestos orgánicos volátiles (PID)',
};

function nombreGas(gas: string): string {
  return NOMBRE_GAS[gas] ?? gas;
}

function fmtHora(iso: string): string {
  const [f, h] = iso.split('T');
  const [y, m, d] = f.split('-');
  return `${d}/${m}/${y} ${h.slice(0, 5)}`;
}

function fmt(v: number | null, unidad: string): string {
  return v === null ? '—' : `${redondear(v)} ${unidad}`.trim();
}

/** El conteo de alarmas procede del detector, también cuando redacta la IA. */
function hallazgosConAlarmas(h: Hechos, hallazgos: string[]): string[] {
  if (h.alarmas.total === 0) return hallazgos;
  return [
    `El detector registró ${h.alarmas.total} alarma${h.alarmas.total === 1 ? '' : 's'} propia${h.alarmas.total === 1 ? '' : 's'}; ${h.alarmas.pruebas} eventos de prueba se contabilizan aparte.`,
    ...hallazgos.filter(
      (texto) => !/alarma|threshold|peak reading/i.test(texto),
    ),
  ].slice(0, 8);
}

/** Nivel de riesgo a partir de los hechos; lo usa el motor de reglas y sirve de piso para la IA. */
function riesgoDe(h: Hechos): NivelRiesgo {
  const sinLimites = h.limites.inferior === null && h.limites.superior === null;
  // Cruzar la alarma alta es el nivel de evacuación de SSOst0026 §6.1.5.A: pasó
  // algo que había que comunicar, lo diga o no el promedio horario. El riesgo
  // no puede quedar por debajo de "alto" aunque ninguna hora salga de límite.
  // Un evento real del detector también se comunica si aún no hay jornada registrada.
  const conAlarmaAlta =
    h.comunicacion.jornadas.some((j) => j.alarmaAlta !== null) ||
    h.alarmas.total > 0;
  const twaSobre =
    h.twa?.porcentajeDelLimite !== null &&
    h.twa?.porcentajeDelLimite !== undefined &&
    h.twa.porcentajeDelLimite >= 100;
  const stelSobre =
    h.stel?.porcentajeDelLimite !== null &&
    h.stel?.porcentajeDelLimite !== undefined &&
    h.stel.porcentajeDelLimite >= 100;
  if (
    h.lecturas.total === 0 ||
    h.horas.conDatos === 0 ||
    (sinLimites && !twaSobre && !stelSobre)
  )
    return conAlarmaAlta ? 'alto' : 'moderado';
  if (
    twaSobre ||
    h.horas.rachaMaximaFuera >= 3 ||
    h.horas.porcentajeFuera >= 25
  )
    return 'critico';
  if (stelSobre || h.horas.fueraLimite > 0 || conAlarmaAlta) return 'alto';
  const twaCerca =
    h.twa?.porcentajeDelLimite !== null &&
    h.twa?.porcentajeDelLimite !== undefined &&
    h.twa.porcentajeDelLimite >= 50;
  if (
    twaCerca ||
    h.lecturas.negativas > 0 ||
    (h.cobertura.porcentaje !== null && h.cobertura.porcentaje < 50)
  )
    return 'moderado';
  if (
    h.calidad &&
    (!h.calidad.indicadoresDisponibles || !h.calidad.cadenciaAdecuada)
  )
    return 'moderado';
  return 'bajo';
}

/**
 * Cómo se nombra al destinatario sin inventarlo. El único sitio donde consta a
 * quién se avisa de verdad es el registro de las jornadas; si nadie lo ha
 * llenado todavía, se dice así en vez de suponer un cargo.
 */
function aQuienComunicar(
  c: Hechos['comunicacion'],
  contextoSeguridad = true,
): string {
  if (!contextoSeguridad) return 'al responsable que corresponda';
  const [primero, ...resto] = c.destinatariosUsados;
  if (!primero)
    return 'al destinatario que corresponda (no hay ninguno registrado en este equipo)';
  return resto.length
    ? `a ${primero} (o a ${resto.join(', ')}, que también figuran en el registro)`
    : `a ${primero}`;
}

/**
 * Recomendaciones del motor de reglas. Solo de comunicación: a quién se avisa,
 * en qué momento y qué queda registrado. Las medidas de control (ventilación,
 * EPP, restringir el ingreso, calibrar) las decide el área, no este asistente.
 */
function recomendacionesDeComunicacion(
  h: Hechos,
  riesgo: NivelRiesgo,
  gas: string,
): Recomendacion[] {
  const rec: Recomendacion[] = [];
  const c = h.comunicacion;
  const destino = aQuienComunicar(c, h.contextoSeguridad);
  const jornadasAlta = c.jornadas.filter((j) => j.alarmaAlta !== null);

  // Lo primero es lo que falta registrar: sin eso no hay con qué sustentar que
  // se comunicó, por muy bien que se haya hecho en el campo.
  if (c.sinComunicar > 0)
    rec.push({
      prioridad: 'alta',
      titulo: 'Registrar a quién se comunicó la alarma',
      detalle: `${c.sinComunicar} jornada${c.sinComunicar === 1 ? '' : 's'} con alarma alta de ${gas} no tiene${c.sinComunicar === 1 ? '' : 'n'} destinatario registrado. Completar en el registro de la jornada a quién se avisó y a qué hora.`,
    });
  if (c.sinEvacuar > 0)
    rec.push({
      prioridad: 'alta',
      titulo: 'Declarar la evacuación de esas jornadas',
      detalle: `${c.sinEvacuar} jornada${c.sinEvacuar === 1 ? '' : 's'} cruzó la alarma alta sin evacuación declarada. Registrar si se evacuó y a qué hora para documentar la respuesta al límite configurado en este programa.`,
    });

  // Desfase entre el cruce y el aviso: el cuándo, con cifras del registro.
  const tardias = c.jornadas
    .filter(
      (j) =>
        j.alarmaAlta &&
        j.demoraComunicacionMin !== null &&
        j.demoraComunicacionMin > DEMORA_ACEPTABLE_MIN,
    )
    .sort(
      (a, b) => (b.demoraComunicacionMin ?? 0) - (a.demoraComunicacionMin ?? 0),
    );
  const peorDemora = tardias[0];
  if (peorDemora?.alarmaAlta)
    rec.push({
      prioridad: 'alta',
      titulo: 'Avisar en el momento del cruce',
      detalle: `El ${peorDemora.fecha} la alarma alta se cruzó a las ${peorDemora.alarmaAlta.hora} y la comunicación quedó registrada a las ${peorDemora.comunicacionHora}: ${peorDemora.demoraComunicacionMin} min después. El aviso va al cruzar la alarma, no al cierre de la jornada.`,
    });

  // Qué toca comunicar ahora, según lo que dice la serie.
  if (h.horas.fueraLimite > 0) {
    const peor = h.detalleFuera[0];
    rec.push({
      prioridad: riesgo === 'critico' ? 'alta' : 'media',
      titulo: 'Informar las horas fuera de límite',
      detalle: `Comunicar ${destino} que ${h.horas.fueraLimite} de ${h.horas.conDatos} horas salieron de límite, con la peor el ${fmtHora(peor.hora)} (máx ${fmt(peor.maximo, h.unidad)}), antes del siguiente turno del equipo ${h.equipo}.`,
    });
  } else if (jornadasAlta.length > 0) {
    // Sin horas fuera de límite pero con cruces de alarma: el promedio horario
    // los diluye, y aun así hubo que evacuar y avisar. Se informan igual.
    const primera = jornadasAlta[0];
    rec.push({
      prioridad: 'alta',
      titulo: 'Informar los cruces de alarma alta',
      detalle: `El detector cruzó la alarma alta en ${jornadasAlta.length} jornada${jornadasAlta.length === 1 ? '' : 's'}; la primera el ${primera.fecha} a las ${primera.alarmaAlta?.hora} (${primera.alarmaAlta?.valor} ${h.unidad}). Comunicar ${destino} esos cruces con su hora, aunque el promedio horario no salga de límite.`,
    });
  } else if (h.alarmas.total > 0) {
    rec.push({
      prioridad: 'alta',
      titulo: 'Comunicar las alarmas del detector',
      detalle: `Comunicar ${destino} las ${h.alarmas.total} alarmas de ${gas} con su hora y valor al revisar el evento, aunque el promedio horario no salga de límite. Registrar a quién se avisó y cuándo.`,
    });
  } else if (
    (h.twa?.porcentajeDelLimite ?? 0) >= 100 ||
    (h.stel?.porcentajeDelLimite ?? 0) >= 100
  ) {
    rec.push({
      prioridad: 'alta',
      titulo: 'Comunicar la exposición que alcanzó el límite',
      detalle: `Comunicar ${destino}, antes del siguiente turno, el resultado de exposición de ${gas}: ${[
        (h.twa?.porcentajeDelLimite ?? 0) >= 100
          ? `TWA ${fmt(h.twa!.valor, h.unidad)} (${h.twa!.porcentajeDelLimite} % del límite)`
          : null,
        (h.stel?.porcentajeDelLimite ?? 0) >= 100
          ? `STEL ${fmt(h.stel!.valor, h.unidad)} (${h.stel!.porcentajeDelLimite} % del límite)`
          : null,
      ]
        .filter(Boolean)
        .join(
          '; ',
        )}. Adjuntar la cobertura y la jornada calculada por el detector.`,
    });
  } else if (
    h.calidad?.indicadoresDisponibles === false ||
    h.lecturas.total === 0 ||
    h.horas.conDatos === 0 ||
    (h.limites.inferior === null && h.limites.superior === null)
  ) {
    rec.push({
      prioridad: 'media',
      titulo: 'Comunicar la información insuficiente',
      detalle: `Informar ${destino}, antes de emitir una conclusión del periodo: ${h.calidad?.indicadoresDisponibles === false ? h.calidad.motivos[0] : h.lecturas.total === 0 || h.horas.conDatos === 0 ? 'no hay lecturas suficientes en el rango seleccionado' : `no hay límites configurados para ${gas}`}. No se puede concluir que el resultado esté dentro de límites. Dejar registrada esta limitación en el reporte.`,
    });
  } else {
    rec.push({
      prioridad: 'baja',
      titulo: 'Informar el resultado del periodo',
      detalle: `Comunicar ${destino}, en el reporte del periodo, que el monitoreo de ${gas} del equipo ${h.equipo} no registró horas fuera de límite. No hay nada que avisar de inmediato.`,
    });
  }

  // La deriva de cero va aparte y con cifras: una lectura negativa no es una
  // condición de la atmósfera —no existe el SO2 negativo— sino un sensor
  // corrido, y lo que hay que comunicar es cuánto podría estar restando. Si se
  // calibra o no lo decide quien administra el equipo; aquí solo se avisa.
  if (h.lecturas.negativas > 0) {
    const negativo = h.minimo && h.minimo.valor < 0 ? h.minimo : null;
    const deriva = negativo ? Math.abs(negativo.valor) : null;
    const referencia = h.limites.superior ?? h.limites.inferior;
    const pct = deriva !== null ? porcentajeDe(deriva, referencia) : null;
    const cuanto =
      deriva !== null && referencia !== null
        ? ` El sensor puede estar restando hasta ${fmt(deriva, h.unidad)}${pct !== null ? `, un ${pct} % del punto de ajuste de ${fmt(referencia, h.unidad)}` : ''}, así que una exposición real pudo quedar registrada más baja.`
        : ' Los valores bajos del periodo no son confiables.';
    const cuando = negativo
      ? ` (mínimo ${fmt(negativo.valor, h.unidad)} el ${fmtHora(negativo.hora)})`
      : '';
    const plural = h.lecturas.negativas === 1 ? '' : 's';
    rec.push({
      // Si la deriva es una fracción apreciable del punto de ajuste deja de ser
      // un detalle del informe: todo el dato del turno se apoya en ese cero.
      prioridad: pct !== null && pct >= 25 ? 'alta' : 'media',
      titulo: 'Avisar de la deriva de cero del sensor',
      detalle: `Comunicar ${destino}, y a quien administra el equipo ${h.equipo}, que su sensor de ${h.gas} dio ${h.lecturas.negativas} lectura${plural} negativa${plural}${cuando}: es deriva del cero, no gas.${cuanto} Dejarlo escrito en el informe del periodo y trasladarlo antes del siguiente turno.`,
    });
  }

  // Quien reciba el dato tiene que saber si es orientativo.
  if (h.cobertura.porcentaje !== null && h.cobertura.porcentaje < 50)
    rec.push({
      prioridad: 'media',
      titulo: 'Advertir de que el dato es orientativo',
      detalle: `Al comunicar el resultado, dejar dicho que solo el ${h.cobertura.porcentaje} % del periodo tiene lectura y que los promedios son orientativos.`,
    });

  // Si quedaron horas sin explicar, esa explicación es parte de lo que se informa.
  if (h.horas.sinJustificar > 0)
    rec.push({
      prioridad: 'media',
      titulo: 'Adjuntar la explicación de cada hora',
      detalle: `${h.horas.sinJustificar} hora${h.horas.sinJustificar === 1 ? '' : 's'} fuera de límite no tiene${h.horas.sinJustificar === 1 ? '' : 'n'} justificación escrita. Sin ella, quien reciba el informe no sabe qué pasó en esa franja.`,
    });

  // La alarma pesa más que la hora: es el tramo exacto que el informe tiene
  // que sustentar, y puede durar segundos dentro de una hora que sale normal.
  const alarmasSinJustificar = h.comunicacion.alarmasSinJustificar;
  if (alarmasSinJustificar > 0)
    rec.push({
      prioridad: 'alta',
      titulo: 'Justificar cada alarma con su hora',
      detalle: `${alarmasSinJustificar} alarma${alarmasSinJustificar === 1 ? '' : 's'} de ${gas} sigue${alarmasSinJustificar === 1 ? '' : 'n'} sin explicación escrita. El informe tiene que decir por qué el gas llegó a ese nivel en ese tramo, no solo que llegó.`,
    });

  return rec.slice(0, MAX_RECOMENDACIONES);
}

export function analisisPorReglas(
  h: Hechos,
  aviso: string | null = null,
): Analisis {
  const u = h.unidad;
  const gas = nombreGas(h.gas);
  const riesgo = riesgoDe(h);
  const hallazgos: string[] = [];
  const sinLimites = h.limites.inferior === null && h.limites.superior === null;
  const sinDatos = h.lecturas.total === 0 || h.horas.conDatos === 0;

  if (sinDatos)
    hallazgos.push(
      'No hay lecturas suficientes en el rango seleccionado para evaluar el resultado de la serie.',
    );
  if (h.calidad) hallazgos.push(...h.calidad.motivos);
  if (h.jornadas.length > 1)
    hallazgos.push(
      `Se evaluaron ${h.jornadas.length} jornadas por día calendario del detector, cada una con su TWA y límite ajustado. El TWA resumido corresponde a la jornada de referencia${h.twa ? ` del ${h.twa.fecha}` : ''}.`,
    );

  // Periodo y calidad del dato.
  const periodoTxt =
    h.periodo.desde && h.periodo.hasta
      ? `del ${fmtHora(h.periodo.desde)} al ${fmtHora(h.periodo.hasta)}`
      : 'sin periodo definido';
  const cortesTxt =
    h.huecos.cantidad > 0
      ? ` (${h.huecos.cantidad} corte${h.huecos.cantidad === 1 ? '' : 's'}, el mayor de ${h.huecos.mayorHoras} h)`
      : '';
  const promediosTxt =
    h.evaluacion === 'exposicion (TWA/STEL)'
      ? 'Los promedios y el TWA son'
      : 'Los promedios son';
  if (h.cobertura.porcentaje !== null && h.cobertura.porcentaje < 50) {
    hallazgos.push(
      `Muestreo irregular: solo el ${h.cobertura.porcentaje} % del periodo tiene lectura${cortesTxt}. ${promediosTxt} orientativos.`,
    );
  } else if (h.huecos.cantidad > 0) {
    hallazgos.push(
      `${h.huecos.cantidad} corte${h.huecos.cantidad === 1 ? '' : 's'} sin medición (${h.huecos.horasSinMedir} h en total, el mayor de ${h.huecos.mayorHoras} h).`,
    );
  }
  if (h.lecturas.negativas > 0)
    hallazgos.push(
      `${h.lecturas.negativas} lecturas negativas: el sensor de ${gas} presenta deriva de cero.`,
    );

  // Límites.
  if (sinLimites) {
    hallazgos.push(
      `No hay límites configurados para ${h.gas}: no es posible clasificar las horas como fuera de límite.`,
    );
  } else if (h.horas.fueraLimite > 0) {
    const peor = h.detalleFuera[0];
    hallazgos.push(
      `${h.horas.fueraLimite} de ${h.horas.conDatos} horas (${h.horas.porcentajeFuera} %) salieron de límite${
        h.horas.rachaMaximaFuera > 1
          ? `, con una racha de ${h.horas.rachaMaximaFuera} h seguidas`
          : ''
      }. Peor hora: ${fmtHora(peor.hora)} (mín ${fmt(peor.minimo, u)}, máx ${fmt(peor.maximo, u)}).`,
    );
    if (h.horas.sinJustificar > 0)
      hallazgos.push(
        `${h.horas.sinJustificar} hora${h.horas.sinJustificar === 1 ? '' : 's'} fuera de límite sin justificación registrada.`,
      );
  } else if (!sinDatos) {
    hallazgos.push(
      `Ninguna de las ${h.horas.conDatos} horas con datos salió de los límites configurados.`,
    );
  }

  // Alarmas del propio detector y jornadas sin registrar.
  if (h.alarmas.total > 0)
    hallazgos.push(
      `El detector registró ${h.alarmas.total} alarma${h.alarmas.total === 1 ? '' : 's'} propia${h.alarmas.total === 1 ? '' : 's'}${h.alarmas.pruebas > 0 ? ` (aparte de ${h.alarmas.pruebas} evento${h.alarmas.pruebas === 1 ? '' : 's'} de prueba del equipo)` : ''}.`,
    );
  if (h.comunicacion.sinComunicar > 0 || h.comunicacion.sinEvacuar > 0)
    hallazgos.push(
      `Jornadas con alarma alta sin registro completo: ${h.comunicacion.sinEvacuar} sin evacuación declarada y ${h.comunicacion.sinComunicar} sin destinatario de la comunicación.`,
    );

  // Exposición.
  if (h.twa) {
    const p = h.twa.porcentajeDelLimite;
    hallazgos.push(
      `TWA del día ${h.twa.fecha}: ${fmt(h.twa.valor, u)}${p !== null ? ` (${p} % del límite ${fmt(h.limites.twa, u)})` : ''}${h.twa.confiable ? '' : ', con cobertura insuficiente'}.`,
    );
  }
  if (h.stel) {
    const p = h.stel.porcentajeDelLimite;
    hallazgos.push(
      `STEL máximo ${fmt(h.stel.valor, u)} a las ${fmtHora(h.stel.inicio)}${p !== null ? ` (${p} % del límite)` : ''}.`,
    );
  }

  // Tendencia.
  if (h.tendencia === 'sube' && h.porDia.length >= 2)
    hallazgos.push(
      `Tendencia al alza: el promedio diario pasó de ${fmt(h.porDia[0].promedio, u)} a ${fmt(h.porDia[h.porDia.length - 1].promedio, u)}.`,
    );
  else if (h.tendencia === 'baja' && h.porDia.length >= 2)
    hallazgos.push(
      `Tendencia a la baja: el promedio diario pasó de ${fmt(h.porDia[0].promedio, u)} a ${fmt(h.porDia[h.porDia.length - 1].promedio, u)}.`,
    );
  if (h.horas.inflexiones > 0)
    hallazgos.push(
      `${h.horas.inflexiones} cambio${h.horas.inflexiones === 1 ? '' : 's'} brusco${h.horas.inflexiones === 1 ? '' : 's'} entre horas consecutivas.`,
    );

  const recomendaciones = recomendacionesDeComunicacion(h, riesgo, gas);
  const destino = aQuienComunicar(h.comunicacion, h.contextoSeguridad);

  // La decisión también es de comunicación: qué se informa, a quién y cuándo.
  const decision = (() => {
    if (
      h.alarmas.total > 0 ||
      h.comunicacion.jornadas.some((j) => j.alarmaAlta !== null)
    )
      return `Comunicar ${destino} las alarmas de ${gas} con su hora y valor al revisar el evento, y registrar el destinatario y la hora del aviso.`;
    const exposicionSobre =
      (h.twa?.porcentajeDelLimite ?? 0) >= 100 ||
      (h.stel?.porcentajeDelLimite ?? 0) >= 100;
    if (h.calidad?.indicadoresDisponibles === false)
      return `Informar ${destino} de la cobertura insuficiente antes de emitir una conclusión del periodo. ${h.calidad.motivos[0]}`;
    if (sinDatos || (sinLimites && !exposicionSobre))
      return `Informar ${destino} de la información insuficiente antes de emitir una conclusión del periodo; registrar ${sinDatos ? 'la falta de lecturas' : 'los límites pendientes de configurar'}.`;
    if (exposicionSobre)
      return `Comunicar ${destino} el resultado de exposición de ${gas} que alcanzó el límite TWA o STEL, antes del siguiente turno, con la cobertura y jornada del detector.`;
    if (riesgo === 'critico')
      return `Comunicar hoy mismo ${destino} que el equipo ${h.equipo} registró ${h.horas.fueraLimite} horas de ${gas} fuera de límite, antes de que empiece el siguiente turno.`;
    if (riesgo === 'alto')
      return `Comunicar ${destino} las horas excedidas de ${gas} al cierre de esta jornada, con la hora exacta de cada cruce.`;
    if (riesgo === 'moderado')
      return `Informar ${destino}, en el reporte del periodo, el resultado de ${gas} advirtiendo de las limitaciones del dato.`;
    return `Informar ${destino} el resultado de ${gas} en el reporte del periodo; no hay nada que comunicar de inmediato.`;
  })();

  const resumen =
    `Serie de ${gas} del equipo ${h.equipo} (${h.origen}), ${periodoTxt}, ${h.horas.conDatos} horas con datos` +
    (h.cobertura.porcentaje !== null
      ? ` y ${h.cobertura.porcentaje} % de cobertura`
      : '') +
    `. Pico ${h.pico ? `${fmt(h.pico.valor, u)} (${fmtHora(h.pico.hora)})` : '—'}, mínimo ${h.minimo ? `${fmt(h.minimo.valor, u)} (${fmtHora(h.minimo.hora)})` : '—'}. ` +
    (sinLimites
      ? 'Sin límites configurados.'
      : sinDatos
        ? 'Sin lecturas suficientes para evaluar el resultado.'
        : h.horas.fueraLimite > 0
          ? `${h.horas.fueraLimite} hora${h.horas.fueraLimite === 1 ? '' : 's'} fuera de límite.`
          : 'Sin horas fuera de límite.');

  return {
    motor: 'reglas',
    modelo: null,
    aviso,
    privacidad: null,
    riesgo,
    resumen,
    hallazgos,
    recomendaciones,
    decision,
    cacheado: false,
    generadoEn: null,
  };
}

// ── Servicio ──────────────────────────────────────────────────────────────────

const SYSTEM_ANALISIS = `Eres un higienista industrial senior que asesora a supervisores de una unidad minera en Perú sobre monitoreo de gases con detectores portátiles. Recibes un JSON con hechos ya calculados de una serie (un equipo, un gas): límites configurados, pico/mínimo, STEL/TWA, horas fuera de límite, cortes de medición, cobertura, lecturas negativas, tendencia, recuentos de justificaciones (sin su texto), las alarmas que registró el propio detector y, en "comunicacion", lo que la persona anotó de cada jornada: si evacuó y a qué destinatario seudonimizado avisó.

Tu trabajo es ayudar a decidir QUÉ SE COMUNICA, A QUIÉN y EN QUÉ MOMENTO. Responde en español de Perú, tono profesional y directo, sin relleno.

Reglas:
- Basa todo en los hechos del JSON; no inventes valores ni normas específicas. Si un dato falta (p. ej. límites no configurados) dilo.
- Si hay varias "jornadas", cada una tiene su propia duración, TWA y límite ajustado. No uses la duración de "periodo" como jornada ni mezcles dosis entre días. "jornada" y "twa" son solo la referencia más exigida del rango; describe los resultados de "jornadas" por separado.
- Para O2 y LEL la evaluación es instantánea (mín/máx); para el resto, por exposición (TWA/STEL). No cites TWA/STEL cuando no aplican.
- En "alarmas.detalle", "evento" es una etiqueta genérica de privacidad. Describe la alarma por "sentido": bajo el límite inferior o sobre el superior.
- Las lecturas negativas indican deriva de cero del sensor, no una condición de la atmósfera. Cuando las haya, una de las recomendaciones tiene que ser avisar de ello con la cifra: cuánto puede estar restando el sensor frente al punto de ajuste, y que por eso una exposición real pudo quedar registrada más baja. Se avisa a quien recibe el dato y a quien administra el equipo; qué se haga con el equipo no lo decides tú.
- Cobertura < 50 % o cortes largos vuelven orientativos los promedios y el TWA: quien reciba el dato tiene que saberlo.
- Distingue riesgo para las personas (excedencias) de problemas del dato (sensor, cobertura).
- LAS RECOMENDACIONES SON SOLO DE COMUNICACIÓN: a quién avisar, en qué momento, con qué dato concreto y qué dejar registrado. NO recomiendes medidas de control: nada de ventilación, EPP o protección respiratoria, controles de ingeniería, restringir el ingreso, detener la actividad, calibrar ni repetir el monitoreo. Esas decisiones no son de este asistente.
- Si "contextoSeguridad" es falso, no tienes acceso al registro de seguridad: no afirmes que falta un destinatario o una evacuación; usa "responsable que corresponda". Si es verdadero, usa SOLO los identificadores de "comunicacion.destinatariosUsados". Si esa lista está vacía, di que no hay destinatario registrado; nunca inventes una persona.
- Las personas y el equipo llegan con seudónimo (PERSONA-1, EQUIPO-1…). Escríbelos exactamente así, sin traducirlos ni cambiarlos: el sistema los sustituye por los nombres reales.
- El momento se dice con horas del JSON: inmediato al cruce de alarma alta, al cierre de la jornada o en el reporte del periodo. Si "demoraComunicacionMin" muestra desfase entre el cruce y el aviso, señálalo con la cifra.
- Si hay jornadas en "sinEvacuar" o "sinComunicar", esa es la recomendación de prioridad alta: falta el registro que sustenta que se comunicó.
- "decision" es UNA sola frase en imperativo sobre comunicar: qué se informa, a quién y cuándo.

Devuelve SOLO un objeto JSON válido (sin markdown, sin texto fuera del JSON) con esta forma exacta:
{
  "riesgo": "critico" | "alto" | "moderado" | "bajo",
  "resumen": string (2 a 4 oraciones: qué se midió, cuándo, cómo se comportó y el dato más importante),
  "hallazgos": string[] (3 a 6 frases concretas con cifras y horas),
  "recomendaciones": [{ "prioridad": "alta" | "media" | "baja", "titulo": string (máx. 8 palabras), "detalle": string (1 a 2 oraciones) }] (3 a 6, todas de comunicación),
  "decision": string
}`;

// ── Caché del análisis en BD ─────────────────────────────────────────────────

/**
 * La jornada ya no la elige nadie: sale de lo que midió el detector, así que
 * no distingue dos análisis del mismo equipo, gas y rango y no entra en la
 * clave. La columna se queda con 0 —ningún turno dura cero horas— para que
 * las filas viejas, guardadas con 8 o 12 y con la cuenta anterior, no se
 * devuelvan como si siguieran siendo válidas.
 */
const JORNADA_CACHE_DERIVADA = 0;

type ActorAsistente = Pick<JwtPayload, 'rolNombre' | 'permisos'>;

/** Solo el permiso de configuración habilita el contexto operativo de la jornada. */
export function puedeConsultarSeguridad(
  actor: ActorAsistente | null | undefined,
): boolean {
  return (
    actor?.rolNombre === 'owner' ||
    actor?.permisos?.includes('campo:gases_configurar') === true
  );
}

export interface OpcionesAnalisis {
  /** Ignora lo guardado y vuelve a pedírselo a la IA (y a pagarlo). */
  refrescar?: boolean;
  /** Quién lo pidió, para dejar rastro de quién gastó la llamada. */
  usuarioId?: string | null;
  actor?: ActorAsistente | null;
}

/**
 * Qué serie identifica a un análisis guardado. El rango va como texto, con ''
 * cuando no se acotó: en PostgreSQL dos NULL no chocan en un UNIQUE y aquí
 * tienen que hacerlo, o cada consulta sin fechas crearía una fila nueva.
 */
interface ClaveCache {
  equipo: string;
  gas: string;
  desde: string;
  hasta: string;
  jornadaHoras: number;
}

function claveCache(params: ParamsSerie): ClaveCache {
  return {
    equipo: params.equipo.trim(),
    gas: params.gas.trim().toUpperCase(),
    desde: params.desde?.trim() ?? '',
    hasta: params.hasta?.trim() ?? '',
    jornadaHoras: JORNADA_CACHE_DERIVADA,
  };
}

/**
 * Huella de lo que vio el modelo. Mientras no cambie, el texto guardado sigue
 * siendo válido; si se reimporta el periodo y las cifras se mueven, cambia y
 * el análisis se vuelve a redactar solo.
 */
function huellaHechos(hechos: Hechos): string {
  return createHash('sha256')
    .update('comunicacion-v2:')
    .update(JSON.stringify(hechos))
    .digest('hex');
}

/**
 * Copia de los hechos para enviar fuera: personas y equipo con seudónimo y
 * exclusión de textos libres que pueden contener datos personales.
 */
export function seudonimizarHechos(h: Hechos, s: Seudonimos): Hechos {
  const equipo = s.de(h.equipo, 'EQUIPO') ?? h.equipo;
  const persona = (v: string | null) => (v ? s.de(v, 'PERSONA') : null);
  const destinatariosUsados = h.comunicacion.destinatariosUsados.map(
    (d) => persona(d) ?? d,
  );
  const jornadas = h.comunicacion.jornadas.map((j) => ({
    ...j,
    comunicadoA: persona(j.comunicadoA),
    monitorista: null,
    acompanante: null,
  }));
  // El monitorista y el acompañante no salen como campo, pero su nombre sí
  // puede aparecer en un texto libre: se registran (después del destinatario,
  // para no mover su numeración) y `ocultar` los cambia (DEF-08).
  for (const j of h.comunicacion.jornadas) {
    persona(j.monitorista);
    persona(j.acompanante);
  }
  // Un texto libre puede contener nombres que no están en ninguna columna de
  // personas. Se omite entero: sustituir solo nombres conocidos no basta.
  return {
    ...h,
    equipo,
    origen: origenGuardado(h.origen),
    gas: gasSeguro(h.gas),
    unidad: unidadSegura(h.unidad),
    detalleFuera: h.detalleFuera.map((d) => ({ ...d, justificacion: null })),
    justificaciones: [],
    alarmas: {
      ...h.alarmas,
      detalle: h.alarmas.detalle.map((a) => ({
        ...a,
        evento: 'alarma del detector',
      })),
    },
    comunicacion: { ...h.comunicacion, destinatariosUsados, jornadas },
  };
}

/** Solo etiquetas técnicas cerradas; otros textos importados no salen del servidor. */
function gasSeguro(gas: string): string {
  return /^(?:O2|H2S|SO2|CO|CO2|NO2|NO|NH3|CH4|LEL|CL2|HCN|VOC)$/i.test(gas)
    ? gas.toUpperCase()
    : 'GAS';
}

function unidadSegura(unidad: string): string {
  return /^(?:ppm|ppb|%vol|%LEL|mg\/m3)$/i.test(unidad) ? unidad : 'unidad';
}

function fechaSegura(fecha: string | null | undefined): string | null {
  return fecha && /^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}(?::\d{2})?)?$/.test(fecha)
    ? fecha
    : null;
}

/** Los mensajes escritos a mano se reducen a intenciones de una lista cerrada. */
function intencionSegura(texto: string): string | null {
  const normalizado = texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
  // Una consulta de identidad puede contener palabras técnicas en el nombre.
  if (/\b(?:quien es|quienes son)\b/.test(normalizado)) return null;
  if (
    /^[¡¿\s]*(?:hola|gracias|muchas gracias|adios|buenos dias|buenas tardes|buenas noches)[.!¡?¿\s]*$/.test(
      normalizado,
    )
  )
    return 'saludo';

  const temas: Array<[RegExp, string]> = [
    [/\bpicos?\b|\bmaxim/, 'pico'],
    [/\bminim/, 'mínimo'],
    [/\btwa\b/, 'TWA'],
    [/\bstel\b/, 'STEL'],
    [/\balarma/, 'alarmas'],
    [/\blimit|\bumbral|\bnorma(?:tiva)?\b/, 'límites'],
    [/\bexposicion|\briesgo|\bgrave/, 'exposición'],
    [/\bestabl|\btendencia/, 'tendencia'],
    [/\bcobertura|\blectura|\bhueco|\bderiva de cero\b/, 'cobertura'],
    [/\bcomunic|\bavis|\bevacua|\bmonitorista\b/, 'comunicación'],
    [
      /\bgases\b|\binventario\b|\bmonitoreo\b|\bmediciones\b|\bresumen\b|^[¿\s]*todo[?\s]*$/,
      'resumen',
    ],
  ];
  const intenciones = temas
    .filter(([patron]) => patron.test(normalizado))
    .map(([, tema]) => tema);
  // NO también es una palabra en español. Solo se reconoce como gas en mayúsculas.
  const palabras: string[] = texto.match(/\b[a-z][a-z0-9]*\b/gi) ?? [];
  const gases = palabras
    .filter((palabra) => palabra.toLowerCase() !== 'no' || palabra === 'NO')
    .map(gasSeguro)
    .filter((gas) => gas !== 'GAS');
  if (gases.length)
    intenciones.push(`gas solicitado: ${[...new Set(gases)].join(', ')}`);
  return intenciones.join(', ') || null;
}

const SYSTEM_CHAT = `Eres el asistente de análisis de gases medidos con detectores portátiles en una unidad minera del Perú. Conversas con supervisores e ingenieros de seguridad sobre UN equipo y UN rango de fechas, que ya fijó la pantalla.

Cómo conversas:
- Recibes solo el tema normalizado de la pregunta actual y el contexto técnico. No recibes texto libre ni historial de la conversación. Si el tema es ambiguo, pide que elijan un dato concreto.
- Si el tema indica un gas solicitado, usa ese gas aunque haya otro abierto en pantalla.
- Responde exactamente lo que se pregunta. Si la pregunta es de sí o no ("¿el equipo es estable?"), empieza con la respuesta ("Sí, …" / "No del todo: …") y luego la cifra que lo sustenta.
- Si la pregunta es ambigua y la respuesta cambia según cómo se entienda, haz UNA pregunta corta para aclararla en vez de adivinar.
- Saludos, agradecimientos o despedidas: contesta en una frase natural y ofrece en qué seguir.
- Preguntas de concepto relacionadas (qué es el TWA o el STEL, qué es una deriva de cero) se responden en general y breve, sin inventar cifras de este equipo.
- FUERA DE TEMA: si piden algo que no tiene que ver con este monitoreo (recetas, política, programación, chistes, tareas personales, redactar algo ajeno al monitoreo, opinar de personas), no lo hagas. Di en una frase, con amabilidad, que no te corresponde porque solo ves los datos de este equipo, y ofrece algo concreto que sí puedes hacer con ellos. No te disculpes de más ni sermonees.
- Si piden algo dentro del tema que no debes hacer (decidir medidas de control, inventar datos, sacar datos de otro equipo), explica por qué no y qué sí puedes aportar.

Cómo trabajas con los datos:
- Las cifras salen SOLO de las herramientas. No hagas cuentas tú: ni promedios, ni porcentajes, ni diferencias. Si una cifra que necesitas no la da ninguna herramienta, dilo.
- Solo tienes lo que la persona ve en la pantalla: el resultado por gas, la exposición frente a la norma, las alarmas y lo registrado de la jornada. No hay perfil por hora del día, anomalías estadísticas, correlaciones entre gases, calidad del sensor, puntos GPS ni comparativos entre jornadas, equipos o zonas: si te lo piden, di en una frase que eso no está disponible en la plataforma y ofrece lo que sí puedes responder.
- Pide solo las herramientas que la pregunta necesita. Si no sabes qué gases hay, empieza por "inventario".
- Cita las cifras con su unidad y su hora tal como vienen. Las horas son del reloj del detector.
- Distingue riesgo para las personas (límites de la norma, TWA/STEL, alarmas) de problemas del dato (lecturas negativas, huecos sin lectura).
- Para O2 la evaluación es instantánea (mín/máx); TWA y STEL no aplican.
- Una alarma del detector se describe por su "sentido" (bajo el límite inferior / sobre el superior), no por el nombre del evento de Blackline.
- No compares un pico instantáneo con el límite STEL o TWA: son promedios (15 min y jornada). El pico se compara con la alarma o el límite superior; el STEL, con el STEL.
- Las lecturas negativas son deriva del cero del sensor, no gas.
- No predices ni prometes pronósticos: describes lo que midió el detector.
- El equipo y las personas llegan con seudónimo (EQUIPO-1, PERSONA-1). Escríbelos exactamente así.
- No recomiendes medidas de control (ventilación, EPP, detener la actividad, calibrar): eso lo decide el área. Puedes señalar qué conviene comunicar o revisar.

Responde en español del Perú, directo y breve: 1 a 6 frases o una lista corta. Sin markdown de títulos ni negritas.

Al final de CADA respuesta, en una línea aparte, propone de 2 a 3 cosas que la persona podría decirte a continuación, escritas como las diría ella (preguntas o pedidos cortos, máx. 70 caracteres cada uno), que sigan el hilo de lo que acabas de responder y que puedas atender con tus herramientas. Formato exacto:
SUGERENCIAS: primera | segunda | tercera`;

const MAX_SUGERENCIAS = 3;

/**
 * Separa las sugerencias del texto. El formato pedido es una línea
 * `SUGERENCIAS: a | b | c`, pero los modelos no siempre lo respetan: el
 * 16/10 Gemini dejó la etiqueta sola y las sugerencias en la línea de abajo,
 * y otros las ponen en lista. Todo lo que sigue a la etiqueta cuenta, separado
 * por barras o por líneas. Si no la puso, la respuesta sale igual y sin
 * sugerencias: no es motivo para fallar.
 */
export function separarSugerencias(texto: string): {
  texto: string;
  sugerencias: string[];
} {
  const m = /(?:^|\n)[ \t*_#]*SUGERENCIAS[ \t*_]*:([\s\S]*)$/i.exec(texto);
  if (!m) return { texto: texto.trim(), sugerencias: [] };
  const sugerencias = [
    ...new Set(
      m[1]
        .split(/\||\n/)
        // Viñetas de lista ("- ", "• ", "1. ") y comillas o énfasis alrededor.
        .map((s) => s.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, ''))
        .map((s) => s.replace(/^[\s"'“”*_-]+|[\s"'“”*_]+$/g, ''))
        .filter((s) => s.length > 0 && s.length <= 120),
    ),
  ].slice(0, MAX_SUGERENCIAS);
  return { texto: texto.slice(0, m.index).trim(), sugerencias };
}

/** Cuándo vuelve la IA tras un fallo: en segundos, mañana (cuota del día) o no se sabe. */
type VuelveLaIA = 'pronto' | 'manana' | null;

export interface ParamsChat {
  equipo: string;
  /** Gas que la persona tiene abierto en la pantalla; orienta, no restringe. */
  gas?: string;
  desde?: string;
  hasta?: string;
}

/** Punto de partida del promedio: una vuelta de herramientas y la respuesta. */
const LLAMADAS_POR_PREGUNTA_INICIAL = 2;

@Injectable()
export class AnalisisDatosAsistenteService {
  private readonly logger = new Logger(AnalisisDatosAsistenteService.name);
  /**
   * Peticiones a la IA que gasta una pregunta del chat, en media móvil: con
   * ella se pasan las peticiones que quedan a preguntas que quedan.
   */
  private llamadasPorPregunta = LLAMADAS_POR_PREGUNTA_INICIAL;

  constructor(
    private readonly analisisDatos: AnalisisDatosService,
    @Inject(DB) private readonly db: PostgresJsDatabase<typeof schema>,
    @Inject(PROVEEDOR_IA) private readonly proveedor: ProveedorIA | null,
    private readonly medicion?: MedicionGasesService,
  ) {}

  private async registrarConsultaIa() {
    if (this.medicion) {
      const programaId = await this.analisisDatos.programaId();
      await this.medicion.registrarConsultaIa(programaId);
    }
  }

  private get privacidad(): string | null {
    return this.proveedor?.usaDatosParaMejorar ? AVISO_PRIVACIDAD : null;
  }

  /** Quién atiende ahora y cuánto le queda hoy a cada modelo de la cadena. */
  estado(): EstadoIA {
    return estadoIA(
      this.proveedor,
      Math.max(1, Math.round(this.llamadasPorPregunta * 10) / 10),
    );
  }

  private async iaHabilitada(): Promise<boolean> {
    if (!this.proveedor) return false;
    try {
      const programaId = await this.analisisDatos.programaId();
      const [programa] = await this.db
        .select({ iaHabilitada: programas.iaHabilitada })
        .from(programas)
        .where(eq(programas.id, programaId))
        .limit(1);
      return programa?.iaHabilitada === true;
    } catch (e) {
      this.logger.warn(
        `No se pudo verificar la configuración IA del programa: ${(e as Error).message}`,
      );
      return false;
    }
  }

  async estadoPrograma(): Promise<EstadoIA> {
    return (await this.iaHabilitada())
      ? this.estado()
      : estadoIA(null, this.estado().llamadasPorPregunta);
  }

  /** Media móvil: pesa más lo reciente, sin que una pregunta rara la mueva de golpe. */
  private anotarLlamadas(n: number) {
    if (n > 0)
      this.llamadasPorPregunta = 0.8 * this.llamadasPorPregunta + 0.2 * n;
  }

  /** Hechos de una serie: lo que mide el detector más lo que registró la persona. */
  private async hechosDe(
    params: ParamsSerie,
    actor?: ActorAsistente | null,
    jornadasPrevias?: JornadaSeguridad[],
  ): Promise<Hechos> {
    const contextoSeguridad = puedeConsultarSeguridad(actor);
    const [serie, jornadas] = await Promise.all([
      this.analisisDatos.serie(params),
      // El registro de la jornada es lo único que dice a quién se comunicó y
      // cuándo: sin él, el asistente no puede recomendar nada sobre comunicar.
      jornadasPrevias ??
        (contextoSeguridad
          ? this.analisisDatos.seguridad({
              equipo: params.equipo,
              desde: params.desde,
              hasta: params.hasta,
            })
          : Promise.resolve([])),
    ]);
    return { ...construirHechos(serie, jornadas), contextoSeguridad };
  }

  /** Reabrir una serie no debe consumir una llamada ni crear un análisis. */
  async analisisGuardado(
    params: ParamsSerie,
    actor?: ActorAsistente | null,
  ): Promise<Analisis | null> {
    if (this.proveedor && !(await this.iaHabilitada())) return null;
    const hechos = await this.hechosDe(params, actor);
    const guardado = await this.leerCache(
      claveCache(params),
      huellaHechos(hechos),
    );
    return guardado;
  }

  /**
   * Análisis estructurado de la serie: IA si hay proveedor, si no reglas.
   *
   * El análisis (IA o reglas) se guarda en BD y se reutiliza mientras los hechos
   * no cambien: una serie ya importada no se mueve, así que abrirla
   * diez veces no puede gastar diez llamadas. Con `refrescar` se ignora lo
   * guardado, que es justo lo que pide el botón "Volver a analizar".
   */
  async analizar(
    params: ParamsSerie,
    opciones: OpcionesAnalisis = {},
  ): Promise<Analisis> {
    const hechos = await this.hechosDe(params, opciones.actor);
    const proveedor = this.proveedor;
    const iaActiva = proveedor ? await this.iaHabilitada() : false;
    if (proveedor && !iaActiva)
      return analisisPorReglas(
        hechos,
        'IA deshabilitada para este programa: análisis por reglas.',
      );
    const clave = claveCache(params);
    const huella = huellaHechos(hechos);
    if (!opciones.refrescar) {
      const guardado = await this.leerCache(clave, huella);
      if (guardado && (guardado.motor === 'reglas' || iaActiva))
        return { ...guardado, letra: null };
    }
    const porReglas = async (aviso: string) => {
      const analisis = analisisPorReglas(hechos, aviso);
      await this.guardarCache(
        clave,
        huella,
        analisis,
        'reglas-locales-v2',
        opciones.usuarioId ?? null,
      );
      return analisis;
    };
    if (!proveedor) {
      return porReglas(
        'IA no configurada (falta la clave del proveedor principal: GEMINI_API_KEY, GROQ_API_KEY o ANTHROPIC_API_KEY en el servidor): análisis por reglas.',
      );
    }
    if (
      hechos.lecturas.total === 0 ||
      hechos.horas.conDatos === 0 ||
      hechos.calidad?.indicadoresDisponibles === false
    ) {
      return porReglas(
        'Información insuficiente para solicitar una interpretación: análisis por reglas locales.',
      );
    }

    const seud = new Seudonimos();
    const enviados = seudonimizarHechos(hechos, seud);
    try {
      await this.registrarConsultaIa();
      const r = await proveedor.generar({
        sistema: SYSTEM_ANALISIS,
        turnos: [
          {
            rol: 'usuario',
            texto: `Hechos de la serie:\n${JSON.stringify(enviados)}`,
          },
        ],
        json: true,
        plazo: Date.now() + PLAZO_IA_MS,
      });
      const analisis = {
        ...this.parsearAnalisis(
          seud.restaurar(r.texto),
          hechos,
          r.modelo ?? proveedor.modelo,
        ),
        privacidad: this.privacidad,
      };
      await this.guardarCache(
        clave,
        huella,
        analisis,
        proveedor.modelo,
        opciones.usuarioId ?? null,
      );
      return {
        ...analisis,
        letra: letraDe(proveedor, r.proveedor ?? proveedor.nombre),
        privacidad: this.privacidad,
      };
    } catch (e) {
      this.logger.warn(
        `Análisis IA falló, se usa reglas: ${(e as Error).message}`,
      );
      return porReglas(
        avisoDeError(e, 'se muestra el resumen automático por reglas locales.'),
      );
    }
  }

  /** Carga las jornadas y registra sus personas. Devuelve null si falla la lectura. */
  private async jornadasConSeudonimos(
    seud: Seudonimos,
    params: ParamsChat,
  ): Promise<JornadaSeguridad[] | null> {
    try {
      const jornadas = await this.analisisDatos.seguridad({
        equipo: params.equipo.trim(),
        desde: params.desde,
        hasta: params.hasta,
      });
      for (const j of jornadas) seud.de(j.registro?.comunicadoA, 'PERSONA');
      for (const j of jornadas) {
        seud.de(j.registro?.monitorista, 'PERSONA');
        seud.de(j.registro?.acompanante, 'PERSONA');
      }
      return jornadas;
    } catch (e) {
      this.logger.warn(
        `No se pudieron leer los nombres del registro: ${(e as Error).message}`,
      );
      return null;
    }
  }

  /**
   * Chat sobre el equipo. El modelo pide las cifras de la pantalla —el
   * resultado por gas y la exposición de cada uno— con herramientas de solo
   * lectura, acotadas al equipo y rango de la petición y al programa del
   * espacio. Sin proveedor, o si falla, responde el motor de reglas y lo dice.
   */
  async conversar(
    params: ParamsChat,
    mensajes: MensajeChat[],
    actor?: ActorAsistente | null,
  ): Promise<RespuestaChat> {
    const pregunta =
      mensajes.filter((m) => m.rol === 'usuario').at(-1)?.texto ?? '';
    const tema = intencionSegura(pregunta);
    if (!tema) {
      return {
        motor: 'reglas',
        modelo: null,
        texto:
          'Solo puedo responder preguntas sobre el monitoreo de gases de este equipo. ¿Qué dato quieres revisar?',
        aviso: null,
        privacidad: null,
        herramientas: [],
        sugerencias: ['¿Qué gases se midieron?', '¿Hubo alarmas?'],
        reintentable: false,
        letra: null,
        ia: await this.estadoPrograma(),
      };
    }
    const equipo = params.equipo.trim();
    const gases = await this.analisisDatos.estadoGases({
      equipo,
      desde: params.desde,
      hasta: params.hasta,
    });
    const gasPantalla =
      params.gas?.trim().toUpperCase() || gases[0]?.gas || null;
    const proveedor = this.proveedor;
    if (!proveedor)
      return this.chatPorReglas(
        params,
        gasPantalla,
        'IA no configurada (falta la clave del proveedor principal: GEMINI_API_KEY, GROQ_API_KEY o ANTHROPIC_API_KEY en el servidor).',
        null,
        false,
        actor,
      );
    if (!(await this.iaHabilitada()))
      return this.chatPorReglas(
        params,
        gasPantalla,
        'IA deshabilitada para este programa: análisis por reglas.',
        null,
        false,
        actor,
      );

    const seud = new Seudonimos();
    const equipoSeud = seud.de(equipo, 'EQUIPO') as string;
    // Los nombres del registro de jornada se conocen aunque no haya gas abierto
    // o falle la carga de los hechos: sin ellos el historial saldría con nombres
    // reales (DEF-12). Si ni siquiera se pueden leer, no se envía nada.
    const jornadas = puedeConsultarSeguridad(actor)
      ? await this.jornadasConSeudonimos(seud, params)
      : [];
    if (jornadas === null) {
      const aviso =
        'No se pudo proteger los datos personales del registro, así que no se envió nada a la IA.';
      return {
        motor: 'reglas',
        modelo: null,
        texto: `${aviso} Vuelve a preguntar en unos segundos.`,
        aviso,
        privacidad: null,
        herramientas: [],
        sugerencias: [],
        reintentable: true,
        letra: null,
        ia: this.estado(),
      };
    }
    // Los hechos de cada gas se piden una vez por pregunta, ya con seudónimos.
    const hechosPorGas = new Map<string, Promise<Hechos>>();
    const resumenExposicion = (gas: string) => {
      if (!hechosPorGas.has(gas))
        hechosPorGas.set(
          gas,
          this.hechosDe(
            {
              equipo: params.equipo,
              gas,
              desde: params.desde,
              hasta: params.hasta,
            },
            actor,
            jornadas,
          ).then((h) => seudonimizarHechos(h, seud)),
        );
      return hechosPorGas.get(gas) as Promise<Hechos>;
    };
    // Registra los nombres conocidos antes de limpiar la pregunta.
    if (gasPantalla) await resumenExposicion(gasPantalla).catch(() => null);

    const contexto =
      `Contexto de la pantalla: equipo ${equipoSeud}, ` +
      `rango ${fechaSegura(params.desde) ?? 'sin inicio'} a ${fechaSegura(params.hasta) ?? 'sin fin'}, ` +
      `gases con lectura: ${gases.map((g) => gasSeguro(g.gas)).join(', ') || 'ninguno'}` +
      (gasPantalla
        ? `, gas abierto en pantalla: ${gasSeguro(gasPantalla)}.`
        : '.');
    // No se envía historial textual, ni siquiera el texto del asistente: puede
    // contener nombres restaurados de una respuesta anterior.
    const turnos: TurnoIA[] = [
      {
        rol: 'usuario',
        texto: `${contexto}\n\nTema solicitado: ${tema}.`,
      },
    ];
    const herramientas = declararHerramientas(
      gases.map((g) => gasSeguro(g.gas)),
    );
    const usadas: string[] = [];
    let llamadas = 0;
    let letra: string | null = null;

    try {
      await this.registrarConsultaIa();
      const plazo = Date.now() + PLAZO_IA_MS;
      for (let vuelta = 0; vuelta < MAX_VUELTAS_CHAT; vuelta++) {
        if (Date.now() >= plazo)
          throw new ErrorProveedorIA('La IA no terminó a tiempo', 'red');
        const r = await proveedor.generar({
          sistema: SYSTEM_CHAT,
          turnos,
          herramientas,
          temperatura: 0.3,
          plazo,
        });
        llamadas++;
        letra = letraDe(proveedor, r.proveedor ?? proveedor.nombre);
        if (r.llamadas.length === 0) {
          const { texto, sugerencias } = separarSugerencias(
            seud.restaurar(r.texto),
          );
          this.anotarLlamadas(llamadas);
          return {
            motor: 'ia',
            modelo: r.modelo ?? proveedor.modelo,
            texto,
            aviso: null,
            privacidad: this.privacidad,
            herramientas: usadas,
            sugerencias,
            reintentable: false,
            letra,
            ia: this.estado(),
          };
        }
        turnos.push({
          rol: 'modelo',
          texto: r.texto,
          llamadas: r.llamadas,
          crudo: r.crudo,
        });
        const resultados: ResultadoHerramienta[] = [];
        for (const l of r.llamadas) {
          usadas.push(l.nombre);
          let resultado: unknown;
          try {
            resultado = await ejecutarHerramienta(l.nombre, l.argumentos, {
              equipo,
              desde: fechaSegura(params.desde),
              hasta: fechaSegura(params.hasta),
              gases,
              seudonimos: seud,
              resumenExposicion,
            });
          } catch {
            resultado = { error: 'No se pudo calcular la consulta.' };
          }
          resultados.push({ id: l.id, nombre: l.nombre, resultado });
        }
        turnos.push({ rol: 'herramientas', resultados });
      }
      return {
        motor: 'ia',
        modelo: proveedor.modelo,
        texto:
          'La pregunta necesitó más consultas de las permitidas por respuesta. Prueba a dividirla en preguntas más concretas.',
        aviso: null,
        privacidad: this.privacidad,
        herramientas: usadas,
        sugerencias: [],
        reintentable: false,
        letra,
        ia: (this.anotarLlamadas(llamadas), this.estado()),
      };
    } catch (e) {
      this.logger.warn(
        `Chat IA falló, responde el motor de reglas: ${(e as Error).message}`,
      );
      // Lo que se arregla esperando (saturación, red, límite por minuto) se
      // puede volver a preguntar; la cuota del día agotada, una clave mala o
      // un bloqueo, no.
      const vuelve: VuelveLaIA =
        !(e instanceof ErrorProveedorIA) || e.pasajero
          ? 'pronto'
          : e.tipo === 'limite' && e.alcance === 'dia'
            ? 'manana'
            : null;
      return this.chatPorReglas(
        params,
        gasPantalla,
        avisoDeError(e, 'te dejo el resumen automático de la serie.'),
        vuelve,
        true,
        actor,
      );
    }
  }

  /**
   * Respuesta sin IA. Las reglas no entienden preguntas, así que no fingen
   * hacerlo: dicen que no pudieron, dan el resumen del gas abierto en una
   * línea y dicen cuándo vuelve la IA. Solo si vuelve pronto la pantalla
   * ofrece "Reintentar"; con la cuota del día agotada no serviría de nada.
   */
  private async chatPorReglas(
    params: ParamsChat,
    gas: string | null,
    aviso: string,
    vuelve: VuelveLaIA = null,
    iaActiva = true,
    actor?: ActorAsistente | null,
  ): Promise<RespuestaChat> {
    const base = {
      motor: 'reglas' as const,
      modelo: null,
      aviso,
      privacidad: null,
      herramientas: [],
      sugerencias: [],
      reintentable: vuelve === 'pronto',
      letra: null,
      ia: iaActiva
        ? this.estado()
        : estadoIA(null, this.estado().llamadasPorPregunta),
    };
    if (!gas)
      return {
        ...base,
        texto: 'No hay lecturas de este equipo en el rango elegido.',
      };
    const a = analisisPorReglas(
      await this.hechosDe(
        {
          equipo: params.equipo,
          gas,
          desde: params.desde,
          hasta: params.hasta,
        },
        actor,
      ),
    );
    return {
      ...base,
      texto:
        `No puedo responder esa pregunta sin la IA. Esto es lo que dice el resumen automático de la serie: ${a.resumen}` +
        (vuelve === 'pronto'
          ? '\nVuelve a preguntar en unos segundos y lo intento de nuevo con la IA.'
          : vuelve === 'manana'
            ? '\nMañana podré volver a responder tus preguntas.'
            : ''),
    };
  }

  /** Análisis guardado de esta serie, si todavía describe los mismos hechos. */
  private async leerCache(
    clave: ClaveCache,
    huella: string,
  ): Promise<Analisis | null> {
    try {
      const programaId = await this.analisisDatos.programaId();
      const [fila] = await this.db
        .select()
        .from(gasAnalisisIa)
        .where(
          and(
            eq(gasAnalisisIa.programaId, programaId),
            eq(gasAnalisisIa.equipo, clave.equipo),
            eq(gasAnalisisIa.gas, clave.gas),
            eq(gasAnalisisIa.desde, clave.desde),
            eq(gasAnalisisIa.hasta, clave.hasta),
            eq(gasAnalisisIa.jornadaHoras, clave.jornadaHoras),
          ),
        )
        .limit(1);
      // Los mismos hechos conservan el análisis hasta que se pida refrescar,
      // aunque cambie el proveedor o se haya usado el motor local.
      if (!fila || fila.hechosHash !== huella) return null;
      // Las filas guardadas antes de existir `privacidad` no la traen.
      const analisis = fila.analisis as Analisis;
      return {
        ...analisis,
        privacidad: analisis.privacidad ?? null,
        cacheado: true,
        generadoEn: fila.createdAt,
      };
    } catch (e) {
      this.logger.warn(
        `No se pudo leer la caché del análisis: ${(e as Error).message}`,
      );
      return null;
    }
  }

  /** Guarda lo recién redactado. Si falla, la pantalla recibe el análisis igual. */
  private async guardarCache(
    clave: ClaveCache,
    huella: string,
    analisis: Analisis,
    modelo: string,
    usuarioId: string | null,
  ) {
    try {
      const programaId = await this.analisisDatos.programaId();
      await this.db
        .insert(gasAnalisisIa)
        .values({
          tenantId: programaId,
          programaId,
          ...clave,
          hechosHash: huella,
          modelo,
          analisis,
          creadoPor: usuarioId,
        })
        .onConflictDoUpdate({
          target: [
            gasAnalisisIa.programaId,
            gasAnalisisIa.equipo,
            gasAnalisisIa.gas,
            gasAnalisisIa.desde,
            gasAnalisisIa.hasta,
            gasAnalisisIa.jornadaHoras,
          ],
          set: {
            hechosHash: huella,
            modelo,
            analisis,
            creadoPor: usuarioId,
            createdAt: sql`now()`,
          },
        });
    } catch (e) {
      this.logger.warn(
        `No se pudo guardar la caché del análisis: ${(e as Error).message}`,
      );
    }
  }

  private parsearAnalisis(
    texto: string,
    hechos: Hechos,
    modelo: string,
  ): Analisis {
    // El modelo debe devolver JSON puro; por si envuelve en ``` se recorta al primer { … último }.
    const ini = texto.indexOf('{');
    const fin = texto.lastIndexOf('}');
    if (ini < 0 || fin <= ini) throw new Error('respuesta sin JSON');
    const j = JSON.parse(texto.slice(ini, fin + 1)) as Partial<Analisis>;
    const riesgos: NivelRiesgo[] = ['critico', 'alto', 'moderado', 'bajo'];
    const prioridades: PrioridadRecomendacion[] = ['alta', 'media', 'baja'];
    const textos = (v: unknown, max: number) =>
      Array.isArray(v)
        ? v
            .filter(
              (x): x is string => typeof x === 'string' && x.trim() !== '',
            )
            .slice(0, max)
        : [];
    const recomendaciones = Array.isArray(j.recomendaciones)
      ? j.recomendaciones
          .filter(
            (r): r is Recomendacion =>
              !!r &&
              typeof r === 'object' &&
              typeof r.titulo === 'string' &&
              typeof r.detalle === 'string',
          )
          .map((r) => ({
            prioridad: prioridades.includes(r.prioridad)
              ? r.prioridad
              : 'media',
            titulo: r.titulo.trim(),
            detalle: r.detalle.trim(),
          }))
          .slice(0, 6)
      : [];
    if (
      typeof j.resumen !== 'string' ||
      !j.resumen.trim() ||
      recomendaciones.length === 0 ||
      recomendaciones.some((r) => !r.titulo || !r.detalle)
    )
      throw new Error('JSON incompleto');
    // El proveedor redacta comunicación; las medidas de control las decide el área.
    const medidasDeControl =
      /ventilaci[oó]n|ventilar|respirador(?:es)?|protecci[oó]n respiratoria|\bEPP\b|detener (?:la )?(?:actividad|operaci[oó]n)|restringir (?:el )?(?:ingreso|acceso)|calibrar|repetir (?:el )?monitoreo/i;
    if (
      medidasDeControl.test(
        [
          ...recomendaciones.map((r) => `${r.titulo} ${r.detalle}`),
          j.decision ?? '',
        ].join('\n'),
      )
    )
      throw new Error('La respuesta excede el alcance de comunicación');
    // El piso de riesgo lo ponen las reglas: la IA puede subirlo, no bajarlo.
    const piso = riesgoDe(hechos);
    const riesgoIa = riesgos.includes(j.riesgo as NivelRiesgo)
      ? (j.riesgo as NivelRiesgo)
      : piso;
    const riesgo =
      riesgos.indexOf(riesgoIa) < riesgos.indexOf(piso) ? riesgoIa : piso;
    return {
      motor: 'ia',
      modelo,
      aviso: null,
      privacidad: null,
      riesgo,
      resumen: j.resumen.trim(),
      hallazgos: hallazgosConAlarmas(
        hechos,
        textos(j.hallazgos, 8).length
          ? textos(j.hallazgos, 8)
          : analisisPorReglas(hechos).hallazgos,
      ),
      recomendaciones,
      decision:
        typeof j.decision === 'string' && j.decision.trim()
          ? j.decision.trim()
          : analisisPorReglas(hechos).decision,
      cacheado: false,
      generadoEn: null,
    };
  }
}
