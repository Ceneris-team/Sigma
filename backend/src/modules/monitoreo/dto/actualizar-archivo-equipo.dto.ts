import { IsBoolean, IsOptional } from 'class-validator';

export class ActualizarArchivoEquipoDto {
  @IsOptional()
  @IsBoolean()
  incluirGraficaInforme?: boolean;
}
