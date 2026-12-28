import { applyDecorators, UseGuards } from '@nestjs/common';
import {
  PermisosGuard,
  RequierePermiso,
} from '../../common/guards/permisos.guard';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';

export function LecturaFicha() {
  return applyDecorators(
    UseGuards(JwtAuthGuard, PermisosGuard),
    RequierePermiso('campo', 'fichas_ver', {
      modulo: 'campo',
      accion: 'fichas_revisar',
    }),
  );
}
