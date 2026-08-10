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
} from 'class-validator';
import { DNI_TRABAJADOR_REGEX } from './crear-ficha.dto';

/** Ficha de Vibración para Cerro Verde: sin equipo registrado por FK (el
 * vibrómetro se declara como texto libre en datosAgente), y con el mismo
 * flujo borrador/generar-reporte que Dosimetría Cerro Verde. */
export class GuardarFichaVibracionCvDto {
  /** `pasar_revision`: el monitorista de campo entrega la cadena a la cola
   *  compartida de oficina ('pendiente_oficina'), sin la validación estricta
   *  de `generar`. */
  @IsIn(['borrador', 'pasar_revision', 'generar'])
  accion: 'borrador' | 'pasar_revision' | 'generar';

  @IsOptional()
  @IsUUID()
  fichaId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  codigoCadena?: string;

  @IsUUID()
  proyectoId: string;

  @IsOptional()
  @IsUUID()
  personalId?: string;

  @IsUUID()
  agenteId: string;

  @IsDateString()
  fechaCampo: string;

  @Matches(/^\d{2}:\d{2}$/)
  horaInicio: string;

  @Matches(/^\d{2}:\d{2}$/)
  horaFin: string;

  @IsOptional()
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
  @IsNumber()
  limitePermisible?: number;

  @IsOptional()
  @IsBoolean()
  superaLimite?: boolean;

  @IsOptional()
  @IsString()
  notasCampo?: string;

  @IsObject()
  datosAgente: Record<string, unknown>;
}
