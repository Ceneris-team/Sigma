import type {
  BloqueMalla,
  EpisodioAlarma,
  HoraAgregada,
} from "@/modules/monitoreo/analisis-datos.api";
import { gasLabel } from "./formato";

/**
 * Bloques de la tabla "Detalle hora a hora" (HU-02): el rango que elige la
 * persona partido en bloques de la duración que elige, cada uno con los
 * valores del gas y el contador de alarmas.
 *
 * Todo en hora de pared `YYYY-MM-DDTHH:mm:ss`, igual que el backend: se opera
 * como si fuera UTC para que la zona del navegador no desplace nada.
 */

/** Duraciones que ofrece el selector; cualquier otra es "personalizada". */
export const DURACIONES_BLOQUE_MIN = [15, 30, 60] as const;

/** Tope de filas que se pintan: más que esto no se puede leer. */
export const MAX_BLOQUES = 200;

/** El mismo tope del backend (`MAX_RANGO_ALARMAS_MS`). */
export const MAX_RANGO_DIAS = 31;

/** Lo más largo que se abre por defecto: una semana de bloques de 1 h. */
export const MAX_RANGO_INICIAL_MIN = 7 * 1440;

export interface BloqueAlarmas {
  inicio: string;
  /** Excluyente; el último bloque se corta en el fin del rango. */
  fin: string;
  /** Las que empiezan dentro del bloque: son las que cuenta. */
  alarmas: EpisodioAlarma[];
  /**
   * Las que empezaron antes y siguen sonando al abrir el bloque. Se enseñan
   * para que no parezca que el gas estaba en rango, pero no suman: cada
   * alarma cuenta una sola vez, en el bloque en que empezó.
   */
  enCurso: EpisodioAlarma[];
}

/**
 * Valores del gas en un bloque, sobre la malla de 5 min con la misma regla
 * que el backend usa para la hora (`sqlHoras`): mínimo de los mínimos,
 * máximo de los máximos y promedio de los intervalos con dato. Así un bloque
 * de 1 h da exactamente la fila de la hora.
 */
export interface ValoresBloque {
  lecturas: number;
  /** Intervalos de la malla con al menos una lectura. */
  intervalos: number;
  minimo: number | null;
  promedio: number | null;
  maximo: number | null;
  /** Promedio menos el del bloque anterior con dato; `null` en el primero. */
  cambio: number | null;
}

export type FilaBloque = BloqueAlarmas & ValoresBloque;

const ms = (t: string) => Date.parse(`${t}Z`);
const aTexto = (v: number) => new Date(v).toISOString().slice(0, 19);

/** `YYYY-MM-DDTHH:mm[:ss]` → `YYYY-MM-DDTHH:mm:ss`; `null` si no es una hora. */
export function normalizarHora(v: string): string | null {
  const t = v.trim().replace(" ", "T");
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(t)) return null;
  const completo = t.length === 16 ? `${t}:00` : t;
  return Number.isNaN(ms(completo)) ? null : completo;
}

export function sumarMinutosHora(t: string, minutos: number): string {
  return aTexto(ms(t) + minutos * 60_000);
}

/** Minutos entre dos horas de pared. */
export function minutosEntre(desde: string, hasta: string): number {
  return (ms(hasta) - ms(desde)) / 60_000;
}

/** Cae justo en un corte de la malla: minutos múltiplos de la cadencia y sin segundos. */
const enMalla = (t: string, cadenciaMin: number) =>
  t.endsWith(":00") && Number(t.slice(14, 16)) % cadenciaMin === 0;

