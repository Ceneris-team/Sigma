import { IsUUID, IsOptional, IsString, MaxLength } from 'class-validator';

export class AprobarInformeDto {
  @IsUUID('4')
  versionId: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notasRevision?: string;
}
