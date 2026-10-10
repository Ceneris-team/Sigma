import { Type } from 'class-transformer';
import { IsArray, IsBoolean, IsString, Length, ValidateNested } from 'class-validator';

export class AsignacionRolModuloDto {
  /** Nombre del rol en BD ('monitorista', 'gabinete', …). */
  @IsString()
  @Length(1, 50)
  rol!: string;

  @IsString()
  @Length(1, 60)
  modulo!: string;

  @IsBoolean()
  visible!: boolean;
}

/** Solo las celdas que cambian; las que no vienen se quedan como están. */
export class FijarRolesModulosDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AsignacionRolModuloDto)
  asignaciones!: AsignacionRolModuloDto[];
}
