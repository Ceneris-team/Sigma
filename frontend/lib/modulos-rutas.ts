/**
 * Definición ÚNICA de qué rutas son de qué módulo (Fase 3, tareas 2 y 4).
 *
 * De aquí salen tres cosas que antes vivían en cuatro diccionarios
 * (NAV_SECTIONS, NAV_ITEMS, routeTitles y los TITULOS del dashboard viejo):
 *   - el menú del AppShell: QUÉ módulos se muestran lo decide el API
 *     (GET /configuracion-espacio/:codigo/navegacion: encendidos en el
 *     programa y visibles para el rol); aquí solo se dice A DÓNDE lleva cada
 *     uno y qué subítems tiene;
 *   - el título de cada página;
 *   - el gating de rutas del proxy: la ruta de un módulo apagado da 404.
 *
 * Archivo sin React a propósito: lo importa proxy.ts.
 *
 * Las rutas son RELATIVAS al espacio: '/campo' es /espacios/[codigo]/campo
 * (ver lib/rutas-espacio). Cada módulo cuelga de su ruta_base; los pocos
 * caminos que comparten las dos familias de pantallas (inicio, personal,
 * informes, mi-firma y 4 formularios de agente) tienen una página que elige la
 * pantalla según el MOTOR del preset del espacio (presets_ficha.motor_export).
 * Ningún mapa de aquí está indexado por cliente: el motor es técnico.
 */
import { FORMULARIOS_PLANTILLA_EXCEL, separarRutaEspacio } from './rutas-espacio';

/** Motor de exportación del preset de ficha (presets_ficha.motor_export, 0098). */
export type MotorExport = 'pdf_descriptor' | 'excel_plantilla';

/** Motor de las pantallas cuando el espacio aún no se conoce o no tiene preset. */
export const MOTOR_POR_DEFECTO: MotorExport = 'pdf_descriptor';

/** Contadores que el shell sabe pintar junto a un ítem. */
export type BadgeNav = 'solicitudes-ausencia' | 'alertas-calibracion';

export interface SubItemNav {
  label: string;
  href: string;
  badge?: BadgeNav;
}

export interface EntradaMenu {
  href: string;
  /** Subítems colapsables (los conserva el shell de la familia pdf_descriptor). */
  subItems?: SubItemNav[];
  badge?: BadgeNav;
}

interface DefinicionModulo {
  /** Prefijos de ruta del módulo en las dos familias. Gana el más largo. */
  rutas: string[];
  /**
   * Ítem de menú por motor. `null` = con ese motor no va en el menú (p. ej.
   * Informes, que es una pestaña). Sin clave = usa la del otro motor: un
   * módulo que solo tiene pantalla en una familia lleva a esa pantalla.
   */
  menu: Partial<Record<MotorExport, EntradaMenu | null>>;
  /**
   * Títulos más finos que la etiqueta del módulo. `:x` es un segmento
   * cualquiera; gana el primero que coincida. Con motor, solo vale en ese
   * (los formularios que comparten las dos familias se titulan distinto).
   */
  titulos?: Array<[string, string] | [string, string, MotorExport]>;
}

/** Formularios de agente de la familia excel_plantilla: /campo/<slug>, del módulo `campo`. */
const RUTAS_FORMULARIOS_PLANTILLA_EXCEL = FORMULARIOS_PLANTILLA_EXCEL.map((r) => `/campo/${r}`);

