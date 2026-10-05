import {
  ArrayUnique,
  IsArray,
  IsIn,
  IsOptional,
  IsString,
  Length,
  Matches,
} from 'class-validator';
import { ICONOS_ESPACIO, PATRON_CLAVE_PRESET } from '../../configuracion-espacio/dto/actualizar-espacio.dto';

/**
 * POST /programas — un programa REAL (no demo).
 *
 * `presetFicha` es la clave de una fila activa de `presets_ficha`: decide el
 * motor de exportación y de qué programa se copia el catálogo (agentes, tipos
 * de equipo, opciones de desplegables). Se valida contra la tabla, no contra
 * una lista del código: un preset nuevo no necesita desplegar.
 *
 * Solo es obligatorio si el programa enciende Fichas de campo (`campo`): un
 * programa sin fichas (p. ej. solo Análisis de datos) no exporta, no tiene
 * agentes de higiene y nace sin preset.
 */
export class CrearProgramaDto {
  @IsString()
  @Length(1, 200)
  nombre!: string;

  @IsString()
  @Length(1, 20)
  @Matches(/^[A-Za-z0-9-]+$/, {
    message: 'El código solo puede contener letras, números y guiones.',
  })
  codigo!: string;

  @IsOptional()
  @IsString()
  @Matches(PATRON_CLAVE_PRESET, { message: 'La clave del preset solo admite minúsculas, números, "_" y "-".' })
  presetFicha?: string;

  @IsOptional()
  @IsString()
  @Length(0, 300)
  ubicacion?: string;

  /** Módulos encendidos. Sin indicar: los del programa del preset. */
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsString({ each: true })
  modulos?: string[];

  /** Claves de los agentes que usará. Sin indicar: todos los activos del preset. */
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsString({ each: true })
  agentes?: string[];

  @IsOptional()
  @IsIn(ICONOS_ESPACIO)
  icono?: (typeof ICONOS_ESPACIO)[number];

  @IsOptional()
  @Matches(/^\s*(25[0-5]|2[0-4]\d|1?\d{1,2})\s*,\s*(25[0-5]|2[0-4]\d|1?\d{1,2})\s*,\s*(25[0-5]|2[0-4]\d|1?\d{1,2})\s*$/, {
    message: 'El color debe tener el formato "r, g, b" con valores entre 0 y 255.',
  })
  colorRgb?: string;
}
