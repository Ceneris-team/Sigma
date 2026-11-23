/**
 * HU-46 (SIG-594): listado de organizaciones del panel de Ceneris.
 *
 * Lógica pura, sin base de datos: el servicio trae TODAS las organizaciones
 * (son decenas, no miles) y aquí se filtran y se calculan las opciones de los
 * filtros. Así las opciones de plan y estado salen siempre del conjunto
 * completo, no del ya filtrado.
 */

export const ESTADOS_ORGANIZACION = [
  'activo',
  'en_construccion',
  'completado',
  'inactivo',
  // SIG-595: no es un valor de organizaciones.estado sino de suspendida_en
  // (0133); el listado lo muestra como estado porque es lo que ve el owner.
  'suspendido',
] as const;
export type EstadoOrganizacion = (typeof ESTADOS_ORGANIZACION)[number];

export const TIPOS_ORGANIZACION = ['real', 'demo'] as const;
export type TipoOrganizacion = (typeof TIPOS_ORGANIZACION)[number];

export interface OrganizacionListado {
  id: string;
  nombre: string;
  /** Código del espacio (programas.codigo). */
  codigo: string;
  plan: string;
  estado: string;
  tipo: TipoOrganizacion;
  /** El espacio aparece en el selector (programas.activo). */
  visibleEnSelector: boolean;
  creadaEn: string;
  uso: {
    /** Cuentas activas con acceso: programa principal o membresía vigente. */
    usuarios: number;
    /** Cupo de usuarios del plan; null = el plan no tiene límite configurado. */
    cupoUsuarios: number | null;
    /** Subproyectos del espacio. */
    proyectos: number;
    /** Último acceso de cualquiera de sus usuarios; null = nadie entró aún. */
    ultimoAcceso: string | null;
  };
  /** SIG-595: null = no está suspendida. Con valor, `estado` es 'suspendido'. */
  suspension: { desde: string; motivo: string } | null;
}

/** Estado que ve el owner: la suspensión manda sobre el ciclo de vida del espacio. */
export function estadoVisible(
  estado: string,
  suspendidaEn: string | null,
): string {
  return suspendidaEn ? 'suspendido' : estado;
}

// ── SIG-595: reglas de las operaciones del owner ─────────────────────────────

/** `invalido` = petición mal formada (422); `conflicto` = no cambia nada en el estado actual (409). */
export type ResultadoRegla =
  | { ok: true }
  | { ok: false; tipo: 'invalido' | 'conflicto'; error: string };

export function reglaCambioPlan(
  actual: string,
  nuevo: string,
  disponibles: readonly string[],
): ResultadoRegla {
  if (!disponibles.includes(nuevo)) {
    return {
      ok: false,
      tipo: 'invalido',
      error: `El plan "${nuevo}" no existe. Planes disponibles: ${disponibles.join(', ')}.`,
    };
  }
  if (actual === nuevo) {
    return {
      ok: false,
      tipo: 'conflicto',
      error: `La organización ya tiene el plan "${nuevo}".`,
    };
  }
  return { ok: true };
}

export function reglaSuspender(suspendidaEn: string | null): ResultadoRegla {
  return suspendidaEn
    ? {
        ok: false,
        tipo: 'conflicto',
        error: 'La organización ya está suspendida.',
      }
    : { ok: true };
}

export function reglaReactivar(suspendidaEn: string | null): ResultadoRegla {
  return suspendidaEn
    ? { ok: true }
    : {
        ok: false,
        tipo: 'conflicto',
        error: 'La organización no está suspendida.',
      };
}

/** Acciones que quedan en auditoria_acciones (tabla_afectada = 'organizaciones'). */
export const ACCION_AUDITORIA = {
  cambiarPlan: 'organizacion.cambiar_plan',
  suspender: 'organizacion.suspender',
  reactivar: 'organizacion.reactivar',
} as const;

export interface FiltrosOrganizaciones {
  /** Texto libre: nombre o código, sin distinguir mayúsculas ni tildes. */
  q?: string;
  plan?: string;
  estado?: string;
  tipo?: TipoOrganizacion;
}

export interface ListadoOrganizaciones {
  items: OrganizacionListado[];
  /** Organizaciones que existen, antes de filtrar. */
  total: number;
  /** Valores para los desplegables, del conjunto completo. */
  opciones: {
    planes: string[];
    estados: string[];
    planesDisponibles: string[];
  };
}

/** Minúsculas y sin tildes, para que "minsur" encuentre "MINSUR" y "Martin" a "Martín". */
export function normalizarTexto(texto: string): string {
  return texto.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
}

export function filtrarOrganizaciones(
  todas: OrganizacionListado[],
  filtros: FiltrosOrganizaciones,
): OrganizacionListado[] {
  const q = filtros.q ? normalizarTexto(filtros.q) : '';
  return todas.filter((o) => {
    if (filtros.plan && o.plan !== filtros.plan) return false;
    if (filtros.estado && o.estado !== filtros.estado) return false;
    if (filtros.tipo && o.tipo !== filtros.tipo) return false;
    if (
      q &&
      !normalizarTexto(o.nombre).includes(q) &&
      !normalizarTexto(o.codigo).includes(q)
    )
      return false;
    return true;
  });
}

/** Reales primero, luego por nombre: el mismo orden que ve el owner en el selector. */
export function ordenarOrganizaciones(
  lista: OrganizacionListado[],
): OrganizacionListado[] {
  return [...lista].sort((a, b) => {
    if (a.tipo !== b.tipo) return a.tipo === 'real' ? -1 : 1;
    return a.nombre.localeCompare(b.nombre, 'es', { sensitivity: 'base' });
  });
}

export function armarListado(
  todas: OrganizacionListado[],
  filtros: FiltrosOrganizaciones,
  /** SIG-595: planes a los que se puede cambiar (cupo-usuarios: planesConfigurados). */
  planesCatalogo: readonly string[] = [],
): ListadoOrganizaciones {
  // Para filtrar sirven los del catálogo y cualquier plan heredado que aún tenga alguien.
  const planes = [
    ...new Set([...planesCatalogo, ...todas.map((o) => o.plan)]),
  ].sort((a, b) => a.localeCompare(b, 'es'));
  // Los estados de la restricción de la tabla, en su orden, más cualquiera que aparezca.
  const estados = [
    ...ESTADOS_ORGANIZACION,
    ...[...new Set(todas.map((o) => o.estado))].filter(
      (e) => !(ESTADOS_ORGANIZACION as readonly string[]).includes(e),
    ),
  ];
  return {
    items: ordenarOrganizaciones(filtrarOrganizaciones(todas, filtros)),
    total: todas.length,
    opciones: { planes, estados, planesDisponibles: [...planesCatalogo] },
  };
}
