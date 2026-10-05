/**
 * Definición ÚNICA de qué rutas son de qué módulo (Fase 3, tareas 2 y 4).
 *
 * De aquí salen tres cosas que antes vivían en cuatro diccionarios
 * (NAV_SECTIONS, NAV_ITEMS, routeTitles y los TITULOS de /inicioCV):
 *   - el menú del AppShell: QUÉ módulos se muestran lo decide el API
 *     (GET /configuracion-espacio/:codigo/navegacion: encendidos en el
 *     programa y visibles para el rol); aquí solo se dice A DÓNDE lleva cada
 *     uno y qué subítems tiene;
 *   - el título de cada página;
 *   - el gating de rutas del proxy: la ruta de un módulo apagado da 404.
 *
 * Archivo sin React a propósito: lo importa proxy.ts.
 *
 * Las rutas son las de hoy: /inicio* (plantilla SM) e /inicioCV* (plantilla
 * CV). Cuando se unifiquen bajo un prefijo por programa (Fase 3, tarea 3) solo
 * cambia este archivo.
 */

export type Plantilla = 'SM' | 'CV';

/** Contadores que el shell sabe pintar junto a un ítem. */
export type BadgeNav = 'solicitudes-ausencia' | 'alertas-calibracion';

export interface SubItemNav {
  label: string;
  href: string;
  badge?: BadgeNav;
}

export interface EntradaMenu {
  href: string;
  /** Subítems colapsables (los conserva el shell de SM). */
  subItems?: SubItemNav[];
  badge?: BadgeNav;
}

interface DefinicionModulo {
  /** Prefijos de ruta del módulo en las dos plantillas. Gana el más largo. */
  rutas: string[];
  /**
   * Ítem de menú por plantilla. `null` = en esa plantilla no va en el menú
   * (p. ej. Informes, que es una pestaña). Sin clave = usa la de la otra
   * plantilla: un módulo de SM encendido en un proyecto CV lleva a su
   * pantalla de SM, que es la única que existe.
   */
  menu: Partial<Record<Plantilla, EntradaMenu | null>>;
  /** Títulos más finos que la etiqueta del módulo. `:x` es un segmento cualquiera; gana el primero que coincida. */
  titulos?: Array<[string, string]>;
}

/** Formularios de agente de Cerro Verde: cuelgan de /inicioCV y son del módulo `campo`. */
const FORMULARIOS_CV = [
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
].map((r) => `/inicioCV/${r}`);

