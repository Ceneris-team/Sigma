import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { hash } from 'bcrypt';
import { eq, ne, and, inArray, isNotNull, sql } from 'drizzle-orm';
import { isEmail, isUUID } from 'class-validator';
import { PostgresJsDatabase } from 'drizzle-orm/postgres-js';

import * as schema from '../../db/schema';
import {
  personal,
  auditoriaAcciones,
  roles,
  sesiones,
  usuarios,
  usuarioProgramaRol,
} from '../../db/schema/auth';
import { programas } from '../../db/schema/proyectos';
import { codigoProgramaEfectivo, programaActual, programaIdParaNuevo } from '../../common/programa-contexto';
import { exportarFilas, leerEstadoExcel, leerFilas } from '../catalogos/libro-catalogos';
import { DB } from '../../db/tokens';
import {
  bloquearCupo,
  exigirCupo,
  type UsuariosTransaction,
} from './cupo-usuarios';
import {
  ROL_OWNER,
  esOwner,
  puedeAdministrarPrograma,
  type Actor,
} from '../../common/acceso-programa';
import { CambiarRolDto } from './dto/cambiar-rol.dto';
import { CreateUsuarioDto } from './dto/create-usuario.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { UpdateUsuarioDto } from './dto/update-usuario.dto';
import { ROL_FRONTEND_A_DB, rolDbAFrontend } from './usuarios.constants';

export interface UsuarioResponse {
  id: string;
  nombre: string;
  nombres: string;
  apellidos: string;
  email: string;
  rol: ReturnType<typeof rolDbAFrontend>;
  activo: boolean;
  /** Ficha de personal enlazada (`usuarios.personal_id`). Es lo que permite que
   *  el usuario aparezca en el equipo de un proyecto: `proyecto_personal`
   *  referencia a `personal`, no a `usuarios`. En los monitoristas la crea el
   *  propio alta a partir del DNI. */
  personalId: string | null;
  personalNombre: string | null;
  personalDni: string | null;
}

const BCRYPT_ROUNDS = 12;
type UsuariosDb = PostgresJsDatabase<typeof schema>;

/** Rol que obliga a tener ficha de personal: es quien firma fichas en campo y
 *  debe poder asignarse al equipo de un proyecto desde Cronograma. */
export const ROL_REQUIERE_PERSONAL = 'monitorista';

const MENSAJE_SIN_PERSONAL =
  'Un monitorista necesita DNI: con él se crea su ficha de personal, que es lo que permite ' +
  'asignarlo a un proyecto, que firme en campo y que tenga EMOs y descansos.';

const DNI_REGEX = /^\d{7,15}$/;
const ROLES_MAESTROS = ['monitorista', 'supervisor'];
const CAMPOS_MAESTROS = ['id', 'rol', 'nombres', 'apellidos', 'email', 'dni', 'activo', 'contrasena'];

/** Cargo con el que nace la ficha de un monitorista dado de alta desde el panel.
 *  Los monitoristas no vienen en el Excel de RR. HH., así que su ficha la crea
 *  el alta de la cuenta en vez de la importación. */
const CARGO_MONITORISTA = 'MONITORISTA';

function normalizarEmail(email: string): string {
  return email.trim().toLowerCase();
}

/** Actor de una llamada desde otro servicio que ya comprobó permisos (ver `UsuariosService`). */
export const LLAMADA_INTERNA = null;

function nombrePersonal(p: { apellidos: string | null; nombres: string | null }): string {
  return [p.apellidos ?? '', p.nombres ?? ''].map((s) => s.trim()).filter(Boolean).join(', ');
}

@Injectable()
export class UsuariosService {
  constructor(
    @Inject(DB)
    private readonly db: PostgresJsDatabase<typeof schema>,
  ) {}

  // `actor` en los métodos públicos: quién pide el cambio, para acotarlo a su
  // programa (common/acceso-programa). LLAMADA_INTERNA (null) es otro servicio
  // que ya autorizó por su cuenta — hoy solo MonitoristasService.

