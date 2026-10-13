/**
 * Motor estadístico de "Análisis de datos": funciones puras, sin BD ni IA.
 *
 * Regla del módulo: el código calcula y la IA interpreta. Todo número que el
 * asistente cite sale de aquí; el modelo nunca hace aritmética.
 *
 * Unidad de análisis: el MINUTO. El detector baja a cadencia alta cuando pasa
 * algo (ráfagas) y, contadas lectura a lectura, esas ráfagas pesarían más que
 * horas de aire limpio. Por eso cada gas se resume primero en la media, el
 * mínimo y el máximo de cada minuto con lectura, y sobre esa malla se calcula
 * todo. El máximo absoluto de cada minuto se conserva para no perder picos de
 * segundos.
 *
 * Esto es estadística descriptiva y pruebas clásicas. No es machine learning:
 * no hay modelo entrenado ni predicción.
 */

// ── Entradas ─────────────────────────────────────────────────────────────────

/** Un gas en un minuto. `t` = `YYYY-MM-DDTHH:MM`, reloj del detector. */
export interface MinutoGas {
  t: string;
  gas: string;
  unidad: string;
  media: number;
  minimo: number;
  maximo: number;
  /** Lecturas crudas que caen en el minuto. */
  n: number;
  lat: number | null;
  lon: number | null;
  zona: string | null;
}

/** Media diaria de un gas para un grupo (equipo, zona, turno). Unidad de las comparaciones. */
export interface DiaGrupo {
  equipo: string;
  zona: string | null;
  turno: 'dia' | 'noche';
  fecha: string;
  gas: string;
  media: number;
  minutos: number;
}

// ── Descriptiva básica ───────────────────────────────────────────────────────

export interface Resumen {
  n: number;
  media: number;
  mediana: number;
  /** Desviación estándar muestral (n − 1). 0 con un solo valor. */
  desviacion: number;
  p5: number;
  p25: number;
  p75: number;
  p95: number;
  minimo: number;
  maximo: number;
}

export function redondear(v: number, dec = 3): number {
  const f = 10 ** dec;
  return Math.round(v * f) / f;
}

/** Percentil por interpolación lineal (tipo 7, el de Excel y R). `p` en [0, 1]. */
export function percentil(ordenados: readonly number[], p: number): number {
  if (ordenados.length === 0) return NaN;
  const h = (ordenados.length - 1) * p;
  const i = Math.floor(h);
  const j = Math.min(i + 1, ordenados.length - 1);
  return ordenados[i] + (h - i) * (ordenados[j] - ordenados[i]);
}

export function mediana(valores: readonly number[]): number {
  return percentil(
    [...valores].sort((a, b) => a - b),
    0.5,
  );
}

export function resumir(valores: readonly number[]): Resumen | null {
  const n = valores.length;
  if (n === 0) return null;
  const o = [...valores].sort((a, b) => a - b);
  const media = o.reduce((s, v) => s + v, 0) / n;
  const varianza =
    n > 1 ? o.reduce((s, v) => s + (v - media) ** 2, 0) / (n - 1) : 0;
  return {
    n,
    media: redondear(media),
    mediana: redondear(percentil(o, 0.5)),
    desviacion: redondear(Math.sqrt(varianza)),
    p5: redondear(percentil(o, 0.05)),
    p25: redondear(percentil(o, 0.25)),
    p75: redondear(percentil(o, 0.75)),
    p95: redondear(percentil(o, 0.95)),
    minimo: redondear(o[0]),
    maximo: redondear(o[n - 1]),
  };
}

/**
 * Paso mínimo entre valores distintos: la resolución efectiva del sensor
 * (0,1 ppm en los Blackline). Una diferencia de un paso no es una anomalía,
 * es el último dígito moviéndose.
 */
export function resolucion(valores: readonly number[]): number | null {
  const distintos = [...new Set(valores.map((v) => redondear(v, 4)))].sort(
    (a, b) => a - b,
  );
  let r = Infinity;
  for (let i = 1; i < distintos.length; i++)
    r = Math.min(r, distintos[i] - distintos[i - 1]);
  return Number.isFinite(r) ? redondear(r, 4) : null;
}

