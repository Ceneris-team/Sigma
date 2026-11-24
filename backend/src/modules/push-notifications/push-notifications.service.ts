import { Injectable, Inject, Logger } from '@nestjs/common';
import { sign } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import { eq, and, ne, notExists } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import * as schema from '../../db/schema';
import { pushTokens, usuarios } from '../../db/schema/auth';
import { DB } from '../../db/tokens';

export interface PushPayload {
  title: string;
  body: string;
  data?: Record<string, string>;
}

class RechazoFcm extends Error {
  constructor(public readonly tokenInvalido: boolean, estado: number) {
    super(`FCM ${estado}`);
  }
}

/**
 * Servicio de notificaciones push (Requerimiento #16).
 * Usa OAuth de una cuenta de servicio para FCM HTTP v1. Sigue aceptando
 * FCM_API_KEY cuando contiene un token OAuth emitido externamente.
 */
@Injectable()
export class PushNotificationService {
  private readonly logger = new Logger(PushNotificationService.name);
  private readonly fcmApiKey: string | null;
  private readonly fcmProjectId: string | null;
  private readonly cuenta: string | undefined;
  private readonly clavePrivada: string | undefined;
  private tokenOAuth?: { valor: string; vence: number };
  private renovacion?: Promise<string>;

  constructor(
    @Inject(DB) private readonly db: PostgresJsDatabase<typeof schema>,
    private readonly config: ConfigService,
  ) {
    this.fcmApiKey = this.config.get<string>('FCM_API_KEY') ?? null;
    this.fcmProjectId = this.config.get<string>('FCM_PROJECT_ID') ?? null;
    this.cuenta = this.config.get<string>('FCM_CLIENT_EMAIL');
    this.clavePrivada = this.config.get<string>('FCM_PRIVATE_KEY')?.replace(/\\n/g, '\n');
  }

  private get fcmConfigurado() {
    return !!(this.fcmProjectId && ((this.cuenta && this.clavePrivada) || this.fcmApiKey));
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

  /** Avisos rastreados. Los tokens con más de un dueño activo no se usan. */
  async enviarConResultado(usuarioId: string, payload: PushPayload) {
    const resultado = {
      activo: this.fcmConfigurado, enviados: 0, errores: 0, rebotes: 0,
    };
    if (!resultado.activo) return resultado;
    const otro = alias(pushTokens, 'otro_token');
    const tokens = await this.db.select().from(pushTokens).where(and(
      eq(pushTokens.usuarioId, usuarioId),
      eq(pushTokens.activo, true),
      ne(pushTokens.plataforma, 'apns'),
      notExists(this.db.select({ id: otro.id }).from(otro).where(and(
        eq(otro.token, pushTokens.token), eq(otro.activo, true), ne(otro.usuarioId, usuarioId),
      ))),
    ));
    for (const token of tokens) {
      try {
        await this._enviarFcmReal(token.token, token.plataforma, payload);
        resultado.enviados++;
      } catch (err) {
        if (err instanceof RechazoFcm && err.tokenInvalido) {
          resultado.rebotes++;
          await this.eliminarToken(usuarioId, token.token);
        } else {
          resultado.errores++;
        }
        continue;
      }
      await this.db.update(pushTokens).set({ ultimoEnvioEn: new Date().toISOString() })
        .where(eq(pushTokens.id, token.id));
    }
    return resultado;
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
        if (this.fcmConfigurado) {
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

  private async accesoFcm(): Promise<string> {
    if (!this.cuenta || !this.clavePrivada) {
      if (!this.fcmApiKey) throw new Error('No se configuró OAuth para FCM.');
      return this.fcmApiKey;
    }
    if (this.tokenOAuth && this.tokenOAuth.vence > Date.now() + 60_000) return this.tokenOAuth.valor;
    this.renovacion ??= this.renovarAcceso(this.cuenta, this.clavePrivada)
      .finally(() => { this.renovacion = undefined; });
    return this.renovacion;
  }

  private async renovarAcceso(cuenta: string, clave: string): Promise<string> {
    const url = 'https://oauth2.googleapis.com/token';
    const ahora = Math.floor(Date.now() / 1000);
    const codificar = (valor: object) => Buffer.from(JSON.stringify(valor)).toString('base64url');
    const cabecera = codificar({ alg: 'RS256', typ: 'JWT' });
    const cuerpo = codificar({
      iss: cuenta, aud: url, scope: 'https://www.googleapis.com/auth/firebase.messaging',
      iat: ahora, exp: ahora + 3600,
    });
    const jwt = `${cabecera}.${cuerpo}`;
    const firma = sign('RSA-SHA256', Buffer.from(jwt), clave).toString('base64url');
    const respuesta = await fetch(url, {
      method: 'POST',
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion: `${jwt}.${firma}`,
      }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!respuesta.ok) throw new Error(`OAuth para FCM: ${respuesta.status}`);
    const { access_token, expires_in } = await respuesta.json() as { access_token?: string; expires_in?: number };
    if (!access_token || typeof expires_in !== 'number' || expires_in <= 0) {
      throw new Error('Respuesta de OAuth para FCM inválida.');
    }
    this.tokenOAuth = { valor: access_token, vence: ahora * 1000 + expires_in * 1000 };
    return access_token;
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
        Authorization: `Bearer ${await this.accesoFcm()}`,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) {
      const respuesta = await res.json().catch(() => null) as
        { error?: { details?: { errorCode?: string }[] } } | null;
      throw new RechazoFcm(
        respuesta?.error?.details?.some((detalle) => detalle.errorCode === 'UNREGISTERED') ?? false,
        res.status,
      );
    }
  }
}
