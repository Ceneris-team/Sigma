import { Body, Controller, Get, Put, UseGuards } from '@nestjs/common';
import { IsInt, Max, Min } from 'class-validator';
import { AlmacenamientoService } from './almacenamiento.service';
import { MAX_ARCHIVO, MAX_PETICION, MIB } from './cuotas';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { JwtPayload } from '../auth/jwt-payload.interface';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import {
  ROLES_ADMINISTRAN_PROGRAMA,
  ROL_OWNER,
} from '../../common/acceso-programa';

export class CuotasArchivosDto {
  @IsInt() @Min(MIB) @Max(1024 * 1024 * MIB) cuotaBytes!: number;
  @IsInt() @Min(1) @Max(MAX_ARCHIVO) maxArchivoBytes!: number;
  @IsInt() @Min(1) @Max(MAX_PETICION) maxPeticionBytes!: number;
}

@Controller('almacenamiento')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(...ROLES_ADMINISTRAN_PROGRAMA)
export class AlmacenamientoController {
  constructor(private readonly servicio: AlmacenamientoService) {}
  @Get()
  consumo() {
    return this.servicio.consumo();
  }
  @Put('cuotas')
  @Roles(ROL_OWNER)
  configurar(@Body() dto: CuotasArchivosDto, @CurrentUser() user: JwtPayload) {
    return this.servicio.configurar(dto, user.sub);
  }
}