export const MODULOS_RUTAS: Record<string, DefinicionModulo> = {
  inicio: {
    rutas: ['/inicio', '/inicioCV'],
    menu: { SM: { href: '/inicio' }, CV: { href: '/inicioCV' } },
    titulos: [
      ['/inicio', 'Inicio'],
      ['/inicioCV', 'Inicio'],
    ],
  },
  cronograma: {
    rutas: ['/cronograma'],
    menu: {
      SM: {
        href: '/cronograma',
        subItems: [
          { label: 'Proyectos', href: '/cronograma' },
          { label: 'Vista general', href: '/cronograma/vista-general' },
        ],
      },
    },
    titulos: [
      ['/cronograma', 'Cronograma'],
      ['/cronograma/vista-general', 'Vista general'],
      ['/cronograma/sedes', 'Sedes y headcount'],
      ['/cronograma/sedes/:x', 'Detalle de Sede'],
      ['/cronograma/:x', 'Detalle de Cronograma'],
      ['/cronograma/:x/activar', 'Activar Cronograma'],
      ['/cronograma/:x/headcounts', 'Headcounts'],
      ['/cronograma/:x/historial', 'Historial del cronograma'],
    ],
  },
  personal: {
    rutas: ['/personal', '/inicioCV/personal'],
    menu: {
      SM: {
        href: '/personal',
        subItems: [
          { label: 'Ver personal', href: '/personal' },
          { label: 'Disponibilidad por periodo', href: '/personal/disponibilidad' },
          { label: 'Habilitaciones', href: '/personal/habilitaciones' },
          { label: 'Ver EMOs', href: '/personal/emos' },
          { label: 'Alertas EMO', href: '/personal/alertas' },
        ],
      },
      CV: { href: '/inicioCV/personal' },
    },
    titulos: [
      ['/personal/disponibilidad', 'Disponibilidad por periodo'],
      ['/personal/habilitaciones', 'Habilitaciones'],
      ['/personal/emos', 'EMO'],
      ['/personal/alertas', 'Alertas de Personal'],
      ['/personal/:x', 'Detalle de Personal'],
    ],
  },
  equipo_trabajo: {
    rutas: ['/inicioCV/equipo'],
    menu: { CV: { href: '/inicioCV/equipo' } },
  },
  equipos: {
    rutas: ['/equipos'],
    menu: {
      SM: {
        href: '/equipos',
        subItems: [
          { label: 'Ver equipos', href: '/equipos' },
          { label: 'Alertas de calibración', href: '/equipos/alertas', badge: 'alertas-calibracion' },
        ],
      },
    },
    titulos: [['/equipos/alertas', 'Alertas de Equipos']],
  },
  comercial: {
    rutas: ['/comercial'],
    menu: {
      SM: {
        href: '/comercial/pipeline',
        subItems: [
          { label: 'Pipeline de oportunidades', href: '/comercial/pipeline' },
          { label: 'Alcance de servicio', href: '/comercial' },
        ],
      },
    },
    titulos: [
      ['/comercial', 'Alcance de servicio'],
      ['/comercial/pipeline', 'Pipeline comercial'],
      ['/comercial/pipeline/:x/convertir', 'Conversión de Cotización'],
      ['/comercial/:x', 'Alcance de servicio'],
    ],
  },
  emergencias: {
    rutas: ['/emergencias'],
    menu: {
      SM: {
        href: '/emergencias/ausencias',
        subItems: [
          { label: 'Ausencias urgentes', href: '/emergencias/ausencias' },
          { label: 'Registro de interrupción', href: '/emergencias/ausencias/registro' },
        ],
      },
    },
    titulos: [
      ['/emergencias/ausencias', 'Emergencias y Ausencias'],
      ['/emergencias/ausencias/registro', 'Registro de interrupción'],
    ],
  },
  metas_monitoreo: {
    rutas: ['/metas-monitoreo'],
    menu: { SM: { href: '/metas-monitoreo' } },
    titulos: [['/metas-monitoreo', 'Metas y Monitoreo']],
  },
  horas_extra: {
    rutas: ['/horas-extra'],
    menu: { SM: { href: '/horas-extra' } },
  },
  ausencias: {
    rutas: ['/ausencias'],
    menu: { SM: { href: '/ausencias/solicitudes', badge: 'solicitudes-ausencia' } },
    titulos: [['/ausencias/solicitudes', 'Solicitudes']],
  },
  campo: {
    rutas: ['/campo', '/inicioCV/firmas', ...FORMULARIOS_CV],
    // En CV la captura entra por "Cadenas"; los formularios cuelgan de ahí.
    menu: { SM: { href: '/campo' }, CV: null },
    titulos: [
      ['/campo/seguimiento', 'Seguimiento de campo'],
      ['/campo/carga-data', 'Carga de datos de equipo'],
      ['/campo/sincronizacion', 'Sincronización'],
      ['/campo/borradores', 'Borradores'],
      ['/campo/observadas', 'Fichas observadas'],
      ['/campo/firmas/:x', 'Firmas de la ficha'],
      ['/inicioCV/firmas', 'Firmas'],
      ...FORMULARIOS_CV.map((r): [string, string] => [r, 'Cadenas']),
    ],
  },
  informes: {
    rutas: ['/informes', '/inicioCV/informes'],
    // Pestaña de Campo / Cadenas, no ítem de menú (decisión de la Fase 2).
    menu: { SM: null, CV: null },
    titulos: [
      ['/informes', 'Informes técnicos'],
      ['/inicioCV/informes', 'Informes'],
    ],
  },
  cadenas: {
    rutas: ['/inicioCV/nueva-ficha'],
    menu: { CV: { href: '/inicioCV/nueva-ficha' } },
  },
  cadena_multiple: {
    rutas: ['/inicioCV/cadena-multiple'],
    menu: { CV: { href: '/inicioCV/cadena-multiple' } },
  },
  cadenas_por_firmar: {
    rutas: ['/inicioCV/firmar-cadenas'],
    menu: { CV: { href: '/inicioCV/firmar-cadenas' } },
  },
  mi_firma: {
    rutas: ['/mi-firma', '/inicioCV/mi-firma'],
    menu: { SM: { href: '/mi-firma' }, CV: { href: '/inicioCV/mi-firma' } },
  },
  base_datos: {
    rutas: ['/inicioCV/base-datos'],
    menu: { CV: { href: '/inicioCV/base-datos' } },
  },
  catalogos: {
    rutas: ['/inicioCV/catalogos'],
    menu: { CV: { href: '/inicioCV/catalogos' } },
  },
  analisis_datos: {
    rutas: ['/inicioCV/analisis-datos'],
    menu: { CV: { href: '/inicioCV/analisis-datos' } },
  },
  admin_monitoristas: {
    rutas: ['/admin/monitoristas'],
    menu: { SM: { href: '/admin/monitoristas' } },
  },
};

function esPrefijo(prefijo: string, pathname: string): boolean {
  return pathname === prefijo || pathname.startsWith(`${prefijo}/`);
}

/** Módulo dueño de `pathname` (el de prefijo más largo), o null si la ruta no es de ningún módulo (login, selector, panel…). */
export function moduloDeRuta(pathname: string): string | null {
  let mejor: { clave: string; largo: number } | null = null;
  for (const [clave, def] of Object.entries(MODULOS_RUTAS)) {
    for (const ruta of def.rutas) {
      if (esPrefijo(ruta, pathname) && (!mejor || ruta.length > mejor.largo)) mejor = { clave, largo: ruta.length };
    }
  }
  return mejor?.clave ?? null;
}

/** Ítem de menú del módulo en la plantilla; null si no va en el menú. */
export function entradaMenu(clave: string, plantilla: Plantilla): EntradaMenu | null {
  const menu = MODULOS_RUTAS[clave]?.menu;
  if (!menu) return null;
  if (plantilla in menu) return menu[plantilla] ?? null;
  const otra: Plantilla = plantilla === 'SM' ? 'CV' : 'SM';
  return menu[otra] ?? null;
}

function coincidePatron(patron: string, pathname: string): boolean {
  const a = patron.split('/');
  const b = pathname.replace(/\/$/, '').split('/');
  return a.length === b.length && a.every((s, i) => s === ':x' || s === b[i]);
}

/** Título fino de la página, o null para que el shell use la etiqueta del módulo. */
export function tituloDeRuta(pathname: string): string | null {
  const clave = moduloDeRuta(pathname);
  if (!clave) return null;
  const titulo = MODULOS_RUTAS[clave].titulos?.find(([patron]) => coincidePatron(patron, pathname));
  return titulo?.[1] ?? null;
}

/** De los subítems, el que corresponde a `pathname` (el de href más largo que lo contenga). */
export function subItemActivo(subItems: SubItemNav[], pathname: string): string | null {
  let mejor: string | null = null;
  for (const s of subItems) {
    if (esPrefijo(s.href, pathname) && (!mejor || s.href.length > mejor.length)) mejor = s.href;
  }
  return mejor;
}
