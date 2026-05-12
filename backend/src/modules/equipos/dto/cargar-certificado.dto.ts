// src/modules/equipos/dto/cargar-certificado.dto.ts
import { IsString, IsDateString, IsNotEmpty, MaxLength } from 'class-validator';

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
  // El archivo PDF llega como multipart/form-data (Express.Multer.File)
  // No se valida aquí — se valida en el FileInterceptor del controller
}