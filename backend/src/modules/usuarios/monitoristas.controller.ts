import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { Roles } from '../auth/decorators/roles.decorator';
import { RolesGuard } from '../auth/guards/roles.guard';
import { GuardarFirmaDto } from '../auth/dto/guardar-firma.dto';
import { UpdateMonitoristaDto } from './dto/update-monitorista.dto';
import { MonitoristasService } from './monitoristas.service';

/**
 * "Administrar monitoristas" (dashboard de San Martín). Pensado para la líder de
 * campo: por eso `lider_proyecto` entra aquí aunque no pueda tocar
 * `/usuarios` — este panel no crea cuentas, ni cambia roles, ni resetea
 * contraseñas; solo corrige datos de monitoristas y su imagen de firma.
 */
const ROLES_ADMIN_MONITORISTAS = [
  'owner',
  'administrador',
  'lider_proyecto',
  'supervisor',
];

@Controller('usuarios/monitoristas')
@Roles(...ROLES_ADMIN_MONITORISTAS)
@UseGuards(RolesGuard)
export class MonitoristasController {
  constructor(private readonly monitoristasService: MonitoristasService) {}

  /** GET /usuarios/monitoristas?programa=SM (SM por defecto). */
  @Get()
  listar(@Query('programa') programa?: string) {
    return this.monitoristasService.listar(programa);
  }

  @Patch(':id')
  actualizar(@Param('id') id: string, @Body() dto: UpdateMonitoristaDto) {
    return this.monitoristasService.actualizar(id, dto);
  }

  @Post(':id/firma')
  @HttpCode(HttpStatus.OK)
  guardarFirma(@Param('id') id: string, @Body() dto: GuardarFirmaDto) {
    return this.monitoristasService.guardarFirma(id, dto.imagenBase64);
  }

  @Delete(':id/firma')
  @HttpCode(HttpStatus.OK)
  eliminarFirma(@Param('id') id: string) {
    return this.monitoristasService.eliminarFirma(id);
  }
}
