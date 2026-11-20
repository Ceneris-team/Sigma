import { IsBoolean, IsIn, IsOptional, IsString, Length, Matches, ValidateIf } from 'class-validator';
import { NORMAS_GASES } from '../../analisis-gases/umbrales/analisis-datos-umbrales';

export const ICONOS_ESPACIO = ['corporate_fare', 'landscape', 'factory', 'domain', 'location_city', 'park'] as const;
export const ESTADOS_ESPACIO = ['activo', 'completado', 'inactivo', 'en_construccion'] as const;

/**
 * Portada: solo rutas propias. `/espacios/...` es un archivo del frontend y
 * `/uploads/portadas/...` uno subido con POST /uploads/portada-espacio. Se
 * rechazan URLs externas y data URIs: la portada vivía como data URI en el
 * localStorage y eso es justo lo que esta fase retira.
 */
/** Clave de presets_ficha: un dato, así que solo se valida su forma. */
export const PATRON_CLAVE_PRESET = /^[a-z0-9_-]{1,40}$/;

export const PATRON_IMAGEN_ESPACIO = /^\/(espacios|uploads\/portadas)\/[A-Za-z0-9._-]+$/;

export class ActualizarEspacioDto {
  @ValidateIf((_obj, valor) => valor !== undefined)
  @IsBoolean()
  iaHabilitada?: boolean;
  @IsOptional()
  @IsIn(ICONOS_ESPACIO, { message: `El icono debe ser uno de: ${ICONOS_ESPACIO.join(', ')}.` })
  icono?: (typeof ICONOS_ESPACIO)[number];

  @IsOptional()
  @IsString()
  @Matches(/^\s*(25[0-5]|2[0-4]\d|1?\d{1,2})\s*,\s*(25[0-5]|2[0-4]\d|1?\d{1,2})\s*,\s*(25[0-5]|2[0-4]\d|1?\d{1,2})\s*$/, {
    message: 'El color debe tener el formato "r, g, b" con valores entre 0 y 255.',
  })
  colorRgb?: string;

  /** null quita la portada. */
  @IsOptional()
  @ValidateIf((_o, v) => v !== null)
  @IsString()
  @Length(1, 500)
  @Matches(PATRON_IMAGEN_ESPACIO, {
    message: 'La portada debe subirse con POST /uploads/portada-espacio; no se aceptan URLs externas ni data URIs.',
  })
  imagenUrl?: string | null;

  @IsOptional()
  @IsIn(ESTADOS_ESPACIO, { message: `El estado debe ser uno de: ${ESTADOS_ESPACIO.join(', ')}.` })
  estado?: (typeof ESTADOS_ESPACIO)[number];

  /**
   * Clave de un preset activo de `presets_ficha`. El servicio la valida contra
   * la tabla y solo la acepta mientras el programa no tenga fichas.
   */
  @IsOptional()
  @IsString()
  @Matches(PATRON_CLAVE_PRESET, { message: 'La clave del preset solo admite minúsculas, números, "_" y "-".' })
  presetFicha?: string;

  /**
   * HU-34: norma con la que nacen los límites de gases del espacio. Una clave
   * de NORMAS_GASES o null para que los gases nazcan sin límites.
   */
  @IsOptional()
  @ValidateIf((_o, v) => v !== null)
  @IsIn(Object.keys(NORMAS_GASES), {
    message: `La norma de gases debe ser una de: ${Object.keys(NORMAS_GASES).join(', ')}.`,
  })
  normaGases?: string | null;

  // El formato del código de subproyecto no se edita: es siempre
  // '{CODIGO}-{####}' (código del programa y su correlativo). Enviarlo da 400.
}
