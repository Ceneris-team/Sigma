/**
 * ¿Hay que rechazar el token porque sus permisos ya no son los vigentes?
 * (Fase 1, tarea 5. Ver 0091_usuarios_permisos_version.sql.)
 *
 * El JWT lleva la lista de permisos dentro y dura 8 horas. Si a alguien le
 * cambian el rol, su token sigue valiendo con los permisos viejos hasta que
 * caduque. `usuarios.permisos_version` sube en cada cambio y aquí se compara
 * con la que venía firmada en el token.
 *
 * Está fuera de la estrategia para poder probar la regla sin base de datos.
 */
export function permisosCaducados(
  versionDelToken: number | undefined,
  versionEnBase: number | null | undefined,
): boolean {
  // Token emitido antes de la Fase 1: no trae el campo. Se acepta a propósito,
  // para no echar a nadie a media jornada el día del despliegue. Caduca solo en
  // 8 horas y el siguiente login ya trae la versión.
  if (versionDelToken === undefined || versionDelToken === null) return false;

  // Sin valor en base no hay con qué comparar (columna recién añadida, o la
  // consulta no la trajo). No es motivo para cerrar la sesión de nadie.
  if (versionEnBase === null || versionEnBase === undefined) return false;

  return versionDelToken !== versionEnBase;
}
