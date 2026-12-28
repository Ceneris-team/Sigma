/**
 * rbac-catalogo.ts — Roles base, permisos, su asignación y las listas de
 * roles que usan los controladores.
 *
 * Fuente única para:
 *   - `src/db/seed.ts`             → seed inicial, destructivo (base vacía).
 *   - `scripts/seed-roles-base.ts` → reposición idempotente sobre una base en uso.
 *   - `scripts/gen-roles.ts`       → genera frontend/modules/auth/roles.generated.ts
 *     con la sección "Listas de roles" de abajo. El guard de escalabilidad
 *     falla si ese archivo no coincide: no se edita a mano.
 *
 * No incluye `owner` (lo crea scripts/seed-owner-prueba-local.ts) ni
 * `aprobador_firmante` (lo crean 0060 y 0101) en ROLES_BASE: ninguno de los
 * dos se siembra con el RBAC base.
 */

// ── Listas de roles (se generan al frontend) ───────────────────────────────
// Solo valores serializables: el generador las copia tal cual.

export const ROL_OWNER = 'owner';
export const ROL_ADMINISTRADOR = 'administrador';
export const ROL_MONITORISTA = 'monitorista';
export const ROL_GABINETE = 'gabinete';
export const ROL_SUPERVISOR = 'supervisor';
export const ROL_LIDER_PROYECTO = 'lider_proyecto';
/** Firma final de cadenas aprobadas en los programas cuyo preset la tiene (0101). */
export const ROL_APROBADOR_FIRMANTE = 'aprobador_firmante';

/**
 * Nombre anterior de un rol → nombre actual. Es la columna `roles.alias` de
 * la BD (0101): el backend la lee de ahí para traducir JWT viejos; esta copia
 * es para las sesiones guardadas en el navegador.
 */
export const ALIAS_ROLES: Readonly<Record<string, string>> = {
  administrador_contrato: ROL_APROBADOR_FIRMANTE,
};

/** Administran monitoristas y líderes (usuarios/monitoristas). */
export const ROLES_ADMIN_MONITORISTAS = [ROL_OWNER, ROL_ADMINISTRADOR, ROL_LIDER_PROYECTO];

/** Componen la cuadrilla en "Equipo de trabajo" (usuarios/equipo-trabajo). */
export const ROLES_EQUIPO_TRABAJO = [ROL_OWNER, ROL_LIDER_PROYECTO, ROL_SUPERVISOR];

/** Gestionan las opciones de la organización (SIG-85). */
export const ROLES_GESTION_CATALOGOS = [ROL_OWNER, ROL_SUPERVISOR, ROL_ADMINISTRADOR];

/** Pueden registrar una firma propia (auth/me/firma). */
export const ROLES_CON_FIRMA_PROPIA = [ROL_APROBADOR_FIRMANTE, ROL_MONITORISTA];

/** Leen y editan la Base de datos de fichas aprobadas (monitoreo/base-datos). */
export const ROLES_BASE_DATOS = [ROL_GABINETE, ROL_APROBADOR_FIRMANTE];

/** Firman las cadenas aprobadas (monitoreo/fichas/*firma-final*). */
export const ROLES_FIRMA_FINAL = [ROL_APROBADOR_FIRMANTE];

/** Nombre vigente de un rol: traduce un nombre anterior por su alias. */
export function rolCanonico(nombre: string): string;
export function rolCanonico(nombre: string | null | undefined): string | null;
export function rolCanonico(nombre: string | null | undefined): string | null {
  if (!nombre) return null;
  return ALIAS_ROLES[nombre] ?? nombre;
}

// ── RBAC base (seed) ──────────────────────────────────────────────────────

export type RolBase = { nombre: string; etiqueta: string; descripcion: string };
export type PermisoBase = { modulo: string; accion: string; descripcion: string };
export type PermisoRef = { modulo: string; accion: string };

export const ROLES_BASE: RolBase[] = [
  { nombre: 'administrador',  etiqueta: 'Administrador',        descripcion: 'Acceso total al sistema.' },
  { nombre: 'lider_proyecto', etiqueta: 'Líder de Proyecto',    descripcion: 'Gestión de proyectos, cronograma y aprobación de informes.' },
  { nombre: 'monitorista',    etiqueta: 'Monitorista de Campo', descripcion: 'Completar fichas digitales y firmas en campo.' },
  { nombre: 'gabinete',       etiqueta: 'Analista de Gabinete', descripcion: 'Generación y validación de informes técnicos.' },
  { nombre: 'supervisor',     etiqueta: 'Supervisor',           descripcion: 'Supervisión operativa de la cuadrilla: composición del equipo (monitoristas, gabinetistas, híbridos) y revisión de fichas.' },
  { nombre: 'soporte_tecnico',etiqueta: 'Soporte Técnico',      descripcion: 'Gestión de calibraciones y equipos.' },
  { nombre: 'solo_lectura',   etiqueta: 'Solo Lectura',         descripcion: 'Visualización sin escritura.' },
];

