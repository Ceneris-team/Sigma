import {
  Controller,
  Get,
  Post,
  Param,
  Query,
  Body,
  UploadedFile,
  UseInterceptors,
  ParseUUIDPipe,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { CrearEquipoDto } from './dto/crear-equipo.dto';
import { EquiposService } from './equipos.service';
import { EquipoQueryDto } from './dto/equipo-query.dto';
import { CargarCertificadoDto } from './dto/cargar-certificado.dto';
import { PdfFilePipe } from './pipes/pdf-file.pipe';

// TODO: descomentar cuando el módulo de auth esté listo
// import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
// import { UseGuards } from '@nestjs/common';
import {
  PermisosGuard,
  RequierePermiso,
} from '../../common/guards/permisos.guard';

@Controller('equipos')
// @UseGuards(JwtAuthGuard, PermisosGuard)
export class EquiposController {
  constructor(private readonly equiposService: EquiposService) {}

  // GET /equipos
  @Get()
  // @RequierePermiso('equipos', 'ver')
  listar(@Query() query: EquipoQueryDto) {
    return this.equiposService.listar(query);
  }
  @Get('tipos')
  listarTipos() {
    return this.equiposService.listarTipos();
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  crearEquipo(@Body() dto: CrearEquipoDto) {
    const usuarioId = '11111111-0001-0001-0001-000000000001';
    return this.equiposService.crearEquipo(dto, usuarioId);
  }
  // GET /equipos/:id
  @Get(':id')
  // @RequierePermiso('equipos', 'ver')
  obtenerPorId(@Param('id', ParseUUIDPipe) id: string) {
    return this.equiposService.obtenerPorId(id);
  }

  // GET /equipos/:id/certificados
  @Get(':id/certificados')
  // @RequierePermiso('equipos', 'ver')
  getHistorial(@Param('id', ParseUUIDPipe) id: string) {
    return this.equiposService.getHistorialCertificados(id);
  }

  // GET /equipos/:id/certificados/vigente
  @Get(':id/certificados/vigente')
  // @RequierePermiso('equipos', 'ver')
  getCertificadoVigente(@Param('id', ParseUUIDPipe) id: string) {
    return this.equiposService.getCertificadoVigente(id);
  }

  // POST /equipos/:id/certificados
  // Solo soporte_tecnico tendrá el permiso equipos.calibracion_cargar
  @Post(':id/certificados')
  // @RequierePermiso('equipos', 'calibracion_cargar')
  @HttpCode(HttpStatus.CREATED)
  @UseInterceptors(
    FileInterceptor('archivo', {
      storage: memoryStorage(),
      limits: { fileSize: 10 * 1024 * 1024 },
    }),
  )
  cargarCertificado(
    @Param('id', ParseUUIDPipe) equipoId: string,
    @Body() dto: CargarCertificadoDto,
    @UploadedFile(new PdfFilePipe()) archivo: Express.Multer.File,
  ) {
    // TODO: reemplazar por req.user.sub cuando auth esté listo
    const usuarioId = '11111111-0001-0001-0001-000000000001';
    return this.equiposService.cargarCertificado(
      equipoId,
      dto,
      archivo,
      usuarioId,
    );
  }
}