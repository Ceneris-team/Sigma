import {
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsOptional,
  ValidateIf,
  IsString,
  IsUUID,
  Length,
  Matches,
  MaxLength,
} from 'class-validator';
export class CrearRolTenantDto {
  @IsString() @Matches(/^[a-z][a-z0-9_]{1,49}$/) nombre!: string;
  @IsString() @Length(1, 100) etiqueta!: string;
  @IsOptional() @IsString() @MaxLength(500) descripcion?: string;
  @IsUUID() rolBaseId!: string;
  @IsArray()
  @ArrayUnique()
  @IsString({ each: true })
  @Length(3, 161, { each: true })
  permisos!: string[];
}
export class EditarRolTenantDto {
  @ValidateIf((_, v) => v !== undefined)
  @IsString()
  @Matches(/^[a-z][a-z0-9_]{1,49}$/)
  nombre?: string;
  @ValidateIf((_, v) => v !== undefined)
  @IsString()
  @Length(1, 100)
  etiqueta?: string;
  @ValidateIf((_, v) => v !== undefined)
  @IsString()
  @MaxLength(500)
  descripcion?: string;
  @ValidateIf((_, v) => v !== undefined)
  @IsArray()
  @ArrayUnique()
  @IsString({ each: true })
  @Length(3, 161, { each: true })
  permisos?: string[];
  @ValidateIf((_, v) => v !== undefined) @IsBoolean() activo?: boolean;
}
