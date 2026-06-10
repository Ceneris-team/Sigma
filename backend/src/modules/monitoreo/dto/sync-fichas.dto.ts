import { Type } from 'class-transformer';
import { IsArray, ValidateNested } from 'class-validator';
import { CrearFichaDto } from './crear-ficha.dto';

export class SyncFichasDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CrearFichaDto)
  fichas: CrearFichaDto[];
}