/**
 * Valores tal como los dio el sensor: el mínimo y el máximo de cada minuto
 * lo son; la media no (promediar 0 y 1 da 0,5, un paso que el sensor no tiene).
 */
export function lecturasCrudas(minutos: readonly MinutoGas[]): number[] {
  return minutos.flatMap((m) => [m.minimo, m.maximo]);
}

/** Minutos entre dos marcas `YYYY-MM-DDTHH:MM`. */
export function minutosEntre(a: string, b: string): number {
  return Math.round((Date.parse(`${b}:00Z`) - Date.parse(`${a}:00Z`)) / 60000);
}

/** Valor de aire limpio esperado: 20,9 % de O₂; cero para el resto. */
export function nominalDe(gas: string): number {
  return gas.toUpperCase() === 'O2' ? 20.9 : 0;
}

// ── Perfil por hora del día ──────────────────────────────────────────────────

export interface HoraPerfil extends Resumen {
  hora: number;
  /** Máximo de las lecturas crudas, no de las medias del minuto. */
  maximoAbsoluto: number;
}

export function perfilHorario(minutos: readonly MinutoGas[]): HoraPerfil[] {
  const porHora = new Map<number, MinutoGas[]>();
  for (const m of minutos) {
    const h = Number(m.t.slice(11, 13));
    porHora.set(h, [...(porHora.get(h) ?? []), m]);
  }
  return [...porHora.entries()]
    .sort(([a], [b]) => a - b)
    .map(([hora, ms]) => ({
      hora,
      ...(resumir(ms.map((m) => m.media)) as Resumen),
      maximoAbsoluto: redondear(Math.max(...ms.map((m) => m.maximo))),
    }));
}

// ── Anomalías estadísticas ───────────────────────────────────────────────────

export type MetodoAnomalia = 'z_robusto' | 'iqr';

export interface PuntoAnomalo {
  t: string;
  valor: number;
  maximo: number;
  /** z robusto del minuto (con IQR, cuántos IQR se sale de la caja). */
  puntuacion: number;
  sentido: 'alto' | 'bajo';
}

export interface Episodio {
  inicio: string;
  fin: string;
  minutos: number;
  /** El valor más alejado del centro dentro del episodio. */
  extremo: number;
  sentido: 'alto' | 'bajo';
}

export interface Anomalias {
  metodo: MetodoAnomalia;
  descripcion: string;
  centro: number | null;
  /** z robusto: escala usada. IQR: límites de Tukey. */
  escala: number | null;
  limites: { inferior: number; superior: number } | null;
  /** Diferencia mínima con el centro para contar (2 pasos de resolución). */
  separacionMinima: number;
  evaluados: number;
  total: number;
  puntos: PuntoAnomalo[];
  episodios: Episodio[];
}

export const Z_ROBUSTO_UMBRAL = 3.5;
export const IQR_FACTOR = 1.5;
const MAX_PUNTOS = 30;
/** Dos minutos anómalos a esta distancia o menos son el mismo episodio. */
const SEPARACION_EPISODIO_MIN = 2;

/**
 * Anomalías contra la propia serie, aparte de los umbrales fijos de la norma:
 * minutos que se salen de lo habitual para ese gas en ese periodo.
 *
 * - `z_robusto` (Iglewicz y Hoaglin): z = (x − mediana) / (1,4826 · MAD) y se
 *   marca |z| > 3,5. Con MAD = 0 —lo normal en un sensor que pasa horas en
 *   cero— se usa la desviación media absoluta · 1,2533.
 * - `iqr` (Tukey): fuera de [Q1 − 1,5·IQR, Q3 + 1,5·IQR].
 *
 * En los dos, una diferencia de menos de dos pasos de resolución no cuenta.
 */
