import {
  IsString,
  IsUUID,
  IsDateString,
  IsOptional,
  IsInt,
  MaxLength,
  MinLength,
  Min,
  Max,
  IsIn,
} from 'class-validator';

export class CrearOportunidadDto {
  @IsString()
  @MinLength(2)
  @MaxLength(300)
  nombreCliente: string;

  @IsOptional()
  @IsUUID()
  clienteId?: string;

  @IsOptional()
  @IsUUID()
  sedeMineraId?: string;

  @IsString()
  @MinLength(2)
  @MaxLength(150)
  tipoServicio: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  alcancePreliminar?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(9999)
  puntosEstimados?: number;

  @IsDateString()
  fechaEjecucionEstimada: string;

  @IsOptional()
  @IsIn(['en_cotizacion', 'aprobado', 'rechazado'])
  estado?: 'en_cotizacion' | 'aprobado' | 'rechazado';
}

export class ActualizarEstadoOportunidadDto {
  @IsIn(['en_cotizacion', 'aprobado', 'rechazado'])
  estado: 'en_cotizacion' | 'aprobado' | 'rechazado';
}

export class ConvertirOportunidadDto {
  @IsUUID()
  clienteId: string;

  @IsUUID()
  sedeMineraId: string;

  @IsDateString()
  fechaFin: string;

  @IsOptional()
  @IsString()
  @MinLength(3)
  @MaxLength(300)
  nombreProyecto?: string;
}
