/**
 * URLs de la app por programa (Fase 3, tarea 3).
 *
 *   /espacios/[codigo]/[ruta_base]/…   la app del espacio (un módulo por segmento)
 *   /espacios/[codigo]/admin/…         el panel del owner / administrador
 *
 * `codigo` es programas.codigo tal cual. Las rutas de la app de antes de la
 * Fase 3 (/inicio*, /campo… y el dashboard viejo de la familia excel_plantilla)
 * siguen funcionando: el proxy las redirige con `rutaLegada` al espacio de la
 * sesión.
 *
 * Archivo sin React a propósito: lo importa proxy.ts.
 */

export const PREFIJO_ESPACIOS = '/espacios';

/** Secciones del panel. Antes colgaban de /espacios/[id]; ahora de /espacios/[codigo]/admin. */
export const SECCIONES_PANEL = [
  'configuracion',
  'detalles',
  'monitoristas-lideres',
  'notificaciones',
  'subproyectos',
  'usuarios',
];

/**
 * Segmentos fijos que cuelgan de /espacios/[codigo] y NO son de un módulo:
 * `admin` (el panel) y las secciones del panel, que en esa posición son su
 * URL vieja y el proxy las redirige a admin/. Ningún módulo puede usarlos
 * como ruta_base: se comería esa pantalla, y con `admin`, el panel desde el
 * que se arreglaría. Lo hace cumplir el backend con su copia de esta lista
 * (backend/src/modules/configuracion-espacio/segmentos-reservados.ts); un
 * test de allí comprueba que las dos coinciden.
 */
export const SEGMENTOS_RESERVADOS = ['admin', ...SECCIONES_PANEL];

/** URL de `ruta` ('/campo/firmas/1?x=y', o '' para el inicio) dentro del espacio `codigo`. */
export function rutaEspacio(codigo: string, ruta = '/inicio'): string {
  const resto = !ruta || ruta === '/' ? '/inicio' : ruta.startsWith('/') ? ruta : `/${ruta}`;
  return `${PREFIJO_ESPACIOS}/${encodeURIComponent(codigo)}${resto}`;
}

/** Panel de configuración del espacio (`seccion`: detalles, usuarios, configuracion…). */
export function rutaPanelEspacio(codigo: string, seccion?: string): string {
  return `${PREFIJO_ESPACIOS}/${encodeURIComponent(codigo)}/admin${seccion ? `/${seccion}` : ''}`;
}

export interface RutaDeEspacio {
  codigo: string;
  /** Lo que va tras el código, con '/' inicial: '/campo/firmas/1', '/admin/usuarios', '/' . */
  resto: string;
  enPanel: boolean;
}

/** Descompone un pathname de /espacios/[codigo]/…; null si no es una ruta de espacio. */
export function separarRutaEspacio(pathname: string): RutaDeEspacio | null {
  const m = /^\/espacios\/([^/]+)(\/.*)?$/.exec(pathname);
  if (!m) return null;
  let codigo: string;
  try {
    codigo = decodeURIComponent(m[1]);
  } catch {
    return null;
  }
  const resto = m[2] && m[2] !== '/' ? m[2].replace(/\/$/, '') : '/';
  return { codigo, resto, enPanel: resto === '/admin' || resto.startsWith('/admin/') };
}

// ── Rutas de antes de la Fase 3 ────────────────────────────────────────────

/**
 * Formularios de agente de la familia excel_plantilla. Colgaban del dashboard
 * viejo (<PREFIJO_DASHBOARD_LEGADO>/<slug>); ahora /campo/<slug>.
 */
export const FORMULARIOS_PLANTILLA_EXCEL = [
  'acido-inorganico-volatil',
  'arsenico',
  'dosimetria',
  'gases-so2-h2s',
  'gases-voc',
  'gases-voc-blackline',
  'humos-metalicos',
  'iluminacion',
  'metales-pesados',
  'neblina-acida',
  'plomo',
  'polvo',
  'sonometria',
  'vibracion',
] as const;

