import { IsUUID } from 'class-validator';

export class UpdateSedeProyectoDto {
  @IsUUID('4', { message: 'sedeMineraId debe ser un UUID válido.' })
  sedeMineraId: string;
}
