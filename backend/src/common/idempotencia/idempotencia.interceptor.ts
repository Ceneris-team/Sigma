/**
 * HU-27: `Idempotency-Key` para las subidas del modo offline.
 *
 * En campo la señal se corta a mitad de una petición: el servidor puede haber
 * creado la ficha (o guardado la foto) y la respuesta no llegar nunca. El
 * dispositivo no sabe si se hizo, así que reintenta; sin esto el reintento
 * duplicaba la ficha.
 *
 * Con la cabecera `Idempotency-Key`:
 *  - la primera petición con esa clave se ejecuta y su respuesta se guarda;
 *  - las siguientes reciben la MISMA respuesta (y código HTTP) sin ejecutar nada;
 *  - si llega otra mientras la primera sigue en curso, 409 (el cliente reintenta);
 *  - si la primera falla, la clave se libera para que el reintento la ejecute.
 *
 * Sin cabecera el endpoint funciona igual que siempre: los formularios online
 * no cambian. Se aplica con `@Idempotente()` solo a los endpoints que usa la
 * cola offline (crear ficha, firmas, fotos).
 */
import {
  CallHandler,
  ConflictException,
  ExecutionContext,
  Inject,
  Injectable,
  Logger,
  NestInterceptor,
  UnprocessableEntityException,
  UseInterceptors,
} from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { from, Observable, of, throwError } from 'rxjs';
import { catchError, mergeMap } from 'rxjs/operators';
import { DB } from '../../db/tokens';

export const CABECERA_IDEMPOTENCIA = 'idempotency-key';

/** Una petición "en curso" más vieja que esto se da por muerta (el proceso se
 *  reinició a mitad, por ejemplo) y la clave puede volver a ejecutarse. */
const MINUTOS_EN_CURSO_ABANDONADA = 10;

const FORMATO_CLAVE = /^[A-Za-z0-9:_-]{8,120}$/;

/** Lo mínimo que el interceptor necesita de la base: un `execute` de drizzle. */
export interface DbEjecutable {
  execute(query: ReturnType<typeof sql>): Promise<unknown>;
}

type FilaIdempotencia = {
  usuario_id: string | null;
  ruta: string;
  estado: 'en_proceso' | 'completada';
  codigo_http: number | null;
  respuesta: unknown;
};

/** `null` = la petición no trae clave (flujo normal, sin idempotencia). */
export function leerClaveIdempotencia(valor: unknown): string | null {
  const v: unknown = Array.isArray(valor) ? (valor as unknown[])[0] : valor;
  if (v === undefined || v === null || v === '') return null;
  if (typeof v !== 'string' || !FORMATO_CLAVE.test(v)) {
    throw new UnprocessableEntityException(
      'Idempotency-Key inválida: entre 8 y 120 caracteres alfanuméricos, ":", "_" o "-".',
    );
  }
  return v;
}

function filas<T>(resultado: unknown): T[] {
  if (Array.isArray(resultado)) return resultado as T[];
  const rows = (resultado as { rows?: unknown } | null)?.rows;
  return Array.isArray(rows) ? (rows as T[]) : [];
}

@Injectable()
export class IdempotenciaInterceptor implements NestInterceptor {
  private readonly logger = new Logger(IdempotenciaInterceptor.name);

  constructor(@Inject(DB) private readonly db: DbEjecutable) {}