/**
 * Prefijo del dashboard viejo de la familia excel_plantilla. Se conserva SOLO
 * como redirección: los formularios de campo (Fase 4) todavía navegan a
 * <prefijo>/nueva-ficha al volver, y sin esto quedarían en un 404. Cuando la
 * Fase 4 los corrija, esta constante y su rama de `rutaLegada` se borran.
 */
const PREFIJO_DASHBOARD_LEGADO = '/inicioCV';

/** <PREFIJO_DASHBOARD_LEGADO>/<x> → /<y>: lo que cambió de nombre al montarse por módulo. */
const RENOMBRES_DASHBOARD_LEGADO: Record<string, string> = {
  'nueva-ficha': '/cadenas',
  firmas: '/firmar-cadenas',
  informes: '/cadenas?tab=informes',
  ...Object.fromEntries(FORMULARIOS_PLANTILLA_EXCEL.map((s) => [s, `/campo/${s}`])),
};

/** Prefijos de la app de antes de la Fase 3 que pasan tal cual bajo el espacio. */
const PREFIJOS_LEGADOS = [
  '/ausencias',
  '/campo',
  '/comercial',
  '/cronograma',
  '/emergencias',
  '/equipos',
  '/horas-extra',
  '/informes',
  '/metas-monitoreo',
  '/mi-firma',
  '/personal',
];

function bajoPrefijo(prefijo: string, pathname: string): boolean {
  return pathname === prefijo || pathname.startsWith(`${prefijo}/`);
}

/** Une `ruta` (que puede traer su propio ?query) con el `search` original. */
function conQuery(ruta: string, search: string): string {
  if (!search) return ruta;
  return ruta.includes('?') ? `${ruta}&${search.replace(/^\?/, '')}` : `${ruta}${search}`;
}

export type DestinoLegado =
  /** Ruta de la app: va al espacio de la sesión. */
  | { tipo: 'app'; ruta: string }
  /** Panel con su código ya resuelto en la propia URL vieja. */
  | { tipo: 'absoluta'; url: string };

/**
 * Si `pathname` es una URL de antes de la Fase 3, a dónde lleva ahora; null
 * si no lo es. Para las de la app falta el código del espacio, que pone el
 * proxy con el programa de la sesión (por eso esas redirecciones no pueden
 * ser permanentes: dependen de quién pregunta).
 */
export function rutaLegada(pathname: string, search = ''): DestinoLegado | null {
  if (pathname === '/inicio' || pathname === PREFIJO_DASHBOARD_LEGADO) return { tipo: 'app', ruta: conQuery('/inicio', search) };

  if (pathname.startsWith(`${PREFIJO_DASHBOARD_LEGADO}/`)) {
    const [primero, ...resto] = pathname.slice(PREFIJO_DASHBOARD_LEGADO.length + 1).split('/');
    const base = RENOMBRES_DASHBOARD_LEGADO[primero] ?? `/${primero}`;
    const [ruta, q] = base.split('?');
    const completa = `${ruta}${resto.length ? `/${resto.join('/')}` : ''}${q ? `?${q}` : ''}`;
    return { tipo: 'app', ruta: conQuery(completa, search) };
  }

  if (bajoPrefijo('/admin/monitoristas', pathname)) {
    return { tipo: 'app', ruta: conQuery(pathname.replace(/^\/admin\/monitoristas/, '/monitoristas'), search) };
  }

  if (PREFIJOS_LEGADOS.some((p) => bajoPrefijo(p, pathname))) return { tipo: 'app', ruta: conQuery(pathname, search) };

  // Panel: /espacios/<slug>/<seccion> → /espacios/<CODIGO>/admin/<seccion>.
  const panel = /^\/espacios\/([^/]+)(?:\/([^/]+))?\/?$/.exec(pathname);
  if (panel) {
    const [, id, seccion] = panel;
    if (seccion && SECCIONES_PANEL.includes(seccion)) {
      // Demos y proyectos nuevos usaban su código en minúsculas como id.
      return { tipo: 'absoluta', url: conQuery(rutaPanelEspacio(id.toUpperCase(), seccion), search) };
    }
  }
  return null;
}
