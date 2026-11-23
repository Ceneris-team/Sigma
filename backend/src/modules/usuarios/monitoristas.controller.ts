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
import { RequiereModulo } from '../../common/guards/modulo-activo.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { RolesGuard } from '../auth/guards/roles.guard';
import { GuardarFirmaDto } from '../auth/dto/guardar-firma.dto';
import { CreateMonitoristaDto } from './dto/create-monitorista.dto';
import { UpdateMonitoristaDto } from './dto/update-monitorista.dto';
import { MonitoristasService } from './monitoristas.service';
import { ROLES_ADMIN_MONITORISTAS } from '../../db/rbac-catalogo';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { JwtPayload } from '../auth/jwt-payload.interface';

/**
 * "Administrar monitoristas". Pensado para la líder de
 * campo: por eso `lider_proyecto` entra aquí aunque no pueda tocar `/usuarios`.
 * El panel da de alta y de baja monitoristas y corrige sus datos y su imagen de
 * firma, pero **nunca** toca el rol de una cuenta ni resetea contraseñas: el rol
 * de las cuentas que crea lo fija el servicio (`monitorista`), así que no sirve
 * de atajo para escalar privilegios. Eso sigue siendo exclusivo de
 * owner/administrador en UsuariosController.
 */

@RequiereModulo('personal')
@Controller('usuarios/monitoristas')
@Roles(...ROLES_ADMIN_MONITORISTAS)
@UseGuards(RolesGuard)
export class MonitoristasController {
  constructor(private readonly monitoristasService: MonitoristasService) {}

  /** GET /usuarios/monitoristas?programa=<código> (por defecto, el de la petición). */
  @Get()
  listar(@Query('programa') programa?: string) {
    return this.monitoristasService.listar(programa);
  }

  @Post()
  crear(@Body() dto: CreateMonitoristaDto, @CurrentUser() user: JwtPayload) {
    return this.monitoristasService.crear(dto, user.sub);
  }

  @Patch(':id')
  actualizar(@Param('id') id: string, @Body() dto: UpdateMonitoristaDto, @CurrentUser() user: JwtPayload) {
    return this.monitoristasService.actualizar(id, dto, user.sub);
  }

  /** Baja de la cuenta. La ficha de personal se conserva (ver el servicio). */
  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  eliminar(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.monitoristasService.eliminar(id, user.sub);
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
