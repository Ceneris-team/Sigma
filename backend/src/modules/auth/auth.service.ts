import {
  BadRequestException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
  ForbiddenException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { eq, and, sql } from 'drizzle-orm';
import { compare } from 'bcrypt';
import { createHash } from 'crypto';
import { db } from '../../db/client';
import {
  usuarios,
  usuarioProgramaRol,
  roles,
  sesiones,
  rolesPermisos,
  permisos,
  programas,
  presetsFicha,
} from '../../db/schema';
import { LoginDto } from './dto/login.dto';
import type { JwtPayload } from './jwt-payload.interface';
import { eliminarFirmaUsuarioArchivo, guardarFirmaUsuario } from './usuario-firma.util';
import { archivoProtegidoSql } from '../retencion/archivo-protegido';
import { ROLES_CON_FIRMA_PROPIA } from '../../db/rbac-catalogo';
import {
  estaBloqueado,
  mensajeCuentaBloqueada,
  registrarFalloLogin,
  registrarLoginExitoso,
} from './bloqueo-login';

@Injectable()
export class AuthService {
  constructor(private readonly jwtService: JwtService) {}

  /**
   * Permisos efectivos de un rol como pares `{modulo, accion}`.
   *
   * `owner` es el dueño de la plataforma: superusuario que debe ver todos los
   * módulos de todos los programas. Está fuera del
   * catálogo RBAC —no tiene filas en `roles_permisos`—, así que se le concede
   * el catálogo COMPLETO de `permisos` (incluye los añadidos por migración,
   * como `campo:fichas_revisar`). El resto de roles se resuelve por su tabla.
   */
  private async cargarPermisosDeRol(rolId: string, rolNombre: string) {
    if (rolNombre === 'owner') {
      return db.select({ modulo: permisos.modulo, accion: permisos.accion }).from(permisos);
    }
    return db
      .select({ modulo: permisos.modulo, accion: permisos.accion })
      .from(rolesPermisos)
      .innerJoin(permisos, eq(rolesPermisos.permisoId, permisos.id))
      .where(eq(rolesPermisos.rolId, rolId));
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
  async login(dto: LoginDto, ipOrigen?: string, userAgent?: string) {
    // 1. Buscar usuario con su rol
    const resultado = await db
      .select({
        id:               usuarios.id,
        email:            usuarios.email,
        nombres:          usuarios.nombres,
        apellidos:        usuarios.apellidos,
        passwordHash:     usuarios.passwordHash,
        activo:           usuarios.activo,
        bloqueadoHasta:   usuarios.bloqueadoHasta,
        intentosFallidos: usuarios.intentosFallidos,
        rolId:            roles.id,
        rolNombre:        roles.nombre,
        rolEtiqueta:      roles.etiqueta,
        programaId:       usuarios.programaId,
        programaCodigo:   programas.codigo,
        programaNombre:   programas.nombre,
        programaEsDemo:   programas.esDemo,
        programaPlantilla: programas.plantillaCodigo,
        programaMotor:    presetsFicha.motorExport,
        hibrido:          usuarios.hibrido,
        permisosVersion:  usuarios.permisosVersion,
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
      throw new UnauthorizedException('Credenciales incorrectas');
    }

    // 3. Validar cuenta activa
    if (!usuario.activo) {
      throw new ForbiddenException('Cuenta desactivada. Contacta al administrador.');
    }

    // 4. Bloqueo por intentos fallidos (HU-15, ver bloqueo-login.ts): mientras
    // dure no se mira la contraseña.
    if (usuario.bloqueadoHasta && estaBloqueado(usuario.bloqueadoHasta)) {
      throw new ForbiddenException(mensajeCuentaBloqueada(usuario.bloqueadoHasta));
    }

    // 5. Validar contraseña. El fallo se cuenta de forma atómica en la base y,
    // si con él se llega al máximo, la cuenta queda bloqueada desde ya.
    const passwordOk = await compare(dto.password, usuario.passwordHash);
    if (!passwordOk) {
      const estado = await registrarFalloLogin(db, usuario.id);
      if (estado.bloqueadoHasta && estaBloqueado(estado.bloqueadoHasta)) {
        throw new ForbiddenException(mensajeCuentaBloqueada(estado.bloqueadoHasta));
      }
      throw new UnauthorizedException('Credenciales incorrectas');
    }

    // 6. Login exitoso — contador a 0, sin bloqueo y último acceso
    await registrarLoginExitoso(db, usuario.id);

    // 7. Rol del programa activo (Fase 1): si el usuario tiene membresía en su
    // programa manda esa, no el `rol_id` global. Para el owner, que no tiene
    // programa, el resultado es su rol global.
    const rolEfectivo =
      (await this.resolverRolEnPrograma(usuario.id, usuario.programaId ?? null)) ?? {
        rolId: usuario.rolId,
        rolNombre: usuario.rolNombre,
        rolEtiqueta: usuario.rolEtiqueta,
      };

    const permisosDelRol = await this.cargarPermisosDeRol(
      rolEfectivo.rolId,
      rolEfectivo.rolNombre,
    );

    const listaPermisos = permisosDelRol.map(p => `${p.modulo}:${p.accion}`);

    // 8. Generar JWT con permisos incluidos
    const payload: JwtPayload = {
      sub:            usuario.id,
      email:          usuario.email,
      rolNombre:      rolEfectivo.rolNombre,
      rolId:          rolEfectivo.rolId,
      permisos:       listaPermisos,   // ← esto es lo que faltaba
      programaId:     usuario.programaId ?? null,
      programaCodigo: usuario.programaCodigo ?? null,
      permisosVersion: usuario.permisosVersion,
    };
    const accessToken = this.jwtService.sign(payload);

    return {
      accessToken,
      tokenType: 'Bearer',
      expiresIn: '8h',
      usuario: {
        id:        usuario.id,
        nombres:   usuario.nombres,
        apellidos: usuario.apellidos,
        email:     usuario.email,
        rol: {
          nombre:   rolEfectivo.rolNombre,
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
  async cambiarPrograma(usuarioId: string, codigoPrograma: string) {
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
    if (!programa) throw new NotFoundException(`No existe el programa ${codigo}.`);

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
        throw new ForbiddenException(`No tienes acceso al espacio ${programa.codigo}.`);
      }
    }

    const rolEfectivo = await this.resolverRolEnPrograma(usuarioId, programa.id);
    if (!rolEfectivo) throw new ForbiddenException('No se pudo resolver tu rol en ese espacio.');

    const permisosDelRol = await this.cargarPermisosDeRol(
      rolEfectivo.rolId,
      rolEfectivo.rolNombre,
    );

    const payload: JwtPayload = {
      sub: usuario.id,
      email: usuario.email,
      rolNombre: rolEfectivo.rolNombre,
      rolId: rolEfectivo.rolId,
      permisos: permisosDelRol.map((p) => `${p.modulo}:${p.accion}`),
      programaId: programa.id,
      programaCodigo: programa.codigo,
      permisosVersion: usuario.permisosVersion,
    };

    return {
      accessToken: this.jwtService.sign(payload),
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
  async logout(token: string): Promise<void> {
    const tokenHash = createHash('sha256').update(token).digest('hex');
    await db
      .update(sesiones)
      .set({ activa: false, cerradaEn: new Date().toISOString() })
      .where(eq(sesiones.tokenHash, tokenHash));
  }

  // ── Perfil ─────────────────────────────────────────────────────────────────
  async getPerfil(usuarioId: string) {
    const resultado = await db
      .select({
        id:           usuarios.id,
        nombres:      usuarios.nombres,
        apellidos:    usuarios.apellidos,
        email:        usuarios.email,
        ultimoAcceso: usuarios.ultimoAcceso,
        rolNombre:    roles.nombre,
        rolEtiqueta:  roles.etiqueta,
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
  static readonly ROLES_CON_FIRMA_PROPIA: readonly string[] = ROLES_CON_FIRMA_PROPIA;

  async guardarFirmaPropia(usuarioId: string, imagenBase64: string) {
    const url = guardarFirmaUsuario(imagenBase64, usuarioId);
    await db
      .update(usuarios)
      .set({ firmaImagenUrl: url, updatedAt: new Date().toISOString() })
      .where(eq(usuarios.id, usuarioId));
    return { firmaImagenUrl: url };
  }

  async eliminarFirmaPropia(usuarioId: string) {
    await db.transaction(async tx => {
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
        const { rows } = await tx.execute(archivoProtegidoSql(row.firmaImagenUrl));
        if (!rows[0]?.protegido) await eliminarFirmaUsuarioArchivo(row.firmaImagenUrl);
      }
    });
    return { firmaImagenUrl: null };
  }

  // ── Permisos del rol ───────────────────────────────────────────────────────
  async getPermisosDelRol(rolId: string, rolNombre = '') {
    const resultado = await this.cargarPermisosDeRol(rolId, rolNombre);

    // Agrupar por módulo: { cronograma: ['ver', 'registrar_dias'], ... }
    const agrupado: Record<string, string[]> = {};
    for (const p of resultado) {
      if (!agrupado[p.modulo]) agrupado[p.modulo] = [];
      agrupado[p.modulo].push(p.accion);
    }
    return agrupado;
  }
}
