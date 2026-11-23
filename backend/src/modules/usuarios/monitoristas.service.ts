import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { existsSync } from 'fs';
import { codigoProgramaEfectivo, filtroPrograma, programaActual, programaIdParaNuevo } from '../../common/programa-contexto';
import { join } from 'path';
import { and, eq } from 'drizzle-orm';
import { PostgresJsDatabase } from 'drizzle-orm/postgres-js';

import * as schema from '../../db/schema';
import { personal, roles, usuarios } from '../../db/schema/auth';
import { programas } from '../../db/schema/proyectos';
import { DB } from '../../db/tokens';
import {
  eliminarFirmaUsuarioArchivo,
  guardarFirmaUsuario,
} from '../auth/usuario-firma.util';
import { CreateMonitoristaDto } from './dto/create-monitorista.dto';
import { UpdateMonitoristaDto } from './dto/update-monitorista.dto';
import { LLAMADA_INTERNA, UsuariosService } from './usuarios.service';

/** Rol (nombre en BD) de los monitoristas de campo. */
const ROL_MONITORISTA = 'monitorista';

/** Sin `programa` explícito, el de la petición: no hay un programa por defecto cableado. */
function programaPorDefecto(): string {
  const codigo = programaActual()?.codigo;
  if (!codigo) throw new BadRequestException('Indica el programa o entra desde un espacio.');
  return codigo;
}

/** Firmas versionadas en `uploads/firmas_monitoristas`, cuyo archivo lleva el
 *  nombre de la persona. Espejo de
 *  `frontend/app/(dashboard)/campo/firmas-predefinidas.ts` y de
 *  `CadenasCustodiaService.MONITORISTAS_PREDEFINIDOS`: si se agrega una firma
 *  nueva hay que sumarla en los tres sitios. */
const MONITORISTAS_PREDEFINIDOS = [
  { archivo: 'Israel Curipuri.jpeg', nombres: 'Israel', apellidos: 'Curipuri' },
  { archivo: 'Jim Rodriguez.jpeg', nombres: 'Jim', apellidos: 'Rodriguez' },
  { archivo: 'Vladimir Puma.jpeg', nombres: 'Vladimir', apellidos: 'Puma' },
];

export interface MonitoristaAdminItem {
  id: string;
  nombres: string;
  apellidos: string;
  /** "Apellidos, Nombres" — el formato con el que se lista al personal. */
  nombreCompleto: string;
  email: string;
  activo: boolean;
  hibrido: boolean;
  personalId: string | null;
  dni: string | null;
  cargo: string | null;
  areaNombre: string | null;
  disponibilidad: string | null;
  /** Firma que el propio monitorista registró (`usuarios.firma_imagen_url`). */
  firmaImagenUrl: string | null;
  /** Respaldo: imagen versionada en el servidor cuyo archivo lleva su nombre. */
  firmaPredefinidaUrl: string | null;
}

function tokenizarNombrePersona(s: string): string[] {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/,/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
}

/** Empata al monitorista con su firma versionada comparando palabras completas:
 *  tolera un apellido de más en la ficha ("Puma" vs "Puma Sandoval") sin
 *  confundir a dos personas que solo comparten el nombre de pila. */
function resolverFirmaPredefinida(nombreCompleto: string): string | null {
  const tokensReal = new Set(tokenizarNombrePersona(nombreCompleto));
  const match = MONITORISTAS_PREDEFINIDOS.find((m) =>
    tokenizarNombrePersona(`${m.nombres} ${m.apellidos}`).every((t) =>
      tokensReal.has(t),
    ),
  );
  if (!match) return null;
  if (
    !existsSync(
      join(process.cwd(), 'uploads', 'firmas_monitoristas', match.archivo),
    )
  )
    return null;
  return `/uploads/firmas_monitoristas/${match.archivo}`;
}

/**
 * Panel "Administrar monitoristas" del dashboard de San Martín: la líder de
 * campo ve a sus monitoristas con los datos de su cuenta y de su ficha de
 * personal, corrige esos campos y gestiona la imagen de firma con la que cierran
 * las fichas de campo.
 */
@Injectable()
export class MonitoristasService {
  constructor(
    @Inject(DB)
    private readonly db: PostgresJsDatabase<typeof schema>,
    private readonly usuariosService: UsuariosService,
  ) {}

