import { Type } from 'class-transformer';
import { IsArray, IsBoolean, IsInt, IsOptional, IsString, Length, Max, Min, ValidateNested } from 'class-validator';

export class AgenteProgramaDto {
  /** `agentes_monitoreo.clave`: estable, a diferencia del nombre. */
  @IsString()
  @Length(1, 60)
  clave!: string;

  @IsBoolean()
  activo!: boolean;

  /** Sin indicar: la posición en la lista. */
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(999)
  orden?: number;
}

/** Solo los agentes que cambian; los que no vienen se quedan como están. */
export class FijarAgentesDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AgenteProgramaDto)
  agentes!: AgenteProgramaDto[];
}
