import {
  Controller,
  Get,
  Post,
  Param,
  Body,
  Res,
  Request,
  UseGuards,
  ParseUUIDPipe,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { RequiereModulo } from '../../common/guards/modulo-activo.guard';
import type { Response } from 'express';
import { CadenasCustodiaService } from './cadenas-custodia.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';

@UseGuards(JwtAuthGuard)
@RequiereModulo('cadenas')
@Controller('cadenas-custodia')
export class CadenasCustodiaController {
  constructor(private readonly service: CadenasCustodiaService) {}

  @Get('proyecto/:proyectoId')
  listarPorProyecto(@Param('proyectoId', ParseUUIDPipe) proyectoId: string) {
    return this.service.listarPorProyecto(proyectoId);
  }

  @Get(':id')
  obtener(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.obtener(id);
  }

  @Post('generar')
  @HttpCode(HttpStatus.CREATED)
  async generar(
    @Body() body: { proyectoId: string; agenteId: string; periodoInicio: string; periodoFin: string },
    @Request() req: any,
  ) {
    const usuarioId = req.user?.sub ?? null;
    return this.service.generar({
      proyectoId: body.proyectoId,
      agenteId: body.agenteId,
      periodoInicio: body.periodoInicio,
      periodoFin: body.periodoFin,
      usuarioId,
    });
  }

  @Post(':id/firmar')
  @HttpCode(HttpStatus.OK)
  async firmar(@Param('id', ParseUUIDPipe) id: string, @Request() req: any) {
    const usuarioId = req.user?.sub ?? null;
    return this.service.firmar(id, usuarioId);
  }

  @Get(':id/descargar')
  async descargar(@Param('id', ParseUUIDPipe) id: string, @Res() res: Response) {
    const { buffer, fileName } = await this.service.descargarPdf(id);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    res.send(buffer);
  }
}
