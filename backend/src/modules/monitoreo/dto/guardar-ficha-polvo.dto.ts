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

/** Ficha de Polvo Respirable y Sílice para Cerro Verde: sin equipo
 * registrado por FK (la bomba/calibrador se declaran como texto libre en
 * datosAgente), con el mismo flujo borrador/generar-reporte que Dosimetría
 * y Vibración Cerro Verde. */
export class GuardarFichaPolvoDto {
  /** `editar_revision`: correcciones del revisor (gabinete/líder) sobre una ficha
   *  ya enviada; conserva el estado actual y queda registrado en el historial.
   *  Este DTO lo comparten Polvo, Arsénico, Humos Metálicos, Plomo, Neblina
   *  Ácida y Metales Pesados; de ellos, Polvo, Arsénico y Humos Metálicos ya
   *  tienen la pantalla `?modo=revision` que la envía. */
  @IsIn(['borrador', 'generar', 'editar_revision'])
  accion: 'borrador' | 'generar' | 'editar_revision';

  @IsOptional()
  @IsUUID()
  fichaId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  codigoCadena?: string;

  /** Nota opcional del revisor al guardar correcciones (accion `editar_revision`). */
  @IsOptional()
  @IsString()
  @MaxLength(500)
  comentarioEdicion?: string;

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
