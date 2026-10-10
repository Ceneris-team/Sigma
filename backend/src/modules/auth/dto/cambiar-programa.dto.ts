import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class CambiarProgramaDto {
  /** Código del espacio al que se entra (programas.codigo). */
  @IsString()
  @IsNotEmpty({ message: 'Indica el código del espacio.' })
  @MaxLength(30)
  codigo!: string;
}
