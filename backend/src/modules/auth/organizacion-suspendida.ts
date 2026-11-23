/**
 * HU-46 (SIG-595): una organización suspendida por el owner deja fuera a
 * todos sus usuarios, salvo al propio owner, que la administra.
 *
 * Se comprueba en cuatro sitios, todos con esta misma regla:
 *   - JwtStrategy, en cada petición: la suspensión corta las sesiones abiertas
 *     al momento, sin esperar a que caduque el token.
 *   - AuthService.iniciarSesion: no se entra.
 *   - AuthService.cambiarProgramaSesion: no se cambia a ese espacio.
 *   - AuthService.construirPayload (refresh): el refresh no reemite un token
 *     que la siguiente petición iba a rechazar.
 *
 * La suspensión vive en organizaciones.suspendida_en (0133), no en `estado`.
 */
import { eq } from 'drizzle-orm';
import { db } from '../../db/client';
import { organizaciones } from '../../db/schema';
import { ROL_OWNER } from '../../db/rbac-catalogo';

export function bloqueaPorSuspension(
  rolNombre: string | null | undefined,
  suspendidaEn: string | null | undefined,
): boolean {
  return !!suspendidaEn && rolNombre !== ROL_OWNER;
}

export function mensajeOrganizacionSuspendida(nombre?: string | null): string {
  const quien = nombre ? `La organización ${nombre}` : 'Tu organización';
  return `${quien} está suspendida. Comunícate con Ceneris para reactivarla.`;
}

/** Nombre y suspensión de la organización de un programa; null si no hay programa. */
export async function suspensionDelPrograma(
  programaId: string | null | undefined,
): Promise<{ nombre: string; suspendidaEn: string | null } | null> {
  if (!programaId) return null;
  const [fila] = await db
    .select({
      nombre: organizaciones.nombre,
      suspendidaEn: organizaciones.suspendidaEn,
    })
    .from(organizaciones)
    .where(eq(organizaciones.id, programaId))
    .limit(1);
  return fila ?? null;
}