  /**
   * Lista usuarios; con `programaCodigo` filtra solo los del programa,
   * para que cada espacio del selector vea únicamente sus propios usuarios.
   *
   * El owner puede listar cualquiera (o todos, sin código). Un administrador
   * solo el suyo: sin código se le acota a su programa, y pedir otro es 403.
   */
  async listar(programaCodigo: string | undefined, actor: Actor | null): Promise<UsuarioResponse[]> {
    let programaId: string | undefined;
    if (programaCodigo) {
      const programa = await this._resolverPrograma(programaCodigo);
      programaId = programa.id;
    }
    if (actor !== LLAMADA_INTERNA && !esOwner(actor)) {
      programaId ??= actor.programaId ?? undefined;
      if (!programaId || !puedeAdministrarPrograma(actor, programaId)) {
        throw new ForbiddenException('Solo puedes ver los usuarios de tu propio proyecto.');
      }
    }

    const filas = await this.db
      .select(this._columnasUsuario())
      .from(usuarios)
      .innerJoin(roles, eq(usuarios.rolId, roles.id))
      .leftJoin(personal, eq(usuarios.personalId, personal.id))
      .where(programaId ? eq(usuarios.programaId, programaId) : undefined)
      .orderBy(usuarios.apellidos, usuarios.nombres);

    return filas.map(this._mapear);
  }

  async crear(dto: CreateUsuarioDto, actor: Actor | null, auditorId = actor?.sub ?? null, activo = true): Promise<UsuarioResponse> {
    // Un administrador da de alta en SU programa: sin `programa` va al suyo
    // y con el de otro es 403. Sin ninguno de los dos, el de la petición: ya
    // no hay un programa "por defecto" cableado.
    const programaPedido = dto.programa ?? programaActual()?.codigo;
    if (!programaPedido && (actor === LLAMADA_INTERNA || esOwner(actor) || !actor.programaId)) {
      throw new BadRequestException('Indica el programa del usuario o entra desde un espacio.');
    }
    const programa =
      !dto.programa && actor !== LLAMADA_INTERNA && !esOwner(actor) && actor.programaId
        ? { id: actor.programaId }
        : await this._resolverPrograma(programaPedido!);
    if (actor !== LLAMADA_INTERNA && !puedeAdministrarPrograma(actor, programa.id)) {
      throw new ForbiddenException('Solo puedes crear usuarios en tu propio proyecto.');
    }

    const email = normalizarEmail(dto.email);
    await this._verificarEmailDisponible(email);

    const rolDb: string = ROL_FRONTEND_A_DB[dto.rol];
    const rolId = await this._resolverRolId(rolDb);

    const id = await this.db.transaction(async (tx) => {
      const plan = await bloquearCupo(tx, programa.id);
      await exigirCupo(tx, programa.id, plan);
      return this.registrarCuenta(
        { ...dto, email, programaId: programa.id, rolId, rolDb, activo, auditorId },
        tx,
      );
    });
    return this._obtenerPorId(id);
  }

  /** Alta compartida por el administrador y por la aceptación de invitaciones. */
  async registrarCuenta(
    datos: Pick<
      CreateUsuarioDto,
      'nombres' | 'apellidos' | 'email' | 'contrasena' | 'dni'
    > & {
      programaId: string;
      rolId: string;
      rolDb: string;
      activo?: boolean;
      auditorId?: string | null;
    },
    tx: UsuariosTransaction,
  ): Promise<string> {
    const { email, programaId, rolId, rolDb } = datos;
    const dni = datos.dni?.trim();
    if (rolDb === ROL_REQUIERE_PERSONAL && !dni) {
      throw new BadRequestException(MENSAJE_SIN_PERSONAL);
    }
    const personalId = dni
      ? await this._resolverFichaPorDni(
          dni,
          datos.nombres,
          datos.apellidos,
          programaId,
          undefined,
          tx,
          rolDb,
        )
      : null;
    const passwordHash = await hash(datos.contrasena, BCRYPT_ROUNDS);
    const [creado] = await tx
      .insert(usuarios)
      .values({
        rolId,
        nombres: datos.nombres.trim(),
        apellidos: datos.apellidos.trim(),
        email,
        passwordHash,
        activo: datos.activo ?? true,
        programaId,
        personalId,
      })
      .onConflictDoNothing()
      .returning({ id: usuarios.id });
    if (!creado)
      throw new ConflictException(
        'El correo o el DNI ya está asociado a una cuenta.',
      );

    await tx.insert(usuarioProgramaRol).values({
      usuarioId: creado.id,
      tenantId: programaId,
      programaId,
      rolId,
    });
    if (ROLES_MAESTROS.includes(rolDb)) {
      await this.auditarMaestro(tx, 'crear', datos.auditorId ?? creado.id, programaId, creado.id, null, {
        rol: rolDb, email, nombres: datos.nombres.trim(), apellidos: datos.apellidos.trim(), activo: datos.activo ?? true,
      });
    }
    return creado.id;
  }

