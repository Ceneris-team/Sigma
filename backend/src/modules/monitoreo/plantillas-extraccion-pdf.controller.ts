import {
  BadRequestException, Body, Controller, ForbiddenException, Get, HttpCode, HttpStatus,
  Param, ParseUUIDPipe, Patch, Post, Query, Req, UploadedFile, UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '../upload/multipart-seguro';
import type { Request } from 'express';
import { RequiereModuloEnEspacio } from '../../common/guards/modulo-activo.guard';
import { ROL_ADMINISTRADOR, ROL_OWNER } from '../../db/rbac-catalogo';
import type { JwtPayload } from '../auth/jwt-payload.interface';
import { ExtraerPlantillaPdfDto, GuardarPlantillaPdfDto } from './dto/plantilla-extraccion-pdf.dto';
import { MAX_BYTES_PDF_EQUIPO } from './extraccion-pdf';
import { PlantillasExtraccionPdfService } from './plantillas-extraccion-pdf.service';

type PeticionAutenticada = Request & { user: JwtPayload };

@RequiereModuloEnEspacio('campo')
@Controller('monitoreo/plantillas-extraccion-pdf')
export class PlantillasExtraccionPdfController {
  constructor(private readonly service: PlantillasExtraccionPdfService) {}

  @Get()
  listar(@Req() req: PeticionAutenticada) {
    this.exigirAdministrador(req.user);
    return this.service.listar();
  }

  @Post()
  crear(@Body() dto: GuardarPlantillaPdfDto, @Req() req: PeticionAutenticada) {
    this.exigirAdministrador(req.user);
    return this.service.guardar(dto);
  }

  @Patch(':id')
  actualizar(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: GuardarPlantillaPdfDto,
    @Req() req: PeticionAutenticada,
  ) {
    this.exigirAdministrador(req.user);
    return this.service.guardar(dto, id);
  }

  @Post('extraer')
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(FileInterceptor('pdf', { limits: { fileSize: MAX_BYTES_PDF_EQUIPO, files: 1, fields: 0 } }))
  extraer(@Query() dto: ExtraerPlantillaPdfDto, @UploadedFile() pdf?: Express.Multer.File) {
    if (!pdf?.buffer?.length) throw new BadRequestException('Selecciona el PDF exportado por el equipo.');
    return this.service.extraer(dto, pdf.buffer);
  }

  private exigirAdministrador(usuario: JwtPayload) {
    if (usuario.rolNombre !== ROL_ADMINISTRADOR && usuario.rolNombre !== ROL_OWNER) {
      throw new ForbiddenException('Solo un administrador puede configurar plantillas de extracción.');
    }
  }
}
