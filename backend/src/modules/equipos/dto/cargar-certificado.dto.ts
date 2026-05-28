// src/modules/equipos/dto/cargar-certificado.dto.ts
import { IsString, IsDateString, IsNotEmpty, MaxLength, IsOptional, IsIn } from 'class-validator';
import { TIPOS_UBICACION, type TipoUbicacion } from './tipo-ubicacion.enum';

export class CargarCertificadoDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  numeroCertificado: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  laboratorio: string;

  @IsDateString()
  fechaEmision: string; // 'YYYY-MM-DD'

  @IsDateString()
  fechaVencimiento: string; // 'YYYY-MM-DD'

  /** Actualizar ubicación física del equipo al cargar certificado (opcional). */
  @IsOptional()
  @IsIn(TIPOS_UBICACION)
  ubicacion?: TipoUbicacion;

  // El archivo PDF llega como multipart/form-data (Express.Multer.File)
  // No se valida aquí — se valida en el FileInterceptor del controller
}