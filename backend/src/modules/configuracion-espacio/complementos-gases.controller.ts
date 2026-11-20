import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { IsIn } from 'class-validator';
import { ROL_OWNER } from '../../common/acceso-programa';
import { Roles } from '../auth/decorators/roles.decorator';
import { RolesGuard } from '../auth/guards/roles.guard';
import {
  ComplementosGasesService,
  type DuracionPruebaGases,
} from './complementos-gases.service';

class IniciarPruebaGasesDto {
  @IsIn([14, 30])
  dias!: DuracionPruebaGases;
}

@Controller('configuracion-espacio/:codigo/complementos/gases')
@Roles(ROL_OWNER)
@UseGuards(RolesGuard)
export class ComplementosGasesController {
  constructor(private readonly complementos: ComplementosGasesService) {}

  @Get()
  estado(@Param('codigo') codigo: string) {
    return this.complementos.estado(codigo);
  }

  @Post('contratar')
  contratar(@Param('codigo') codigo: string) {
    return this.complementos.contratar(codigo);
  }

  @Post('cancelar')
  cancelar(@Param('codigo') codigo: string) {
    return this.complementos.cancelar(codigo);
  }

  @Post('prueba')
  iniciarPrueba(
    @Param('codigo') codigo: string,
    @Body() dto: IniciarPruebaGasesDto,
  ) {
    return this.complementos.iniciarPrueba(codigo, dto.dias);
  }
}