export const MODULOS_RUTAS: Record<string, DefinicionModulo> = {
  inicio: {
    rutas: ['/inicio'],
    menu: { pdf_descriptor: { href: '/inicio' }, excel_plantilla: { href: '/inicio' } },
    titulos: [['/inicio', 'Inicio']],
  },
  cronograma: {
    rutas: ['/cronograma'],
    menu: {
      pdf_descriptor: {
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
    rutas: ['/personal'],
    menu: {
      pdf_descriptor: {
        href: '/personal',
        subItems: [
          { label: 'Ver personal', href: '/personal' },
          { label: 'Disponibilidad por periodo', href: '/personal/disponibilidad' },
          { label: 'Habilitaciones', href: '/personal/habilitaciones' },
          { label: 'Ver EMOs', href: '/personal/emos' },
          { label: 'Alertas EMO', href: '/personal/alertas' },
        ],
      },
      excel_plantilla: { href: '/personal' },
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
    rutas: ['/equipo'],
    menu: { excel_plantilla: { href: '/equipo' } },
  },
  equipos: {
    rutas: ['/equipos'],
    menu: {
      pdf_descriptor: {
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
      pdf_descriptor: {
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
      pdf_descriptor: {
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
    menu: { pdf_descriptor: { href: '/metas-monitoreo' } },
    titulos: [['/metas-monitoreo', 'Metas y Monitoreo']],
  },
  horas_extra: {
    rutas: ['/horas-extra'],
    menu: { pdf_descriptor: { href: '/horas-extra' } },
  },
  ausencias: {
    rutas: ['/ausencias'],
    menu: { pdf_descriptor: { href: '/ausencias/solicitudes', badge: 'solicitudes-ausencia' } },
    titulos: [['/ausencias/solicitudes', 'Solicitudes']],
  },
  campo: {
    rutas: ['/campo'],
    // Con excel_plantilla la captura entra por "Cadenas"; los formularios cuelgan de ahí.
    menu: { pdf_descriptor: { href: '/campo' }, excel_plantilla: null },
    titulos: [
      ['/campo/seguimiento', 'Seguimiento de campo'],
      ['/campo/carga-data', 'Carga de datos de equipo'],
      ['/campo/sincronizacion', 'Sincronización'],
      ['/campo/borradores', 'Borradores'],
      ['/campo/observadas', 'Fichas observadas'],
      ['/campo/firmas/:x', 'Firmas de la ficha'],
      ...RUTAS_FORMULARIOS_PLANTILLA_EXCEL.map((r): [string, string, MotorExport] => [r, 'Cadenas', 'excel_plantilla']),
    ],
  },
  informes: {
    rutas: ['/informes'],
    // Pestaña de Campo / Cadenas, no ítem de menú (decisión de la Fase 2).
    menu: { pdf_descriptor: null, excel_plantilla: null },
    titulos: [['/informes', 'Informes técnicos']],
  },
  cadenas: {
    rutas: ['/cadenas'],
    menu: { excel_plantilla: { href: '/cadenas' } },
  },
  cadena_multiple: {
    rutas: ['/cadena-multiple'],
    menu: { excel_plantilla: { href: '/cadena-multiple' } },
  },
  cadenas_por_firmar: {
    rutas: ['/firmar-cadenas'],
    menu: { excel_plantilla: { href: '/firmar-cadenas' } },
  },
  mi_firma: {
    rutas: ['/mi-firma'],
    menu: { pdf_descriptor: { href: '/mi-firma' }, excel_plantilla: { href: '/mi-firma' } },
  },
  base_datos: {
    rutas: ['/base-datos'],
    menu: { excel_plantilla: { href: '/base-datos' } },
  },
  catalogos: {
    rutas: ['/catalogos'],
    menu: { excel_plantilla: { href: '/catalogos' } },
  },
  analisis_datos: {
    rutas: ['/analisis-datos'],
    menu: { excel_plantilla: { href: '/analisis-datos' } },
  },
  admin_monitoristas: {
    rutas: ['/monitoristas'],
    menu: { pdf_descriptor: { href: '/monitoristas' } },
  },
};

/**
 * Secciones del panel (/espacios/[codigo]/admin/<seccion>) que son de un
 * módulo apagable. Con el módulo apagado la sección no sale en el menú del
 * panel y su URL da 404, igual que la ruta de un módulo de la app.
 */
export const SECCIONES_PANEL_DE_MODULO: Readonly<Record<string, string>> = {
  subproyectos: 'subproyectos',
};

function esPrefijo(prefijo: string, pathname: string): boolean {
  return pathname === prefijo || pathname.startsWith(`${prefijo}/`);
}

/**
 * Ruta relativa al espacio de `pathname`: '/espacios/ABC/campo/x' → '/campo/x'.
 * Una ruta ya relativa se devuelve tal cual; el panel (admin/…) no es de
 * ningún módulo y da null.
 */
export function rutaRelativa(pathname: string): string | null {
  if (!pathname.startsWith('/espacios/')) return pathname;
  const r = separarRutaEspacio(pathname);
  if (!r || r.enPanel) return null;
  return r.resto === '/' ? '/inicio' : r.resto;
}

/**
 * Módulo dueño de `pathname` (el de prefijo más largo), o null si la ruta no
 * es de ningún módulo (login, selector, secciones fijas del panel…).
 */
export function moduloDeRuta(pathnameCompleto: string): string | null {
  const enEspacio = separarRutaEspacio(pathnameCompleto);
  if (enEspacio?.enPanel) {
    const seccion = enEspacio.resto.split('/')[2] ?? '';
    return SECCIONES_PANEL_DE_MODULO[seccion] ?? null;
  }
  const pathname = rutaRelativa(pathnameCompleto);
  if (!pathname) return null;
  let mejor: { clave: string; largo: number } | null = null;
  for (const [clave, def] of Object.entries(MODULOS_RUTAS)) {
    for (const ruta of def.rutas) {
      if (esPrefijo(ruta, pathname) && (!mejor || ruta.length > mejor.largo)) mejor = { clave, largo: ruta.length };
    }
  }
  return mejor?.clave ?? null;
}

/** Ítem de menú del módulo con ese motor; null si no va en el menú. */
export function entradaMenu(clave: string, motor: MotorExport): EntradaMenu | null {
  const menu = MODULOS_RUTAS[clave]?.menu;
  if (!menu) return null;
  if (motor in menu) return menu[motor] ?? null;
  const otro: MotorExport = motor === 'pdf_descriptor' ? 'excel_plantilla' : 'pdf_descriptor';
  return menu[otro] ?? null;
}

function coincidePatron(patron: string, pathname: string): boolean {
  const a = patron.split('/');
  const b = pathname.replace(/\/$/, '').split('/');
  return a.length === b.length && a.every((s, i) => s === ':x' || s === b[i]);
}

/** Título fino de la página, o null para que el shell use la etiqueta del módulo. */
export function tituloDeRuta(pathnameCompleto: string, motor?: MotorExport): string | null {
  const pathname = rutaRelativa(pathnameCompleto);
  const clave = pathname ? moduloDeRuta(pathname) : null;
  if (!pathname || !clave) return null;
  const titulo = MODULOS_RUTAS[clave].titulos?.find(
    ([patron, , soloEn]) => (!soloEn || soloEn === motor) && coincidePatron(patron, pathname),
  );
  return titulo?.[1] ?? null;
}

/** De los subítems, el que corresponde a `pathname` (el de href más largo que lo contenga). */
export function subItemActivo(subItems: SubItemNav[], pathnameCompleto: string): string | null {
  const pathname = rutaRelativa(pathnameCompleto) ?? '';
  let mejor: string | null = null;
  for (const s of subItems) {
    if (esPrefijo(s.href, pathname) && (!mejor || s.href.length > mejor.length)) mejor = s.href;
  }
  return mejor;
}
