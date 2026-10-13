import { IsOptional, IsString, Length } from 'class-validator';

export class UpdateProgramaDto {
  @IsOptional()
  @IsString()
  @Length(1, 200)
  nombre?: string;

  /**
   * Se acepta solo para responder un 422 claro si es distinto del actual: el
   * código de un programa no se puede cambiar (ver `ProgramasService.actualizar`).
   */
  @IsOptional()
  @IsString()
  @Length(1, 20)
  codigo?: string;
}