export function anomalias(
  minutos: readonly MinutoGas[],
  metodo: MetodoAnomalia = 'z_robusto',
): Anomalias {
  const valores = minutos.map((m) => m.media);
  const res = resolucion(lecturasCrudas(minutos)) ?? 0;
  const separacionMinima = redondear(2 * res, 4);
  const vacio: Anomalias = {
    metodo,
    descripcion: '',
    centro: null,
    escala: null,
    limites: null,
    separacionMinima,
    evaluados: valores.length,
    total: 0,
    puntos: [],
    episodios: [],
  };
  if (valores.length < 3)
    return {
      ...vacio,
      descripcion: 'Menos de 3 minutos con lectura: no se evalúa.',
    };

  const o = [...valores].sort((a, b) => a - b);
  const centro = percentil(o, 0.5);
  let puntuar: (x: number) => number | null;
  let base: Partial<Anomalias>;

  if (metodo === 'z_robusto') {
    const desv = valores.map((v) => Math.abs(v - centro));
    const mad = mediana(desv);
    let escala = 1.4826 * mad;
    let nota = 'z robusto (mediana y MAD), |z| > 3,5';
    if (escala === 0) {
      escala = 1.253314 * (desv.reduce((s, d) => s + d, 0) / desv.length);
      nota = 'z robusto con desviación media absoluta (la MAD es 0), |z| > 3,5';
    }
    if (escala === 0)
      return {
        ...vacio,
        centro: redondear(centro),
        descripcion: 'La serie no varía: no hay anomalías posibles.',
      };
    puntuar = (x) => {
      const z = (x - centro) / escala;
      return Math.abs(z) > Z_ROBUSTO_UMBRAL ? z : null;
    };
    base = { descripcion: nota, escala: redondear(escala, 4) };
  } else {
    const q1 = percentil(o, 0.25);
    const q3 = percentil(o, 0.75);
    const iqr = q3 - q1;
    const inf = q1 - IQR_FACTOR * iqr;
    const sup = q3 + IQR_FACTOR * iqr;
    puntuar = (x) => {
      if (x > sup) return iqr > 0 ? (x - q3) / iqr : Infinity;
      if (x < inf) return iqr > 0 ? -(q1 - x) / iqr : -Infinity;
      return null;
    };
    base = {
      descripcion: 'Tukey: fuera de Q1 − 1,5·IQR o Q3 + 1,5·IQR',
      limites: { inferior: redondear(inf), superior: redondear(sup) },
    };
  }

  const marcados: PuntoAnomalo[] = [];
  for (const m of minutos) {
    if (Math.abs(m.media - centro) <= separacionMinima) continue;
    const p = puntuar(m.media);
    if (p === null) continue;
    marcados.push({
      t: m.t,
      valor: redondear(m.media),
      maximo: redondear(m.maximo),
      // Con IQR = 0 la distancia en IQR es infinita: se informa como 99.
      puntuacion: redondear(Number.isFinite(p) ? p : Math.sign(p) * 99, 2),
      sentido: m.media > centro ? 'alto' : 'bajo',
    });
  }

  // Episodios: minutos anómalos seguidos (en orden de tiempo) del mismo sentido.
  const episodios: Episodio[] = [];
  for (const p of [...marcados].sort((a, b) => a.t.localeCompare(b.t))) {
    const ult = episodios[episodios.length - 1];
    if (
      ult &&
      ult.sentido === p.sentido &&
      minutosEntre(ult.fin, p.t) <= SEPARACION_EPISODIO_MIN
    ) {
      ult.fin = p.t;
      ult.minutos = minutosEntre(ult.inicio, p.t) + 1;
      if (Math.abs(p.valor - centro) > Math.abs(ult.extremo - centro))
        ult.extremo = p.valor;
    } else {
      episodios.push({
        inicio: p.t,
        fin: p.t,
        minutos: 1,
        extremo: p.valor,
        sentido: p.sentido,
      });
    }
  }

  return {
    ...vacio,
    ...base,
    centro: redondear(centro),
    total: marcados.length,
    puntos: marcados
      .sort((a, b) => Math.abs(b.puntuacion) - Math.abs(a.puntuacion))
      .slice(0, MAX_PUNTOS),
    episodios,
  };
}

// ── Correlación entre gases ──────────────────────────────────────────────────

export interface ParCorrelacion {
  a: string;
  b: string;
  /** Pearson sobre los minutos en que los dos gases tienen lectura. Null si alguno no varía. */
  r: number | null;
  n: number;
  /** Con menos de 30 minutos comunes la cifra no sostiene ninguna conclusión. */
  suficiente: boolean;
}

export const MIN_PARES_CORRELACION = 30;