  async actualizar(
    id: string, dto: UpdateUsuarioDto, actor: Actor | null, auditorId = actor?.sub ?? null,
    maestro?: { programaId: string; rol: string },
  ): Promise<UsuarioResponse> {
    await this.db.transaction(async (tx) => {
      const previo = await this._exigirGestionable(id, actor, tx);
      if (maestro && (previo.programaId !== maestro.programaId || previo.rolNombre !== maestro.rol)) {
        throw new ConflictException('La organización o el rol de la cuenta cambió durante la importación.');
      }
      const email = normalizarEmail(dto.email);
      await this._verificarEmailDisponible(email, id, tx);
      const datos = { nombres: dto.nombres.trim(), apellidos: dto.apellidos.trim(), email, activo: dto.activo ?? previo.activo };
      let personalId = previo.personalId;
      if (dto.dni !== undefined) {
        const dni = dto.dni?.trim();
        if (dni) {
          personalId = await this._resolverFichaPorDni(dni, dto.nombres, dto.apellidos, previo.programaId, id, tx, previo.rolNombre);
        } else {
          if (previo.rolNombre === ROL_REQUIERE_PERSONAL) throw new BadRequestException(MENSAJE_SIN_PERSONAL);
          personalId = null;
        }
      }
      await tx.update(usuarios).set({
        ...datos, personalId, updatedAt: new Date().toISOString(),
        ...(previo.activo && !datos.activo ? { sesionesRevocadasEn: sql`now()` } : {}),
      }).where(eq(usuarios.id, id));
      if (previo.activo && !datos.activo) await this.cerrarSesiones(tx, id);
      if (previo.programaId && ROLES_MAESTROS.includes(previo.rolNombre)) {
        const accion = previo.activo === datos.activo ? 'modificar' : datos.activo ? 'reactivar' : 'desactivar';
        await this.auditarMaestro(tx, accion, auditorId, previo.programaId, id, previo, { ...datos, personalId });
      }
    });
    return this._obtenerPorId(id);
  }

  async resetearContrasena(id: string, dto: ResetPasswordDto, actor: Actor | null): Promise<UsuarioResponse> {
    const previo = await this._exigirGestionable(id, actor);
    const passwordHash = await hash(dto.contrasena, BCRYPT_ROUNDS);

    // Con la contraseña nueva la cuenta también queda desbloqueada (HU-15):
    // es la forma de sacar a alguien del bloqueo antes de que venza.
    await this.db.transaction(async (tx) => {
      await tx
        .update(usuarios)
        .set({
          passwordHash,
          intentosFallidos: 0,
          bloqueadoHasta: null,
          // HU-19: quien tuviera la contraseña vieja queda fuera. Los JWT
          // emitidos antes de esta marca dejan de valer (ver auth/sesiones.ts).
          sesionesRevocadasEn: sql`now()`,
          updatedAt: new Date().toISOString(),
        })
        .where(eq(usuarios.id, id));

      // Mismo cierre que `revocarSesionesDeUsuario` (auth/sesiones.ts), con la
      // conexión de este servicio: los dos drivers de drizzle no comparten tipo.
      await tx
        .update(sesiones)
        .set({
          activa: false,
          cerradaEn: sql`now()`,
          motivoCierre: 'contrasena_admin',
        })
        .where(and(eq(sesiones.usuarioId, id), eq(sesiones.activa, true)));

      // SS-273 (OBS-153): quién cambió la contraseña de quién y cuándo (la fecha
      // la pone la base). Nunca se guarda la contraseña ni su hash.
      await tx.insert(auditoriaAcciones).values({
        usuarioId: actor?.sub ?? null,
        accion: 'usuario.contrasena_cambiada',
        tablaAfectada: 'usuarios',
        registroId: id,
        datosDespues: { usuarioAfectado: id, email: previo.email, programaId: previo.programaId },
      });
    });

    return this._obtenerPorId(id);
  }

