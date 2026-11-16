/**
 * HT-21 (SIG-259): contexto de RLS por conexión.
 *
 * Cada vez que el backend toma una conexión del pool (pg o postgres-js) fija
 * en ella, antes de la consulta, el tenant de la petición en `app.tenant_id`
 * y el rol efectivo. Las políticas de 0127/0128 hacen el resto: con la
 * conexión de aplicación (sigma_app) una consulta solo ve su organización y,
 * sin contexto, no ve nada.
 *
 * Se fija en TODA toma de conexión, también para dejarla vacía: una conexión
 * reutilizada nunca conserva el tenant de la petición anterior.
 *
 * El tenant sale de `programaActual()`: el id del programa ES el tenant
 * (programas.tenant_id = programas.id, regla de HT-20).
 */
import { AsyncLocalStorage } from 'node:async_hooks';
import { programaActual } from '../common/programa-contexto';

/** Rol de 0128 con la política plataforma_total. */
export const ROL_PLATAFORMA = 'sigma_plataforma';

/**
 * Una sola sentencia para no sumar más de un viaje por toma. `role = none`
 * vuelve al usuario de la conexión (equivale a RESET ROLE).
 */
export const SQL_FIJAR_CONTEXTO =
  "SELECT set_config('app.tenant_id', $1, false), set_config('role', $2, false)";

export interface ContextoRls {
  /** '' = sin tenant: las tablas con RLS se ven vacías. */
  tenantId: string;
  rol: typeof ROL_PLATAFORMA | 'none';
}

type Alcance = { plataforma: string } | { tenantId: string };
const alcanceExplicito = new AsyncLocalStorage<Alcance>();

/** Contexto que se aplicará a la próxima conexión tomada desde aquí. */
export function contextoRlsActual(): ContextoRls {
  const alcance = alcanceExplicito.getStore();
  if (alcance && 'plataforma' in alcance)
    return { tenantId: '', rol: ROL_PLATAFORMA };
  if (alcance) return { tenantId: alcance.tenantId, rol: 'none' };
  return { tenantId: programaActual()?.id ?? '', rol: 'none' };
}

export function parametrosContexto(ctx: ContextoRls): [string, string] {
  return [ctx.tenantId, ctx.rol];
}

/**
 * Ejecuta `fn` con acceso a TODAS las organizaciones (rol sigma_plataforma).
 *
 * Solo para lo que por definición cruza clientes y no tiene un tenant propio:
 * resolver el espacio de la petición, login y sesión, invitaciones por token,
 * tareas programadas y la administración de espacios del owner. Todo lo demás
 * debe correr con el tenant de la petición. `motivo` documenta el uso y
 * permite buscarlos todos: `grep -rn "comoPlataforma(" src`.
 *
 * El alcance se decide al TOMAR la conexión: dentro de una transacción ya
 * abierta con un tenant, llamar a esto no cambia lo que ve esa transacción.
 *
 * Siempre devuelve una promesa y la espera DENTRO del alcance: las consultas
 * de drizzle son perezosas y se ejecutarían fuera si solo se devolvieran.
 */
export function comoPlataforma<T>(
  motivo: string,
  fn: () => T | PromiseLike<T>,
): Promise<T> {
  return alcanceExplicito.run({ plataforma: motivo }, async () => await fn());
}

/**
 * Ejecuta `fn` con un tenant concreto en la BD aunque no haya petición (cron,
 * cola) o se esté dentro de comoPlataforma(): para procesar el trabajo de cada
 * organización con su propio aislamiento. No cambia `programaActual()`.
 */
export function comoTenant<T>(
  tenantId: string,
  fn: () => T | PromiseLike<T>,
): Promise<T> {
  if (!tenantId) throw new Error('HT-21: comoTenant necesita un tenant');
  return alcanceExplicito.run({ tenantId }, async () => await fn());
}
