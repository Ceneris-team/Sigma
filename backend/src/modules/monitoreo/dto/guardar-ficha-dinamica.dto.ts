import {
  IsDateString,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import { DNI_TRABAJADOR_REGEX } from './crear-ficha.dto';

/**
 * HT-43 (SIG-342): guardado de una ficha generada desde la definición del
 * agente (formulario diseñado en el editor de HU-28).
 *
 * La cabecera es la misma que la del resto de fichas de campo; `datosAgente`
 * trae los valores de los campos del formulario, indexados por su `clave`.
 * Su contenido lo valida el esquema del agente (HT-43-T02), no este DTO.
 */
export class GuardarFichaDinamicaDto {
  /** `borrador`: guarda lo que haya. `firmas`: exige lo obligatorio y pasa a firmas. */
  @IsIn(['borrador', 'firmas'])
  accion: 'borrador' | 'firmas';

  @IsOptional()
  @IsUUID()
  fichaId?: string;

  @ValidateIf((dto: GuardarFichaDinamicaDto) => dto.fichaId !== undefined)
  @IsInt()
  @Min(1)
  versionEdicion?: number;

  @ValidateIf((dto: GuardarFichaDinamicaDto) => dto.fichaId !== undefined)
  @IsUUID('4')
  intentoEdicionId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  codigoCadena?: string;

  @IsUUID()
  proyectoId: string;

  @IsUUID()
  agenteId: string;

  @IsOptional()
  @IsUUID()
  personalId?: string;

  @IsOptional()
  @IsUUID()
  equipoId?: string;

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
  @MaxLength(200)
  nombreEvaluado?: string;

  @IsOptional()
  @IsString()
  @MaxLength(150)
  puestoEvaluado?: string;

  @IsOptional()
  @IsString()
  @MaxLength(150)
  areaEvaluado?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  puntoMonitoreo?: string;

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  notasCampo?: string;

  @IsObject()
  datosAgente: Record<string, unknown>;
}

export class ResolverConflictoFichaDto {
  @IsIn(['servidor', 'dispositivo'])
  decision: 'servidor' | 'dispositivo';

  @IsInt()
  @Min(1)
  versionEdicion: number;
}