export const PERMISOS_BASE: PermisoBase[] = [
  { modulo: 'campo', accion: 'gases_importar', descripcion: 'Identificar detectores e importar lotes de gases' },
  { modulo: 'campo', accion: 'gases_consultar', descripcion: 'Consultar el panel y las jornadas de análisis de gases' },
  { modulo: 'campo', accion: 'gases_configurar', descripcion: 'Configurar umbrales y justificaciones de gases' },
  // Usuarios
  { modulo: 'usuarios',    accion: 'ver',               descripcion: 'Ver listado y detalle de usuarios' },
  { modulo: 'usuarios',    accion: 'crear',             descripcion: 'Crear nuevos usuarios' },
  { modulo: 'usuarios',    accion: 'editar',            descripcion: 'Editar datos de usuarios' },
  { modulo: 'usuarios',    accion: 'desactivar',        descripcion: 'Activar o desactivar cuentas' },
  { modulo: 'roles',       accion: 'gestionar',         descripcion: 'Gestionar roles y permisos' },
  // Personal
  { modulo: 'personal',    accion: 'ver',               descripcion: 'Ver listado y perfil del personal' },
  { modulo: 'personal',    accion: 'crear',             descripcion: 'Registrar nuevo personal' },
  { modulo: 'personal',    accion: 'editar',            descripcion: 'Editar datos del personal' },
  { modulo: 'ausencias',   accion: 'ver',               descripcion: 'Ver ausencias del personal' },
  { modulo: 'ausencias',   accion: 'registrar',         descripcion: 'Registrar ausencias' },
  { modulo: 'ausencias',   accion: 'aprobar',           descripcion: 'Aprobar o rechazar ausencias' },
  // Equipos
  { modulo: 'equipos',     accion: 'ver',               descripcion: 'Ver estado y ubicación de equipos' },
  { modulo: 'equipos',     accion: 'crear',             descripcion: 'Registrar nuevos equipos' },
  { modulo: 'equipos',     accion: 'editar',            descripcion: 'Editar información de equipos' },
  { modulo: 'equipos',     accion: 'calibracion_cargar',descripcion: 'Cargar certificados de calibración' },
  // Proyectos
  { modulo: 'proyectos',   accion: 'ver',               descripcion: 'Ver cronograma y detalle de proyectos' },
  { modulo: 'proyectos',   accion: 'crear',             descripcion: 'Crear nuevos proyectos' },
  { modulo: 'proyectos',   accion: 'editar',            descripcion: 'Editar proyectos' },
  { modulo: 'proyectos',   accion: 'asignar_recursos',  descripcion: 'Asignar equipos y personal' },
  { modulo: 'proyectos',   accion: 'reprogramar',       descripcion: 'Reprogramar fechas de proyectos' },
  { modulo: 'cronograma',  accion: 'registrar_dias',    descripcion: 'Registrar días de cronograma' },
  // Campo
  { modulo: 'campo',       accion: 'fichas_completar',  descripcion: 'Completar fichas digitales' },
  { modulo: 'campo',       accion: 'fichas_ver',        descripcion: 'Ver fichas completadas' },
  { modulo: 'campo',       accion: 'fotos_adjuntar',    descripcion: 'Adjuntar fotografías a fichas' },
  { modulo: 'campo',       accion: 'firmas_capturar',   descripcion: 'Capturar firmas digitales' },
  { modulo: 'campo',       accion: 'data_cargar',       descripcion: 'Cargar archivos de data del equipo' },
  // Informes
  { modulo: 'informes',    accion: 'ver',               descripcion: 'Ver informes generados' },
  { modulo: 'informes',    accion: 'generar',           descripcion: 'Generar informes técnicos' },
  { modulo: 'informes',    accion: 'aprobar',           descripcion: 'Aprobar informes para entrega' },
  { modulo: 'informes',    accion: 'exportar',          descripcion: 'Descargar informes en PDF/Excel' },
];

const p = (modulo: string, accion: string): PermisoRef => ({ modulo, accion });

/** Roles cuya lista de permisos es explícita. `administrador` y `solo_lectura`
 *  se derivan del catálogo completo (ver `permisosDeRol`). */