  async intercept(
    context: ExecutionContext,
    next: CallHandler,
  ): Promise<Observable<unknown>> {
    const http = context.switchToHttp();
    const req = http.getRequest<{
      headers: Record<string, unknown>;
      method: string;
      originalUrl?: string;
      url: string;
      user?: { sub?: string };
    }>();
    const res = http.getResponse<{
      status(code: number): unknown;
      statusCode: number;
    }>();

    const clave = leerClaveIdempotencia(req.headers[CABECERA_IDEMPOTENCIA]);
    if (clave === null) return next.handle();

    const usuarioId = req.user?.sub ?? null;
    // La ruta concreta (con el id de la ficha): la misma clave usada contra otra
    // ficha es un error del cliente, no una repetición.
    const ruta = `${req.method} ${(req.originalUrl ?? req.url).split('?')[0]}`;

    let reservada: boolean;
    try {
      reservada = await this.reservar(clave, usuarioId, ruta);
    } catch (e) {
      // Sin la tabla (migración 0119 aún no aplicada) o la base respondiendo
      // mal: el endpoint funciona como antes, sin protección de reintentos,
      // en vez de dejar caer toda la subida offline.
      this.logger.warn(
        `Idempotency-Key ignorada (${ruta}): ${e instanceof Error ? e.message : String(e)}`,
      );
      return next.handle();
    }
    if (!reservada) {
      const previa = await this.leer(clave);
      if (!previa) {
        // Se liberó entre el INSERT y el SELECT (la primera falló): que reintente.
        throw new ConflictException(
          'La misma operación se está procesando; reintente en unos segundos.',
        );
      }
      if (previa.ruta !== ruta || (previa.usuario_id ?? null) !== usuarioId) {
        throw new UnprocessableEntityException(
          'Esta Idempotency-Key ya se usó para otra operación.',
        );
      }
      if (previa.estado === 'en_proceso') {
        throw new ConflictException(
          'La misma operación se está procesando; reintente en unos segundos.',
        );
      }
      if (previa.codigo_http) res.status(previa.codigo_http);
      return of(previa.respuesta ?? undefined);
    }

    return next.handle().pipe(
      mergeMap((cuerpo: unknown) =>
        from(this.completar(clave, res.statusCode, cuerpo).then(() => cuerpo)),
      ),
      catchError((error: unknown) =>
        from(this.liberar(clave)).pipe(mergeMap(() => throwError(() => error))),
      ),
    );
  }

  /** Inserta la clave en curso. Devuelve `true` si esta petición la ejecuta. */
  private async reservar(
    clave: string,
    usuarioId: string | null,
    ruta: string,
  ): Promise<boolean> {
    const resultado = await this.db.execute(sql`
      INSERT INTO idempotencia_solicitudes (clave, usuario_id, ruta, estado)
      VALUES (${clave}, ${usuarioId}, ${ruta}, 'en_proceso')
      ON CONFLICT (clave) DO UPDATE SET creado_en = now()
        WHERE idempotencia_solicitudes.estado = 'en_proceso'
          AND idempotencia_solicitudes.creado_en < now() - make_interval(mins => ${MINUTOS_EN_CURSO_ABANDONADA})
          AND idempotencia_solicitudes.ruta = EXCLUDED.ruta
          AND idempotencia_solicitudes.usuario_id IS NOT DISTINCT FROM EXCLUDED.usuario_id
      RETURNING clave
    `);
    return filas(resultado).length > 0;
  }

  private async leer(clave: string): Promise<FilaIdempotencia | null> {
    const resultado = await this.db.execute(sql`
      SELECT usuario_id, ruta, estado, codigo_http, respuesta
      FROM idempotencia_solicitudes WHERE clave = ${clave}
    `);
    return filas<FilaIdempotencia>(resultado)[0] ?? null;
  }

  /** No lanza: la operación YA se hizo. Si fallara aquí, el cliente recibiría
   *  un error, reintentaría y duplicaría justo lo que esto evita. */
  private async completar(
    clave: string,
    codigoHttp: number,
    cuerpo: unknown,
  ): Promise<void> {
    try {
      const json = cuerpo === undefined ? null : JSON.stringify(cuerpo);
      await this.db.execute(sql`
        UPDATE idempotencia_solicitudes
        SET estado = 'completada', codigo_http = ${codigoHttp},
            respuesta = ${json}::jsonb, completado_en = now()
        WHERE clave = ${clave}
      `);
    } catch (e) {
      // La clave queda "en proceso": un reintento recibe 409 y, pasados
      // MINUTOS_EN_CURSO_ABANDONADA, se vuelve a ejecutar.
      this.logger.error(
        `No se pudo registrar la respuesta de ${clave}: ${e instanceof Error ? e.message : String(e)}`,
      );
    }
  }

  private async liberar(clave: string): Promise<void> {
    try {
      await this.db.execute(sql`
        DELETE FROM idempotencia_solicitudes WHERE clave = ${clave} AND estado = 'en_proceso'
      `);
    } catch {
      /* si no se pudo liberar, la clave caduca sola a los MINUTOS_EN_CURSO_ABANDONADA */
    }
  }
}

/** Activa `Idempotency-Key` en un endpoint. Va ANTES que cualquier interceptor
 *  que procese el cuerpo (p. ej. `FileInterceptor`), para que una repetición
 *  no vuelva a escribir el archivo en disco. */
export const Idempotente = () => UseInterceptors(IdempotenciaInterceptor);