export function pearson(
  x: readonly number[],
  y: readonly number[],
): number | null {
  const n = x.length;
  if (n < 3 || n !== y.length) return null;
  const mx = x.reduce((s, v) => s + v, 0) / n;
  const my = y.reduce((s, v) => s + v, 0) / n;
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (let i = 0; i < n; i++) {
    sxy += (x[i] - mx) * (y[i] - my);
    sxx += (x[i] - mx) ** 2;
    syy += (y[i] - my) ** 2;
  }
  if (sxx === 0 || syy === 0) return null;
  return Math.max(-1, Math.min(1, sxy / Math.sqrt(sxx * syy)));
}

export function correlacion(minutos: readonly MinutoGas[]): {
  gases: string[];
  pares: ParCorrelacion[];
} {
  const porGas = new Map<string, Map<string, number>>();
  for (const m of minutos) {
    const g = porGas.get(m.gas) ?? new Map<string, number>();
    g.set(m.t, m.media);
    porGas.set(m.gas, g);
  }
  const gases = [...porGas.keys()].sort();
  const pares: ParCorrelacion[] = [];
  for (let i = 0; i < gases.length; i++)
    for (let j = i + 1; j < gases.length; j++) {
      const a = porGas.get(gases[i])!;
      const b = porGas.get(gases[j])!;
      const x: number[] = [];
      const y: number[] = [];
      for (const [t, v] of a) {
        const w = b.get(t);
        if (w !== undefined) {
          x.push(v);
          y.push(w);
        }
      }
      const r = pearson(x, y);
      pares.push({
        a: gases[i],
        b: gases[j],
        r: r === null ? null : redondear(r),
        n: x.length,
        suficiente: x.length >= MIN_PARES_CORRELACION,
      });
    }
  return { gases, pares };
}

// ── Calidad del sensor ───────────────────────────────────────────────────────

export interface CalidadSensor {
  nominal: number;
  resolucion: number | null;
  /** Minutos cuyo mínimo fue negativo: imposible en un gas, es el cero corrido. */
  minutosNegativos: number;
  porcentajeNegativos: number;
  minimoNegativo: { valor: number; t: string } | null;
  /** Mediana de las medias por minuto y cuánto se aparta del aire limpio. */
  lineaBase: number | null;
  desvioLineaBase: number | null;
  /**
   * Pendiente de la línea base por hora (mínimos cuadrados sobre los minutos
   * que no son anomalía). Null con menos de 2 h o 10 minutos.
   */
  derivaPorHora: number | null;
  /** Tramo más largo con el mismo valor exacto, fuera del valor nominal. */
  rachaConstante: { minutos: number; valor: number; desde: string } | null;
  mayorHuecoMin: number;
  /** Señales que el código ya puede afirmar. La interpretación es de la persona o del asistente. */
  alertas: Array<
    'lecturas_negativas' | 'linea_base_corrida' | 'deriva' | 'valor_congelado'
  >;
}

/** Desvío de línea base que ya no es ruido: 3 pasos de resolución (mín. 0,3). */
const DESVIO_LINEA_BASE_MIN = 0.3;
const DERIVA_MIN_HORAS = 2;
const RACHA_CONGELADA_MIN = 60;
/** Cadencia normal del Blackline (5 min) con margen: más que esto es un corte. */
const HUECO_RACHA_MIN = 10;

export function regresionLineal(
  x: readonly number[],
  y: readonly number[],
): { pendiente: number; r2: number } | null {
  const n = x.length;
  if (n < 2) return null;
  const mx = x.reduce((s, v) => s + v, 0) / n;
  const my = y.reduce((s, v) => s + v, 0) / n;
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (let i = 0; i < n; i++) {
    sxy += (x[i] - mx) * (y[i] - my);
    sxx += (x[i] - mx) ** 2;
    syy += (y[i] - my) ** 2;
  }
  if (sxx === 0) return null;
  const pendiente = sxy / sxx;
  return { pendiente, r2: syy === 0 ? 0 : (sxy * sxy) / (sxx * syy) };
}

