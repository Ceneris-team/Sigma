import {
  IsIn,
  IsInt,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

/** La forma interna del formulario la valida `validarFormulario`, con rutas por campo. */
export class ValidarFormularioDto {
  @IsObject() formulario!: Record<string, unknown>;
}

export class PublicarFormularioDto {
  @IsInt() @Min(0) versionActual!: number;
  @IsObject() formulario!: Record<string, unknown>;
  @IsOptional() @IsString() @MaxLength(4000) descripcion?: string;
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(999.99)
  metaPuntosPorDia?: number;
  @IsString() @MaxLength(1000) motivo!: string;
}

const CLAVE_AGENTE = /^[a-z0-9]+(-[a-z0-9]+)*$/;

export class CrearAgenteEditorDto {
  @IsString() @Length(2, 150) nombre!: string;
  /** Sin indicar: se deriva del nombre. */
  @IsOptional()
  @IsString()
  @Length(2, 60)
  @Matches(CLAVE_AGENTE, {
    message: 'La clave usa minúsculas, números y guiones.',
  })
  clave?: string;
  @IsIn(['puesto', 'area', 'fuente']) tipoReferencia!:
    | 'puesto'
    | 'area'
    | 'fuente';
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(999.99)
  metaPuntosPorDia!: number;
  @IsOptional() @IsString() @MaxLength(4000) descripcion?: string;
}

export class ClonarAgenteDto {
  /** Clave del agente en la biblioteca global (CATALOGO_AGENTES_HIGIENE). */
  @IsString() @Length(1, 60) origen!: string;
  @IsString() @Length(2, 150) nombre!: string;
  @IsOptional()
  @IsString()
  @Length(2, 60)
  @Matches(CLAVE_AGENTE, {
    message: 'La clave usa minúsculas, números y guiones.',
  })
  clave?: string;
}