  async listar(programaCodigo?: string): Promise<MonitoristaAdminItem[]> {
    const programaId = await this._resolverProgramaId(
      programaCodigo ?? programaPorDefecto(),
    );

    const filas = await this.db
      .select(this._columnas())
      .from(usuarios)
      .innerJoin(roles, eq(usuarios.rolId, roles.id))
      .leftJoin(personal, eq(usuarios.personalId, personal.id))
      .where(
        and(
          eq(roles.nombre, ROL_MONITORISTA),
          eq(usuarios.programaId, programaId),
        ),
      )
      .orderBy(usuarios.apellidos, usuarios.nombres);

    return filas.map((f) => this._mapear(f));
  }

  /**
   * Alta de un monitorista de campo. El rol lo fija el panel (`monitorista`),
   * así que este endpoint no sirve para crear cuentas con más privilegios que
   * quien lo llama; el cargo de la ficha lo pone `UsuariosService` (MONITORISTA)
   * y no se pide en el formulario. El DNI es obligatorio: sin ficha de
   * `personal` la cuenta entraría al sistema pero no podría asignarse al equipo
   * de un proyecto.
   */
  async crear(dto: CreateMonitoristaDto, auditorId: string | null = null): Promise<MonitoristaAdminItem> {
    if (dto.programa && codigoProgramaEfectivo(dto.programa) !== programaPorDefecto()) {
      throw new BadRequestException('Selecciona el espacio al que pertenece el monitorista.');
    }
    const { id } = await this.usuariosService.crear({
      apellidos: dto.apellidos,
      nombres: dto.nombres,
      email: dto.email,
      contrasena: dto.contrasena,
      rol: ROL_MONITORISTA,
      dni: dto.dni,
      programa: dto.programa ?? programaPorDefecto(),
    }, LLAMADA_INTERNA, auditorId);

    return this._obtenerPorId(id);
  }

  async actualizar(
    id: string,
    dto: UpdateMonitoristaDto,
    auditorId: string | null = null,
  ): Promise<MonitoristaAdminItem> {
    await this._verificarEsMonitorista(id);

    // La cuenta (nombres, apellidos, email y el enlace por DNI con `personal`)
    // se delega para no duplicar aquí las validaciones de email repetido ni la
    // creación/reutilización de la ficha a partir del DNI.
    await this.usuariosService.actualizar(id, {
      nombres: dto.nombres,
      apellidos: dto.apellidos,
      email: dto.email,
      activo: dto.activo,
      ...(dto.dni !== undefined ? { dni: dto.dni } : {}),
    }, LLAMADA_INTERNA, auditorId);

    // Después de actualizar la cuenta: si venía un DNI nuevo, el `personalId`
    // que hay que tocar es el que acaba de quedar enlazado.
    const cambiosFicha = {
      ...(dto.cargo !== undefined ? { cargo: dto.cargo?.trim() || null } : {}),
      ...(dto.areaNombre !== undefined
        ? { areaNombre: dto.areaNombre?.trim() || null }
        : {}),
    };
    if (Object.keys(cambiosFicha).length > 0) {
      const personalId = await this._obtenerPersonalId(id);
      if (personalId) {
        await this.db.transaction(async (tx) => {
          const pertenencia = and(eq(personal.id, personalId), filtroPrograma(personal.tenantId));
          const campos = { cargo: personal.cargo, areaNombre: personal.areaNombre };
          const [antes] = await tx.select(campos).from(personal).where(pertenencia).for('update');
          if (!antes) return;
          const [despues] = await tx.update(personal).set({ ...cambiosFicha, updatedAt: new Date().toISOString() })
            .where(pertenencia).returning(campos);
          await tx.insert(schema.auditoriaAcciones).values({
            usuarioId: auditorId, accion: 'personal_maestro.modificar', tablaAfectada: 'personal', registroId: personalId,
            datosAntes: antes, datosDespues: { ...despues, programaId: programaIdParaNuevo() },
          });
        });
      }
    }

    return this._obtenerPorId(id);
  }

  /** Baja lógica con conservación de cuenta, firma y ficha de personal. */
  async eliminar(id: string, auditorId: string | null = null): Promise<{ id: string }> {
    await this._verificarEsMonitorista(id);
    await this.usuariosService.eliminar(id, LLAMADA_INTERNA, auditorId);
    return { id };
  }

