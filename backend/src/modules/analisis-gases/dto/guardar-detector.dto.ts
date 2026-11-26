import { Transform } from 'class-transformer';
import {
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';
import type { EntradaDetector } from '../detectores';
import {
  FECHA_DETECTOR,
  INSTANTE_LOCAL_DETECTOR,
  LIMITES_REGISTRO_DETECTOR,
  recortarTextoDetector,
} from '../registro-detector';

const recortar = ({ value }: { value: unknown }) =>
  recortarTextoDetector(value);

export class GuardarDetectorDto implements EntradaDetector {
  @Transform(recortar)
  @IsString({ message: 'La serie debe ser texto.' })
  @IsNotEmpty({ message: 'La serie es obligatoria.' })
  @MaxLength(LIMITES_REGISTRO_DETECTOR.serie, {
    message: 'La serie admite hasta 60 caracteres.',
  })
  serie: string;

  @Transform(recortar)
  @IsString({ message: 'La marca debe ser texto.' })
  @IsNotEmpty({ message: 'La marca es obligatoria.' })
  @MaxLength(LIMITES_REGISTRO_DETECTOR.marca, {
    message: 'La marca admite hasta 100 caracteres.',
  })
  marca: string;

  @Transform(recortar)
  @IsString({ message: 'El modelo debe ser texto.' })
  @IsNotEmpty({ message: 'El modelo es obligatorio.' })
  @MaxLength(LIMITES_REGISTRO_DETECTOR.modelo, {
    message: 'El modelo admite hasta 150 caracteres.',
  })
  modelo: string;

  @Transform(recortar)
  @IsString({ message: 'La fecha de calibración debe ser texto.' })
  @Matches(FECHA_DETECTOR, {
    message: 'Ingresa la fecha de calibración en formato AAAA-MM-DD.',
  })
  fechaCalibracion: string;

  @Transform(recortar)
  @IsString({ message: 'La fecha de vencimiento debe ser texto.' })
  @Matches(FECHA_DETECTOR, {
    message: 'Ingresa la fecha de vencimiento en formato AAAA-MM-DD.',
  })
  fechaVencimiento: string;

  @Transform(({ value }: { value: unknown }) => {
    const normalizado = recortarTextoDetector(value);
    return normalizado === '' ? null : normalizado;
  })
  @IsOptional()
  @IsString({ message: 'El último bump debe ser una fecha y hora.' })
  @Matches(INSTANTE_LOCAL_DETECTOR, {
    message:
      'Ingresa el último bump en formato AAAA-MM-DDTHH:mm o AAAA-MM-DDTHH:mm:ss.',
  })
  ultimoBump?: string | null;
}