const PERMISOS_EXPLICITOS: Record<string, PermisoRef[]> = {
  lider_proyecto: [
    p('campo','gases_configurar'),
    p('personal','ver'),
    p('ausencias','ver'), p('ausencias','registrar'), p('ausencias','aprobar'),
    p('equipos','ver'),
    p('proyectos','ver'), p('proyectos','crear'), p('proyectos','editar'),
    p('proyectos','asignar_recursos'), p('proyectos','reprogramar'),
    p('cronograma','registrar_dias'),
    p('campo','fichas_ver'),
    p('informes','ver'), p('informes','generar'), p('informes','aprobar'), p('informes','exportar'),
  ],
  monitorista: [
    p('campo','gases_consultar'),
    p('campo','gases_importar'),
    p('proyectos','ver'), p('equipos','ver'),
    p('campo','fichas_completar'), p('campo','fichas_ver'),
    p('campo','fotos_adjuntar'), p('campo','firmas_capturar'), p('campo','data_cargar'),
  ],
  gabinete: [
    p('personal','ver'), p('proyectos','ver'), p('equipos','ver'),
    p('campo','fichas_ver'),
    p('informes','ver'), p('informes','generar'), p('informes','exportar'),
  ],
  // Supervisor: lectura + revisión, sin la gestión de proyectos/cronograma que
  // sí tiene el líder. `campo.fichas_revisar` no está en PERMISOS_BASE (lo crea
  // la migración 0049), así que su asignación va en PERMISOS_DE_MIGRACIONES.
  supervisor: [
    p('personal','ver'), p('proyectos','ver'), p('equipos','ver'),
    p('campo','fichas_ver'),
    p('informes','ver'), p('informes','exportar'),
  ],
  soporte_tecnico: [
    p('equipos','ver'), p('equipos','crear'), p('equipos','editar'),
    p('equipos','calibracion_cargar'), p('proyectos','ver'),
  ],
};

/**
 * Permisos que no vienen del seed sino de migraciones, con los roles a los que
 * esas migraciones se los asignan. Si la base recibió las migraciones antes de
 * tener los roles base, los INSERT quedaron sin efecto (el `SELECT ... WHERE
 * r.nombre IN (...)` no encontró filas) y hay que rehacerlos: volver a correr
 * esas migraciones no es opción porque 0049 también reescribe el CHECK de
 * historial_ficha y revertiría lo que 0055 y 0060 le agregaron.
 */
export const PERMISOS_DE_MIGRACIONES: { modulo: string; accion: string; roles: string[] }[] = [
  // 0002_sprint2_hu04_hu15.sql
  { modulo: 'habilitaciones', accion: 'ver',            roles: ['lider_proyecto', 'soporte_tecnico', 'solo_lectura'] },
  { modulo: 'habilitaciones', accion: 'gestionar',      roles: ['soporte_tecnico'] },
  { modulo: 'jornadas',       accion: 'ver',            roles: ['lider_proyecto', 'soporte_tecnico', 'solo_lectura'] },
  { modulo: 'jornadas',       accion: 'registrar',      roles: ['lider_proyecto'] },
  { modulo: 'jornadas',       accion: 'ajustar',        roles: ['lider_proyecto'] },
  { modulo: 'ausencias',      accion: 'flujo_validar',  roles: ['lider_proyecto'] },
  // 0049b_revision_ficha_permisos.sql
  { modulo: 'campo',          accion: 'fichas_revisar', roles: ['gabinete', 'lider_proyecto', 'administrador'] },
  // 0066_rol_supervisor_y_usuarios_hibrido.sql
  { modulo: 'campo',          accion: 'fichas_revisar', roles: ['supervisor'] },
  // 0109_permiso_gases_configurar.sql (SIG-29)
  { modulo: 'campo',          accion: 'gases_configurar', roles: ['administrador', 'lider_proyecto'] },
];

/** Permisos que corresponden a un rol base. Devuelve [] para roles ajenos al
 *  catálogo (owner, aprobador_firmante), que no se gestionan aquí. */
export function permisosDeRol(rolNombre: string): PermisoRef[] {
  if (rolNombre === 'administrador') {
    return PERMISOS_BASE.map(({ modulo, accion }) => p(modulo, accion));
  }
  if (rolNombre === 'solo_lectura') {
    return PERMISOS_BASE.filter((x) => x.accion === 'ver').map(({ modulo, accion }) => p(modulo, accion));
  }
  return PERMISOS_EXPLICITOS[rolNombre] ?? [];
}