  async eliminar(id: string, actor: Actor | null, auditorId = actor?.sub ?? null): Promise<void> {
    await this.db.transaction(async (tx) => {
      const previo = await this._exigirGestionable(id, actor, tx);
      if (previo.programaId && ROLES_MAESTROS.includes(previo.rolNombre)) {
        if (!previo.activo) return;
        await tx.update(usuarios).set({ activo: false, sesionesRevocadasEn: sql`now()`, updatedAt: new Date().toISOString() })
          .where(eq(usuarios.id, id));
        await this.cerrarSesiones(tx, id);
        await this.auditarMaestro(tx, 'desactivar', auditorId, previo.programaId, id, previo, { activo: false });
      } else {
        await tx.delete(usuarios).where(eq(usuarios.id, id));
      }
    });
  }

  private cerrarSesiones(tx: UsuariosTransaction, id: string) {
    return tx.update(sesiones).set({ activa: false, cerradaEn: sql`now()`, motivoCierre: 'desactivacion_admin' })
      .where(and(eq(sesiones.usuarioId, id), eq(sesiones.activa, true)));
  }

  private async auditarMaestro(db: UsuariosDb | UsuariosTransaction, accion: string, actorId: string | null,
    programaId: string, id: string | null, antes: unknown, despues: object) {
    await db.insert(auditoriaAcciones).values({
      usuarioId: actorId, accion: `personal_maestro.${accion}`, tablaAfectada: 'usuarios', registroId: id,
      datosAntes: antes, datosDespues: { ...despues, programaId },
    });
  }

  async exportarMaestros(actor: Actor) {
    const programaId = programaIdParaNuevo();
    if (!puedeAdministrarPrograma(actor, programaId)) throw new ForbiddenException();
    const filas = await this.db.select(this._columnasUsuario()).from(usuarios)
      .innerJoin(roles, eq(usuarios.rolId, roles.id))
      .leftJoin(personal, eq(usuarios.personalId, personal.id))
      .where(and(eq(usuarios.programaId, programaId), inArray(roles.nombre, ROLES_MAESTROS)))
      .orderBy(usuarios.apellidos, usuarios.nombres);
    const archivo = await exportarFilas('Personal', ['ID', 'Rol', 'Nombres', 'Apellidos', 'Email', 'DNI', 'Activo', 'Contrasena'],
      filas.map((f) => [f.id, f.rolNombre, f.nombres, f.apellidos, f.email, f.personalDni, f.activo ? 'Sí' : 'No', null]));
    await this.auditarMaestro(this.db, 'exportar', actor.sub, programaId, null, null, { cantidad: filas.length });
    return archivo;
  }

  async importarMaestros(archivo: Buffer, actor: Actor) {
    const programaId = programaIdParaNuevo();
    if (!puedeAdministrarPrograma(actor, programaId)) throw new ForbiddenException();
    const filas = await leerFilas(archivo, 'Personal', ['rol', 'nombres', 'apellidos', 'email'], CAMPOS_MAESTROS, 500);
    if (!filas.length) throw new BadRequestException('El Excel no contiene registros.');
    const resultado = { creadas: 0, actualizadas: 0, errores: [] as { fila: number; mensaje: string }[] };
    const vistos = new Set<string>();
    for (const { numero, datos } of filas) {
      try {
        const { nombres, apellidos } = datos;
        const rol = datos.rol.toLowerCase();
        const email = normalizarEmail(datos.email);
        const dni = datos.dni || undefined;
        const activo = leerEstadoExcel(datos.activo);
        const llave = datos.id || email;
        if ((rol !== 'monitorista' && rol !== 'supervisor') || !nombres || !apellidos || nombres.length > 100 ||
            apellidos.length > 100 || email.length > 150 || !isEmail(email) || (dni && !DNI_REGEX.test(dni)) ||
            (datos.id && !isUUID(datos.id))) {
          throw new BadRequestException('Verifica el rol, nombres, correo, DNI e ID.');
        }
        if (vistos.has(llave) || vistos.has(email)) throw new BadRequestException('El registro está repetido.');
        vistos.add(llave);
        vistos.add(email);
        const [cuenta] = await this.db.select({ id: usuarios.id, rol: roles.nombre }).from(usuarios)
          .innerJoin(roles, eq(roles.id, usuarios.rolId))
          .where(and(eq(usuarios.programaId, programaId), datos.id ? eq(usuarios.id, datos.id) : eq(usuarios.email, email)));
        if (cuenta) {
          if (cuenta.rol !== rol) throw new BadRequestException('El rol de una cuenta existente no se cambia desde Excel.');
          await this.actualizar(cuenta.id, { nombres, apellidos, email, dni, activo }, actor, actor.sub, { programaId, rol });
          resultado.actualizadas++;
        } else {
          if (datos.id) throw new BadRequestException('El registro no existe en esta organización.');
          const contrasena = datos.contrasena ?? '';
          if (resultado.creadas >= 50) throw new BadRequestException('Divide las altas en archivos de hasta 50 cuentas nuevas.');
          if (contrasena.length < 8 || Buffer.byteLength(contrasena) > 72) {
            throw new BadRequestException('Para crear la cuenta indica una contraseña inicial de 8 caracteres o más y hasta 72 bytes.');
          }
          await this.crear({ nombres, apellidos, email, rol, dni, contrasena }, actor, actor.sub, activo);
          resultado.creadas++;
        }
      } catch (e) {
        if (e instanceof BadRequestException || e instanceof ConflictException || e instanceof NotFoundException || e instanceof ForbiddenException) {
          resultado.errores.push({ fila: numero, mensaje: e.message });
        } else {
          throw e;
        }
      }
    }
    await this.auditarMaestro(this.db, 'importar', actor.sub, programaId, null, null, {
      creadas: resultado.creadas, actualizadas: resultado.actualizadas, errores: resultado.errores.length,
    });
    return resultado;
  }

