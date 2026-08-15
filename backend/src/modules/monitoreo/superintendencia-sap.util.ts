import { eq } from 'drizzle-orm';
import { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import * as schema from '../../db/schema';
import { personal } from '../../db/schema/auth';
import { personalSap } from '../../db/schema/personal';

/**
 * Superintendencia definitiva de una ficha de Cerro Verde.
 *
 * Normalmente llega ya resuelta en `datosAgente` porque la ficha de campo la
 * autocompleta al elegir al colaborador (viaja en el roster, que el modo
 * offline cachea). Pero eso depende de que el navegador tenga una copia
 * reciente del roster: un monitorista que salió a mina con la caché anterior a
 * ese cambio rellena el puesto y deja la superintendencia vacía, y al
 * sincronizar el dato se perdería para siempre — el informe en PDF/Excel
 * saldría en blanco y el código de cadena diría "SIN-SUPERINTENDENCIA".
 *
 * Por eso el servidor la deduce aquí desde el colaborador
 * (`personal.cod_sap` → `personal_sap.superintendencia`, la misma fuente que
 * alimenta al roster). Solo actúa como red de seguridad: lo que venga escrito
 * en el DTO manda siempre, para no pisar una corrección hecha a mano.
 *
 * Devuelve `null` cuando no hay colaborador, no tiene código SAP, o su código
 * no está en el listado importado en /inicioCV/personal.
 */
export async function resolverSuperintendencia(
  db: PostgresJsDatabase<typeof schema>,
  personalId: string | null | undefined,
  superintendenciaDelDto: unknown,
): Promise<string | null> {
  const enviada =
    typeof superintendenciaDelDto === 'string' ? superintendenciaDelDto.trim() : '';
  if (enviada) return enviada;
  if (!personalId) return null;

  const [fila] = await db
    .select({ superintendencia: personalSap.superintendencia })
    .from(personal)
    .leftJoin(personalSap, eq(personalSap.codSap, personal.codSap))
    .where(eq(personal.id, personalId))
    .limit(1);

  return fila?.superintendencia?.trim() || null;
}
