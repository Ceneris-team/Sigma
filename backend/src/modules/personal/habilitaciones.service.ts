import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { and, asc, eq, inArray } from 'drizzle-orm';
import { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import * as fs from 'fs';
import * as path from 'path';
import * as schema from '../../db/schema';
import { personal, usuarios } from '../../db/schema/auth';
import {
  personalHabilitaciones,
  tiposHabilitacion,
} from '../../db/schema/personal';
import { sedesMineras } from '../../db/schema/proyectos';
import { DB } from '../../db/tokens';
import { esUsuarioPlaceholder } from '../../common/usuario-sistema';
import type { GuardarHabilitacionDto } from './dto/guardar-habilitacion.dto';
import type { QueryHabilitacionesDto } from './dto/query-habilitaciones.dto';
import {
  calcularEstadoDesdeFecha,
  contarResumenHabilitaciones,
  evaluarAptoSede,
  type EstadoHabilitacion,
  type HabilitacionRegistro,
} from './habilitaciones.logic';

export interface HabilitacionDocumentoDto {
  id: string;
  tipoHabilitacionId: string;
  nombreDocumento: string;
  numeroRegistro: string;
  fechaEmision: string | null;
  fechaVencimiento: string | null;
  estado: EstadoHabilitacion;
  vigente: boolean;
  archivoPdfUrl: string | null;
  archivoPdfNombre: string | null;
  createdAt: string;
}

export interface SedeHabilitacionesDto {
  sedeMineraId: string;
  sedeNombre: string;
  ubicacion: string | null;
  habilitacionesActivas: number;
  aptoParaIngreso: boolean;
  motivoNoApto: string | null;
  documentoFaltanteOVencido: string | null;
  activas: HabilitacionDocumentoDto[];
  historial: HabilitacionDocumentoDto[];
}

export interface HabilitacionesPorPersonalDto {
  trabajador: {
    id: string;
    nombres: string;
    apellidos: string;
    dni: string;
    cargo: string | null;
  };
  resumen: {
    vigentes: number;
    porVencer: number;
    vencidas: number;
    sedesAptas: number;
  };
  sedes: SedeHabilitacionesDto[];
}

@Injectable()
export class HabilitacionesService {
  constructor(
    @Inject(DB)
    private readonly db: PostgresJsDatabase<typeof schema>,
  ) {}

  async getHabilitacionesPorPersonal(
    personalId: string,
    query: QueryHabilitacionesDto = {},
  ): Promise<HabilitacionesPorPersonalDto> {
    const trabajador = await this._assertPersonalExiste(personalId);

    const sedeFilter = query.sedeMineraId
      ? eq(sedesMineras.id, query.sedeMineraId)
      : eq(sedesMineras.activa, true);

    const sedes = await this.db
      .select({
        id: sedesMineras.id,
        nombre: sedesMineras.nombre,
        ubicacion: sedesMineras.ubicacion,
      })
      .from(sedesMineras)
      .where(sedeFilter)
      .orderBy(asc(sedesMineras.nombre));

    const sedeIds = sedes.map((s) => s.id);
    if (sedeIds.length === 0) {
      return this._respuestaVacia(trabajador);
    }

    const tipos = await this.db
      .select({
        id: tiposHabilitacion.id,
        sedeMineraId: tiposHabilitacion.sedeMineraId,
        nombre: tiposHabilitacion.nombre,
        descripcion: tiposHabilitacion.descripcion,
        obligatorio: tiposHabilitacion.obligatorio,
      })
      .from(tiposHabilitacion)
      .where(
        and(
          inArray(tiposHabilitacion.sedeMineraId, sedeIds),
          eq(tiposHabilitacion.activo, true),
        ),
      );

    const habRows = await this.db
      .select({
        id: personalHabilitaciones.id,
        tipoHabilitacionId: personalHabilitaciones.tipoHabilitacionId,
        fechaEmision: personalHabilitaciones.fechaEmision,
        fechaVencimiento: personalHabilitaciones.fechaVencimiento,
        estado: personalHabilitaciones.estado,
        archivoPdfUrl: personalHabilitaciones.archivoPdfUrl,
        archivoPdfNombre: personalHabilitaciones.archivoPdfNombre,
        vigente: personalHabilitaciones.vigente,
        createdAt: personalHabilitaciones.createdAt,
        tipoNombre: tiposHabilitacion.nombre,
        sedeMineraId: tiposHabilitacion.sedeMineraId,
      })
      .from(personalHabilitaciones)
      .innerJoin(
        tiposHabilitacion,
        eq(personalHabilitaciones.tipoHabilitacionId, tiposHabilitacion.id),
      )
      .where(
        and(
          eq(personalHabilitaciones.personalId, personalId),
          inArray(tiposHabilitacion.sedeMineraId, sedeIds),
        ),
      )
      .orderBy(asc(personalHabilitaciones.createdAt));

    const tiposPorSede = new Map<string, typeof tipos>();
    for (const t of tipos) {
      const lista = tiposPorSede.get(t.sedeMineraId) ?? [];
      lista.push(t);
      tiposPorSede.set(t.sedeMineraId, lista);
    }

    const habsPorSede = new Map<string, typeof habRows>();
    for (const h of habRows) {
      const lista = habsPorSede.get(h.sedeMineraId) ?? [];
      lista.push(h);
      habsPorSede.set(h.sedeMineraId, lista);
    }

    const sedesDto: SedeHabilitacionesDto[] = [];
    let totalActivasGlobal: HabilitacionRegistro[] = [];
    let sedesAptas = 0;

    for (const sede of sedes) {
      const tiposSede = tiposPorSede.get(sede.id) ?? [];
      if (tiposSede.length === 0) continue;

      const habsSede = habsPorSede.get(sede.id) ?? [];
      const activasRegistradas = habsSede
        .filter((h) => h.vigente)
        .map((h) => this._mapDocumento(h));
      const historial = habsSede
        .filter((h) => !h.vigente)
        .map((h) => this._mapDocumento(h));

      const activas = this._dedupeActivasPorTipo(
        this._completarDocumentosFaltantes(tiposSede, activasRegistradas),
      );

      const evalInput: HabilitacionRegistro[] = activas
        .filter((a) => !a.id.startsWith('sin-doc-'))
        .map((a) => ({
        id: a.id,
        tipoHabilitacionId: a.tipoHabilitacionId,
        estado: a.estado,
        vigente: a.vigente,
        fechaVencimiento: a.fechaVencimiento,
      }));

      const evaluacion = evaluarAptoSede(
        tiposSede.map((t) => ({
          id: t.id,
          nombre: t.nombre,
          obligatorio: t.obligatorio,
        })),
        evalInput,
      );

      if (evaluacion.apto) sedesAptas++;

      totalActivasGlobal = totalActivasGlobal.concat(evalInput);

      sedesDto.push({
        sedeMineraId: sede.id,
        sedeNombre: sede.nombre,
        ubicacion: sede.ubicacion,
        habilitacionesActivas: activasRegistradas.length,
        aptoParaIngreso: evaluacion.apto,
        motivoNoApto: evaluacion.motivo,
        documentoFaltanteOVencido: evaluacion.documentoFaltanteOVencido,
        activas,
        historial,
      });
    }

    const conteos = contarResumenHabilitaciones(totalActivasGlobal);

    return {
      trabajador: {
        id: trabajador.id,
        nombres: trabajador.nombres,
        apellidos: trabajador.apellidos,
        dni: trabajador.dni,
        cargo: trabajador.cargo,
      },
      resumen: {
        vigentes: conteos.vigentes,
        porVencer: conteos.porVencer,
        vencidas: conteos.vencidas,
        sedesAptas,
      },
      sedes: sedesDto,
    };
  }

  async crearHabilitacion(
    personalId: string,
    dto: GuardarHabilitacionDto,
    archivo: Express.Multer.File,
    usuarioId: string,
  ) {
    await this._assertPersonalExiste(personalId);
    const tipo = await this._assertTipoHabilitacion(dto.tipoHabilitacionId);

    const pdf = this._guardarPdf(personalId, archivo);
    const registradoPor = await this._resolverRegistradoPor(usuarioId);

    const [inserted] = await this.db
      .insert(personalHabilitaciones)
      .values({
        personalId,
        tipoHabilitacionId: dto.tipoHabilitacionId,
        fechaEmision: dto.fechaEmision,
        fechaVencimiento: dto.fechaVencimiento ?? null,
        archivoPdfUrl: pdf.url,
        archivoPdfNombre: pdf.nombre,
        vigente: true,
        registradoPor,
      })
      .returning();

    return this._mapDocumento({
      ...inserted,
      tipoNombre: tipo.nombre,
    });
  }

  /** Renueva: inserta nuevo vigente; trigger archiva el anterior */
  async renovarHabilitacion(
    personalId: string,
    habilitacionId: string,
    dto: GuardarHabilitacionDto,
    archivo: Express.Multer.File,
    usuarioId: string,
  ) {
    await this._assertPersonalExiste(personalId);

    const [anterior] = await this.db
      .select()
      .from(personalHabilitaciones)
      .where(
        and(
          eq(personalHabilitaciones.id, habilitacionId),
          eq(personalHabilitaciones.personalId, personalId),
          eq(personalHabilitaciones.vigente, true),
        ),
      )
      .limit(1);

    if (!anterior) {
      throw new NotFoundException(
        `Habilitación vigente ${habilitacionId} no encontrada para este trabajador.`,
      );
    }

    const tipoId = dto.tipoHabilitacionId ?? anterior.tipoHabilitacionId;
    const tipo = await this._assertTipoHabilitacion(tipoId);

    if (tipoId !== anterior.tipoHabilitacionId) {
      throw new BadRequestException(
        'La renovación debe corresponder al mismo tipo de habilitación.',
      );
    }

    return this.crearHabilitacion(personalId, dto, archivo, usuarioId);
  }

  private _mapDocumento(
    row: {
      id: string;
      tipoHabilitacionId: string;
      tipoNombre: string;
      fechaEmision: string;
      fechaVencimiento: string | null;
      estado: EstadoHabilitacion;
      archivoPdfUrl: string | null;
      archivoPdfNombre: string | null;
      vigente: boolean;
      createdAt: string;
    },
  ): HabilitacionDocumentoDto {
    return {
      id: row.id,
      tipoHabilitacionId: row.tipoHabilitacionId,
      nombreDocumento: row.tipoNombre,
      numeroRegistro: `REG-${row.id.replace(/-/g, '').slice(0, 8).toUpperCase()}`,
      fechaEmision: row.fechaEmision,
      fechaVencimiento: row.fechaVencimiento,
      estado: calcularEstadoDesdeFecha(row.fechaVencimiento),
      vigente: row.vigente,
      archivoPdfUrl: row.archivoPdfUrl,
      archivoPdfNombre: row.archivoPdfNombre,
      createdAt: row.createdAt,
    };
  }

  private async _assertPersonalExiste(personalId: string) {
    const [row] = await this.db
      .select({
        id: personal.id,
        dni: personal.dni,
        nombres: personal.nombres,
        apellidos: personal.apellidos,
        cargo: personal.cargo,
      })
      .from(personal)
      .where(and(eq(personal.id, personalId), eq(personal.activo, true)))
      .limit(1);

    if (!row) {
      throw new NotFoundException(`Trabajador con ID ${personalId} no encontrado.`);
    }
    return row;
  }

  private async _assertTipoHabilitacion(tipoId: string) {
    const [tipo] = await this.db
      .select({
        id: tiposHabilitacion.id,
        nombre: tiposHabilitacion.nombre,
        sedeMineraId: tiposHabilitacion.sedeMineraId,
        activo: tiposHabilitacion.activo,
      })
      .from(tiposHabilitacion)
      .where(eq(tiposHabilitacion.id, tipoId))
      .limit(1);

    if (!tipo || !tipo.activo) {
      throw new NotFoundException(`Tipo de habilitación ${tipoId} no encontrado.`);
    }
    return tipo;
  }

  private async _resolverRegistradoPor(usuarioId: string): Promise<string | null> {
    if (esUsuarioPlaceholder(usuarioId)) {
      const [u] = await this.db
        .select({ id: usuarios.id })
        .from(usuarios)
        .where(eq(usuarios.activo, true))
        .limit(1);
      return u?.id ?? null;
    }
    return usuarioId;
  }

  private _guardarPdf(
    personalId: string,
    archivo: Express.Multer.File,
  ): { url: string; nombre: string } {
    const uploadDir = path.join(process.cwd(), 'uploads', 'habilitaciones');
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }
    const nombreFinal = `${personalId}_${Date.now()}.pdf`;
    fs.writeFileSync(path.join(uploadDir, nombreFinal), archivo.buffer);
    return {
      url: `/uploads/habilitaciones/${nombreFinal}`,
      nombre: archivo.originalname || nombreFinal,
    };
  }

  /** Un ítem por tipo: prioriza registro real en BD sobre placeholder sin-doc */
  private _dedupeActivasPorTipo(
    activas: HabilitacionDocumentoDto[],
  ): HabilitacionDocumentoDto[] {
    const porTipo = new Map<string, HabilitacionDocumentoDto>();
    for (const a of activas) {
      if (!a.id.startsWith('sin-doc-')) {
        porTipo.set(a.tipoHabilitacionId, a);
      }
    }
    for (const a of activas) {
      if (a.id.startsWith('sin-doc-') && !porTipo.has(a.tipoHabilitacionId)) {
        porTipo.set(a.tipoHabilitacionId, a);
      }
    }
    return Array.from(porTipo.values());
  }

  private _completarDocumentosFaltantes(
    tiposSede: { id: string; nombre: string; obligatorio: boolean }[],
    activas: HabilitacionDocumentoDto[],
  ): HabilitacionDocumentoDto[] {
    const resultado = [...activas];
    for (const tipo of tiposSede.filter((t) => t.obligatorio)) {
      const existe = resultado.some((a) => a.tipoHabilitacionId === tipo.id);
      if (!existe) {
        resultado.push({
          id: `sin-doc-${tipo.id}`,
          tipoHabilitacionId: tipo.id,
          nombreDocumento: tipo.nombre,
          numeroRegistro: '—',
          fechaEmision: null,
          fechaVencimiento: null,
          estado: 'sin_documento',
          vigente: false,
          archivoPdfUrl: null,
          archivoPdfNombre: null,
          createdAt: new Date().toISOString(),
        });
      }
    }
    return resultado;
  }

  private _respuestaVacia(trabajador: {
    id: string;
    nombres: string;
    apellidos: string;
    dni: string;
    cargo: string | null;
  }): HabilitacionesPorPersonalDto {
    return {
      trabajador: {
        id: trabajador.id,
        nombres: trabajador.nombres,
        apellidos: trabajador.apellidos,
        dni: trabajador.dni,
        cargo: trabajador.cargo,
      },
      resumen: { vigentes: 0, porVencer: 0, vencidas: 0, sedesAptas: 0 },
      sedes: [],
    };
  }
}
