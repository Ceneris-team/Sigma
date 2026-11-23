import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { OwnerPlataformaInterceptor } from '../../common/owner-plataforma.interceptor';
import { ROLES_ADMINISTRAN_PROGRAMA } from '../../common/acceso-programa';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Public } from '../auth/decorators/public.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { RolesGuard } from '../auth/guards/roles.guard';
import type { JwtPayload } from '../auth/jwt-payload.interface';
import {
  PreferenciaDto,
  ReboteCorreoDto,
  ReglaDto,
  VencimientoEmoDto,
} from './notificaciones.dto';
import {
  ClaveNotificaciones,
  IntegracionNotificacionesGuard,
} from './notificaciones-integracion.guard';
import {
  eventoValido,
  NotificacionesOrganizacionService,
} from './notificaciones.service';

@Controller('notificaciones-organizacion')
export class NotificacionesOrganizacionController {
  constructor(private readonly servicio: NotificacionesOrganizacionService) {}

  @Get('mis-preferencias')
  misPreferencias(@CurrentUser() usuario: JwtPayload) {
    return this.servicio.misPreferencias(usuario);
  }

  @Put('mis-preferencias/:evento')
  guardarPreferencia(
    @CurrentUser() usuario: JwtPayload,
    @Param('evento') evento: string,
    @Body() dto: PreferenciaDto,
  ) {
    return this.servicio.guardarPreferencia(
      usuario,
      eventoValido(evento),
      dto.canales,
    );
  }

  @Get(':codigo/configuracion')
  @Roles(...ROLES_ADMINISTRAN_PROGRAMA)
  @UseGuards(RolesGuard)
  @UseInterceptors(OwnerPlataformaInterceptor)
  async configuracion(
    @CurrentUser() usuario: JwtPayload,
    @Param('codigo') codigo: string,
  ) {
    return this.servicio.configuracion(
      await this.servicio.tenantAdministrable(codigo, usuario),
    );
  }

  @Put(':codigo/configuracion/:evento')
  @Roles(...ROLES_ADMINISTRAN_PROGRAMA)
  @UseGuards(RolesGuard)
  @UseInterceptors(OwnerPlataformaInterceptor)
  async guardarRegla(
    @CurrentUser() usuario: JwtPayload,
    @Param('codigo') codigo: string,
    @Param('evento') evento: string,
    @Body() dto: ReglaDto,
  ) {
    return this.servicio.guardarRegla(
      await this.servicio.tenantAdministrable(codigo, usuario),
      eventoValido(evento),
      dto,
    );
  }

  @Get(':codigo/historial')
  @Roles(...ROLES_ADMINISTRAN_PROGRAMA)
  @UseGuards(RolesGuard)
  @UseInterceptors(OwnerPlataformaInterceptor)
  async historial(
    @CurrentUser() usuario: JwtPayload,
    @Param('codigo') codigo: string,
  ) {
    return this.servicio.historial(
      await this.servicio.tenantAdministrable(codigo, usuario),
    );
  }

  @Public()
  @UseGuards(IntegracionNotificacionesGuard)
  @ClaveNotificaciones('NOTIFICACIONES_EMO_SECRET')
  @Post('integracion/emo')
  @HttpCode(202)
  async recibirEmo(@Body() dto: VencimientoEmoDto) {
    await this.servicio.registrarEmo(dto.tenantId, dto.eventoId, dto.fecha);
  }

  @Public()
  @UseGuards(IntegracionNotificacionesGuard)
  @ClaveNotificaciones('NOTIFICACIONES_REBOTE_SECRET')
  @Post('integracion/rebote')
  @HttpCode(204)
  async recibirRebote(@Body() dto: ReboteCorreoDto) {
    await this.servicio.registrarRebote(dto.envioId);
  }
}
