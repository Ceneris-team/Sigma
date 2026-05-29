import { IsNotEmpty, IsString } from 'class-validator';

export class ActualizarSustentoDto {
  @IsNotEmpty({ message: 'El sustento documental es obligatorio.' })
  @IsString()
  sustento_doc_url: string;

  @IsNotEmpty({ message: 'El nombre del sustento es obligatorio.' })
  @IsString()
  sustento_doc_nombre: string;
}
