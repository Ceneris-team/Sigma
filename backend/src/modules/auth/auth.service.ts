import { resolverPerfilTenant } from '../roles-tenant/rol-tenant-sesion';
import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
  ForbiddenException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { eq, and, sql } from 'drizzle-orm';
import { compare, hash } from 'bcrypt';
import { db } from '../../db/client';
import {
  usuarios,
  usuarioProgramaRol,
  roles,
  rolesPermisos,
  permisos,
  programas,
  presetsFicha,
} from '../../db/schema';
import { LoginDto } from './dto/login.dto';
import {
  bloqueaPorSuspension,
  mensajeOrganizacionSuspendida,
  suspensionDelPrograma,
} from './organizacion-suspendida';
import type { JwtPayload } from './jwt-payload.interface';
import {
  eliminarFirmaUsuarioArchivo,
  guardarFirmaUsuario,
} from './usuario-firma.util';
import { archivoProtegidoSql } from '../retencion/archivo-protegido';
import { ROLES_CON_FIRMA_PROPIA } from '../../db/rbac-catalogo';
import {
  estaBloqueado,
  mensajeCuentaBloqueada,
  registrarFalloLogin,
  registrarLoginExitoso,
} from './bloqueo-login';
import {
  cerrarSesion,
  cerrarSesionPorRefresh,
  crearSesion,
  fijarProgramaDeSesion,
  listarSesionesActivas,
  politicaSesion,
  revocarSesionesDeUsuario,
  rotarRefresh,
} from './sesiones';
import {
  MENSAJE_ENLACE_INVALIDO,
  MENSAJE_RECUPERACION_ENVIADA,
  consumirTokenRecuperacion,
  cuentaDelToken,
  emitirTokenRecuperacion,
  politicaRecuperacion,
  validarContrasena,
} from './recuperacion-contrasena';
import { AuthCorreoService } from './auth-correo.service';
import { comoPlataforma } from '../../db/contexto-rls';

/** Mismo costo que el alta y el reseteo de usuarios (usuarios.service.ts). */
const BCRYPT_ROUNDS = 12;

/**
 * SS-273 (OBS-151): hash de relleno, del mismo costo que los reales. Cuando el
 * correo no existe se compara contra este para que la respuesta tarde lo mismo
 * que con un correo real y el tiempo no delate qué correos están registrados.
 */
export const HASH_FALSO =
  '$2b$12$jGFEHYMsHLONvt085m3xteur9NS/G/j9Qji8ihmlQV/QN.SObd82q';

