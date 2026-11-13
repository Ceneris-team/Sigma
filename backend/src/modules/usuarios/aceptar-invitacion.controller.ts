import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import { Public } from '../auth/decorators/public.decorator';
import {
  AceptarInvitacionDto,
  TokenInvitacionDto,
} from './dto/aceptar-invitacion.dto';
import { InvitacionesService } from './invitaciones.service';

@Controller('auth/invitaciones')
@UseGuards(ThrottlerGuard)
export class AceptarInvitacionController {
  constructor(private readonly invitacionesService: InvitacionesService) {}

  @Post('consultar')
  @Public()
  @HttpCode(HttpStatus.OK)
  consultar(@Body() dto: TokenInvitacionDto) {
    return this.invitacionesService.consultar(dto.token);
  }

  @Post('aceptar')
  @Public()
  @HttpCode(HttpStatus.NO_CONTENT)
  aceptar(@Body() dto: AceptarInvitacionDto) {
    return this.invitacionesService.aceptar(dto);
  }
}