export function calidadSensor(
  minutos: readonly MinutoGas[],
  gas: string,
): CalidadSensor {
  const nominal = nominalDe(gas);
  const orden = [...minutos].sort((a, b) => a.t.localeCompare(b.t));
  const valores = orden.map((m) => m.media);
  const res = resolucion(lecturasCrudas(orden));
  const negativos = orden.filter((m) => m.minimo < 0);
  const peor = negativos.reduce<MinutoGas | null>(
    (p, m) => (!p || m.minimo < p.minimo ? m : p),
    null,
  );
  const lineaBase = valores.length ? redondear(mediana(valores)) : null;
  const desvio = lineaBase === null ? null : redondear(lineaBase - nominal);

  // Deriva: sin los minutos anómalos, que son gas real y no el cero moviéndose.
  let derivaPorHora: number | null = null;
  if (
    orden.length >= 10 &&
    minutosEntre(orden[0].t, orden[orden.length - 1].t) >= DERIVA_MIN_HORAS * 60
  ) {
    const fuera = new Set(anomalias(orden, 'iqr').puntos.map((p) => p.t));
    const base = orden.filter((m) => !fuera.has(m.t));
    const reg = regresionLineal(
      base.map((m) => minutosEntre(orden[0].t, m.t) / 60),
      base.map((m) => m.media),
    );
    derivaPorHora = reg ? redondear(reg.pendiente, 4) : null;
  }

  let racha: CalidadSensor['rachaConstante'] = null;
  let mayorHueco = 0;
  for (let i = 0, ini = 0; i < orden.length; i++) {
    const hueco = i > 0 ? minutosEntre(orden[i - 1].t, orden[i].t) - 1 : 0;
    mayorHueco = Math.max(mayorHueco, hueco);
    // Un corte de medición también corta la racha: no se sabe qué marcó en medio.
    if (
      i > 0 &&
      (orden[i].media !== orden[ini].media || hueco > HUECO_RACHA_MIN)
    )
      ini = i;
    const dur = minutosEntre(orden[ini].t, orden[i].t) + 1;
    if (orden[ini].media !== nominal && (!racha || dur > racha.minutos))
      racha = {
        minutos: dur,
        valor: redondear(orden[ini].media),
        desde: orden[ini].t,
      };
  }

  const alertas: CalidadSensor['alertas'] = [];
  if (negativos.length > 0 && nominal === 0) alertas.push('lecturas_negativas');
  if (
    desvio !== null &&
    Math.abs(desvio) >= Math.max(DESVIO_LINEA_BASE_MIN, 3 * (res ?? 0))
  )
    alertas.push('linea_base_corrida');
  // Una deriva que en 8 h movería el cero más que el desvío mínimo.
  if (
    derivaPorHora !== null &&
    Math.abs(derivaPorHora) * 8 >= DESVIO_LINEA_BASE_MIN
  )
    alertas.push('deriva');
  if (racha && racha.minutos >= RACHA_CONGELADA_MIN)
    alertas.push('valor_congelado');

  return {
    nominal,
    resolucion: res,
    minutosNegativos: negativos.length,
    porcentajeNegativos: orden.length
      ? redondear((negativos.length / orden.length) * 100, 1)
      : 0,
    minimoNegativo: peor ? { valor: redondear(peor.minimo), t: peor.t } : null,
    lineaBase,
    desvioLineaBase: desvio,
    derivaPorHora,
    rachaConstante: racha,
    mayorHuecoMin: mayorHueco,
    alertas,
  };
}

// ── Puntos calientes (GPS) ───────────────────────────────────────────────────

export interface CeldaCalor {
  lat: number;
  lon: number;
  /** Posición relativa al centro de todos los puntos, en metros (este, norte). */
  esteM: number;
  norteM: number;
  minutos: number;
  media: number;
  maximo: number;
  desde: string;
  hasta: string;
}

export interface MapaCalor {
  celdaM: number;
  conGps: number;
  sinGps: number;
  centro: { lat: number; lon: number } | null;
  celdas: CeldaCalor[];
}

const M_POR_GRADO_LAT = 110_540;
const M_POR_GRADO_LON_ECUADOR = 111_320;

/**
 * Agrupa los minutos con GPS en celdas de `celdaM` metros y ordena las celdas
 * por el peor valor: las de arriba son los puntos de mayor exposición. Para
 * O₂ "peor" es lo más bajo.
 */
