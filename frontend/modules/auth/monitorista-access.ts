// Mínimo privilegio para el rol "Monitorista de Campo" (monitorista).
// Único lugar que define a qué rutas del dashboard puede entrar este rol;
// Sidebar y AuthGuard consultan esta misma lista para mantenerlas en sync.

export const ROL_MONITORISTA = 'monitorista';
export const ROL_OWNER = 'owner';

type ReglaRuta = { tipo: 'prefijo' | 'exacta'; ruta: string };

const RUTAS_PERMITIDAS_MONITORISTA: ReglaRuta[] = [
  { tipo: 'prefijo', ruta: '/campo' },
  { tipo: 'prefijo', ruta: '/reportes-campo' },
  { tipo: 'prefijo', ruta: '/equipos' },
  // Emergencias: solo "Ausencias urgentes" (consulta). El registro de
  // interrupción queda fuera — ese flujo es exclusivo de Líder de Proyecto.
  { tipo: 'prefijo', ruta: '/emergencias/ausencias' },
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

function coincide(regla: ReglaRuta, pathname: string): boolean {
  return regla.tipo === 'exacta'
    ? pathname === regla.ruta
    : pathname === regla.ruta || pathname.startsWith(`${regla.ruta}/`);
}

export function esRutaPermitidaParaMonitorista(pathname: string): boolean {
  if (RUTAS_EXCLUIDAS_MONITORISTA.some((r) => coincide(r, pathname))) return false;
  return RUTAS_PERMITIDAS_MONITORISTA.some((r) => coincide(r, pathname));
}
