import { IsBoolean, IsIn, IsInt, Min, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';

/** Guardado parcial por defecto; cierre validado en el servicio. */
export class GuardarRegistroSeguridadGasDto {
  @IsOptional()
  @IsIn(['borrador', 'cerrada'])
  estado?: 'borrador' | 'cerrada';

  @IsOptional()
  @IsInt()
  @Min(1)
  version?: number | null;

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
