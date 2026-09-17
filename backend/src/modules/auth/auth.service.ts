import {
  Injectable,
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
  roles,
  sesiones,
  rolesPermisos,
  permisos,
  programas,
} from '../../db/schema';
import { LoginDto } from './dto/login.dto';
import type { JwtPayload } from './jwt-payload.interface';
import { eliminarFirmaUsuarioArchivo, guardarFirmaUsuario } from './usuario-firma.util';

@Injectable()
export class AuthService {
  constructor(private readonly jwtService: JwtService) {}

  /**
   * Permisos efectivos de un rol como pares `{modulo, accion}`.
   *
   * `owner` es el dueño de la plataforma: superusuario que debe ver todos los
   * módulos de todos los programas (San Martín, Cerro Verde…). Está fuera del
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
        hibrido:          usuarios.hibrido,
      })
      .from(usuarios)
      .innerJoin(roles, eq(usuarios.rolId, roles.id))
      .leftJoin(programas, eq(usuarios.programaId, programas.id))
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

    // 4. Validar bloqueo por intentos fallidos
    if (usuario.bloqueadoHasta && new Date(usuario.bloqueadoHasta) > new Date()) {
      const minutos = Math.ceil(
        (new Date(usuario.bloqueadoHasta).getTime() - Date.now()) / 60000,
      );
      throw new ForbiddenException(
        `Cuenta bloqueada. Intenta nuevamente en ${minutos} minuto(s).`,
      );
    }

    // 5. Validar contraseña
    const passwordOk = await compare(dto.password, usuario.passwordHash);
    if (!passwordOk) {
      await db
        .update(usuarios)
        .set({ intentosFallidos: (usuario.intentosFallidos ?? 0) + 1 })
        .where(eq(usuarios.id, usuario.id));
      throw new UnauthorizedException('Credenciales incorrectas');
    }

    // 6. Login exitoso — resetear intentos y registrar último acceso
    await db
      .update(usuarios)
      .set({ intentosFallidos: 0, ultimoAcceso: new Date().toISOString() })
      .where(eq(usuarios.id, usuario.id));

    // 7. Generar JWT
    const permisosDelRol = await this.cargarPermisosDeRol(usuario.rolId, usuario.rolNombre);

    const listaPermisos = permisosDelRol.map(p => `${p.modulo}:${p.accion}`);

    // 8. Generar JWT con permisos incluidos
    const payload: JwtPayload = {
      sub:            usuario.id,
      email:          usuario.email,
      rolNombre:      usuario.rolNombre,
      rolId:          usuario.rolId,
      permisos:       listaPermisos,   // ← esto es lo que faltaba
      programaId:     usuario.programaId ?? null,
      programaCodigo: usuario.programaCodigo ?? null,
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
          nombre:   usuario.rolNombre,
          etiqueta: usuario.rolEtiqueta,
        },
        programa: usuario.programaCodigo
          ? {
              codigo: usuario.programaCodigo,
              nombre: usuario.programaNombre ?? '',
              esDemo: usuario.programaEsDemo ?? false,
              plantillaCodigo: usuario.programaPlantilla ?? null,
            }
          : null,
        hibrido: usuario.hibrido,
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
        firmaImagenUrl: usuarios.firmaImagenUrl,
        hibrido: usuarios.hibrido,
      })
      .from(usuarios)
      .innerJoin(roles, eq(usuarios.rolId, roles.id))
      .leftJoin(programas, eq(usuarios.programaId, programas.id))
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
  /** Roles habilitados para registrar una firma propia:
   *  - `administrador_contrato`: se estampa en el PDF de Cerro Verde exportado.
   *    Los gabinetistas ya no firman (un único usuario, Christofer Begazo).
   *  - `monitorista`: su firma se precarga sola al cerrar una ficha de campo.
   *    Los monitoristas con firma predefinida en `uploads/firmas_monitoristas`
   *    ya la tenían; este registro cubre a los demás, que suben una foto o
   *    escaneo (.png/.jpg/.jpeg) desde el propio panel de firmas. */
  static readonly ROLES_CON_FIRMA_PROPIA = ['administrador_contrato', 'monitorista'];

  async guardarFirmaPropia(usuarioId: string, imagenBase64: string) {
    const url = guardarFirmaUsuario(imagenBase64, usuarioId);
    await db
      .update(usuarios)
      .set({ firmaImagenUrl: url, updatedAt: new Date().toISOString() })
      .where(eq(usuarios.id, usuarioId));
    return { firmaImagenUrl: url };
  }

  async eliminarFirmaPropia(usuarioId: string) {
    const [row] = await db
      .select({ firmaImagenUrl: usuarios.firmaImagenUrl })
      .from(usuarios)
      .where(eq(usuarios.id, usuarioId))
      .limit(1);
    eliminarFirmaUsuarioArchivo(row?.firmaImagenUrl ?? null);
    await db
      .update(usuarios)
      .set({ firmaImagenUrl: null, updatedAt: new Date().toISOString() })
      .where(eq(usuarios.id, usuarioId));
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
