/**
 * Sesiones con token de acceso corto y refresh token rotativo (HU-19, SIG-227)
 * y cierre en todos los dispositivos (SIG-228).
 *
 * Cómo funciona:
 *   · El login crea una fila en `sesiones`. El JWT de acceso dura
 *     JWT_ACCESS_MINUTOS (15) y lleva el id de esa fila en `sid`.
 *   · El refresh token es un valor aleatorio opaco (32 bytes) que viaja en la
 *     cookie HttpOnly `sigma_refresh`. En la base solo se guarda su SHA-256.
 *   · POST /auth/refresh cambia el refresh token por uno nuevo en cada uso
 *     (rotación) y emite otro JWT de acceso. La sesión se desliza:
 *     vence tras SESION_INACTIVIDAD_DIAS (7) sin uso y, en cualquier caso, a
 *     los SESION_MAXIMA_DIAS (30) del login.
 *   · Reúso: si llega un refresh token ya rotado, alguien tiene una copia.
 *     Se cierra la sesión entera. Excepción: dentro de REFRESH_GRACIA_SEG (30)
 *     tras la rotación se acepta y solo se emite un acceso nuevo, porque dos
 *     pestañas del mismo navegador pueden refrescar a la vez con la misma
 *     cookie; la cookie nueva ya la tiene el navegador por la otra respuesta.
 *   · La estrategia JWT comprueba en cada petición que la sesión del `sid`
 *     siga activa, así que cerrar sesiones corta también los accesos vigentes,
 *     sin esperar a que caduquen.
 *
 * La rotación es UN UPDATE … WHERE token_hash = $hash: con dos peticiones a
 * la vez PostgreSQL bloquea la fila y la segunda vuelve a evaluar el WHERE
 * sobre la versión nueva, que ya no coincide. No hay lectura-escritura en
 * JavaScript que se pueda pisar.
 */
import { createHash, randomBytes } from 'crypto';
import { and, eq, gt, sql } from 'drizzle-orm';
import type { Db } from '../../db/client';
import { sesiones, usuarios } from '../../db/schema';

export const REFRESH_COOKIE = 'sigma_refresh';

export interface PoliticaSesion {
  /** Vida del JWT de acceso, en minutos. */
  accesoMinutos: number;
  /** Días sin refrescar tras los que la sesión vence. */
  inactividadDias: number;
  /** Vida máxima de la sesión desde el login, en días. */
  maximaDias: number;
  /** Segundos en que un refresh token recién rotado aún se acepta (pestañas simultáneas). */
  graciaSeg: number;
}

export const POLITICA_SESION_POR_DEFECTO: PoliticaSesion = {
  accesoMinutos: 15,
  inactividadDias: 7,
  maximaDias: 30,
  graciaSeg: 30,
};

function enteroPositivo(valor: string | undefined, porDefecto: number): number {
  const n = Number(valor);
  return Number.isInteger(n) && n > 0 ? n : porDefecto;
}

