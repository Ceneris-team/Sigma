import { ArrayUnique, IsArray, IsIn, IsOptional, IsString, Length, Matches } from 'class-validator';
import { ICONOS_ESPACIO } from '../../configuracion-espacio/dto/actualizar-espacio.dto';

export class CrearDemoDto {
  @IsString()
  @Length(1, 200)
  nombre!: string;

  @IsString()
  @Length(1, 20)
  @Matches(/^[A-Za-z0-9-]+$/, {
    message: 'El código solo puede contener letras, números y guiones.',
  })
  codigo!: string;

  /** Código de un programa NO demo cuya estructura, preset y catálogos replica. Lo valida el servicio. */
  @IsString()
  @Length(1, 20)
  @Matches(/^[A-Za-z0-9-]+$/, { message: 'La plantilla es el código de un programa existente.' })
  plantilla!: string;

  @IsOptional()
  @IsString()
  @Length(0, 300)
  ubicacion?: string;

  /** Módulos encendidos. Sin indicar: los de la plantilla. Se validan en la misma transacción (422). */
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsString({ each: true })
  modulos?: string[];

  @IsOptional()
  @IsIn(ICONOS_ESPACIO)
  icono?: (typeof ICONOS_ESPACIO)[number];
}