export function mapaCalor(
  minutos: readonly MinutoGas[],
  gas: string,
  celdaM = 25,
  /** La pantalla dibuja el recorrido entero; el chat solo recibe las peores. */
  limite = 500,
): MapaCalor {
  const conGps = minutos.filter((m) => m.lat !== null && m.lon !== null);
  if (conGps.length === 0)
    return {
      celdaM,
      conGps: 0,
      sinGps: minutos.length,
      centro: null,
      celdas: [],
    };
  const lat0 =
    conGps.reduce((s, m) => s + (m.lat as number), 0) / conGps.length;
  const lon0 =
    conGps.reduce((s, m) => s + (m.lon as number), 0) / conGps.length;
  const mLon = M_POR_GRADO_LON_ECUADOR * Math.cos((lat0 * Math.PI) / 180);
  const celdas = new Map<string, MinutoGas[]>();
  for (const m of conGps) {
    const x = Math.floor((((m.lon as number) - lon0) * mLon) / celdaM);
    const y = Math.floor(
      (((m.lat as number) - lat0) * M_POR_GRADO_LAT) / celdaM,
    );
    const k = `${x}:${y}`;
    celdas.set(k, [...(celdas.get(k) ?? []), m]);
  }
  const deficiencia = nominalDe(gas) > 0;
  const lista = [...celdas.values()].map((ms): CeldaCalor => {
    const lat = ms.reduce((s, m) => s + (m.lat as number), 0) / ms.length;
    const lon = ms.reduce((s, m) => s + (m.lon as number), 0) / ms.length;
    const ts = ms.map((m) => m.t).sort();
    return {
      lat: redondear(lat, 6),
      lon: redondear(lon, 6),
      esteM: Math.round((lon - lon0) * mLon),
      norteM: Math.round((lat - lat0) * M_POR_GRADO_LAT),
      minutos: ms.length,
      media: redondear(ms.reduce((s, m) => s + m.media, 0) / ms.length),
      maximo: redondear(
        deficiencia
          ? Math.min(...ms.map((m) => m.minimo))
          : Math.max(...ms.map((m) => m.maximo)),
      ),
      desde: ts[0],
      hasta: ts[ts.length - 1],
    };
  });
  lista.sort((a, b) =>
    deficiencia
      ? a.maximo - b.maximo || a.media - b.media
      : b.maximo - a.maximo || b.media - a.media,
  );
  return {
    celdaM,
    conGps: conGps.length,
    sinGps: minutos.length - conGps.length,
    centro: { lat: redondear(lat0, 6), lon: redondear(lon0, 6) },
    celdas: lista.slice(0, limite),
  };
}

// ── Distribuciones para las pruebas ──────────────────────────────────────────

/** Función de error (Abramowitz y Stegun 7.1.26, error < 1,5e-7). */
export function erf(x: number): number {
  const s = Math.sign(x);
  const a = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * a);
  const y =
    1 -
    ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) *
      t +
      0.254829592) *
      t *
      Math.exp(-a * a);
  return s * y;
}

/** P(Z > |z|) · 2: valor p bilateral de una normal estándar. */
export function pNormalBilateral(z: number): number {
  return 1 - erf(Math.abs(z) / Math.SQRT2);
}

function lnGamma(x: number): number {
  // Lanczos (g = 7, n = 9).
  const c = [
    0.99999999999980993, 676.5203681218851, -1259.1392167224028,
    771.32342877765313, -176.61502916214059, 12.507343278686905,
    -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7,
  ];
  if (x < 0.5)
    return Math.log(Math.PI / Math.sin(Math.PI * x)) - lnGamma(1 - x);
  x -= 1;
  let a = c[0];
  const t = x + 7.5;
  for (let i = 1; i < 9; i++) a += c[i] / (x + i);
  return (
    0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a)
  );
}

