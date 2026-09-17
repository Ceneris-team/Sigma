import {
  IsString,
  IsUUID,
  IsDateString,
  IsOptional,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';

export class CreateProyectoDto {
  @IsString()
  @MinLength(3)
  @MaxLength(300)
  nombre: string;

  /** Cliente existente. Alternativa: `clienteNombre` para crearlo desde el mismo formulario. */
  @ValidateIf((o: CreateProyectoDto) => !o.clienteNombre)
  @IsUUID()
  clienteId?: string;

  /** Razón social de un cliente nuevo (o existente, se busca sin distinguir mayúsculas). */
  @ValidateIf((o: CreateProyectoDto) => !o.clienteId)
  @IsString()
  @MinLength(2)
  @MaxLength(300)
  clienteNombre?: string;

  /** Sede existente. Alternativa: `sedeNombre` para crearla desde el mismo formulario. */
  @ValidateIf((o: CreateProyectoDto) => !o.sedeNombre)
  @IsUUID()
  sedeMineraId?: string;

  /** Nombre de una sede nueva (o existente, se busca sin distinguir mayúsculas). */
  @ValidateIf((o: CreateProyectoDto) => !o.sedeMineraId)
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  sedeNombre?: string;

  @IsDateString()
  fechaInicio: string; // ISO: 'YYYY-MM-DD'

  @IsDateString()
  fechaFin: string; // ISO: 'YYYY-MM-DD'

  @IsOptional()
  @IsString()
  @MaxLength(150)
  tipoServicio?: string;
}
