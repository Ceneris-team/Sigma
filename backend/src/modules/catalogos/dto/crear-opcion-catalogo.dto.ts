import {
  IsInt,
  IsNotEmpty,
  Max,
  Min,
  ValidateIf,
  IsString,
  MaxLength,
} from 'class-validator';

export class CrearOpcionCatalogoDto {
  @IsNotEmpty({ message: 'El valor es obligatorio.' })
  @IsString()
  @MaxLength(300)
  valor: string;

  @ValidateIf((_obj, value: unknown) => value !== undefined)
  @IsInt()
  @Min(-2147483648)
  @Max(2147483647)
  orden?: number;
}
