import { IsUUID } from 'class-validator';

export class AsignarPersonalSimpleDto {
  @IsUUID()
  proyectoId: string;
}