/** Gamma incompleta regularizada superior Q(a, x) (Numerical Recipes, gser/gcf). */
function gammaQ(a: number, x: number): number {
  if (x <= 0) return 1;
  const gln = lnGamma(a);
  if (x < a + 1) {
    let ap = a;
    let sum = 1 / a;
    let del = sum;
    for (let n = 0; n < 500; n++) {
      ap += 1;
      del *= x / ap;
      sum += del;
      if (Math.abs(del) < Math.abs(sum) * 1e-14) break;
    }
    return 1 - sum * Math.exp(-x + a * Math.log(x) - gln);
  }
  let b = x + 1 - a;
  let c = 1 / 1e-300;
  let d = 1 / b;
  let h = d;
  for (let i = 1; i < 500; i++) {
    const an = -i * (i - a);
    b += 2;
    d = an * d + b;
    if (Math.abs(d) < 1e-300) d = 1e-300;
    c = b + an / c;
    if (Math.abs(c) < 1e-300) c = 1e-300;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < 1e-14) break;
  }
  return Math.exp(-x + a * Math.log(x) - gln) * h;
}

/** P(χ² > x) con `gl` grados de libertad. */
export function pChiCuadrado(x: number, gl: number): number {
  return gammaQ(gl / 2, x / 2);
}

/** Rangos promedio (empates comparten rango) y suma de t³ − t de los empates. */
function rangos(valores: readonly number[]): { r: number[]; empates: number } {
  const idx = valores
    .map((v, i) => [v, i] as const)
    .sort((a, b) => a[0] - b[0]);
  const r = new Array<number>(valores.length);
  let empates = 0;
  for (let i = 0; i < idx.length; ) {
    let j = i;
    while (j + 1 < idx.length && idx[j + 1][0] === idx[i][0]) j++;
    const rango = (i + j) / 2 + 1;
    for (let k = i; k <= j; k++) r[idx[k][1]] = rango;
    const t = j - i + 1;
    empates += t ** 3 - t;
    i = j + 1;
  }
  return { r, empates };
}

// ── Análisis que se activan solo con datos suficientes ──────────────────────

export interface NoDisponible {
  disponible: false;
  motivo: string;
}

export const ALFA = 0.05;
export const MIN_JORNADAS_TENDENCIA = 5;
export const MIN_UNIDADES_GRUPO = 5;
export const MIN_MINUTOS_LINEA_BASE = 60;

export interface Tendencia {
  disponible: true;
  prueba: 'Mann-Kendall';
  jornadas: number;
  /** Pendiente de Sen: cambio típico de la media diaria por día. */
  pendientePorDia: number;
  s: number;
  z: number;
  p: number;
  sentido: 'sube' | 'baja' | 'sin tendencia';
}

/**
 * Tendencia entre jornadas: Mann-Kendall sobre la media diaria, con la
 * pendiente de Sen. Con menos de cinco jornadas no se calcula: con dos o tres
 * puntos cualquier "tendencia" es azar.
 */
export function tendenciaJornadas(
  dias: ReadonlyArray<{ fecha: string; media: number }>,
): Tendencia | NoDisponible {
  const o = [...dias].sort((a, b) => a.fecha.localeCompare(b.fecha));
  const n = o.length;
  if (n < MIN_JORNADAS_TENDENCIA)
    return {
      disponible: false,
      motivo: `Hacen falta al menos ${MIN_JORNADAS_TENDENCIA} jornadas para hablar de tendencia; hay ${n}.`,
    };
  let s = 0;
  const pendientes: number[] = [];
  for (let i = 0; i < n - 1; i++)
    for (let j = i + 1; j < n; j++) {
      s += Math.sign(o[j].media - o[i].media);
      const dt =
        minutosEntre(`${o[i].fecha}T00:00`, `${o[j].fecha}T00:00`) / 1440;
      if (dt > 0) pendientes.push((o[j].media - o[i].media) / dt);
    }
  // Var(S) con corrección por empates: se resta Σ t(t−1)(2t+5) de cada grupo de valores iguales.
  const grupos = new Map<number, number>();
  for (const d of o) grupos.set(d.media, (grupos.get(d.media) ?? 0) + 1);
  let corr = 0;
  for (const t of grupos.values()) corr += t * (t - 1) * (2 * t + 5);
  const varS = (n * (n - 1) * (2 * n + 5) - corr) / 18;
  const z =
    varS > 0
      ? s > 0
        ? (s - 1) / Math.sqrt(varS)
        : s < 0
          ? (s + 1) / Math.sqrt(varS)
          : 0
      : 0;
  const p = pNormalBilateral(z);
  return {
    disponible: true,
    prueba: 'Mann-Kendall',
    jornadas: n,
    pendientePorDia: redondear(mediana(pendientes), 4),
    s,
    z: redondear(z, 3),
    p: redondear(p, 4),
    sentido: p < ALFA ? (s > 0 ? 'sube' : 'baja') : 'sin tendencia',
  };
}