  async cambiarRol(id: string, dto: CambiarRolDto, actor: Actor | null): Promise<UsuarioResponse> {
    const rolDb = ROL_FRONTEND_A_DB[dto.rol];
    const rolId = await this._resolverRolId(rolDb);
    await this.db.transaction(async (tx) => {
      const previo = await this._exigirGestionable(id, actor, tx);
      if (rolDb === ROL_REQUIERE_PERSONAL && !previo.personalId) throw new BadRequestException(MENSAJE_SIN_PERSONAL);
      await tx.update(usuarios).set({
        rolId, permisosVersion: sql`${usuarios.permisosVersion} + 1`, updatedAt: new Date().toISOString(),
      }).where(eq(usuarios.id, id));
      if (previo.programaId) {
        await tx.insert(usuarioProgramaRol).values({
          usuarioId: id, programaId: previo.programaId, rolId,
        }).onConflictDoUpdate({
          target: [usuarioProgramaRol.usuarioId, usuarioProgramaRol.programaId],
          set: { rolId, activo: true, updatedAt: new Date().toISOString() },
        });
        if (previo.rolNombre !== rolDb && (ROLES_MAESTROS.includes(previo.rolNombre) || ROLES_MAESTROS.includes(rolDb))) {
          await this.auditarMaestro(tx, 'cambiar_rol', actor?.sub ?? null, previo.programaId, id,
            { rol: previo.rolNombre }, { rol: rolDb });
        }
      }
    });
    return this._obtenerPorId(id);
  }

  private _columnasUsuario() {
    return {
      id: usuarios.id,
      nombres: usuarios.nombres,
      apellidos: usuarios.apellidos,
      email: usuarios.email,
      activo: usuarios.activo,
      rolNombre: roles.nombre,
      personalId: usuarios.personalId,
      personalNombres: personal.nombres,
      personalApellidos: personal.apellidos,
      personalDni: personal.dni,
    };
  }

  /** Programa dueño de la planilla histórica: el personal con `programa_origen_id` NULL es suyo (0102). */
  private async _programaDelPersonalHistorico(): Promise<string | null> {
    const [programa] = await this.db
      .select({ id: programas.id })
      .from(programas)
      .where(eq(programas.personalSinPrograma, true))
      .limit(1);
    return programa?.id ?? null;
  }

  private async _obtenerPorId(id: string): Promise<UsuarioResponse> {
    const [fila] = await this.db
      .select(this._columnasUsuario())
      .from(usuarios)
      .innerJoin(roles, eq(usuarios.rolId, roles.id))
      .leftJoin(personal, eq(usuarios.personalId, personal.id))
      .where(eq(usuarios.id, id))
      .limit(1);

    if (!fila) throw new NotFoundException('Usuario no encontrado');
    return this._mapear(fila);
  }

