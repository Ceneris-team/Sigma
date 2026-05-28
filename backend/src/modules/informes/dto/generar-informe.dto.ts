import { IsUUID, IsOptional, IsString, MaxLength } from 'class-validator';

export class GenerarInformeDto {
  @IsUUID('4')
  proyectoId: string;

  @IsUUID('4')
  agenteId: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  notasRevision?: string;
}

export class PrevisualizarInformeDto {
  @IsUUID('4')
  proyectoId: string;

  @IsUUID('4')
  agenteId: string;
}
