import { IsIn, IsOptional, IsString, Length } from 'class-validator';
import {
  TIPOS_ORGANIZACION,
  type TipoOrganizacion,
} from '../organizaciones.logic';

/** GET /organizaciones: todos los filtros son opcionales y se combinan con Y. */
export class ListarOrganizacionesDto {
  @IsOptional()
  @IsString()
  @Length(0, 200)
  q?: string;

  @IsOptional()
  @IsString()
  @Length(1, 40)
  plan?: string;

  /** Texto libre a propósito: un estado que no existe devuelve una lista vacía, no un 400. */
  @IsOptional()
  @IsString()
  @Length(1, 20)
  estado?: string;

  @IsOptional()
  @IsIn(TIPOS_ORGANIZACION)
  tipo?: TipoOrganizacion;
}
