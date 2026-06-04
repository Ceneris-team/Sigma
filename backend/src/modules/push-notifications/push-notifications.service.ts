import { Injectable, Inject, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { eq, and, sql, isNull } from 'drizzle-orm';
import { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import * as schema from '../../db/schema';
import { pushTokens, usuarios } from '../../db/schema/auth';
import { DB } from '../../db/tokens';

export interface PushPayload {
  title: string;
  body: string;
  data?: Record<string, string>;
}

/**
 * Servicio de notificaciones push (Requerimiento #16).
 * - En modo "desarrollo" sin FCM_API_KEY: loguea a consola.
 * - En modo "producción" con FCM_API_KEY: usa la API HTTP v1 de FCM.
 *
 * Para activar FCM real, configurar variables de entorno:
 *   FCM_API_KEY       = clave del service account
 *   FCM_PROJECT_ID    = ID del proyecto Firebase
 */
@Injectable()
export class PushNotificationService {
  private readonly logger = new Logger(PushNotificationService.name);
  private readonly fcmApiKey: string | null;
  private readonly fcmProjectId: string | null;

  constructor(
    @Inject(DB) private readonly db: PostgresJsDatabase<typeof schema>,
    private readonly config: ConfigService,
  ) {
    this.fcmApiKey = this.config.get<string>('FCM_API_KEY') ?? null;
    this.fcmProjectId = this.config.get<string>('FCM_PROJECT_ID') ?? null;
  }

  /** Registra o actualiza un token push para un usuario. */
  async registrarToken(usuarioId: string, token: string, plataforma: 'fcm' | 'apns' | 'web' = 'fcm', dispositivo?: string) {
    const existente = await this.db
      .select({ id: pushTokens.id })
      .from(pushTokens)
      .where(and(eq(pushTokens.usuarioId, usuarioId), eq(pushTokens.token, token)))
      .limit(1);

    if (existente.length > 0) {
      await this.db
        .update(pushTokens)
        .set({ activo: true, plataforma, dispositivo: dispositivo ?? null, updatedAt: new Date().toISOString() })
        .where(eq(pushTokens.id, existente[0].id));
      return { id: existente[0].id, actualizado: true };
    }

    const [nuevo] = await this.db
      .insert(pushTokens)
      .values({ usuarioId, token, plataforma, dispositivo: dispositivo ?? null, activo: true })
      .returning();
    return { id: nuevo.id, actualizado: false };
  }

  /** Elimina un token (logout o desinstalación). */
  async eliminarToken(usuarioId: string, token: string) {
    await this.db
      .update(pushTokens)
      .set({ activo: false, updatedAt: new Date().toISOString() })
      .where(and(eq(pushTokens.usuarioId, usuarioId), eq(pushTokens.token, token)));
  }

  /** Envía push a todos los tokens activos de un usuario. */
  async enviarAUsuario(usuarioId: string, payload: PushPayload): Promise<{ enviados: number; errores: number }> {
    const tokens = await this.db
      .select({ id: pushTokens.id, token: pushTokens.token, plataforma: pushTokens.plataforma })
      .from(pushTokens)
      .where(and(eq(pushTokens.usuarioId, usuarioId), eq(pushTokens.activo, true)));

    if (tokens.length === 0) {
      this.logger.warn(`[PUSH] No hay tokens activos para usuario ${usuarioId}`);
      return { enviados: 0, errores: 0 };
    }

    let enviados = 0;
    let errores = 0;

    for (const t of tokens) {
      try {
        if (this.fcmApiKey && this.fcmProjectId) {
          await this._enviarFcmReal(t.token, t.plataforma, payload);
        } else {
          // Modo desarrollo: solo loguea
          this.logger.log(
            `[PUSH-DEV] → usuario=${usuarioId} plataforma=${t.plataforma} título="${payload.title}"`,
          );
        }
        await this.db
          .update(pushTokens)
          .set({ ultimoEnvioEn: new Date().toISOString() })
          .where(eq(pushTokens.id, t.id));
        enviados++;
      } catch (err) {
        errores++;
        this.logger.error(`[PUSH] Error enviando a token ${t.id}: ${err}`);
      }
    }
    return { enviados, errores };
  }

  /** Envía push a todos los usuarios con un rol específico (Líder, Soporte, RRHH, etc.). */
  async enviarARol(rolNombre: string, payload: PushPayload): Promise<{ usuarios: number; enviados: number; errores: number }> {
    const usuariosRol = await this.db
      .select({ id: usuarios.id })
      .from(usuarios)
      .innerJoin(
        schema.roles,
        eq(schema.roles.id, usuarios.rolId),
      )
      .where(and(eq(usuarios.activo, true), eq(schema.roles.nombre, rolNombre)));

    let totalEnviados = 0;
    let totalErrores = 0;
    for (const u of usuariosRol) {
      const r = await this.enviarAUsuario(u.id, payload);
      totalEnviados += r.enviados;
      totalErrores += r.errores;
    }
    return { usuarios: usuariosRol.length, enviados: totalEnviados, errores: totalErrores };
  }

  private async _enviarFcmReal(token: string, plataforma: string, payload: PushPayload): Promise<void> {
    if (plataforma === 'apns') {
      this.logger.warn('[PUSH] APNS no implementado en este servicio, usando FCM');
    }
    const url = `https://fcm.googleapis.com/v1/projects/${this.fcmProjectId}/messages:send`;
    const body = {
      message: {
        token,
        notification: { title: payload.title, body: payload.body },
        data: payload.data ?? {},
      },
    };
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.fcmApiKey}`,
      },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const text = await res.text();
      throw new Error(`FCM ${res.status}: ${text}`);
    }
  }
}
