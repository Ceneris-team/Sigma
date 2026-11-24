import {
  IsBoolean,
  IsInt,
  Max,
  Min,
  ValidateIf,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

export class ActualizarOpcionCatalogoDto {
  @ValidateIf((_obj, value: unknown) => value !== undefined)
  @IsString()
  @MinLength(1)
  @MaxLength(300)
  valor?: string;

  @ValidateIf((_obj, value: unknown) => value !== undefined)
  @IsInt()
  @Min(-2147483648)
  @Max(2147483647)
  orden?: number;

  @ValidateIf((_obj, value: unknown) => value !== undefined)
  @IsBoolean()
  activo?: boolean;
}
