import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AnalisisDatosService, HoraAgregada, ParamsSerie, Serie } from './analisis-datos.service';

/**
 * Asistente de decisiones de "Análisis de datos" (Cerro Verde): a partir de la
 * serie ya calculada en SQL (`AnalisisDatosService.serie`) arma un paquete de
 * hechos compacto (nunca las lecturas crudas) y pide a Claude un resumen,
 * hallazgos, recomendaciones priorizadas y una decisión sugerida, en JSON.
 * También responde preguntas libres sobre la misma serie.
 *
 * Sin `ANTHROPIC_API_KEY`, o si la API falla, el análisis sale de un motor de
 * reglas local con la misma forma (`motor: 'reglas'`), para que la pantalla
 * siempre tenga algo útil que mostrar. Las preguntas libres sí requieren la
 * clave.
 */

// ── Tipos que viajan al frontend ──────────────────────────────────────────────

export type PrioridadRecomendacion = 'alta' | 'media' | 'baja';

export interface Recomendacion {
  prioridad: PrioridadRecomendacion;
  titulo: string;
  detalle: string;
}

export type NivelRiesgo = 'critico' | 'alto' | 'moderado' | 'bajo';

export interface Analisis {
  /** Quién redactó: modelo de Claude o reglas locales. */
  motor: 'ia' | 'reglas';
  modelo: string | null;
  /** Aviso cuando se cayó a reglas por un problema con la IA. */
  aviso: string | null;
  riesgo: NivelRiesgo;
  resumen: string;
  hallazgos: string[];
  recomendaciones: Recomendacion[];
  /** Una sola decisión, en imperativo, para el responsable del área. */
  decision: string;
  /** Preguntas de seguimiento sugeridas para el chat. */
  sugerencias: string[];
}

export interface Respuesta {
  modelo: string;
  texto: string;
}

export interface ConsultaAsistente extends ParamsSerie {
  /** Pregunta libre; si falta, se devuelve el análisis estructurado. */
  pregunta?: string;
  /** Turnos previos del chat (para dar contexto a la pregunta). */
  historial?: Array<{ rol: 'usuario' | 'asistente'; texto: string }>;
}

// ── Hechos que ve el modelo ───────────────────────────────────────────────────

interface HoraFuera {
  hora: string;
  promedio: number | null;
  minimo: number | null;
  maximo: number | null;
  justificacion: string | null;
}

interface Hechos {
  equipo: string;
  origen: string;
  gas: string;
  unidad: string;
  evaluacion: 'exposicion (TWA/STEL)' | 'instantaneo (min/max)';
  periodo: { desde: string | null; hasta: string | null; minutos: number; dias: number };
  cobertura: { minutos: number; porcentaje: number | null };
  lecturas: { total: number; negativas: number };
  limites: { inferior: number | null; superior: number | null; stel: number | null; twa: number | null };
  pico: { valor: number; hora: string } | null;
  minimo: { valor: number; hora: string } | null;
  stel: { valor: number; inicio: string; confiable: boolean; porcentajeDelLimite: number | null } | null;
  twa: { valor: number; fecha: string; confiable: boolean; porcentajeDelLimite: number | null } | null;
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
  porDia: Array<{ fecha: string; promedio: number; maximo: number; minimo: number; horasFuera: number }>;
  tendencia: 'sube' | 'baja' | 'estable' | 'sin dato';
  justificaciones: Array<{ hora: string; texto: string }>;
}

const MAX_DETALLE_FUERA = 24;
const MAX_JUSTIFICACIONES = 12;
const MODELO_POR_DEFECTO = 'claude-sonnet-5';
const TIMEOUT_MS = 60_000;

function redondear(v: number, dec = 2): number {
  const f = 10 ** dec;
  return Math.round(v * f) / f;
}

function porcentajeDe(valor: number, limite: number | null): number | null {
  return limite === null || limite === 0 ? null : Math.round((valor / limite) * 100);
}

/** Cuánto se sale una hora de los límites (para ordenar las más severas). */
function severidad(h: HoraAgregada, inf: number | null, sup: number | null): number {
  let s = 0;
  if (sup !== null && h.maximo !== null && h.maximo > sup) s = Math.max(s, (h.maximo - sup) / (Math.abs(sup) || 1));
  if (inf !== null && h.minimo !== null && h.minimo < inf) s = Math.max(s, (inf - h.minimo) / (Math.abs(inf) || 1));
  return s;
}

