import { IsOptional, IsString, MaxLength } from 'class-validator';
import type { EntradaDetector } from '../detectores';

export class GuardarDetectorDto implements EntradaDetector {
  @IsString() @MaxLength(60) serie: string;
  @IsString() @MaxLength(100) marca: string;
  @IsString() @MaxLength(150) modelo: string;
  @IsString() fechaCalibracion: string;
  @IsString() fechaVencimiento: string;
  @IsOptional() @IsString() ultimoBump?: string | null;
}
