import {
  Controller,
  Get,
  Post,
  Patch,
  Param,
  Body,
  Query,
  Request,
  ParseUUIDPipe,
  HttpCode,
  HttpStatus,
  BadRequestException,
} from '@nestjs/common';
import { RequiereModulo } from '../../common/guards/modulo-activo.guard';
import { ComercialService } from './comercial.service';
import {
  ActualizarEstadoOportunidadDto,
  ConvertirOportunidadDto,
  CrearOportunidadDto,
} from './dto/oportunidad.dto';

@RequiereModulo('comercial')
@Controller('comercial')
export class ComercialController {
  constructor(private readonly comercialService: ComercialService) {}

  @Get('pipeline')
  listarPipeline() {
    return this.comercialService.listarOportunidades();
  }

  @Post('pipeline')
  @HttpCode(HttpStatus.CREATED)
  crearPipeline(@Body() dto: CrearOportunidadDto, @Request() req: { user?: { sub?: string } }) {
    const usuarioId = req.user?.sub ?? null;
    return this.comercialService.crearOportunidad(dto, usuarioId);
  }

  @Patch('pipeline/:id/estado')
  actualizarEstado(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ActualizarEstadoOportunidadDto,
  ) {
    return this.comercialService.actualizarEstado(id, dto);
  }

  @Post('pipeline/:id/convertir')
  @HttpCode(HttpStatus.OK)
  convertirEnProyecto(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ConvertirOportunidadDto,
    @Request() req: { user?: { sub?: string } },
  ) {
    const usuarioId = req.user?.sub ?? null;
    return this.comercialService.convertirEnProyecto(id, dto, usuarioId);
  }

  @Get('capacidad-operativa')
  capacidadOperativa(
    @Query('fecha') fecha: string,
    @Query('tipoServicio') tipoServicio?: string,
    @Query('puntosEstimados') puntosEstimados?: string,
  ) {
    if (!fecha) {
      throw new BadRequestException('Query param fecha es requerido.');
    }
    const puntos = puntosEstimados ? Number(puntosEstimados) : undefined;
    const puntosValidos =
      puntos !== undefined && Number.isFinite(puntos) && puntos > 0 ? puntos : undefined;
    return this.comercialService.consultarCapacidadOperativa(
      fecha,
      tipoServicio,
      puntosValidos,
    );
  }

  @Get('pipeline/:id')
  obtenerOportunidad(@Param('id', ParseUUIDPipe) id: string) {
    return this.comercialService.obtenerOportunidadConCapacidad(id);
  }

  @Get('pipeline/:id/preconversion')
  obtenerPreconversion(@Param('id', ParseUUIDPipe) id: string) {
    return this.comercialService.obtenerPreconversion(id);
  }
}
