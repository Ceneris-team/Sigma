// Mínimo privilegio para el rol "Monitorista de Campo" (monitorista).
// Único lugar que define a qué rutas del dashboard puede entrar este rol;
// AuthGuard consulta esta lista. Las rutas son RELATIVAS al espacio
// ('/campo' = /espacios/[codigo]/campo, ver lib/rutas-espacio).
import { rutaRelativa } from '@/lib/modulos-rutas';

export { ROL_MONITORISTA, ROL_OWNER } from './roles.generated';

type ReglaRuta = { tipo: 'prefijo' | 'exacta'; ruta: string };

const RUTAS_PERMITIDAS_MONITORISTA: ReglaRuta[] = [
  { tipo: 'prefijo', ruta: '/campo' },
  // Su propia firma: la ve y, si no tiene una predefinida en el servidor, sube
  // la suya para que se estampe sola en las fichas que llene.
  { tipo: 'exacta', ruta: '/mi-firma' },
  { tipo: 'exacta', ruta: '/preferencias-notificaciones' },
  { tipo: 'exacta', ruta: '/analisis-datos' },
  { tipo: 'exacta', ruta: '/analisis-datos/jornadas' },
  { tipo: 'exacta', ruta: '/analisis-datos/importar' },
  { tipo: 'prefijo', ruta: '/equipos' },
  // Informes técnicos: consulta de agentes/fichas. Programar evaluaciones,
  // aprobar informes y eliminar fichas se ocultan a nivel de componente.
  { tipo: 'prefijo', ruta: '/informes' },
];

// Sub-rutas dentro de un prefijo permitido que igual deben bloquearse.
const RUTAS_EXCLUIDAS_MONITORISTA: ReglaRuta[] = [];

export const RUTA_INICIO_MONITORISTA = '/campo';
export const RUTA_INICIO_OWNER = '/seleccionar-espacio';

// Con el motor excel_plantilla el equipo de campo trabaja en todo el espacio
// (cadenas, oficina, revisión): cualquier rol entra a su inicio tras el login
// y navega la app de su espacio. Lo decide el preset del programa, no su código.
export const RUTA_INICIO_PLANTILLA_EXCEL = '/inicio';

export function tieneDashboardPropio(motor: string | null | undefined): boolean {
  return motor === 'excel_plantilla';
}

/** Con dashboard propio, un monitorista puede navegar la app de su espacio. */
export function esRutaDeProgramaPermitida(motor: string | null | undefined, pathname: string): boolean {
  return tieneDashboardPropio(motor) && !!rutaRelativa(pathname) && pathname.startsWith('/espacios/');
}

function coincide(regla: ReglaRuta, pathname: string): boolean {
  return regla.tipo === 'exacta'
    ? pathname === regla.ruta
    : pathname === regla.ruta || pathname.startsWith(`${regla.ruta}/`);
}

export function esRutaPermitidaParaMonitorista(pathnameCompleto: string): boolean {
  const pathname = rutaRelativa(pathnameCompleto);
  if (!pathname) return false;
  if (RUTAS_EXCLUIDAS_MONITORISTA.some((r) => coincide(r, pathname))) return false;
  return RUTAS_PERMITIDAS_MONITORISTA.some((r) => coincide(r, pathname));
}
