import { IsUUID } from 'class-validator';

export class AsignarPersonalCerroVerdeDto {
  @IsUUID()
  proyectoId: string;
}