  /**
   * Devuelve el `personal.id` que le corresponde a ese DNI, creando la ficha si
   * no existe. Los monitoristas no vienen en el Excel de RR. HH., así que
   * pedirles que se busquen en la planilla era pedir algo imposible: aquí la
   * ficha nace del alta de la cuenta, con el DNI y el nombre ya tipeados.
   *
   * Si el DNI ya está en `personal` se reutiliza esa ficha (el DNI es único) en
   * vez de duplicarla, salvo que pertenezca a otra cuenta: dos usuarios sobre el
   * mismo trabajador harían ambiguo quién firma.
   *
   * HT-08: la ficha es del programa de la cuenta. La que nace aquí lleva su
   * `programa_origen_id` (sin él contaba como del programa de la planilla
   * histórica, y un invitado de un demo aparecía en el personal de SM), y una
   * que ya existe solo se enlaza si es de ese mismo programa: el DNI es único
   * en toda la plataforma, así que una cuenta de un demo (o de otro programa)
   * no puede quedar enlazada al trabajador real de otro y firmar como él.
   */
  private async _resolverFichaPorDni(
    dni: string,
    nombres: string,
    apellidos: string,
    programaId: string | null,
    excluirUsuarioId?: string,
    db = this.db as UsuariosDb | UsuariosTransaction,
    rolDb = ROL_REQUIERE_PERSONAL,
  ): Promise<string> {
    if (!programaId) throw new BadRequestException('Selecciona una organización para registrar personal.');
    const dniNorm = dni.trim();
    if (!DNI_REGEX.test(dniNorm)) {
      throw new BadRequestException('El DNI debe ser numérico y tener entre 7 y 15 dígitos.');
    }

    const nombresNorm = nombres.trim().slice(0, 100);
    const apellidosNorm = apellidos.trim().slice(0, 100);

    const [ficha] = await db
      .select({
        id: personal.id,
        activo: personal.activo,
        cargo: personal.cargo,
        programaOrigenId: personal.programaOrigenId,
      })
      .from(personal)
      .where(and(eq(personal.dni, dniNorm), eq(personal.tenantId, programaId)))
      .limit(1);

    if (!ficha) {
      const [creada] = await db
        .insert(personal)
        .values({
          tenantId: programaId,
          dni: dniNorm,
          nombres: nombresNorm,
          apellidos: apellidosNorm,
          nombresCompletos: `${apellidosNorm}, ${nombresNorm}`.slice(0, 200),
          cargo: rolDb === 'supervisor' ? 'SUPERVISOR' : CARGO_MONITORISTA,
          activo: true,
          disponibilidad: 'disponible',
          programaOrigenId: programaId,
        })
        .onConflictDoNothing({ target: [personal.tenantId, personal.dni] })
        .returning({ id: personal.id });
      if (!creada) {
        throw new ConflictException(
          'El DNI acaba de registrarse. Intenta nuevamente.',
        );
      }
      return creada.id;
    }

    const duenio = ficha.programaOrigenId;
    if (duenio && duenio !== programaId) {
      throw new ConflictException(
        `El DNI ${dniNorm} es de un trabajador de otro programa: no se puede enlazar a una cuenta de este.`,
      );
    }

    const condicion = excluirUsuarioId
      ? and(eq(usuarios.personalId, ficha.id), ne(usuarios.id, excluirUsuarioId))
      : eq(usuarios.personalId, ficha.id);
    const [ocupado] = await db
      .select({ nombres: usuarios.nombres, apellidos: usuarios.apellidos })
      .from(usuarios)
      .where(and(condicion, isNotNull(usuarios.personalId)))
      .limit(1);
    if (ocupado) {
      throw new ConflictException(
        `El DNI ${dniNorm} ya está enlazado a la cuenta de ${nombrePersonal(ocupado)}.`,
      );
    }

    // Una ficha dada de baja se reactiva: si se le está creando cuenta, la
    // persona vuelve a estar operativa. El nombre solo se pisa en las fichas que
    // nacieron de este mismo flujo; las de RR. HH. mandan sobre lo que se tipee.
    const esFichaDePanel = ficha.cargo === CARGO_MONITORISTA || (rolDb === 'supervisor' && ficha.cargo === 'SUPERVISOR');
    await db
      .update(personal)
      .set({
        ...(ficha.activo ? {} : { activo: true, disponibilidad: 'disponible' as const }),
        ...(esFichaDePanel
          ? {
              nombres: nombresNorm,
              apellidos: apellidosNorm,
              nombresCompletos: `${apellidosNorm}, ${nombresNorm}`.slice(0, 200),
            }
          : {}),
        updatedAt: new Date().toISOString(),
      })
      .where(eq(personal.id, ficha.id));

    return ficha.id;
  }

