import { IsNotEmpty, IsString } from 'class-validator';

export class ObservarFichaDto {
  @IsString()
  @IsNotEmpty({ message: 'El comentario de la observación es obligatorio.' })
  comentario: string;
}

export class AnularFichaDto {
  @IsString()
  @IsNotEmpty({ message: 'El motivo de anulación es obligatorio.' })
  motivo: string;
}
