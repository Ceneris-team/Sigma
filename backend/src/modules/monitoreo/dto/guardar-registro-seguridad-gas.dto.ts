import { IsBoolean, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';

/**
 * Registro de una jornada de monitoreo (equipo + día) en "Análisis de datos"
 * (CV): lo que pide SSOst0026 y el export del detector no trae. Se puede
 * llenar por partes, salvo lo que el servicio exige al guardar: el
 * trabajador que llevó el detector; si hubo evacuación, a quién se comunicó y
 * las horas de evacuación y de comunicación, en orden y dentro de la jornada;
 * un inicio que no sea posterior al fin; y una fecha que exista y en la que el
 * equipo tenga lecturas (CP-024, CP-025 y HU-19; SIG:DEF-06, OBS-04, OBS-05).
 */
export class GuardarRegistroSeguridadGasDto {
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  equipo: string;

  /** Día de la jornada: `YYYY-MM-DD`. */
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  fecha: string;

  /** `HH:MM`. Hora de inicio del monitoreo (§6.1.4.C.e), no la primera lectura. */
  @IsOptional()
  @IsString()
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/)
  horaInicio?: string | null;

  @IsOptional()
  @IsString()
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/)
  horaFin?: string | null;

  /** Quién llevó puesto el detector durante la jornada. */
  @IsOptional()
  @IsString()
  @MaxLength(200)
  monitorista?: string | null;

  /** Quién acompañó el monitoreo (§6.1.4.D), si acompañó alguien. */
  @IsOptional()
  @IsString()
  @MaxLength(200)
  acompanante?: string | null;

  @IsOptional()
  @IsBoolean()
  evacuacion?: boolean;

  @IsOptional()
  @IsString()
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/)
  evacuacionHora?: string | null;

  /** A quién se comunicó la evacuación. */
  @IsOptional()
  @IsString()
  @MaxLength(200)
  comunicadoA?: string | null;

  @IsOptional()
  @IsString()
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/)
  comunicacionHora?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  observaciones?: string | null;
}