/** Lo que el controlador necesita para poner las cookies de sesión. */
export interface TokensSesion {
  accessToken: string;
  /** Segundos de vida del JWT de acceso. */
  expiresIn: number;
  /** Solo cuando se emitió uno nuevo; en la gracia de la rotación no viaja. */
  refreshToken?: string;
  refreshExpiraEn?: Date;
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly jwtService: JwtService,
    private readonly correo: AuthCorreoService,
  ) {}

  /** Firma el JWT de acceso con la vida corta de la política (HU-19). */
  private firmarAcceso(payload: JwtPayload): {
    accessToken: string;
    expiresIn: number;
  } {
    const expiresIn = politicaSesion().accesoMinutos * 60;
    return {
      accessToken: this.jwtService.sign(payload, { expiresIn }),
      expiresIn,
    };
  }

  /**
   * Permisos efectivos de un rol como pares `{modulo, accion}`.
   *
   * `owner` es el dueño de la plataforma: superusuario que debe ver todos los
   * módulos de todos los programas. Está fuera del
   * catálogo RBAC —no tiene filas en `roles_permisos`—, así que se le concede
   * el catálogo COMPLETO de `permisos` (incluye los añadidos por migración,
   * como `campo:fichas_revisar`). El resto de roles se resuelve por su tabla.
   */
  private async cargarPermisosDeRol(
    rolId: string,
    rolNombre: string,
    usuarioId?: string,
    programaId?: string | null,
  ) {
    if (rolNombre === 'owner') {
      return db
        .select({ modulo: permisos.modulo, accion: permisos.accion })
        .from(permisos);
    }
    const base = await db
      .select({ modulo: permisos.modulo, accion: permisos.accion })
      .from(rolesPermisos)
      .innerJoin(permisos, eq(rolesPermisos.permisoId, permisos.id))
      .where(eq(rolesPermisos.rolId, rolId));
    if (!usuarioId || !programaId) return base;
    const perfil = await resolverPerfilTenant(db, {
      sub: usuarioId,
      email: '',
      rolId,
      rolNombre,
      programaId,
      programaCodigo: null,
      permisos: base.map((p) => p.modulo + ':' + p.accion),
    });
    return perfil.permisos.map((clave) => {
      const [modulo, accion] = clave.split(':');
      return { modulo, accion };
    });
  }

  /**
   * Rol efectivo de un usuario DENTRO de un programa (Fase 1, tareas 4 y 5).
   *
   * Manda la membresía de `usuario_programa_rol`: así la misma persona puede
   * ser gabinetista en un programa y líder de proyecto en otro. Si no hay
   * membresía se cae a `usuarios.rol_id`, el rol global, por dos motivos:
   *
   *   · el owner no tiene membresía ninguna — no pertenece a un programa,
   *     entra en todos;
   *   · un usuario al que todavía no se le haya creado la fila no debe
   *     quedarse fuera. Mientras las dos fuentes se mantengan sincronizadas,
   *     el resultado es el mismo por los dos caminos.
   */
  private async resolverRolEnPrograma(
    usuarioId: string,
    programaId: string | null,
  ): Promise<{ rolId: string; rolNombre: string; rolEtiqueta: string } | null> {
    if (programaId) {
      const [membresia] = await db
        .select({
          rolId: roles.id,
          rolNombre: roles.nombre,
          rolEtiqueta: roles.etiqueta,
        })
        .from(usuarioProgramaRol)
        .innerJoin(roles, eq(usuarioProgramaRol.rolId, roles.id))
        .where(
          and(
            eq(usuarioProgramaRol.usuarioId, usuarioId),
            eq(usuarioProgramaRol.programaId, programaId),
            eq(usuarioProgramaRol.activo, true),
          ),
        )
        .limit(1);
      if (membresia) return membresia;
    }

    const [global] = await db
      .select({
        rolId: roles.id,
        rolNombre: roles.nombre,
        rolEtiqueta: roles.etiqueta,
      })
      .from(usuarios)
      .innerJoin(roles, eq(usuarios.rolId, roles.id))
      .where(eq(usuarios.id, usuarioId))
      .limit(1);
    return global ?? null;
  }

  // ── Login ──────────────────────────────────────────────────────────────────
  // HT-21: login, cambio de espacio y refresh deciden A QUÉ programa pertenece
  // la sesión, así que todavía no hay tenant: leen programas y membresías de
  // todas las organizaciones con el rol de plataforma. Siempre por usuario.
  login(dto: LoginDto, ipOrigen?: string, userAgent?: string) {
    return comoPlataforma('login: programa y rol del usuario', () =>
      this.iniciarSesion(dto, ipOrigen, userAgent),
    );
  }

  private async iniciarSesion(
    dto: LoginDto,
    ipOrigen?: string,
    userAgent?: string,
  ) {
    // 1. Buscar usuario con su rol
    const resultado = await db
      .select({
        id: usuarios.id,
        email: usuarios.email,
        nombres: usuarios.nombres,
        apellidos: usuarios.apellidos,
        passwordHash: usuarios.passwordHash,
        activo: usuarios.activo,
        bloqueadoHasta: usuarios.bloqueadoHasta,
        intentosFallidos: usuarios.intentosFallidos,
        rolId: roles.id,
        rolNombre: roles.nombre,
        rolEtiqueta: roles.etiqueta,
        programaId: usuarios.programaId,
        programaCodigo: programas.codigo,
        programaNombre: programas.nombre,
        programaEsDemo: programas.esDemo,
        programaPlantilla: programas.plantillaCodigo,
        programaMotor: presetsFicha.motorExport,
        hibrido: usuarios.hibrido,
        permisosVersion: usuarios.permisosVersion,
      })
      .from(usuarios)
      .innerJoin(roles, eq(usuarios.rolId, roles.id))
      .leftJoin(programas, eq(usuarios.programaId, programas.id))
      .leftJoin(presetsFicha, eq(presetsFicha.id, programas.presetFichaId))
      .where(sql`lower(${usuarios.email}) = ${dto.email.trim().toLowerCase()}`)
      .limit(1);

    const usuario = resultado[0];

    // 2. Validar existencia
    if (!usuario) {
      await compare(dto.password, HASH_FALSO);
      throw new UnauthorizedException('Credenciales incorrectas');
    }

    // 3. Validar cuenta activa
    if (!usuario.activo) {
      throw new ForbiddenException(
        'Cuenta desactivada. Contacta al administrador.',
      );
    }

    // 4. Bloqueo por intentos fallidos (HU-15, ver bloqueo-login.ts): mientras
    // dure no se mira la contraseña.
    if (usuario.bloqueadoHasta && estaBloqueado(usuario.bloqueadoHasta)) {
      throw new ForbiddenException(
        mensajeCuentaBloqueada(usuario.bloqueadoHasta),
      );
    }

    // 5. Validar contraseña. El fallo se cuenta de forma atómica en la base y,
    // si con él se llega al máximo, la cuenta queda bloqueada desde ya.
    const passwordOk = await compare(dto.password, usuario.passwordHash);
    if (!passwordOk) {
      const estado = await registrarFalloLogin(db, usuario.id);
      if (estado.bloqueadoHasta && estaBloqueado(estado.bloqueadoHasta)) {
        throw new ForbiddenException(
          mensajeCuentaBloqueada(estado.bloqueadoHasta),
        );
      }
      throw new UnauthorizedException('Credenciales incorrectas');
    }

    // 5b. Organización suspendida por el owner (HU-46). Va después de validar
    // la contraseña: a quien no la sabe no se le dice si la organización existe.
    // No cuenta como acceso: ni reinicia el contador ni toca el último acceso.
    const suspension = await suspensionDelPrograma(usuario.programaId);
    if (bloqueaPorSuspension(usuario.rolNombre, suspension?.suspendidaEn)) {
      throw new ForbiddenException(
        mensajeOrganizacionSuspendida(suspension?.nombre),
      );
    }

    // 6. Login exitoso — contador a 0, sin bloqueo y último acceso. Si otra
    // petición bloqueó la cuenta mientras se comparaba la contraseña, no entra.
    const bloqueoConcurrente = await registrarLoginExitoso(db, usuario.id);
    if (bloqueoConcurrente) {
      throw new ForbiddenException(mensajeCuentaBloqueada(bloqueoConcurrente));
    }

    // 7. Rol del programa activo (Fase 1): si el usuario tiene membresía en su
    // programa manda esa, no el `rol_id` global. Para el owner, que no tiene
    // programa, el resultado es su rol global.
    const rolEfectivo = (await this.resolverRolEnPrograma(
      usuario.id,
      usuario.programaId ?? null,
    )) ?? {
      rolId: usuario.rolId,
      rolNombre: usuario.rolNombre,
      rolEtiqueta: usuario.rolEtiqueta,
    };

    const permisosDelRol = await this.cargarPermisosDeRol(
      rolEfectivo.rolId,
      rolEfectivo.rolNombre,
      usuario.id,
      usuario.programaId ?? null,
    );

    const listaPermisos = permisosDelRol.map((p) => `${p.modulo}:${p.accion}`);

    // 8. Sesión (HU-19): una fila por login, con el refresh token rotativo.
    const sesion = await crearSesion(db, {
      usuarioId: usuario.id,
      programaId: usuario.programaId ?? null,
      ipOrigen,
      userAgent,
    });

    // 9. JWT de acceso, corto y atado a la sesión por `sid`
    const payload: JwtPayload = {
      sid: sesion.sid,
      sub: usuario.id,
      email: usuario.email,
      rolNombre: rolEfectivo.rolNombre,
      rolId: rolEfectivo.rolId,
      permisos: listaPermisos, // ← esto es lo que faltaba
      programaId: usuario.programaId ?? null,
      programaCodigo: usuario.programaCodigo ?? null,
      permisosVersion: usuario.permisosVersion,
    };
    const { accessToken, expiresIn } = this.firmarAcceso(payload);

    return {
      accessToken,
      refreshToken: sesion.refreshToken,
      refreshExpiraEn: sesion.expiraEn,
      tokenType: 'Bearer',
      expiresIn,
      usuario: {
        id: usuario.id,
        nombres: usuario.nombres,
        apellidos: usuario.apellidos,
        email: usuario.email,
        rol: {
          nombre: rolEfectivo.rolNombre,
          etiqueta: rolEfectivo.rolEtiqueta,
        },
        programa: usuario.programaCodigo
          ? {
              codigo: usuario.programaCodigo,
              nombre: usuario.programaNombre ?? '',
              esDemo: usuario.programaEsDemo ?? false,
              plantillaCodigo: usuario.programaPlantilla ?? null,
              motorExport: usuario.programaMotor ?? null,
            }
          : null,
        hibrido: usuario.hibrido,
      },
    };
  }

  // ── Cambio de espacio ──────────────────────────────────────────────────────
  /**
   * Reemite el token con el rol y los permisos del programa al que se entra
   * (Fase 1, tarea 5).
   *
   * Hasta ahora el espacio activo viajaba solo en la cabecera `X-Programa`, que
   * cambia QUÉ datos se ven pero no CON QUÉ permisos: el token seguía llevando
   * el rol global. Eso basta mientras cada usuario tenga el mismo rol en todos
   * los programas; deja de bastar en cuanto no.
   *
   * Quién puede entrar a qué:
   *   · el owner, a cualquier programa — es el dueño de la plataforma;
   *   · los demás, solo a un programa donde tengan membresía activa.
   *
   * La cabecera sigue funcionando igual para no romper el frontend; esto es el
   * camino nuevo, y el que hay que usar cuando los roles por programa difieran.
   */
  cambiarPrograma(usuarioId: string, codigoPrograma: string, sid?: string) {
    return comoPlataforma('cambiar de espacio: validar membresía', () =>
      this.cambiarProgramaSesion(usuarioId, codigoPrograma, sid),
    );
  }

  private async cambiarProgramaSesion(
    usuarioId: string,
    codigoPrograma: string,
    sid?: string,
  ) {
    const codigo = codigoPrograma.trim().toUpperCase();
    if (!codigo) throw new BadRequestException('Falta el código del programa.');

    const [programa] = await db
      .select({
        id: programas.id,
        codigo: programas.codigo,
        nombre: programas.nombre,
        esDemo: programas.esDemo,
        plantillaCodigo: programas.plantillaCodigo,
        motorExport: presetsFicha.motorExport,
      })
      .from(programas)
      .leftJoin(presetsFicha, eq(presetsFicha.id, programas.presetFichaId))
      .where(sql`upper(${programas.codigo}) = ${codigo}`)
      .limit(1);
    if (!programa)
      throw new NotFoundException(`No existe el programa ${codigo}.`);

    const [usuario] = await db
      .select({
        id: usuarios.id,
        email: usuarios.email,
        activo: usuarios.activo,
        rolGlobalNombre: roles.nombre,
        permisosVersion: usuarios.permisosVersion,
      })
      .from(usuarios)
      .innerJoin(roles, eq(usuarios.rolId, roles.id))
      .where(eq(usuarios.id, usuarioId))
      .limit(1);
    if (!usuario) throw new UnauthorizedException('Usuario no encontrado');
    if (!usuario.activo) throw new ForbiddenException('Cuenta desactivada.');

    const esOwner = usuario.rolGlobalNombre === 'owner';
    if (!esOwner) {
      const [membresia] = await db
        .select({ id: usuarioProgramaRol.id })
        .from(usuarioProgramaRol)
        .where(
          and(
            eq(usuarioProgramaRol.usuarioId, usuarioId),
            eq(usuarioProgramaRol.programaId, programa.id),
            eq(usuarioProgramaRol.activo, true),
          ),
        )
        .limit(1);
      if (!membresia) {
        throw new ForbiddenException(
          `No tienes acceso al espacio ${programa.codigo}.`,
        );
      }
    }

    // HU-46: a un espacio suspendido solo entra el owner.
    const suspension = await suspensionDelPrograma(programa.id);
    if (
      bloqueaPorSuspension(usuario.rolGlobalNombre, suspension?.suspendidaEn)
    ) {
      throw new ForbiddenException(
        mensajeOrganizacionSuspendida(suspension?.nombre),
      );
    }

    const rolEfectivo = await this.resolverRolEnPrograma(
      usuarioId,
      programa.id,
    );
    if (!rolEfectivo)
      throw new ForbiddenException(
        'No se pudo resolver tu rol en ese espacio.',
      );

    const permisosDelRol = await this.cargarPermisosDeRol(
      rolEfectivo.rolId,
      rolEfectivo.rolNombre,
      usuarioId,
      programa.id,
    );

    // El refresco reemite el token con el espacio guardado en la sesión.
    if (sid) await fijarProgramaDeSesion(db, sid, usuario.id, programa.id);

    const payload: JwtPayload = {
      sid,
      sub: usuario.id,
      email: usuario.email,
      rolNombre: rolEfectivo.rolNombre,
      rolId: rolEfectivo.rolId,
      permisos: permisosDelRol.map((p) => `${p.modulo}:${p.accion}`),
      programaId: programa.id,
      programaCodigo: programa.codigo,
      permisosVersion: usuario.permisosVersion,
    };
    const { accessToken, expiresIn } = this.firmarAcceso(payload);

    return {
      accessToken,
      expiresIn,
      tokenType: 'Bearer',
      rol: { nombre: rolEfectivo.rolNombre, etiqueta: rolEfectivo.rolEtiqueta },
      programa: {
        codigo: programa.codigo,
        nombre: programa.nombre,
        esDemo: programa.esDemo ?? false,
        plantillaCodigo: programa.plantillaCodigo ?? null,
        motorExport: programa.motorExport ?? null,
      },
    };
  }

  // ── Logout ─────────────────────────────────────────────────────────────────
  /**
   * Cierra la sesión de este dispositivo. Sirve con el refresh token, con el
   * JWT de acceso (aunque haya caducado: la firma se sigue comprobando) o con
   * los dos. Sin ninguno válido no hace nada.
   */
  async logout(
    refreshToken: string | null,
    accessToken: string | null,
  ): Promise<void> {
    if (refreshToken) await cerrarSesionPorRefresh(db, refreshToken, 'logout');
    if (accessToken) {
      try {
        const payload = this.jwtService.verify<JwtPayload>(accessToken, {
          ignoreExpiration: true,
        });
        if (payload.sid) await cerrarSesion(db, payload.sid, 'logout');
      } catch {
        // Firma inválida: no hay sesión que cerrar.
      }
    }
  }

  // ── Refresh rotativo (HU-19, SIG-227) ──────────────────────────────────────
  /**
   * Cambia el refresh token por uno nuevo y emite un JWT de acceso con los
   * permisos vigentes del espacio guardado en la sesión. Si al usuario le
   * cambiaron el rol, el token nuevo ya lo trae: el refresco sustituye al
   * "vuelve a iniciar sesión" de `permisos-version.ts`.
   */
  refresh(refreshToken: string): Promise<TokensSesion> {
    return comoPlataforma('refresh: permisos del espacio de la sesión', () =>
      this.refrescarSesion(refreshToken),
    );
  }

  private async refrescarSesion(refreshToken: string): Promise<TokensSesion> {
    const rotacion = await rotarRefresh(db, refreshToken);
    if (rotacion.tipo === 'reuso') {
      this.logger.warn(
        'Refresh token reutilizado tras su rotación: sesión cerrada por seguridad.',
      );
      throw new UnauthorizedException(
        'La sesión se cerró por seguridad. Vuelve a iniciar sesión.',
      );
    }
    if (rotacion.tipo === 'invalida') {
      throw new UnauthorizedException(
        'La sesión venció o fue cerrada. Vuelve a iniciar sesión.',
      );
    }

    const payload = await this.construirPayload(
      rotacion.usuarioId,
      rotacion.programaId,
      rotacion.sid,
    );
    if (!payload) {
      await cerrarSesion(db, rotacion.sid, 'cuenta_inactiva');
      throw new UnauthorizedException('Cuenta desactivada.');
    }

    const { accessToken, expiresIn } = this.firmarAcceso(payload);
    return rotacion.tipo === 'rotada'
      ? {
          accessToken,
          expiresIn,
          refreshToken: rotacion.refreshToken,
          refreshExpiraEn: rotacion.expiraEn,
        }
      : { accessToken, expiresIn };
  }

  /**
   * Payload del JWT para una sesión existente. El espacio es el de la sesión
   * si el usuario aún puede entrar en él (owner, su programa o membresía
   * activa); si no, su programa. Null si la cuenta ya no está activa.
   */
  private async construirPayload(
    usuarioId: string,
    programaIdSesion: string | null,
    sid: string,
  ): Promise<JwtPayload | null> {
    const [usuario] = await db
      .select({
        id: usuarios.id,
        email: usuarios.email,
        activo: usuarios.activo,
        programaId: usuarios.programaId,
        permisosVersion: usuarios.permisosVersion,
        rolGlobalNombre: roles.nombre,
      })
      .from(usuarios)
      .innerJoin(roles, eq(usuarios.rolId, roles.id))
      .where(eq(usuarios.id, usuarioId))
      .limit(1);
    if (!usuario || !usuario.activo) return null;

    const esOwner = usuario.rolGlobalNombre === 'owner';
    let programaId =
      programaIdSesion ?? (esOwner ? null : (usuario.programaId ?? null));
    if (programaId && !esOwner && programaId !== usuario.programaId) {
      const [membresia] = await db
        .select({ id: usuarioProgramaRol.id })
        .from(usuarioProgramaRol)
        .where(
          and(
            eq(usuarioProgramaRol.usuarioId, usuarioId),
            eq(usuarioProgramaRol.programaId, programaId),
            eq(usuarioProgramaRol.activo, true),
          ),
        )
        .limit(1);
      if (!membresia) programaId = usuario.programaId ?? null;
    }

    const [programa] = programaId
      ? await db
          .select({ codigo: programas.codigo })
          .from(programas)
          .where(eq(programas.id, programaId))
          .limit(1)
      : [];

    // HU-46: el refresh no reemite un token que JwtStrategy iba a rechazar.
    // Se lanza en vez de devolver null: null cierra la sesión como "cuenta
    // desactivada", y al reactivar la organización debe volver a valer.
    const suspension = esOwner ? null : await suspensionDelPrograma(programaId);
    if (
      bloqueaPorSuspension(usuario.rolGlobalNombre, suspension?.suspendidaEn)
    ) {
      throw new UnauthorizedException(
        mensajeOrganizacionSuspendida(suspension?.nombre),
      );
    }

    const rol = await this.resolverRolEnPrograma(usuarioId, programaId);
    if (!rol) return null;
    const permisosDelRol = await this.cargarPermisosDeRol(
      rol.rolId,
      rol.rolNombre,
      usuarioId,
      programaId,
    );

    return {
      sid,
      sub: usuario.id,
      email: usuario.email,
      rolNombre: rol.rolNombre,
      rolId: rol.rolId,
      permisos: permisosDelRol.map((p) => `${p.modulo}:${p.accion}`),
      programaId: programa ? programaId : null,
      programaCodigo: programa?.codigo ?? null,
      permisosVersion: usuario.permisosVersion,
    };
  }

  // ── Sesiones en todos los dispositivos (HU-19, SIG-228) ────────────────────
  async listarSesiones(usuarioId: string, sidActual?: string) {
    const filas = await listarSesionesActivas(db, usuarioId);
    return filas.map((f) => ({ ...f, actual: f.id === sidActual }));
  }

  async cerrarTodasLasSesiones(
    usuarioId: string,
  ): Promise<{ cerradas: number }> {
    const cerradas = await revocarSesionesDeUsuario(
      db,
      usuarioId,
      'cerrar_todas',
    );
    return { cerradas };
  }

  // ── Recuperación de contraseña por correo (HU-19, SIG-228) ─────────────────
  /**
   * Siempre responde lo mismo, exista o no la cuenta. El correo se manda sin
   * esperar: si se esperara, el tiempo de respuesta delataría qué correos
   * tienen cuenta.
   */
  async solicitarRecuperacion(email: string): Promise<{ message: string }> {
    const politica = politicaRecuperacion();
    const emitido = await emitirTokenRecuperacion(db, email, politica);
    if (emitido) {
      void this.correo
        .enviarEnlaceRecuperacion({
          email: emitido.cuenta.email,
          nombres: emitido.cuenta.nombres,
          token: emitido.token,
          minutos: politica.minutos,
        })
        .catch((err: unknown) =>
          this.logger.error(
            `No se pudo enviar el enlace de recuperación: ${String(err)}`,
          ),
        );
    }
    return { message: MENSAJE_RECUPERACION_ENVIADA };
  }

  async restablecerContrasena(
    token: string,
    password: string,
  ): Promise<{ message: string }> {
    const cuenta = await cuentaDelToken(db, token);
    if (!cuenta) throw new BadRequestException(MENSAJE_ENLACE_INVALIDO);

    const motivo = validarContrasena(password, cuenta.email);
    if (motivo) throw new BadRequestException(motivo);

    const passwordHash = await hash(password, BCRYPT_ROUNDS);
    const consumida = await db.transaction(async (tx) => {
      const usuario = await consumirTokenRecuperacion(tx, token, passwordHash);
      if (!usuario) throw new BadRequestException(MENSAJE_ENLACE_INVALIDO);
      await revocarSesionesDeUsuario(tx, usuario.id, 'restablecer_contrasena');
      return usuario;
    });

    void this.correo
      .enviarAvisoContrasenaCambiada({
        email: consumida.email,
        nombres: consumida.nombres,
      })
      .catch((err: unknown) =>
        this.logger.error(
          `No se pudo enviar el aviso de contraseña cambiada: ${String(err)}`,
        ),
      );

    return {
      message:
        'Tu contraseña se actualizó y se cerraron todas tus sesiones. Ya puedes iniciar sesión.',
    };
  }

  // ── Perfil ─────────────────────────────────────────────────────────────────
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- lo envía AuthController
  async getPerfil(usuarioId: string, contexto?: JwtPayload) {
    const resultado = await db
      .select({
        id: usuarios.id,
        nombres: usuarios.nombres,
        apellidos: usuarios.apellidos,
        email: usuarios.email,
        ultimoAcceso: usuarios.ultimoAcceso,
        rolNombre: roles.nombre,
        rolEtiqueta: roles.etiqueta,
        programaCodigo: programas.codigo,
        programaNombre: programas.nombre,
        programaEsDemo: programas.esDemo,
        programaPlantilla: programas.plantillaCodigo,
        programaMotor: presetsFicha.motorExport,
        firmaImagenUrl: usuarios.firmaImagenUrl,
        hibrido: usuarios.hibrido,
      })
      .from(usuarios)
      .innerJoin(roles, eq(usuarios.rolId, roles.id))
      .leftJoin(programas, eq(usuarios.programaId, programas.id))
      .leftJoin(presetsFicha, eq(presetsFicha.id, programas.presetFichaId))
      .where(eq(usuarios.id, usuarioId))
      .limit(1);

    const row = resultado[0];
    if (!row) return null;

    return {
      id: row.id,
      nombres: row.nombres,
      apellidos: row.apellidos,
      email: row.email,
      ultimoAcceso: row.ultimoAcceso,
      rol: {
        nombre: row.rolNombre,
        etiqueta: row.rolEtiqueta,
      },
      programa: row.programaCodigo
        ? {
            codigo: row.programaCodigo,
            nombre: row.programaNombre ?? '',
            esDemo: row.programaEsDemo ?? false,
            plantillaCodigo: row.programaPlantilla ?? null,
            motorExport: row.programaMotor ?? null,
          }
        : null,
      firmaImagenUrl: row.firmaImagenUrl,
      // Modo híbrido: se lee aquí (y no del JWT) a propósito — el líder puede
      // activarlo con el usuario ya logueado y el cambio debe verse al
      // refrescar, sin obligarlo a cerrar sesión. Ver common/roles-hibridos.ts.
      hibrido: row.hibrido,
    };
  }

  // ── Firma propia ────────────────────────────────────────────────────────────
  /** Roles habilitados para registrar una firma propia (ROLES_CON_FIRMA_PROPIA
   *  de rbac-catalogo):
   *  - `aprobador_firmante`: se estampa en el PDF exportado de los programas
   *    cuyo preset tiene firma final. Los gabinetistas ya no firman.
   *  - `monitorista`: su firma se precarga sola al cerrar una ficha de campo.
   *    Los monitoristas con firma predefinida en `uploads/firmas_monitoristas`
   *    ya la tenían; este registro cubre a los demás, que suben una foto o
   *    escaneo (.png/.jpg/.jpeg) desde el propio panel de firmas. */
  static readonly ROLES_CON_FIRMA_PROPIA: readonly string[] =
    ROLES_CON_FIRMA_PROPIA;

  async guardarFirmaPropia(usuarioId: string, imagenBase64: string) {
    const url = guardarFirmaUsuario(imagenBase64, usuarioId);
    await db
      .update(usuarios)
      .set({ firmaImagenUrl: url, updatedAt: new Date().toISOString() })
      .where(eq(usuarios.id, usuarioId));
    return { firmaImagenUrl: url };
  }

  async eliminarFirmaPropia(usuarioId: string) {
    await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(69365023)`);
      const [row] = await tx
        .select({ firmaImagenUrl: usuarios.firmaImagenUrl })
        .from(usuarios)
        .where(eq(usuarios.id, usuarioId))
        .limit(1);
      await tx
        .update(usuarios)
        .set({ firmaImagenUrl: null, updatedAt: new Date().toISOString() })
        .where(eq(usuarios.id, usuarioId));
      if (row?.firmaImagenUrl) {
        const { rows } = await tx.execute(
          archivoProtegidoSql(row.firmaImagenUrl),
        );
        if (!rows[0]?.protegido)
          await eliminarFirmaUsuarioArchivo(row.firmaImagenUrl);
      }
    });
    return { firmaImagenUrl: null };
  }

  // ── Permisos del rol ───────────────────────────────────────────────────────
  async getPermisosDelRol(rolId: string, rolNombre = '', vigentes?: string[]) {
    const resultado =
      vigentes === undefined
        ? await this.cargarPermisosDeRol(rolId, rolNombre)
        : vigentes.map((clave) => {
            const [modulo, accion] = clave.split(':');
            return { modulo, accion };
          });

    // Agrupar por módulo: { cronograma: ['ver', 'registrar_dias'], ... }
    const agrupado: Record<string, string[]> = {};
    for (const p of resultado) {
      if (!agrupado[p.modulo]) agrupado[p.modulo] = [];
      agrupado[p.modulo].push(p.accion);
    }
    return agrupado;
  }
}
