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
}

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
  opciones: { planes: string[]; estados: string[] };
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
): ListadoOrganizaciones {
  const planes = [...new Set(todas.map((o) => o.plan))].sort((a, b) =>
    a.localeCompare(b, 'es'),
  );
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
    opciones: { planes, estados },
  };
}