  async guardarFirma(
    id: string,
    imagenBase64: string,
  ): Promise<MonitoristaAdminItem> {
    await this._verificarEsMonitorista(id);
    const url = guardarFirmaUsuario(imagenBase64, id);
    await this.db
      .update(usuarios)
      .set({ firmaImagenUrl: url, updatedAt: new Date().toISOString() })
      .where(eq(usuarios.id, id));
    return this._obtenerPorId(id);
  }

  async eliminarFirma(id: string): Promise<MonitoristaAdminItem> {
    await this._verificarEsMonitorista(id);
    const [fila] = await this.db
      .select({ firmaImagenUrl: usuarios.firmaImagenUrl })
      .from(usuarios)
      .where(eq(usuarios.id, id))
      .limit(1);
    eliminarFirmaUsuarioArchivo(fila?.firmaImagenUrl ?? null);
    await this.db
      .update(usuarios)
      .set({ firmaImagenUrl: null, updatedAt: new Date().toISOString() })
      .where(eq(usuarios.id, id));
    return this._obtenerPorId(id);
  }

  private _columnas() {
    return {
      id: usuarios.id,
      nombres: usuarios.nombres,
      apellidos: usuarios.apellidos,
      email: usuarios.email,
      activo: usuarios.activo,
      hibrido: usuarios.hibrido,
      firmaImagenUrl: usuarios.firmaImagenUrl,
      personalId: usuarios.personalId,
      dni: personal.dni,
      cargo: personal.cargo,
      areaNombre: personal.areaNombre,
      disponibilidad: personal.disponibilidad,
    };
  }

  private async _obtenerPorId(id: string): Promise<MonitoristaAdminItem> {
    const [fila] = await this.db
      .select(this._columnas())
      .from(usuarios)
      .leftJoin(personal, eq(usuarios.personalId, personal.id))
      .where(eq(usuarios.id, id))
      .limit(1);
    if (!fila) throw new NotFoundException('Monitorista no encontrado');
    return this._mapear(fila);
  }

  private async _obtenerPersonalId(usuarioId: string): Promise<string | null> {
    const [fila] = await this.db
      .select({ personalId: usuarios.personalId })
      .from(usuarios)
      .where(eq(usuarios.id, usuarioId))
      .limit(1);
    return fila?.personalId ?? null;
  }

  /** El panel solo administra monitoristas: apuntar a otra cuenta desde fuera de
   *  la UI sería una vía lateral para editar, por ejemplo, a un administrador. */
  private async _verificarEsMonitorista(id: string): Promise<void> {
    const [fila] = await this.db
      .select({ rolNombre: roles.nombre })
      .from(usuarios)
      .innerJoin(roles, eq(usuarios.rolId, roles.id))
      .where(and(eq(usuarios.id, id), filtroPrograma(usuarios.programaId)))
      .limit(1);
    if (!fila) throw new NotFoundException('Monitorista no encontrado');
    if (fila.rolNombre !== ROL_MONITORISTA) {
      throw new BadRequestException(
        'Este panel solo administra cuentas con rol Monitorista de campo.',
      );
    }
  }

  private async _resolverProgramaId(codigo: string): Promise<string> {
    const [programa] = await this.db
      .select({ id: programas.id })
      .from(programas)
      .where(eq(programas.codigo, codigoProgramaEfectivo(codigo)))
      .limit(1);
    if (!programa)
      throw new NotFoundException(
        `Programa con código ${codigo} no encontrado`,
      );
    return programa.id;
  }

  private _mapear(fila: {
    id: string;
    nombres: string;
    apellidos: string;
    email: string;
    activo: boolean;
    hibrido: boolean;
    firmaImagenUrl: string | null;
    personalId: string | null;
    dni: string | null;
    cargo: string | null;
    areaNombre: string | null;
    disponibilidad: string | null;
  }): MonitoristaAdminItem {
    const nombres = fila.nombres ?? '';
    const apellidos = fila.apellidos ?? '';
    const nombreCompleto = [apellidos, nombres].filter(Boolean).join(', ');
    return {
      id: fila.id,
      nombres,
      apellidos,
      nombreCompleto,
      email: fila.email,
      activo: fila.activo,
      hibrido: fila.hibrido,
      personalId: fila.personalId,
      dni: fila.dni,
      cargo: fila.cargo,
      areaNombre: fila.areaNombre,
      disponibilidad: fila.disponibilidad,
      firmaImagenUrl: fila.firmaImagenUrl,
      firmaPredefinidaUrl: resolverFirmaPredefinida(`${nombres} ${apellidos}`),
    };
  }
}