/** Por qué el rango no se puede consultar, o `null` si se puede. */
export function errorRango(
  desde: string | null,
  hasta: string | null,
  bloqueMin: number,
  cadenciaMin: number,
): string | null {
  if (!desde || !hasta) return "Indica la hora de inicio y de fin.";
  const span = minutosEntre(desde, hasta);
  if (span <= 0) return "La hora de fin debe ser posterior a la de inicio.";
  if (span > MAX_RANGO_DIAS * 1440)
    return `El rango no puede pasar de ${MAX_RANGO_DIAS} días.`;
  // Los valores de cada fila salen de la malla de `cadenciaMin`: un bloque
  // que la cortara por la mitad se quedaría con medio intervalo, y su mínimo
  // podría no ser el de la alarma que cuenta.
  if (!enMalla(desde, cadenciaMin) || !enMalla(hasta, cadenciaMin))
    return `El inicio y el fin van en múltiplos de ${cadenciaMin} min (p. ej. 06:00, 06:05), sin segundos.`;
  if (
    !Number.isInteger(bloqueMin) ||
    bloqueMin < cadenciaMin ||
    bloqueMin % cadenciaMin !== 0
  )
    return `El bloque debe ser de ${cadenciaMin} min o un múltiplo de ${cadenciaMin}.`;
  if (Math.ceil(span / bloqueMin) > MAX_BLOQUES)
    return `Salen más de ${MAX_BLOQUES} filas: alarga el bloque o acorta el rango.`;
  return null;
}

