import {
  ArrayUnique,
  IsArray,
  IsIn,
  IsOptional,
  IsString,
  Length,
  Matches,
} from 'class-validator';
import { ICONOS_ESPACIO } from '../../configuracion-espacio/dto/actualizar-espacio.dto';

export const PRESETS_FICHA = ['SM', 'CV'] as const;
export type PresetFichaDto = (typeof PRESETS_FICHA)[number];

/**
 * POST /programas — un programa REAL (no demo), p. ej. MINSUR.
 *
 * El preset decide de qué programa se copia el catálogo (agentes, tipos de
 * equipo, opciones de desplegables) y qué exportación tendrá: SM ⇒ PDF,
 * CV ⇒ Excel. No se puede cambiar después desde el API.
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

  @IsIn(PRESETS_FICHA, { message: 'El preset de ficha debe ser SM o CV.' })
  presetFicha!: PresetFichaDto;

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
