import {
  applyDecorators,
  CanActivate,
  ExecutionContext,
  Injectable,
  SetMetadata,
  UseGuards,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ConfiguracionEspacioService } from './configuracion-espacio.service';
import type { FormatoExport } from './reglas-configuracion';

const FORMATO_EXPORT_KEY = 'formatoExport';

/**
 * Regla dura del preset (Fase 2, tarea 6) en un endpoint de exportación de
 * ficha: el motor pdf_descriptor exporta PDF, excel_plantilla exporta Excel. Si la ficha (`:id`) es de un
 * programa con el otro preset, responde 422 en vez de generar el archivo.
 *
 * `formato` es el formato PRIMARIO: el PDF de excel_plantilla es el derivado de su Excel,
 * así que sus endpoints `*-pdf` se marcan 'excel'.
 *
 * El módulo del controlador debe importar ConfiguracionEspacioModule.
 */
export function FormatoExport(formato: FormatoExport) {
  return applyDecorators(SetMetadata(FORMATO_EXPORT_KEY, formato), UseGuards(PresetExportGuard));
}

@Injectable()
export class PresetExportGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly configuracion: ConfiguracionEspacioService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const formato = this.reflector.get<FormatoExport | undefined>(FORMATO_EXPORT_KEY, context.getHandler());
    if (!formato) return true;

    const fichaId: unknown = context.switchToHttp().getRequest().params?.id;
    // Un id mal formado lo rechaza el ParseUUIDPipe del handler con su 400.
    if (typeof fichaId !== 'string' || !/^[0-9a-f-]{36}$/i.test(fichaId)) return true;

    await this.configuracion.validarFormatoExportDeFicha(fichaId, formato);
    return true;
  }
}
