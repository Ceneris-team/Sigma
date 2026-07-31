import { IsInt, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

export class CrearOpcionCatalogoDto {
  @IsNotEmpty({ message: 'El valor es obligatorio.' })
  @IsString()
  @MaxLength(300)
  valor: string;

  @IsOptional()
  @IsInt()
  orden?: number;
}
