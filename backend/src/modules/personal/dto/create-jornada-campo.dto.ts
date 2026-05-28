import { IsUUID, IsDateString, IsBoolean, IsOptional, IsString, IsIn } from 'class-validator';

export class CreateJornadaCampoDto {
  @IsUUID()
  personalId: string;

  @IsUUID()
  proyectoId: string;

  @IsDateString()
  fecha: string;

  @IsOptional()
  @IsIn([8, 10, 12], { message: 'horasJornada debe ser 8, 10 o 12' })
  horasJornada?: number;

  @IsOptional()
  @IsBoolean()
  generaDescanso?: boolean;

  @IsOptional()
  @IsString()
  notas?: string;
}