export function construirHechos(serie: Serie): Hechos {
  const { umbral, exposicion: e } = serie;
  const conDatos = serie.horas.filter((h) => h.lecturas > 0);
  const fuera = conDatos.filter((h) => h.fueraLimite);

  // Racha más larga de horas contiguas fuera de límite.
  let racha = 0;
  let mejorRacha = 0;
  for (const h of conDatos) {
    racha =
      h.fueraLimite && (h.horasDesdeAnterior === null || h.horasDesdeAnterior <= 1) ? racha + 1 : h.fueraLimite ? 1 : 0;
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
  const dias = new Map<string, { suma: number; peso: number; max: number; min: number; fuera: number }>();
  for (const h of conDatos) {
    if (h.promedio === null) continue;
    const fecha = h.hora.slice(0, 10);
    const d = dias.get(fecha) ?? { suma: 0, peso: 0, max: -Infinity, min: Infinity, fuera: 0 };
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

  return {
    equipo: serie.equipo,
    origen: serie.origen,
    gas: serie.gas,
    unidad: serie.unidad,
    evaluacion: e.aplicaExposicion ? 'exposicion (TWA/STEL)' : 'instantaneo (min/max)',
    periodo: { desde: primera, hasta: ultima, minutos: e.periodoMin, dias: porDia.length },
    cobertura: {
      minutos: e.coberturaMin,
      porcentaje: e.periodoMin > 0 ? Math.min(100, Math.round((e.coberturaMin / e.periodoMin) * 100)) : null,
    },
    lecturas: { total: e.lecturas, negativas: e.negativas },
    limites: { inferior: umbral.limiteInferior, superior: umbral.limiteSuperior, stel: umbral.stel, twa: umbral.twa },
    pico: e.pico ? { valor: redondear(e.pico.valor), hora: e.pico.hora } : null,
    minimo: e.minimo ? { valor: redondear(e.minimo.valor), hora: e.minimo.hora } : null,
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
      porcentajeFuera: conDatos.length ? Math.round((fuera.length / conDatos.length) * 100) : 0,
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
      .filter((h): h is HoraAgregada & { justificacion: string } => !!h.justificacion)
      .slice(0, MAX_JUSTIFICACIONES)
      .map((h) => ({ hora: h.hora, texto: h.justificacion })),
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

/** Nivel de riesgo a partir de los hechos; lo usa el motor de reglas y sirve de piso para la IA. */
function riesgoDe(h: Hechos): NivelRiesgo {
  const sinLimites = h.limites.inferior === null && h.limites.superior === null;
  if (sinLimites) return h.lecturas.negativas > 0 ? 'moderado' : 'bajo';
  const twaSobre =
    h.twa?.porcentajeDelLimite !== null && h.twa?.porcentajeDelLimite !== undefined && h.twa.porcentajeDelLimite >= 100;
  const stelSobre =
    h.stel?.porcentajeDelLimite !== null &&
    h.stel?.porcentajeDelLimite !== undefined &&
    h.stel.porcentajeDelLimite >= 100;
  if (twaSobre || h.horas.rachaMaximaFuera >= 3 || h.horas.porcentajeFuera >= 25) return 'critico';
  if (stelSobre || h.horas.fueraLimite > 0) return 'alto';
  const twaCerca =
    h.twa?.porcentajeDelLimite !== null && h.twa?.porcentajeDelLimite !== undefined && h.twa.porcentajeDelLimite >= 50;
  if (twaCerca || h.lecturas.negativas > 0 || (h.cobertura.porcentaje !== null && h.cobertura.porcentaje < 50))
    return 'moderado';
  return 'bajo';
}

export function analisisPorReglas(h: Hechos, aviso: string | null = null): Analisis {
  const u = h.unidad;
  const gas = nombreGas(h.gas);
  const riesgo = riesgoDe(h);
  const hallazgos: string[] = [];
  const recomendaciones: Recomendacion[] = [];
  const sinLimites = h.limites.inferior === null && h.limites.superior === null;

  // Periodo y calidad del dato.
  const periodoTxt =
    h.periodo.desde && h.periodo.hasta
      ? `del ${fmtHora(h.periodo.desde)} al ${fmtHora(h.periodo.hasta)}`
      : 'sin periodo definido';
  const cortesTxt =
    h.huecos.cantidad > 0
      ? ` (${h.huecos.cantidad} corte${h.huecos.cantidad === 1 ? '' : 's'}, el mayor de ${h.huecos.mayorHoras} h)`
      : '';
  const promediosTxt = h.evaluacion === 'exposicion (TWA/STEL)' ? 'Los promedios y el TWA son' : 'Los promedios son';
  if (h.cobertura.porcentaje !== null && h.cobertura.porcentaje < 50) {
    hallazgos.push(
      `Muestreo irregular: solo el ${h.cobertura.porcentaje} % del periodo tiene lectura${cortesTxt}. ${promediosTxt} orientativos.`,
    );
    recomendaciones.push({
      prioridad: 'media',
      titulo: 'Completar la cobertura del monitoreo',
      detalle:
        'Verificar que el detector permanezca encendido y con el trabajador durante todo el turno; repetir el monitoreo en las franjas sin dato antes de concluir sobre la exposición diaria.',
    });
  } else if (h.huecos.cantidad > 0) {
    hallazgos.push(
      `${h.huecos.cantidad} corte${h.huecos.cantidad === 1 ? '' : 's'} sin medición (${h.huecos.horasSinMedir} h en total, el mayor de ${h.huecos.mayorHoras} h).`,
    );
  }
  if (h.lecturas.negativas > 0) {
    hallazgos.push(`${h.lecturas.negativas} lecturas negativas: el sensor de ${gas} presenta deriva de cero.`);
    recomendaciones.push({
      prioridad: h.horas.fueraLimite > 0 ? 'alta' : 'media',
      titulo: 'Calibrar el sensor antes de usar el dato',
      detalle: `Realizar bump test y calibración del sensor de ${h.gas} del equipo ${h.equipo}; hasta entonces tratar los valores bajos como no confiables.`,
    });
  }

  // Límites.
  if (sinLimites) {
    hallazgos.push(
      `No hay límites configurados para ${h.gas}: no es posible clasificar las horas como fuera de límite.`,
    );
    recomendaciones.push({
      prioridad: 'alta',
      titulo: 'Definir los límites del gas',
      detalle:
        'Configurar límite inferior/superior (y STEL/TWA si aplica) según el estándar de la unidad minera para que el análisis marque excedencias.',
    });
  } else if (h.horas.fueraLimite > 0) {
    const peor = h.detalleFuera[0];
    hallazgos.push(
      `${h.horas.fueraLimite} de ${h.horas.conDatos} horas (${h.horas.porcentajeFuera} %) salieron de límite${
        h.horas.rachaMaximaFuera > 1 ? `, con una racha de ${h.horas.rachaMaximaFuera} h seguidas` : ''
      }. Peor hora: ${fmtHora(peor.hora)} (mín ${fmt(peor.minimo, u)}, máx ${fmt(peor.maximo, u)}).`,
    );
    if (h.horas.sinJustificar > 0) {
      hallazgos.push(
        `${h.horas.sinJustificar} hora${h.horas.sinJustificar === 1 ? '' : 's'} fuera de límite sin justificación registrada.`,
      );
      recomendaciones.push({
        prioridad: 'media',
        titulo: 'Justificar cada hora fuera de límite',
        detalle:
          'Registrar en la tabla qué ocurrió en cada hora excedida (tarea, ubicación, ventilación, uso de EPR) para sustentar el informe y descartar fallas del sensor.',
      });
    }
    recomendaciones.unshift({
      prioridad: 'alta',
      titulo:
        h.gas === 'O2'
          ? 'Restringir el ingreso hasta normalizar la atmósfera'
          : 'Controlar la fuente y proteger al personal expuesto',
      detalle:
        h.gas === 'O2'
          ? 'Tratar la zona como atmósfera deficiente/enriquecida: ventilación forzada, medición previa al ingreso y permiso de espacio confinado; investigar la causa de la variación de oxígeno.'
          : `Identificar la tarea o fuente que coincide con las horas excedidas, reforzar ventilación y controles de ingeniería, y exigir protección respiratoria adecuada para ${gas} mientras persista la condición.`,
    });
    recomendaciones.push({
      prioridad: 'alta',
      titulo: 'Investigar las horas más severas',
      detalle: `Revisar con el supervisor del área qué se hacía el ${fmtHora(peor.hora)} y en las demás horas listadas; verificar si otros equipos del mismo frente registraron lo mismo.`,
    });
  } else {
    hallazgos.push(`Ninguna de las ${h.horas.conDatos} horas con datos salió de los límites configurados.`);
  }

  // Exposición.
  if (h.twa) {
    const p = h.twa.porcentajeDelLimite;
    hallazgos.push(
      `TWA del día ${h.twa.fecha}: ${fmt(h.twa.valor, u)}${p !== null ? ` (${p} % del límite ${fmt(h.limites.twa, u)})` : ''}${h.twa.confiable ? '' : ', con cobertura insuficiente'}.`,
    );
    if (p !== null && p >= 100)
      recomendaciones.unshift({
        prioridad: 'alta',
        titulo: 'Exposición diaria por encima del TWA',
        detalle:
          'Reducir el tiempo de exposición (rotación de personal), reforzar controles de ingeniería y notificar a Salud Ocupacional para vigilancia médica del trabajador.',
      });
    else if (p !== null && p >= 50)
      recomendaciones.push({
        prioridad: 'media',
        titulo: 'Nivel de acción alcanzado (≥ 50 % del TWA)',
        detalle:
          'Programar monitoreos de seguimiento y revisar controles: la exposición está en zona de vigilancia aunque no supere el límite.',
      });
  }
  if (h.stel) {
    const p = h.stel.porcentajeDelLimite;
    hallazgos.push(
      `STEL máximo ${fmt(h.stel.valor, u)} a las ${fmtHora(h.stel.inicio)}${p !== null ? ` (${p} % del límite)` : ''}.`,
    );
    if (p !== null && p >= 100)
      recomendaciones.push({
        prioridad: 'alta',
        titulo: 'Excedencia de corta duración (STEL)',
        detalle:
          'Identificar la operación puntual que generó el pico de 15 min y establecer un control específico (aislamiento, ventilación local o EPR) para esa tarea.',
      });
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

  if (recomendaciones.length === 0)
    recomendaciones.push({
      prioridad: 'baja',
      titulo: 'Mantener el monitoreo de rutina',
      detalle:
        'Conservar la frecuencia de monitoreo actual y archivar esta serie como evidencia de cumplimiento del periodo.',
    });

  const decision =
    riesgo === 'critico'
      ? `Detener o restringir el trabajo en el área cubierta por el equipo ${h.equipo} hasta corregir la condición de ${gas} y validar con una nueva medición.`
      : riesgo === 'alto'
        ? `Continuar solo con controles reforzados (ventilación, EPP, permiso de trabajo) e investigar las horas excedidas antes del siguiente turno.`
        : riesgo === 'moderado'
          ? `Continuar la operación, pero corregir la calidad del dato (sensor/cobertura) y programar un monitoreo de seguimiento.`
          : `Continuar la operación con el monitoreo de rutina; la serie puede archivarse como evidencia de cumplimiento.`;

  const resumen =
    `Serie de ${gas} del equipo ${h.equipo} (${h.origen}), ${periodoTxt}, ${h.horas.conDatos} horas con datos` +
    (h.cobertura.porcentaje !== null ? ` y ${h.cobertura.porcentaje} % de cobertura` : '') +
    `. Pico ${h.pico ? `${fmt(h.pico.valor, u)} (${fmtHora(h.pico.hora)})` : '—'}, mínimo ${h.minimo ? `${fmt(h.minimo.valor, u)} (${fmtHora(h.minimo.hora)})` : '—'}. ` +
    (sinLimites
      ? 'Sin límites configurados.'
      : h.horas.fueraLimite > 0
        ? `${h.horas.fueraLimite} hora${h.horas.fueraLimite === 1 ? '' : 's'} fuera de límite.`
        : 'Sin horas fuera de límite.');

  return {
    motor: 'reglas',
    modelo: null,
    aviso,
    riesgo,
    resumen,
    hallazgos,
    recomendaciones,
    decision,
    sugerencias: [
      '¿Qué hora debería investigar primero y por qué?',
      '¿Puedo dar por válida esta serie para el informe mensual?',
      '¿Qué controles conviene aplicar en el área?',
    ],
  };
}

// ── Servicio ──────────────────────────────────────────────────────────────────

const SYSTEM_ANALISIS = `Eres un higienista industrial senior que asesora a supervisores de una unidad minera (Cerro Verde, Perú) sobre monitoreo de gases con detectores portátiles. Recibes un JSON con hechos ya calculados de una serie (un equipo, un gas): límites configurados, pico/mínimo, STEL/TWA, horas fuera de límite, cortes de medición, cobertura, lecturas negativas, tendencia y justificaciones escritas por el ingeniero.

Tu trabajo es ayudar a decidir qué hacer con esa información. Responde en español de Perú, tono profesional y directo, sin relleno.

Reglas:
- Basa todo en los hechos del JSON; no inventes valores ni normas específicas. Si un dato falta (p. ej. límites no configurados) dilo y recomienda definirlo.
- Para O2 y LEL la evaluación es instantánea (mín/máx); para el resto, por exposición (TWA/STEL). No cites TWA/STEL cuando no aplican.
- Las lecturas negativas indican deriva de cero del sensor: pon en duda los valores bajos y recomienda calibrar.
- Cobertura < 50 % o cortes largos vuelven orientativos los promedios y el TWA.
- Distingue riesgo para las personas (excedencias) de problemas del dato (sensor, cobertura).
- Las recomendaciones deben ser acciones concretas y ejecutables por el supervisor del área o el higienista (controles de ingeniería, EPP, restricción de ingreso, calibración, repetir monitoreo, justificar horas, escalar a Salud Ocupacional), ordenadas por prioridad.
- "decision" es UNA sola frase en imperativo: qué hacer ahora con el área/actividad.

Devuelve SOLO un objeto JSON válido (sin markdown, sin texto fuera del JSON) con esta forma exacta:
{
  "riesgo": "critico" | "alto" | "moderado" | "bajo",
  "resumen": string (2 a 4 oraciones: qué se midió, cuándo, cómo se comportó y el dato más importante),
  "hallazgos": string[] (3 a 6 frases concretas con cifras y horas),
  "recomendaciones": [{ "prioridad": "alta" | "media" | "baja", "titulo": string (máx. 8 palabras), "detalle": string (1 a 2 oraciones) }] (3 a 6),
  "decision": string,
  "sugerencias": string[] (3 preguntas cortas que el usuario podría hacer a continuación)
}`;

const SYSTEM_PREGUNTA = `Eres un higienista industrial senior que asesora a supervisores de una unidad minera (Cerro Verde, Perú) sobre monitoreo de gases con detectores portátiles. Tienes un JSON con los hechos ya calculados de una serie (un equipo, un gas). Responde en español de Perú, de forma breve (máximo 6 oraciones o una lista corta), con cifras y horas del JSON cuando ayuden a decidir. No inventes datos ni normas; si algo no está en los hechos, dilo. Sin markdown salvo guiones para listas.`;

@Injectable()
export class AnalisisDatosAsistenteService {
  private readonly logger = new Logger(AnalisisDatosAsistenteService.name);
  private readonly apiKey: string | null;
  private readonly modelo: string;

  constructor(
    private readonly analisisDatos: AnalisisDatosService,
    config: ConfigService,
  ) {
    this.apiKey = config.get<string>('ANTHROPIC_API_KEY')?.trim() || null;
    this.modelo = config.get<string>('ANTHROPIC_MODEL')?.trim() || MODELO_POR_DEFECTO;
  }

  /** Análisis estructurado de la serie: IA si hay clave, si no reglas. */
  async analizar(params: ParamsSerie): Promise<Analisis> {
    const serie = await this.analisisDatos.serie(params);
    const hechos = construirHechos(serie);
    if (!this.apiKey)
      return analisisPorReglas(hechos, 'IA no configurada (falta ANTHROPIC_API_KEY): análisis por reglas.');
    try {
      const texto = await this.completar(SYSTEM_ANALISIS, [
        { role: 'user', content: `Hechos de la serie:\n${JSON.stringify(hechos)}` },
      ]);
      return this.parsearAnalisis(texto, hechos);
    } catch (e) {
      this.logger.warn(`Análisis IA falló, se usa reglas: ${(e as Error).message}`);
      return analisisPorReglas(hechos, 'La IA no respondió; se muestra el análisis por reglas.');
    }
  }

  /** Pregunta libre sobre la serie (requiere IA). */
  async preguntar(consulta: ConsultaAsistente): Promise<Respuesta> {
    if (!this.apiKey)
      throw new ServiceUnavailableException('El asistente IA no está configurado (falta ANTHROPIC_API_KEY).');
    const serie = await this.analisisDatos.serie(consulta);
    const hechos = construirHechos(serie);
    const mensajes: MensajeApi[] = [
      { role: 'user', content: `Hechos de la serie:\n${JSON.stringify(hechos)}` },
      { role: 'assistant', content: 'Entendido. Tengo los hechos de la serie. ¿Qué necesitas decidir?' },
    ];
    for (const t of (consulta.historial ?? []).slice(-8)) {
      mensajes.push({ role: t.rol === 'usuario' ? 'user' : 'assistant', content: t.texto });
    }
    mensajes.push({ role: 'user', content: consulta.pregunta?.trim() || '¿Qué debería hacer con esta serie?' });
    try {
      const texto = await this.completar(SYSTEM_PREGUNTA, mensajes);
      return { modelo: this.modelo, texto: texto.trim() };
    } catch (e) {
      this.logger.warn(`Pregunta IA falló: ${(e as Error).message}`);
      throw new ServiceUnavailableException('El asistente IA no respondió. Intenta de nuevo en unos segundos.');
    }
  }

  private parsearAnalisis(texto: string, hechos: Hechos): Analisis {
    // El modelo debe devolver JSON puro; por si envuelve en ``` se recorta al primer { … último }.
    const ini = texto.indexOf('{');
    const fin = texto.lastIndexOf('}');
    if (ini < 0 || fin <= ini) throw new Error('respuesta sin JSON');
    const j = JSON.parse(texto.slice(ini, fin + 1)) as Partial<Analisis>;
    const riesgos: NivelRiesgo[] = ['critico', 'alto', 'moderado', 'bajo'];
    const prioridades: PrioridadRecomendacion[] = ['alta', 'media', 'baja'];
    const textos = (v: unknown, max: number) =>
      Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x.trim() !== '').slice(0, max) : [];
    const recomendaciones = Array.isArray(j.recomendaciones)
      ? j.recomendaciones
          .filter(
            (r): r is Recomendacion =>
              !!r && typeof r === 'object' && typeof r.titulo === 'string' && typeof r.detalle === 'string',
          )
          .map((r) => ({
            prioridad: prioridades.includes(r.prioridad) ? r.prioridad : 'media',
            titulo: r.titulo.trim(),
            detalle: r.detalle.trim(),
          }))
          .slice(0, 6)
      : [];
    if (typeof j.resumen !== 'string' || !j.resumen.trim() || recomendaciones.length === 0)
      throw new Error('JSON incompleto');
    // El piso de riesgo lo ponen las reglas: la IA puede subirlo, no bajarlo.
    const piso = riesgoDe(hechos);
    const riesgoIa = riesgos.includes(j.riesgo as NivelRiesgo) ? (j.riesgo as NivelRiesgo) : piso;
    const riesgo = riesgos.indexOf(riesgoIa) < riesgos.indexOf(piso) ? riesgoIa : piso;
    return {
      motor: 'ia',
      modelo: this.modelo,
      aviso: null,
      riesgo,
      resumen: j.resumen.trim(),
      hallazgos: textos(j.hallazgos, 8),
      recomendaciones,
      decision:
        typeof j.decision === 'string' && j.decision.trim() ? j.decision.trim() : analisisPorReglas(hechos).decision,
      sugerencias: textos(j.sugerencias, 4),
    };
  }

  /** Llamada mínima a la Messages API (fetch nativo; sin SDK). */
  private async completar(system: string, messages: MensajeApi[]): Promise<string> {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': this.apiKey as string,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({ model: this.modelo, max_tokens: 1500, temperature: 0.2, system, messages }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) {
      const cuerpo = await res.text().catch(() => '');
      throw new Error(`Anthropic ${res.status}: ${cuerpo.slice(0, 300)}`);
    }
    const data = (await res.json()) as { content?: Array<{ type: string; text?: string }> };
    const texto = (data.content ?? [])
      .filter((b) => b.type === 'text' && typeof b.text === 'string')
      .map((b) => b.text)
      .join('\n');
    if (!texto.trim()) throw new Error('respuesta vacía');
    return texto;
  }
}

interface MensajeApi {
  role: 'user' | 'assistant';
  content: string;
}