/** Se lee en cada uso (no al cargar el módulo): cambiarla solo pide reiniciar. */
export function politicaSesion(
  env: NodeJS.ProcessEnv = process.env,
): PoliticaSesion {
  const d = POLITICA_SESION_POR_DEFECTO;
  const inactividadDias = enteroPositivo(
    env.SESION_INACTIVIDAD_DIAS,
    d.inactividadDias,
  );
  return {
    accesoMinutos: enteroPositivo(env.JWT_ACCESS_MINUTOS, d.accesoMinutos),
    inactividadDias,
    // La vida máxima no puede ser menor que la inactividad: sería la que manda siempre.
    maximaDias: Math.max(
      enteroPositivo(env.SESION_MAXIMA_DIAS, d.maximaDias),
      inactividadDias,
    ),
    graciaSeg: enteroPositivo(env.REFRESH_GRACIA_SEG, d.graciaSeg),
  };
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/** 32 bytes aleatorios en base64url: el refresh token y el del enlace de recuperación. */
export function generarTokenOpaco(): string {
  return randomBytes(32).toString('base64url');
}

const MS_DIA = 24 * 60 * 60 * 1000;

/**
 * Nuevo vencimiento de una sesión que se acaba de usar: ahora + inactividad,
 * sin pasar del tope absoluto.
 */
export function vencimientoDeslizante(
  politica: PoliticaSesion,
  expiraAbsolutaEn: Date,
  ahora = new Date(),
): Date {
  const deslizante = new Date(
    ahora.getTime() + politica.inactividadDias * MS_DIA,
  );
  return deslizante < expiraAbsolutaEn ? deslizante : expiraAbsolutaEn;
}

/**
 * ¿Rechazar un JWT por haberse emitido antes de `usuarios.sesiones_revocadas_en`?
 *
 * Se compara en segundos enteros porque `iat` viene en segundos: un token
 * emitido en el mismo segundo que la revocación (el login justo después de
 * restablecer la contraseña) tiene que seguir valiendo.
 */
export function emitidoAntesDeRevocar(
  iat: number | undefined,
  revocadasEn: string | null | undefined,
): boolean {
  if (!revocadasEn || iat === undefined || iat === null) return false;
  const revocadasSeg = Math.floor(new Date(revocadasEn).getTime() / 1000);
  return iat < revocadasSeg;
}

export type MotivoCierre =
  | 'logout'
  | 'cerrar_todas'
  | 'reuso_refresh'
  | 'restablecer_contrasena'
  | 'contrasena_admin'
  | 'cuenta_inactiva';

export interface SesionCreada {
  sid: string;
  refreshToken: string;
  expiraEn: Date;
}

/** Abre una sesión nueva (login). */
export async function crearSesion(
  dbx: Db,
  datos: {
    usuarioId: string;
    programaId: string | null;
    ipOrigen?: string;
    userAgent?: string;
  },
  politica: PoliticaSesion = politicaSesion(),
  ahora = new Date(),
): Promise<SesionCreada> {
  const refreshToken = generarTokenOpaco();
  const expiraAbsoluta = new Date(
    ahora.getTime() + politica.maximaDias * MS_DIA,
  );
  const expiraEn = vencimientoDeslizante(politica, expiraAbsoluta, ahora);

  const [fila] = await dbx
    .insert(sesiones)
    .values({
      usuarioId: datos.usuarioId,
      tokenHash: hashToken(refreshToken),
      ipOrigen: datos.ipOrigen?.slice(0, 45) ?? null,
      userAgent: datos.userAgent?.slice(0, 500) ?? null,
      activa: true,
      expiraEn: expiraEn.toISOString(),
      expiraAbsolutaEn: expiraAbsoluta.toISOString(),
      ultimoUsoEn: ahora.toISOString(),
      programaId: datos.programaId,
    })
    .returning({ id: sesiones.id });

  // De paso, se olvidan las sesiones de este usuario terminadas hace más de
  // 30 días: la tabla crece con cada login y nadie más la limpia.
  await dbx
    .delete(sesiones)
    .where(
      and(
        eq(sesiones.usuarioId, datos.usuarioId),
        sql`(${sesiones.activa} = false OR ${sesiones.expiraEn} < now())`,
        sql`COALESCE(${sesiones.cerradaEn}, ${sesiones.expiraEn}) < now() - interval '30 days'`,
      ),
    );

  return { sid: fila.id, refreshToken, expiraEn };
}

export type ResultadoRotacion =
  /** Rotada: hay refresh token nuevo. */
  | {
      tipo: 'rotada';
      sid: string;
      usuarioId: string;
      programaId: string | null;
      refreshToken: string;
      expiraEn: Date;
    }
  /** Token recién rotado por otra pestaña: solo se emite un acceso nuevo. */
  | {
      tipo: 'gracia';
      sid: string;
      usuarioId: string;
      programaId: string | null;
    }
  /** Token ya rotado fuera de la gracia: la sesión queda cerrada. */
  | { tipo: 'reuso' }
  | { tipo: 'invalida' };

/** Cambia el refresh token por uno nuevo (POST /auth/refresh). */
export async function rotarRefresh(
  dbx: Db,
  refreshToken: string,
  politica: PoliticaSesion = politicaSesion(),
): Promise<ResultadoRotacion> {
  const hash = hashToken(refreshToken);
  const nuevo = generarTokenOpaco();
  const inactividad = sql`make_interval(days => ${politica.inactividadDias})`;

  const [rotada] = await dbx
    .update(sesiones)
    .set({
      tokenHashAnterior: sql`${sesiones.tokenHash}`,
      tokenHash: hashToken(nuevo),
      rotadaEn: sql`now()`,
      ultimoUsoEn: sql`now()`,
      expiraEn: sql`LEAST(now() + ${inactividad}, COALESCE(${sesiones.expiraAbsolutaEn}, now() + ${inactividad}))`,
    })
    .where(
      and(
        eq(sesiones.tokenHash, hash),
        eq(sesiones.activa, true),
        gt(sesiones.expiraEn, sql`now()`),
      ),
    )
    .returning({
      sid: sesiones.id,
      usuarioId: sesiones.usuarioId,
      programaId: sesiones.programaId,
      expiraEn: sesiones.expiraEn,
    });

  if (rotada) {
    return {
      tipo: 'rotada',
      sid: rotada.sid,
      usuarioId: rotada.usuarioId,
      programaId: rotada.programaId ?? null,
      refreshToken: nuevo,
      expiraEn: new Date(rotada.expiraEn),
    };
  }

  // ¿Es el token anterior de alguna sesión?
  const [previa] = await dbx
    .select({
      sid: sesiones.id,
      usuarioId: sesiones.usuarioId,
      programaId: sesiones.programaId,
      activa: sesiones.activa,
      dentroDeGracia: sql<boolean>`(${sesiones.rotadaEn} > now() - make_interval(secs => ${politica.graciaSeg}) AND ${sesiones.expiraEn} > now())`,
    })
    .from(sesiones)
    .where(eq(sesiones.tokenHashAnterior, hash))
    .limit(1);

  if (!previa || !previa.activa) return { tipo: 'invalida' };

  if (previa.dentroDeGracia) {
    return {
      tipo: 'gracia',
      sid: previa.sid,
      usuarioId: previa.usuarioId,
      programaId: previa.programaId ?? null,
    };
  }

  await cerrarSesion(dbx, previa.sid, 'reuso_refresh');
  return { tipo: 'reuso' };
}

/** Cierra una sesión concreta. */
export async function cerrarSesion(
  dbx: Db,
  sid: string,
  motivo: MotivoCierre,
): Promise<void> {
  await dbx
    .update(sesiones)
    .set({ activa: false, cerradaEn: sql`now()`, motivoCierre: motivo })
    .where(and(eq(sesiones.id, sid), eq(sesiones.activa, true)));
}

/** Cierra la sesión dueña de un refresh token (vigente o recién rotado). */
export async function cerrarSesionPorRefresh(
  dbx: Db,
  refreshToken: string,
  motivo: MotivoCierre,
): Promise<void> {
  const hash = hashToken(refreshToken);
  await dbx
    .update(sesiones)
    .set({ activa: false, cerradaEn: sql`now()`, motivoCierre: motivo })
    .where(
      and(
        eq(sesiones.activa, true),
        sql`(${sesiones.tokenHash} = ${hash} OR ${sesiones.tokenHashAnterior} = ${hash})`,
      ),
    );
}

/**
 * Cierra TODAS las sesiones del usuario en todos los dispositivos (SIG-228) y
 * marca `sesiones_revocadas_en`, que invalida también los JWT sin `sid`
 * emitidos antes del despliegue de HU-19. Devuelve cuántas sesiones cerró.
 *
 * La usan "cerrar todas", restablecer la contraseña por correo y el reseteo de
 * contraseña que hace un administrador.
 */
export async function revocarSesionesDeUsuario(
  dbx: Pick<Db, 'update'>,
  usuarioId: string,
  motivo: MotivoCierre,
): Promise<number> {
  const cerradas = await dbx
    .update(sesiones)
    .set({ activa: false, cerradaEn: sql`now()`, motivoCierre: motivo })
    .where(and(eq(sesiones.usuarioId, usuarioId), eq(sesiones.activa, true)))
    .returning({ id: sesiones.id });

  await dbx
    .update(usuarios)
    .set({ sesionesRevocadasEn: sql`now()` })
    .where(eq(usuarios.id, usuarioId));

  return cerradas.length;
}

/** Sesiones abiertas del usuario, la más reciente primero. */
export async function listarSesionesActivas(dbx: Db, usuarioId: string) {
  return dbx
    .select({
      id: sesiones.id,
      ipOrigen: sesiones.ipOrigen,
      userAgent: sesiones.userAgent,
      creadaEn: sesiones.creadaEn,
      ultimoUsoEn: sesiones.ultimoUsoEn,
      expiraEn: sesiones.expiraEn,
    })
    .from(sesiones)
    .where(
      and(
        eq(sesiones.usuarioId, usuarioId),
        eq(sesiones.activa, true),
        gt(sesiones.expiraEn, sql`now()`),
      ),
    )
    .orderBy(sql`COALESCE(${sesiones.ultimoUsoEn}, ${sesiones.creadaEn}) DESC`);
}

/** Guarda el espacio activo de la sesión (POST /auth/cambiar-programa). */
export async function fijarProgramaDeSesion(
  dbx: Db,
  sid: string,
  usuarioId: string,
  programaId: string,
): Promise<void> {
  await dbx
    .update(sesiones)
    .set({ programaId })
    .where(and(eq(sesiones.id, sid), eq(sesiones.usuarioId, usuarioId)));
}
