import { Type } from 'class-transformer';
import { ArrayMinSize, IsArray, IsInt, IsUUID, Min, ValidateNested } from 'class-validator';

export class ProgramadoItemDto {
  @IsUUID('4')
  agenteId: string;

  @IsInt()
  @Min(0)
  cantidadProgramada: number;
}

export class GuardarProgramadosDto {
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => ProgramadoItemDto)
  items: ProgramadoItemDto[];
}
