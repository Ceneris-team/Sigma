import { IdentidadService } from '../identidad/identidad.service';
import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import { PDFDocument } from 'pdf-lib';
import ExcelJS from 'exceljs';
import * as schema from '../../db/schema';
import { DB } from '../../db/tokens';
import { programaActual } from '../../common/programa-contexto';

/** La evidencia viaja en el archivo, no solo en la respuesta HTTP. */
export async function conservarDefinicionEnArchivo(
  buffer: Buffer,
  nombre: string,
  definicion: Record<string, unknown>,
): Promise<Buffer> {
  const json = JSON.stringify(definicion, null, 2);
  if (nombre.toLowerCase().endsWith('.pdf')) {
    const doc = await PDFDocument.load(buffer);
    await doc.attach(Buffer.from(json, 'utf8'), 'definicion-agente.json', {
      mimeType: 'application/json',
      description: `Definición del agente · versión ${String(definicion.version)}`,
    });
    doc.setKeywords([
      ...(doc.getKeywords()?.split(', ') ?? []),
      `SIGMA agente v${String(definicion.version)}`,
      String(definicion.versionId),
    ]);
    return Buffer.from(await doc.save());
  }
  if (nombre.toLowerCase().endsWith('.xlsx')) {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as never);
    const hoja =
      wb.getWorksheet('Definición del agente') ??
      wb.addWorksheet('Definición del agente');
    hoja.addRow([
      'SIGMA · definición del agente',
      `Versión ${String(definicion.version)}`,
    ]);
    for (const [clave, valor] of Object.entries(definicion))
      hoja.addRow([
        clave,
        typeof valor === 'object'
          ? JSON.stringify(valor)
          : typeof valor === 'string' ||
              typeof valor === 'number' ||
              typeof valor === 'boolean'
            ? String(valor)
            : '',
      ]);
    hoja.getColumn(1).width = 25;
    hoja.getColumn(2).width = 80;
    // No altera el área de impresión ni las celdas de la cadena oficial.
    hoja.state = 'veryHidden';
    return Buffer.from(await wb.xlsx.writeBuffer());
  }
  return buffer;
}

@Injectable()
export class VersionAgenteExportService {
  constructor(
    private readonly identidad: IdentidadService,
    @Inject(DB) private readonly db: PostgresJsDatabase<typeof schema>,
  ) {}
  async anotar(fichaId: string, buffer: Buffer, nombre: string) {
    const p = programaActual();
    if (!p) throw new NotFoundException('Ficha no encontrada.');
    const [f] = await this.db.execute(
      sql`SELECT agente_definicion AS definicion, datos_agente->'calculosVersionados' AS calculos
          FROM fichas_monitoreo WHERE id=${fichaId} AND tenant_id=${p.id}`,
    );
    if (!f?.definicion)
      throw new NotFoundException('Ficha o definición no encontrada.');
    return conservarDefinicionEnArchivo(
      await this.identidad.aplicar(buffer, nombre),
      nombre,
      {
        ...(f.definicion as Record<string, unknown>),
        ...(f.calculos ? { resultadosCalculo: f.calculos } : {}),
      },
    );
  }
}
