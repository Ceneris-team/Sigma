import { IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

export class RegistrarPuntajeLiderDto {
  @IsInt()
  @Min(0)
  @Max(5)
  puntaje: number;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  comentario?: string | null;
}
