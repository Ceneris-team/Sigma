import {
  IsUUID,
  IsString,
  IsOptional,
  IsNumber,
  IsBoolean,
  IsDateString,
  Matches,
  MaxLength,
  IsIn,
  IsObject,
  ValidateIf,
} from 'class-validator';

/** DNI peruano: solo dígitos, máximo 8 caracteres */
export const DNI_TRABAJADOR_REGEX = /^\d{1,8}$/;

export class CrearFichaDto {
  @IsUUID()
  proyectoId: string;

  @IsOptional()
  @IsUUID()
  personalId?: string;

  @IsOptional()
  @IsIn(['trabajador', 'punto_fisico', 'area'])
  vinculacionTipo?: 'trabajador' | 'punto_fisico' | 'area';

  @IsOptional()
  @IsObject()
  datosAgente?: Record<string, unknown>;

  /** Opcional: agentes sin instrumento físico (p.ej. Biológicos, Psicosociales)
   *  no lo envían y el servidor asigna el equipo "Sin equipo (cuestionario)". */
  @IsOptional()
  @IsUUID()
  equipoId?: string;

  @IsUUID()
  agenteId: string;

  @IsDateString()
  fechaCampo: string;

  @Matches(/^\d{2}:\d{2}$/)
  horaInicio: string;

  @Matches(/^\d{2}:\d{2}$/)
  horaFin: string;

  @ValidateIf((o) => (o.vinculacionTipo ?? 'trabajador') === 'trabajador')
  @IsString()
  @MaxLength(8)
  @Matches(DNI_TRABAJADOR_REGEX, {
    message: 'El DNI debe ser numérico y tener como máximo 8 dígitos',
  })
  dniEvaluado?: string;

  @IsOptional()
  @IsString()
  nombreEvaluado?: string;

  @IsOptional()
  @IsString()
  puestoEvaluado?: string;

  @IsOptional()
  @IsString()
  areaEvaluado?: string;

  @IsOptional()
  @IsNumber()
  valorMin?: number;

  @IsOptional()
  @IsNumber()
  valorMax?: number;

  @IsOptional()
  @IsNumber()
  valorPico?: number;

  @IsOptional()
  @IsNumber()
  valorTwa?: number;

  @IsOptional()
  @IsString()
  unidad?: string;

  @IsOptional()
  @IsNumber()
  limitePermisible?: number;

  @IsOptional()
  @IsBoolean()
  superaLimite?: boolean;

  @IsOptional()
  @IsString()
  puntoMonitoreo?: string;

  @IsOptional()
  @IsBoolean()
  pendienteOffline?: boolean;

  @IsOptional()
  @IsString()
  notasCampo?: string;
}
