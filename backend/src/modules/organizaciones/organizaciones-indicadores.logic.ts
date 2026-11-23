/**
 * HU-46 (SIG-596): MRR, churn y tenants activos del panel de Ceneris.
 *
 * Lógica pura sobre el historial de organizaciones_actividad (0134). Las
 * definiciones viven aquí y solo aquí:
 *
 * - Tenant activo: organización real (no demo) con estado 'activo' y sin
 *   suspender. Una suspendida no paga, así que no cuenta.
 * - MRR: suma del precio mensual del plan de cada tenant activo, con los
 *   precios de PRECIOS_PLANES_MENSUALES. Un plan sin precio no suma y se
 *   avisa; sin ningún precio configurado el MRR es null, no 0.
 * - Churn del mes: de los tenants activos al empezar el mes, la fracción que
 *   ya no lo está al terminarlo (logo churn). Quien se va y vuelve dentro del
 *   mismo mes no cuenta como baja. Sin activos al empezar, el churn es null.
 *
 * Los meses se cortan en hora de Lima (UTC-5, sin horario de verano).
 */

export interface EventoActividad {
  organizacionId: string;
  activa: boolean;
  plan: string;
  desde: Date;
}

export interface ConfigPrecios {
  moneda: string;
  /** null = PRECIOS_PLANES_MENSUALES sin definir o inválido. */
  precios: Record<string, number> | null;
  invalida: boolean;
}

export interface Churn {
  /** Fracción entre 0 y 1; null si no había activos al empezar el mes. */
  tasa: number | null;
  bajas: number;
  base: number;
}

export interface PuntoMes {
  /** 'AAAA-MM' en hora de Lima. */
  mes: string;
  /** El mes en curso se corta en `ahora`. */
  enCurso: boolean;
  tenantsActivos: number;
  mrr: number | null;
  altas: number;
  churn: Churn;
}

export interface Indicadores {
  moneda: string;
  preciosConfigurados: boolean;
  configuracionInvalida: boolean;
  /** Planes de tenants activos que no tienen precio: su MRR no se suma. */
  planesSinPrecio: string[];
  actual: {
    tenantsActivos: number;
    mrr: number | null;
    churnMesActual: Churn;
    churnUltimoMesCerrado: Churn;
  };
  /** Del mes más antiguo al actual. */
  serie: PuntoMes[];
  /** Desde cuándo hay historia real; antes, cada organización se asume en su estado al migrar. */
  historiaDesde: string | null;
  generadoEn: string;
}

const OFFSET_LIMA_MS = -5 * 60 * 60 * 1000;

/** Instante en que empieza el mes `mes` (0-11) de `anio`, hora de Lima. */
export function inicioMesLima(anio: number, mes: number): Date {
  return new Date(Date.UTC(anio, mes, 1) - OFFSET_LIMA_MS);
}

/** Año y mes (0-11) de un instante, en hora de Lima. */
export function mesLima(d: Date): { anio: number; mes: number } {
  const local = new Date(d.getTime() + OFFSET_LIMA_MS);
  return { anio: local.getUTCFullYear(), mes: local.getUTCMonth() };
}

export function leerPrecios(
  configPrecios: string | undefined,
  configMoneda: string | undefined,
): ConfigPrecios {
  const moneda = configMoneda?.trim().toUpperCase() || 'PEN';
  if (!configPrecios?.trim()) return { moneda, precios: null, invalida: false };
  try {
    const valor: unknown = JSON.parse(configPrecios);
    if (!valor || typeof valor !== 'object' || Array.isArray(valor)) {
      throw new Error('no es un objeto');
    }
    const precios: Record<string, number> = {};
    for (const [plan, precio] of Object.entries(valor)) {
      if (
        typeof precio !== 'number' ||
        !Number.isFinite(precio) ||
        precio < 0
      ) {
        throw new Error(`precio inválido para ${plan}`);
      }
      precios[plan] = precio;
    }
    return { moneda, precios, invalida: false };
  } catch {
    return { moneda, precios: null, invalida: true };
  }
}

type Estado = { activa: boolean; plan: string };

