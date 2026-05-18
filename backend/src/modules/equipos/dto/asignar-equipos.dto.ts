// src/modules/equipos/dto/asignar-equipos.dto.ts
// HU-13: Asignar equipos disponibles a un proyecto

import {
  IsArray,
  IsUUID,
  ArrayNotEmpty,
  ArrayMaxSize,
} from 'class-validator';

export class AsignarEquiposDto {
  /**
   * IDs de los equipos a asignar al proyecto.
   * Máximo 50 equipos por operación (límite de seguridad).
   */
  @IsArray({ message: 'equipoIds debe ser un arreglo.' })
  @ArrayNotEmpty({ message: 'Debes seleccionar al menos un equipo.' })
  @ArrayMaxSize(50, { message: 'No se pueden asignar más de 50 equipos en una sola operación.' })
  @IsUUID('4', { each: true, message: 'Cada elemento de equipoIds debe ser un UUID válido.' })
  equipoIds: string[];
}