export interface Comparacion {
  disponible: true;
  prueba: 'Kruskal-Wallis';
  h: number;
  gl: number;
  p: number;
  significativo: boolean;
  grupos: Array<{ grupo: string; n: number; mediana: number }>;
}

/**
 * ¿Difieren los grupos? Kruskal-Wallis (con dos grupos equivale a
 * Mann-Whitney), no paramétrico porque las concentraciones no son normales.
 * La unidad es la media de una jornada, no el minuto: los minutos de un mismo
 * día no son independientes y con ellos cualquier diferencia saldría
 * "significativa".
 */
export function compararGrupos(
  grupos: ReadonlyMap<string, readonly number[]>,
  que: string,
): Comparacion | NoDisponible {
  const validos = [...grupos.entries()].filter(
    ([, v]) => v.length >= MIN_UNIDADES_GRUPO,
  );
  if (validos.length < 2) {
    const detalle =
      [...grupos.entries()].map(([g, v]) => `${g}: ${v.length}`).join(', ') ||
      'ninguno';
    return {
      disponible: false,
      motivo: `Para comparar ${que} hacen falta al menos 2 grupos con ${MIN_UNIDADES_GRUPO} jornadas cada uno (hay ${detalle}).`,
    };
  }
  const todos = validos.flatMap(([, v]) => v);
  const N = todos.length;
  const { r, empates } = rangos(todos);
  let h = 0;
  let k = 0;
  for (const [, v] of validos) {
    const suma = r.slice(k, k + v.length).reduce((s, x) => s + x, 0);
    h += (suma * suma) / v.length;
    k += v.length;
  }
  h = (12 / (N * (N + 1))) * h - 3 * (N + 1);
  const c = 1 - empates / (N ** 3 - N);
  h = c > 0 ? h / c : 0;
  const gl = validos.length - 1;
  const p = pChiCuadrado(h, gl);
  return {
    disponible: true,
    prueba: 'Kruskal-Wallis',
    h: redondear(h, 3),
    gl,
    p: redondear(p, 4),
    significativo: p < ALFA,
    grupos: validos.map(([grupo, v]) => ({
      grupo,
      n: v.length,
      mediana: redondear(mediana(v)),
    })),
  };
}

export interface LineaBaseZona {
  zona: string;
  minutos: number;
  mediana: number;
  p95: number;
}

/** Línea base de cada zona: mediana y p95 sin los minutos anómalos. */
export function lineaBasePorZona(
  minutos: readonly MinutoGas[],
): LineaBaseZona[] | NoDisponible {
  const porZona = new Map<string, MinutoGas[]>();
  for (const m of minutos)
    if (m.zona?.trim())
      porZona.set(m.zona.trim(), [...(porZona.get(m.zona.trim()) ?? []), m]);
  if (porZona.size === 0)
    return {
      disponible: false,
      motivo: 'Las lecturas no traen zona: no hay línea base por zona.',
    };
  const filas: LineaBaseZona[] = [];
  for (const [zona, ms] of porZona) {
    if (ms.length < MIN_MINUTOS_LINEA_BASE) continue;
    const fuera = new Set(anomalias(ms, 'iqr').puntos.map((p) => p.t));
    const base = ms
      .filter((m) => !fuera.has(m.t))
      .map((m) => m.media)
      .sort((a, b) => a - b);
    filas.push({
      zona,
      minutos: base.length,
      mediana: redondear(percentil(base, 0.5)),
      p95: redondear(percentil(base, 0.95)),
    });
  }
  if (filas.length === 0)
    return {
      disponible: false,
      motivo: `Ninguna zona llega a ${MIN_MINUTOS_LINEA_BASE} minutos con lectura.`,
    };
  return filas.sort((a, b) => a.zona.localeCompare(b.zona));
}
