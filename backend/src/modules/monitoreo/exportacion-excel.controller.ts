/**
 * HU-35: endpoints de la exportación Excel por agente de la Base de Datos.
 *
 * Viven bajo /monitoreo/base-datos/... como el resto de la Base de Datos, con
 * los mismos guardas (módulo `base_datos`, sesión y permiso de revisar
 * fichas) más el rol: los de la Base de Datos y quien administra el espacio.
 */
import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Request,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { RequiereModulo } from '../../common/guards/modulo-activo.guard';
import {
  PermisosGuard,
  RequierePermiso,
} from '../../common/guards/permisos.guard';
import {
  ROL_ADMINISTRADOR,
  ROL_OWNER,
  ROLES_BASE_DATOS,
} from '../../db/rbac-catalogo';
import { RequiereAuth } from '../auth/decorators/public.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import {
  ExportacionExcelService,
  type SolicitudExportacion,
} from './exportacion-excel.service';

/** Configuran columnas por agente y piden exportaciones. */
export const ROLES_EXPORTACION_BASE_DATOS = [
  ...ROLES_BASE_DATOS,
  ROL_OWNER,
  ROL_ADMINISTRADOR,
];

interface PeticionAutenticada {
  user?: { sub?: string; rolNombre?: string };
}

function exigirRol(req: PeticionAutenticada): void {
  if (!ROLES_EXPORTACION_BASE_DATOS.includes(req.user?.rolNombre ?? '')) {
    throw new ForbiddenException(
      'No tienes acceso a la exportación de la Base de Datos.',
    );
  }
}

const usuario = (req: PeticionAutenticada) => req.user?.sub ?? null;

@RequiereModulo('base_datos')
@Controller('monitoreo/base-datos')
@RequiereAuth()
@UseGuards(JwtAuthGuard, PermisosGuard)
@RequierePermiso('campo', 'fichas_revisar')
export class ExportacionExcelController {
  constructor(private readonly exportaciones: ExportacionExcelService) {}

  /** Agentes, sedes, monitoristas, estados y catálogo de columnas. */
  @Get('exportacion/opciones')
  opciones(@Request() req: PeticionAutenticada) {
    exigirRol(req);
    return this.exportaciones.opciones();
  }

  @Get('columnas/:agenteId')
  columnas(
    @Param('agenteId', ParseUUIDPipe) agenteId: string,
    @Request() req: PeticionAutenticada,
  ) {
    exigirRol(req);
    return this.exportaciones.obtenerColumnas(agenteId);
  }

  @Put('columnas/:agenteId')
  guardarColumnas(
    @Param('agenteId', ParseUUIDPipe) agenteId: string,
    @Body() dto: { columnas?: unknown },
    @Request() req: PeticionAutenticada,
  ) {
    exigirRol(req);
    return this.exportaciones.guardarColumnas(
      agenteId,
      dto?.columnas,
      usuario(req),
    );
  }

  /** Vuelve al layout completo auditado. */
  @Delete('columnas/:agenteId')
  restablecerColumnas(
    @Param('agenteId', ParseUUIDPipe) agenteId: string,
    @Request() req: PeticionAutenticada,
  ) {
    exigirRol(req);
    return this.exportaciones.restablecerColumnas(agenteId);
  }

  /** Encola y responde al instante (202): el Excel se genera en segundo plano. */
  @Post('exportaciones')
  @HttpCode(HttpStatus.ACCEPTED)
  solicitar(
    @Body() dto: SolicitudExportacion,
    @Request() req: PeticionAutenticada,
  ) {
    exigirRol(req);
    return this.exportaciones.solicitar(dto ?? {}, usuario(req));
  }

  @Get('exportaciones')
  listar(@Request() req: PeticionAutenticada) {
    exigirRol(req);
    return this.exportaciones.listar(usuario(req));
  }

  @Post('exportaciones/:id/aviso-visto')
  @HttpCode(HttpStatus.OK)
  avisoVisto(
    @Param('id', ParseUUIDPipe) id: string,
    @Request() req: PeticionAutenticada,
  ) {
    exigirRol(req);
    return this.exportaciones.marcarAvisoVisto(id, usuario(req));
  }

  @Get('exportaciones/:id/descargar')
  async descargar(
    @Param('id', ParseUUIDPipe) id: string,
    @Request() req: PeticionAutenticada,
    @Res() res: Response,
  ) {
    exigirRol(req);
    const { ruta, nombre } = await this.exportaciones.archivoParaDescargar(id);
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader('Content-Disposition', `attachment; filename="${nombre}"`);
    res.sendFile(ruta);
  }
}
