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
import { DNI_TRABAJADOR_REGEX } from './crear-ficha.dto';

/** Ficha de Polvo Respirable y Sílice para Cerro Verde: sin equipo
 * registrado por FK (la bomba/calibrador se declaran como texto libre en
 * datosAgente), con el mismo flujo borrador/generar-reporte que Dosimetría
 * y Vibración Cerro Verde. */
export class GuardarFichaPolvoDto {
  /** `pasar_revision`: el monitorista de campo entrega la cadena a la cola
   *  compartida de oficina ('pendiente_oficina'), sin la validación estricta
   *  de `generar`. `editar_revision`: correcciones del revisor (gabinete/líder)
   *  sobre una ficha ya enviada; conserva el estado actual y queda registrado
   *  en el historial. Este DTO lo comparten Polvo, Arsénico, Humos Metálicos,
   *  Plomo, Neblina Ácida y Metales Pesados; de ellos, Polvo, Arsénico y Humos
   *  Metálicos ya tienen la pantalla `?modo=revision` que la envía. */
  @IsIn(['borrador', 'pasar_revision', 'generar', 'editar_revision'])
  accion: 'borrador' | 'pasar_revision' | 'generar' | 'editar_revision';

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

  /**
   * Un borrador puede guardarse **sin horas**: el monitorista abre la ficha al
   * empezar el turno y todavía no ha cerrado ningún cassette, así que la fila
   * de muestreo viene vacía y la pantalla manda `''`. Antes esto rebotaba con
   * `horaFin must match /^\d{2}:\d{2}$/`, que además no dice qué campo llenar.
   *
   * Solo "Guardar y generar reporte" las exige — `MonitoreoPolvoService`
   * las vuelve a validar ahí (`validarGenerar` → `validarHoras`), incluido que
   * la de fin sea posterior a la de inicio. Si vienen con valor en un borrador,
   * igual tienen que traer formato válido: por eso el `ValidateIf` también se
   * activa cuando el campo no está vacío.
   */
  @ValidateIf((o) => o.accion === 'generar' || !!o.horaInicio)
  @Matches(/^\d{2}:\d{2}$/, {
    message:
      'Falta la "Hora de inicio" del primer cassette (formato HH:MM) en Resultados de evaluación.',
  })
  horaInicio: string;

  @ValidateIf((o) => o.accion === 'generar' || !!o.horaFin)
  @Matches(/^\d{2}:\d{2}$/, {
    message:
      'Falta la "Hora de finalización" del primer cassette (formato HH:MM) en Resultados de evaluación.',
  })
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