  /**
   * 404 si no existe. Si quien llama no es el owner: 403 si el usuario es de
   * otro programa (`usuarios.programa_id`) o si es el owner — el owner está
   * adscrito a SM, y sin esto un administrador de SM podría cambiarle la
   * contraseña.
   */
  private async _exigirGestionable(id: string, actor: Actor | null, db: UsuariosDb | UsuariosTransaction = this.db) {
    const consulta = db
      .select({ programaId: usuarios.programaId, rolNombre: roles.nombre, activo: usuarios.activo,
        nombres: usuarios.nombres, apellidos: usuarios.apellidos, email: usuarios.email, personalId: usuarios.personalId })
      .from(usuarios)
      .innerJoin(roles, eq(usuarios.rolId, roles.id))
      .where(eq(usuarios.id, id))
      .limit(1);
    const [fila] = db === this.db ? await consulta : await consulta.for('update', { of: usuarios });
    if (!fila) throw new NotFoundException('Usuario no encontrado');
    if (actor === LLAMADA_INTERNA) {
      if (fila.programaId !== programaActual()?.id || fila.rolNombre !== ROL_REQUIERE_PERSONAL) {
        throw new NotFoundException('Monitorista no encontrado.');
      }
      return fila;
    }
    if (esOwner(actor)) return fila;
    if (fila.rolNombre === ROL_OWNER || !fila.programaId || !puedeAdministrarPrograma(actor, fila.programaId)) {
      throw new ForbiddenException('Solo puedes gestionar usuarios de tu propio proyecto.');
    }
    return fila;
  }

  private async _verificarEmailDisponible(email: string, excluirId?: string, db: UsuariosDb | UsuariosTransaction = this.db): Promise<void> {
    const condicion = excluirId
      ? and(eq(usuarios.email, email), ne(usuarios.id, excluirId))
      : eq(usuarios.email, email);
    const [existente] = await db.select({ id: usuarios.id }).from(usuarios).where(condicion).limit(1);
    if (existente) throw new ConflictException(`Ya existe un usuario con el email ${email}.`);
  }

  private async _resolverPrograma(codigo: string): Promise<{ id: string }> {
    const [programa] = await this.db
      .select({ id: programas.id })
      .from(programas)
      // Dentro de un demo, el código de su plantilla (p. ej. el 'SM' por
      // defecto de los altas) resuelve al propio demo (0073).
      .where(eq(programas.codigo, codigoProgramaEfectivo(codigo)))
      .limit(1);
    if (!programa) throw new NotFoundException(`Programa con código ${codigo} no encontrado`);
    return programa;
  }

  private async _resolverRolId(rolNombre: string): Promise<string> {
    const [rol] = await this.db.select({ id: roles.id }).from(roles).where(eq(roles.nombre, rolNombre)).limit(1);
    if (!rol) throw new NotFoundException(`Rol ${rolNombre} no encontrado`);
    return rol.id;
  }

  private _mapear(fila: {
    id: string;
    nombres: string;
    apellidos: string;
    email: string;
    activo: boolean;
    rolNombre: string;
    personalId: string | null;
    personalNombres: string | null;
    personalApellidos: string | null;
    personalDni: string | null;
  }): UsuarioResponse {
    const nombres = fila.nombres ?? '';
    const apellidos = fila.apellidos ?? '';
    return {
      id: fila.id,
      nombres,
      apellidos,
      nombre: [apellidos, nombres].filter(Boolean).join(', '),
      email: fila.email,
      activo: fila.activo,
      rol: rolDbAFrontend(fila.rolNombre),
      personalId: fila.personalId,
      personalNombre: fila.personalId
        ? nombrePersonal({ apellidos: fila.personalApellidos, nombres: fila.personalNombres })
        : null,
      personalDni: fila.personalDni,
    };
  }
}
