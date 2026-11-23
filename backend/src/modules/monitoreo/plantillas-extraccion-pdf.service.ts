import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { and, asc, eq } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import { programaIdParaNuevo } from '../../common/programa-contexto';
import * as schema from '../../db/schema';
import { DB } from '../../db/tokens';
import type { ExtraerPlantillaPdfDto, GuardarPlantillaPdfDto } from './dto/plantilla-extraccion-pdf.dto';
import { aplicarReglasPdf, detectarPlantilla, leerTextoPdf, normalizarIdentificador } from './extraccion-pdf';
import { MonitoreoFichaDinamicaService } from './monitoreo-ficha-dinamica.service';

const { plantillasExtraccionPdf: plantillas } = schema;

@Injectable()
export class PlantillasExtraccionPdfService {
  constructor(
    @Inject(DB) private readonly db: PostgresJsDatabase<typeof schema>,
    private readonly fichas: MonitoreoFichaDinamicaService,
  ) {}

  listar() {
    return this.db.select({
      id: plantillas.id,
      agenteId: plantillas.agenteId,
      marca: plantillas.marca,
      modelo: plantillas.modelo,
      identificadores: plantillas.identificadores,
      separadorDecimal: plantillas.separadorDecimal,
      reglas: plantillas.reglas,
      activa: plantillas.activa,
    }).from(plantillas).where(eq(plantillas.tenantId, programaIdParaNuevo()))
      .orderBy(asc(plantillas.marca), asc(plantillas.modelo));
  }

  async guardar(dto: GuardarPlantillaPdfDto, id?: string) {
    const tenantId = programaIdParaNuevo();
    const { formulario } = await this.fichas.obtenerDefinicion(dto.agenteId);
    const claves = new Set(formulario.secciones.flatMap((s) => s.campos).map((campo) => campo.clave));
    const marca = dto.marca.trim();
    const modelo = dto.modelo.trim();
    const identificadores = dto.identificadores.map((valor) => valor.trim());
    if (![marca, modelo, ...identificadores].every(normalizarIdentificador)) {
      throw new BadRequestException('La marca, el modelo y los identificadores deben contener letras o números.');
    }
    const reglas = dto.reglas.map((regla) => ({ ...regla, rotulo: regla.rotulo.trim() }));
    if (reglas.some((regla) => !regla.rotulo || /[\r\n]/.test(regla.rotulo) || !claves.has(regla.campo))) {
      throw new BadRequestException('Cada regla necesita un rótulo de una línea y un campo del formulario publicado.');
    }
    if (new Set(reglas.map((regla) => regla.campo)).size !== reglas.length) {
      throw new BadRequestException('Configura una sola regla de extracción por campo.');
    }
    const valores = {
      agenteId: dto.agenteId, marca, modelo, identificadores, reglas,
      separadorDecimal: dto.separadorDecimal, activa: dto.activa, actualizadoEn: new Date().toISOString(),
    };
    try {
      const [guardada] = id
        ? await this.db.update(plantillas).set(valores)
          .where(and(eq(plantillas.tenantId, tenantId), eq(plantillas.id, id))).returning({ id: plantillas.id })
        : await this.db.insert(plantillas).values({ ...valores, tenantId }).returning({ id: plantillas.id });
      if (!guardada) throw new NotFoundException('Plantilla no encontrada en este espacio.');
      return guardada;
    } catch (e) {
      const error = e as { code?: string; cause?: { code?: string } };
      if (error.code === '23505' || error.cause?.code === '23505') {
        throw new ConflictException('Ya existe una plantilla para esta marca y modelo en el agente.');
      }
      throw e;
    }
  }

  async extraer(dto: ExtraerPlantillaPdfDto, buffer: Buffer) {
    const { formulario } = await this.fichas.formularioParaGuardar(dto);
    const configuradas = await this.db.select().from(plantillas).where(and(
      eq(plantillas.tenantId, programaIdParaNuevo()),
      eq(plantillas.agenteId, dto.agenteId),
      eq(plantillas.activa, true),
    ));
    if (!configuradas.length) {
      throw new NotFoundException('Este agente aún no tiene plantillas activas de extracción PDF.');
    }
    const texto = await leerTextoPdf(buffer);
    const plantilla = detectarPlantilla(texto, configuradas);
    return {
      plantilla: { id: plantilla.id, marca: plantilla.marca, modelo: plantilla.modelo },
      ...aplicarReglasPdf(texto, plantilla.reglas, plantilla.separadorDecimal, formulario),
    };
  }
}
