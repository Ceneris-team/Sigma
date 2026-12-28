import { LecturaFicha } from '../upload/lectura-ficha.decorator';
import { UseInterceptors } from '@nestjs/common';
import { MedirCadenaPdfInterceptor } from '../../pdf-worker/medir-cadena.interceptor';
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
  Header,
  NotFoundException,
} from '@nestjs/common';
import { Matches } from 'class-validator';
import { RequiereModulo } from '../../common/guards/modulo-activo.guard';
import type { Response } from 'express';
import { CadenasCustodiaService } from './cadenas-custodia.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PermisosGuard, RequierePermiso } from '../../common/guards/permisos.guard';
import { Public } from '../auth/decorators/public.decorator';
import { PATRON_TOKEN_VERIFICACION } from './integridad-pdf';

@UseGuards(JwtAuthGuard)
@RequiereModulo('cadenas')
@Controller('cadenas-custodia')
export class CadenasCustodiaController {
  constructor(private readonly service: CadenasCustodiaService) {}

  @Get('proyecto/:proyectoId')
  @RequiereModulo('cadenas', 'campo')
  listarPorProyecto(@Param('proyectoId', ParseUUIDPipe) proyectoId: string) {
    return this.service.listarPorProyecto(proyectoId);
  }

  @Get(':id')
  obtener(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.obtener(id);
  }

  @Post('generar')
  @UseInterceptors(MedirCadenaPdfInterceptor)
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
  @RequiereModulo('cadenas', 'campo')
  @UseGuards(PermisosGuard)
  @RequierePermiso('campo', 'fichas_revisar')
  @HttpCode(HttpStatus.OK)
  async firmar(@Param('id', ParseUUIDPipe) id: string, @Request() req: any) {
    const usuarioId = req.user?.sub ?? null;
    return this.service.firmar(id, usuarioId);
  }

  @Get(':id/descargar')
  @LecturaFicha()
  @RequiereModulo('cadenas', 'campo')
  async descargar(@Param('id', ParseUUIDPipe) id: string, @Res() res: Response) {
    const { buffer, fileName } = await this.service.descargarPdf(id);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Cache-Control', 'private, no-store');
    res.attachment(fileName);
    res.send(buffer);
  }
}

class VerificarDocumentoDto {
  @Matches(/^[a-f0-9]{64}$/i)
  sha256: string;
}

@Controller('verificar-documento')
export class VerificarDocumentoController {
  constructor(private readonly service: CadenasCustodiaService) {}

  @Public()
  @Post(':token')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  verificar(@Param('token') token: string, @Body() body: VerificarDocumentoDto) {
    if (!PATRON_TOKEN_VERIFICACION.test(token)) {
      throw new NotFoundException('El código de verificación no está disponible.');
    }
    return this.service.verificarIntegridad(token, body.sha256);
  }
}
