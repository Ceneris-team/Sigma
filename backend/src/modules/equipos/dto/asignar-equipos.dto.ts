// src/modules/equipos/dto/asignar-equipos.dto.ts
// HU-13: Asignar equipos disponibles a un proyecto

import { IsArray, ArrayNotEmpty, ArrayMaxSize, Matches, IsOptional, IsIn } from 'class-validator';
import { TIPOS_UBICACION, type TipoUbicacion } from './tipo-ubicacion.enum';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class AsignarEquiposDto {
  @IsArray({ message: 'equipoIds debe ser un arreglo.' })
  @ArrayNotEmpty({ message: 'Debes seleccionar al menos un equipo.' })
  @ArrayMaxSize(50, {
    message: 'No se pueden asignar más de 50 equipos en una sola operación.',
  })
  @Matches(UUID_REGEX, {
    each: true,
    message: 'Cada elemento de equipoIds debe ser un UUID válido.',
  })
  equipoIds!: string[];

  /** Ubicación física al asignar; por defecto CAMPO (proyecto en terreno). */
  @IsOptional()
  @IsIn(TIPOS_UBICACION)
  ubicacion?: TipoUbicacion;
}
