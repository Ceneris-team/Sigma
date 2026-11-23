import {
  IsInt,
  IsNumber,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
export class PublicarVersionAgenteDto {
  @IsInt() @Min(0) versionActual!: number;
  @IsString() @MaxLength(4000) descripcion!: string;
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(999.99)
  metaPuntosPorDia!: number;
  @IsString() @MaxLength(1000) motivo!: string;
}
