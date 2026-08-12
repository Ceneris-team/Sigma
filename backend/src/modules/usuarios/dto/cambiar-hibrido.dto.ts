import { IsBoolean } from 'class-validator';

export class CambiarHibridoDto {
  @IsBoolean()
  hibrido!: boolean;
}
