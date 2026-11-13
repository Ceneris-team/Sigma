import {
  IsIn,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import {
  TIPOS_ENTREGABLE,
  type AjustesPlantilla,
  type TipoEntregable,
} from './plantilla.model';
export class ConsultarPlantillaDto {
  @IsIn(TIPOS_ENTREGABLE)
  tipo: TipoEntregable;
  @IsOptional()
  @IsUUID()
  agenteId?: string;
}
export class GuardarPlantillaDto extends ConsultarPlantillaDto {
  @IsObject()
  ajustes: AjustesPlantilla;
  @IsString()
  @MaxLength(100)
  revision: string;
}
export class PrevisualizarPlantillaDto extends ConsultarPlantillaDto {
  @IsObject()
  ajustes: AjustesPlantilla;
}
