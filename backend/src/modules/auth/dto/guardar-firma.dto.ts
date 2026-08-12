import { IsNotEmpty, IsString } from 'class-validator';

export class GuardarFirmaDto {
  @IsString()
  @IsNotEmpty({ message: 'La imagen de la firma es obligatoria.' })
  imagenBase64: string;
}