/** Cuántas alarmas hay de cada gas, de más a menos y luego por nombre. */
export function contarPorGas(alarmas: EpisodioAlarma[]): [string, number][] {
  const m = new Map<string, number>();
  for (const a of alarmas) m.set(a.gas, (m.get(a.gas) ?? 0) + 1);
  return [...m].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

/**
 * De qué gases son las alarmas: "O₂" si son de uno solo, "O₂ 2 · H₂S 1" si
 * se mezclan. Lo usan el contador de la tabla y la columna del Excel.
 */
export function resumenGases(alarmas: EpisodioAlarma[]): string {
  const porGas = contarPorGas(alarmas);
  if (porGas.length === 1) return gasLabel(porGas[0][0]);
  return porGas.map(([g, n]) => `${gasLabel(g)} ${n}`).join(" · ");
}

/**
 * Parte `[desde, hasta)` en bloques de `bloqueMin` y reparte las alarmas por
 * su `inicio`. Una alarma de las 11:00:00 justas es del bloque de las 11:00,
 * no del de las 10:00: el fin de cada bloque no se incluye.
 */
export function bloquesDeAlarmas(
  desde: string,
  hasta: string,
  bloqueMin: number,
  alarmas: EpisodioAlarma[],
): BloqueAlarmas[] {
  const fin = ms(hasta);
  const paso = bloqueMin * 60_000;
  const bloques: BloqueAlarmas[] = [];
  for (let t = ms(desde); t < fin && bloques.length < MAX_BLOQUES; t += paso) {
    const a = t;
    const b = Math.min(t + paso, fin);
    bloques.push({
      inicio: aTexto(a),
      fin: aTexto(b),
      alarmas: alarmas.filter((x) => ms(x.inicio) >= a && ms(x.inicio) < b),
      // Una alarma sin vuelta de una sola lectura tiene inicio = fin: si es
      // anterior al bloque, ya no está sonando en él.
      enCurso: alarmas.filter((x) => ms(x.inicio) < a && ms(x.fin) > a),
    });
  }
  return bloques;
}

/** Añade a cada bloque los valores del gas sacados de la malla. */
export function filasDeBloques(
  bloques: BloqueAlarmas[],
  malla: BloqueMalla[],
): FilaBloque[] {
  let previo: number | null = null;
  return bloques.map((b) => {
    const a = ms(b.inicio);
    const z = ms(b.fin);
    const dentro = malla.filter((m) => {
      const t = ms(m.t);
      return t >= a && t < z && m.v !== null;
    });
    const mins = dentro.flatMap((m) => (m.min === null ? [] : [m.min]));
    const maxs = dentro.flatMap((m) => (m.max === null ? [] : [m.max]));
    const promedio = dentro.length
      ? dentro.reduce((s, m) => s + (m.v ?? 0), 0) / dentro.length
      : null;
    const cambio =
      promedio !== null && previo !== null ? promedio - previo : null;
    if (promedio !== null) previo = promedio;
    return {
      ...b,
      lecturas: dentro.reduce((s, m) => s + m.lecturas, 0),
      intervalos: dentro.length,
      minimo: mins.length ? Math.min(...mins) : null,
      promedio,
      maximo: maxs.length ? Math.max(...maxs) : null,
      cambio,
    };
  });
}

/** Qué se marca en la columna Estado de un bloque. */
export interface EvaluacionBloque {
  bajoMin: boolean;
  sobreMax: boolean;
  fueraLimite: boolean;
  inflexion: boolean;
  /** Menos de un cuarto del bloque medido, como los 15 de 60 min de la tabla por hora. */
  bajaCobertura: boolean;
}

/** La misma evaluación para la tabla y para su export a Excel. */
export function evaluarBloque(
  f: FilaBloque,
  umbral: {
    limiteInferior: number | null;
    limiteSuperior: number | null;
    umbralCambio: number;
  },
  bloqueMin: number,
  cadenciaMin: number,
): EvaluacionBloque {
  const bajoMin =
    umbral.limiteInferior !== null &&
    f.minimo !== null &&
    f.minimo <= umbral.limiteInferior;
  const sobreMax =
    umbral.limiteSuperior !== null &&
    f.maximo !== null &&
    f.maximo >= umbral.limiteSuperior;
  return {
    bajoMin,
    sobreMax,
    fueraLimite: bajoMin || sobreMax,
    inflexion: f.cambio !== null && Math.abs(f.cambio) >= umbral.umbralCambio,
    bajaCobertura: f.intervalos * cadenciaMin < bloqueMin / 4,
  };
}

/**
 * Qué límite violó una alarma (HU-02 CA6). El backend decide `nivel` y
 * `sentido`: `alta` es siempre el nivel de evacuación, que solo se cruza
 * subiendo; una `baja` es el punto de ajuste, por debajo (el O₂ por
 * deficiencia) o por encima.
 */
export type TipoAlarma = "evacuacion" | "alto" | "bajo";

export function tipoAlarma(a: Pick<EpisodioAlarma, "nivel" | "sentido">): TipoAlarma {
  if (a.nivel === "alta") return "evacuacion";
  return a.sentido === "bajo" ? "bajo" : "alto";
}

/** El nombre del tipo, igual en el chip de la tabla y donde se repita. */
export const ETIQUETA_TIPO_ALARMA: Record<TipoAlarma, string> = {
  evacuacion: "Evacuación",
  alto: "Límite alto",
  bajo: "Límite bajo",
};

/** Identidad de una alarma para casarla con su justificación del registro de la jornada. */
export const claveAlarmaTabla = (a: EpisodioAlarma) =>
  [a.gas, a.nivel, a.sentido, a.inicio].join("|");

/**
 * Lo escrito para una alarma, `null` si nada. Se lee del registro de la
 * jornada, que es donde se justifica y el que se recarga al guardar; si aún no
 * lo cargó, vale lo que trajo la consulta del rango.
 */
export function justificacionDeAlarma(
  a: EpisodioAlarma,
  justificacionPorAlarma: Map<string, string | null>,
): string | null {
  const clave = claveAlarmaTabla(a);
  const texto = justificacionPorAlarma.has(clave)
    ? justificacionPorAlarma.get(clave)
    : a.justificacion;
  return texto?.trim() || null;
}

/**
 * La hora cuya justificación va en la fila: la justificación se guarda por
 * hora y va en la fila donde empieza cada hora. Con bloques de más de 1 h una
 * fila tendría varias, así que ahí no va ninguna.
 */
export function horaDeLaFila(
  f: BloqueAlarmas,
  bloqueMin: number,
  horas: HoraAgregada[],
): HoraAgregada | null {
  if (bloqueMin > 60) return null;
  const enPunto = f.inicio.slice(14) === "00:00";
  const inicioHora = enPunto
    ? f.inicio
    : sumarMinutosHora(`${f.inicio.slice(0, 13)}:00:00`, 60);
  if (inicioHora >= f.fin) return null;
  return horas.find((h) => h.hora.slice(0, 13) === inicioHora.slice(0, 13)) ?? null;
}

/** Lo que hace falta de la serie para explicar la cobertura de un bloque. */
export interface FuentesCobertura {
  malla: BloqueMalla[];
  /** Lecturas crudas `[t, valor]`; conservan los extremos de cada tramo. */
  puntos: Array<[string, number]>;
  eventos: Array<{ t: string; evento: string; esPrueba: boolean }>;
  huecos: Array<{ inicio: string; fin: string; apagado: boolean }>;
  cadenciaMin: number;
}

/** Primera y última lectura real dentro de `[inicio, fin)`; `null` si no hay. */
export function medidoEntre(
  puntos: Array<[string, number]>,
  inicio: string,
  fin: string,
): { desde: string; hasta: string } | null {
  let desde: string | null = null;
  let hasta: string | null = null;
  for (const [t] of puntos) {
    if (t < inicio || t >= fin) continue;
    if (desde === null || t < desde) desde = t;
    if (hasta === null || t > hasta) hasta = t;
  }
  return desde && hasta ? { desde, hasta } : null;
}

/**
 * Un bloque está medido a medias si le falta algún intervalo de la malla o si
 * lo atraviesa un tramo sin lecturas: el de las 6:30 tiene sus tres
 * intervalos, pero el detector volvió a las 06:34.
 */
export function coberturaParcial(
  f: FilaBloque,
  fuentes: FuentesCobertura,
): boolean {
  const caben = Math.round(minutosEntre(f.inicio, f.fin) / fuentes.cadenciaMin);
  if (f.intervalos > 0 && f.intervalos < caben) return true;
  return (
    f.intervalos > 0 &&
    fuentes.huecos.some((h) => h.inicio < f.fin && h.fin > f.inicio)
  );
}

/** Un intervalo de la malla dentro del desglose de un bloque. */
export interface IntervaloDesglose {
  inicio: string;
  fin: string;
  lecturas: number;
  minimo: number | null;
  promedio: number | null;
  maximo: number | null;
  medido: { desde: string; hasta: string } | null;
  /** Lo que anotó el detector en el intervalo ("Logged off", "High threshold detected"). */
  eventos: Array<{ t: string; evento: string }>;
  /**
   * El tramo sin lecturas que toca el intervalo: `inicio` es la última lectura
   * antes del silencio y `fin` la primera después.
   */
  hueco: { apagado: boolean; inicio: string; fin: string } | null;
  alarmas: EpisodioAlarma[];
}

/**
 * Los intervalos de 5 min que forman un bloque, para ver de dónde sale cada
 * número de la fila y qué parte no se midió. Los vacíos también salen: son
 * justamente los que explican una cobertura parcial.
 */
export function desgloseBloque(
  f: FilaBloque,
  fuentes: FuentesCobertura,
): IntervaloDesglose[] {
  const porInicio = new Map(fuentes.malla.map((m) => [m.t, m]));
  const filas: IntervaloDesglose[] = [];
  for (
    let t = f.inicio;
    t < f.fin;
    t = sumarMinutosHora(t, fuentes.cadenciaMin)
  ) {
    const fin = sumarMinutosHora(t, fuentes.cadenciaMin);
    const m = porInicio.get(t);
    const con = m && m.v !== null;
    const hueco = fuentes.huecos.find((h) => h.inicio < fin && h.fin > t);
    filas.push({
      inicio: t,
      fin,
      lecturas: con ? m.lecturas : 0,
      minimo: con ? m.min : null,
      promedio: con ? m.v : null,
      maximo: con ? m.max : null,
      medido: medidoEntre(fuentes.puntos, t, fin),
      eventos: fuentes.eventos
        .filter((e) => !e.esPrueba && e.t >= t && e.t < fin)
        .map((e) => ({ t: e.t, evento: e.evento })),
      hueco: hueco
        ? { apagado: hueco.apagado, inicio: hueco.inicio, fin: hueco.fin }
        : null,
      alarmas: f.alarmas.filter((a) => a.inicio >= t && a.inicio < fin),
    });
  }
  return filas;
}

/**
 * Rango con que abre la tabla: de la primera a la última hora con lecturas
 * del gas, en bloques de 1 h, que es la tabla de siempre. Pasada una semana
 * se abre solo la primera y el resto se recorre con las flechas.
 */
export function rangoInicial(
  horasConLecturas: string[],
): { desde: string; hasta: string } | null {
  if (horasConLecturas.length === 0) return null;
  const orden = [...horasConLecturas].sort();
  const desde = `${orden[0].slice(0, 13)}:00:00`;
  const ultima = sumarMinutosHora(
    `${orden[orden.length - 1].slice(0, 13)}:00:00`,
    60,
  );
  const hasta =
    minutosEntre(desde, ultima) > MAX_RANGO_INICIAL_MIN
      ? sumarMinutosHora(desde, MAX_RANGO_INICIAL_MIN)
      : ultima;
  return { desde, hasta };
}
