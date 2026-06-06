import { BadRequestException } from '@nestjs/common';
import type { CrearFichaDto } from '../monitoreo/dto/crear-ficha.dto';
import {
  type TipoReferenciaAgente,
  vinculacionDesdeTipoReferencia,
} from './agentes-catalogo.constants';

export function validarFichaSegunTipoReferencia(
  dto: CrearFichaDto,
  tipoReferencia: TipoReferenciaAgente,
): 'trabajador' | 'area' | 'punto_fisico' {
  const esperada = vinculacionDesdeTipoReferencia(tipoReferencia);
  const recibida = dto.vinculacionTipo ?? esperada;

  if (recibida !== esperada) {
    throw new BadRequestException(
      `El agente requiere vinculación "${esperada}" (tipo_referencia=${tipoReferencia}), no "${recibida}".`,
    );
  }

  const datos = dto.datosAgente ?? {};
  const ubicacion =
    (typeof datos['ubicacion'] === 'string' ? datos['ubicacion'] : '') ||
    dto.areaEvaluado?.trim() ||
    '';

  if (esperada === 'trabajador') {
    if (!dto.personalId) {
      throw new BadRequestException('El personal evaluado es obligatorio para agentes por puesto');
    }
    if (!dto.dniEvaluado) {
      throw new BadRequestException('El DNI del trabajador es obligatorio para agentes por puesto');
    }
    if (!dto.nombreEvaluado?.trim()) {
      throw new BadRequestException('El nombre del trabajador evaluado es obligatorio');
    }
    return esperada;
  }

  if (esperada === 'area') {
    if (!ubicacion.trim() && !dto.puntoMonitoreo?.trim()) {
      throw new BadRequestException(
        'El área o ubicación evaluada es obligatoria para agentes por área',
      );
    }
    return esperada;
  }

  if (!dto.puntoMonitoreo?.trim()) {
    throw new BadRequestException(
      'El punto físico / fuente de monitoreo es obligatorio para agentes por fuente',
    );
  }
  return esperada;
}
