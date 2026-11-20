import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import {
  IsDateString,
  IsInt,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { ROL_OWNER } from '../../common/acceso-programa';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { RolesGuard } from '../auth/guards/roles.guard';
import type { JwtPayload } from '../auth/jwt-payload.interface';
import {
  MedicionGasesService,
  type AprobacionPrecioGases,
} from './medicion-gases.service';

class AprobacionPrecioGasesDto implements AprobacionPrecioGases {
  @Matches(/^(?!0+(?:\.0+)?$)\d{1,10}(?:\.\d{1,2})?$/)
  monto!: string;

  @Matches(/^[A-Z]{3}$/)
  moneda!: string;

  @IsInt()
  @Min(1)
  @Max(2147483647)
  topeDetectores!: number;

  @Matches(/\S/)
  @MaxLength(160)
  aprobadoPor!: string;

  @Matches(/\S/)
  @MaxLength(400)
  referencia!: string;

  @Matches(/^[1-9]\d{3}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  fechaAprobacion!: string;
}

@Controller('configuracion-espacio')
@Roles(ROL_OWNER)
@UseGuards(RolesGuard)
export class MedicionGasesController {
  constructor(private readonly medicion: MedicionGasesService) {}

  @Get(':codigo/complementos/gases/uso')
  resumen(@Param('codigo') codigo: string) {
    return this.medicion.resumen(codigo);
  }

  @Post('complementos/gases/precio-aprobado')
  registrarAprobacion(
    @Body() dto: AprobacionPrecioGasesDto,
    @CurrentUser() usuario: JwtPayload,
  ) {
    return this.medicion.registrarAprobacion(dto, usuario.sub);
  }
}
