import { agregarNotificacion } from './api';
import { authService } from '@/modules/auth/services/auth.service';

const ESPACIO_CAMPO_DEFAULT = 'san-martin';

export async function notificarFichaRegistrada(
  tipoFicha: string,
  espacioId = ESPACIO_CAMPO_DEFAULT,
): Promise<void> {
  const usuario = authService.getUsuario();
  const nombre = usuario
    ? `${usuario.nombres} ${usuario.apellidos}`.trim()
    : 'Un monitorista';
  await agregarNotificacion(espacioId, {
    titulo: 'Nueva ficha registrada',
    mensaje: `${nombre} registró una ficha de ${tipoFicha}.`,
    fecha: new Date().toISOString(),
    leida: false,
  });
}
