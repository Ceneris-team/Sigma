// Mínimo privilegio para el rol "Monitorista de Campo" (monitorista).
// Único lugar que define a qué rutas del dashboard puede entrar este rol;
// AuthGuard consulta esta lista. Las rutas son RELATIVAS al espacio
// ('/campo' = /espacios/[codigo]/campo, ver lib/rutas-espacio).
import { rutaRelativa } from '@/lib/modulos-rutas';

export const ROL_MONITORISTA = 'monitorista';
export const ROL_OWNER = 'owner';

type ReglaRuta = { tipo: 'prefijo' | 'exacta'; ruta: string };

const RUTAS_PERMITIDAS_MONITORISTA: ReglaRuta[] = [
  { tipo: 'prefijo', ruta: '/campo' },
  // Su propia firma: la ve y, si no tiene una predefinida en el servidor, sube
  // la suya para que se estampe sola en las fichas que llene.
  { tipo: 'exacta', ruta: '/mi-firma' },
  { tipo: 'prefijo', ruta: '/equipos' },
  // Informes técnicos: consulta de agentes/fichas. Programar evaluaciones,
  // aprobar informes y eliminar fichas se ocultan a nivel de componente.
  { tipo: 'prefijo', ruta: '/informes' },
];

// Sub-rutas dentro de un prefijo permitido que igual deben bloquearse.
const RUTAS_EXCLUIDAS_MONITORISTA: ReglaRuta[] = [
  { tipo: 'prefijo', ruta: '/emergencias/ausencias/registro' },
];

export const RUTA_INICIO_MONITORISTA = '/campo';
export const RUTA_INICIO_OWNER = '/seleccionar-espacio';

// Programas con dashboard propio: los usuarios de ese programa entran ahí
// tras el login, sea cual sea su rol. San Martín usa el dashboard general.
export const PROGRAMA_CODIGO_CERRO_VERDE = 'CV';
export const RUTA_INICIO_POR_PROGRAMA: Record<string, string> = {
  [PROGRAMA_CODIGO_CERRO_VERDE]: '/inicio',
};

/** Un usuario del programa CV puede navegar la app de su espacio aunque su rol sea monitorista. */
export function esRutaDeProgramaPermitida(programaCodigo: string | undefined, pathname: string): boolean {
  const conDashboardPropio = !!programaCodigo && !!RUTA_INICIO_POR_PROGRAMA[programaCodigo];
  return conDashboardPropio && !!rutaRelativa(pathname) && pathname.startsWith('/espacios/');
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
