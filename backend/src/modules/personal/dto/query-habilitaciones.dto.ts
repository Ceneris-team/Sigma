import { IsOptional, IsUUID } from 'class-validator';

export class QueryHabilitacionesDto {
  @IsOptional()
  @IsUUID('4')
  sedeMineraId?: string;
}