/** Estado de cada organización en el instante `t`: su último evento con desde <= t. */
export function estadoEn(
  porOrg: Map<string, EventoActividad[]>,
  t: Date,
): Map<string, Estado> {
  const r = new Map<string, Estado>();
  for (const [org, eventos] of porOrg) {
    let ultimo: EventoActividad | undefined;
    for (const e of eventos) {
      if (e.desde.getTime() <= t.getTime()) ultimo = e;
      else break;
    }
    if (ultimo) r.set(org, { activa: ultimo.activa, plan: ultimo.plan });
  }
  return r;
}

function activas(estados: Map<string, Estado>): Map<string, Estado> {
  return new Map([...estados].filter(([, e]) => e.activa));
}

function mrrDe(
  activasEn: Map<string, Estado>,
  precios: Record<string, number> | null,
  sinPrecio: Set<string>,
): number | null {
  if (!precios) return null;
  let total = 0;
  for (const { plan } of activasEn.values()) {
    if (Object.prototype.hasOwnProperty.call(precios, plan))
      total += precios[plan];
    else sinPrecio.add(plan);
  }
  return Math.round(total * 100) / 100;
}

function churnEntre(
  porOrg: Map<string, EventoActividad[]>,
  inicio: Date,
  fin: Date,
): { churn: Churn; altas: number; activasFin: Map<string, Estado> } {
  const alInicio = activas(estadoEn(porOrg, inicio));
  const activasFin = activas(estadoEn(porOrg, fin));
  let bajas = 0;
  for (const org of alInicio.keys()) if (!activasFin.has(org)) bajas++;
  let altas = 0;
  for (const org of activasFin.keys()) if (!alInicio.has(org)) altas++;
  const base = alInicio.size;
  return {
    churn: { tasa: base ? bajas / base : null, bajas, base },
    altas,
    activasFin,
  };
}

export function calcularIndicadores(
  eventos: EventoActividad[],
  config: ConfigPrecios,
  ahora: Date,
  meses = 6,
  historiaDesde: Date | null = null,
): Indicadores {
  const porOrg = new Map<string, EventoActividad[]>();
  for (const e of [...eventos].sort(
    (a, b) => a.desde.getTime() - b.desde.getTime(),
  )) {
    const lista = porOrg.get(e.organizacionId) ?? [];
    lista.push(e);
    porOrg.set(e.organizacionId, lista);
  }

  const sinPrecio = new Set<string>();
  const { anio, mes } = mesLima(ahora);
  const serie: PuntoMes[] = [];
  for (let i = meses - 1; i >= 0; i--) {
    const inicio = inicioMesLima(anio, mes - i);
    const finMes = inicioMesLima(anio, mes - i + 1);
    const enCurso = i === 0;
    const fin = enCurso ? ahora : new Date(finMes.getTime() - 1);
    const { churn, altas, activasFin } = churnEntre(porOrg, inicio, fin);
    const local = mesLima(inicio);
    serie.push({
      mes: `${local.anio}-${String(local.mes + 1).padStart(2, '0')}`,
      enCurso,
      tenantsActivos: activasFin.size,
      mrr: mrrDe(activasFin, config.precios, new Set()),
      altas,
      churn,
    });
  }

  const activasAhora = activas(estadoEn(porOrg, ahora));
  const mrrAhora = mrrDe(activasAhora, config.precios, sinPrecio);
  const actual = serie[serie.length - 1];
  const cerrado = serie.length > 1 ? serie[serie.length - 2] : null;
  return {
    moneda: config.moneda,
    preciosConfigurados: config.precios !== null,
    configuracionInvalida: config.invalida,
    planesSinPrecio: [...sinPrecio].sort((a, b) => a.localeCompare(b, 'es')),
    actual: {
      tenantsActivos: activasAhora.size,
      mrr: mrrAhora,
      churnMesActual: actual.churn,
      churnUltimoMesCerrado: cerrado?.churn ?? {
        tasa: null,
        bajas: 0,
        base: 0,
      },
    },
    serie,
    historiaDesde: historiaDesde?.toISOString() ?? null,
    generadoEn: ahora.toISOString(),
  };
}
