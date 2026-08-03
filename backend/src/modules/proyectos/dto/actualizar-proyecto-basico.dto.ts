import {
  IsString,
  IsUUID,
  IsDateString,
  IsOptional,
  IsBoolean,
  MaxLength,
  MinLength,
} from 'class-validator';
import { Transform } from 'class-transformer';

export class ActualizarProyectoBasicoDto {
  @IsOptional()
  @IsString()
  @MinLength(3)
  @MaxLength(300)
  nombre?: string;

  @IsOptional()
  @IsUUID()
  clienteId?: string;

  // Alternativa a clienteId: razón social escrita libremente; el backend la
  // busca en el catálogo (sin distinguir mayúsculas) o la crea si no existe.
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  clienteNombre?: string;

  @IsOptional()
  @IsUUID()
  sedeMineraId?: string;

  // Alternativa a sedeMineraId: nombre de sede escrito libremente; el backend
  // la busca en el catálogo (sin distinguir mayúsculas) o la crea si no existe.
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  sedeNombre?: string;

  @IsOptional()
  @IsDateString()
  fechaInicio?: string; // ISO: 'YYYY-MM-DD'

  @IsOptional()
  @IsDateString()
  fechaFin?: string; // ISO: 'YYYY-MM-DD'

  @IsOptional()
  @IsString()
  @MaxLength(150)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  tipoServicio?: string;

  /**
   * HU-12: la Líder ya vio las advertencias (recursos con posible conflicto y
   * días registrados que quedarían fuera del nuevo rango) y decidió continuar.
   * Sin este flag el backend responde 409 con el detalle de las advertencias.
   */
  @IsOptional()
  @IsBoolean()
  confirmarAdvertencias?: boolean;
}
