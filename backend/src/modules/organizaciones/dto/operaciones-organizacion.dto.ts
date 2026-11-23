import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, Length } from 'class-validator';

const recortar = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

/**
 * SIG-595: toda operación del owner sobre una organización lleva un motivo.
 * Queda en auditoria_acciones y, al suspender, se guarda en la organización.
 */
export class MotivoOperacionDto {
  @Transform(recortar)
  @IsString()
  @IsNotEmpty({ message: 'Indica el motivo de la operación.' })
  @Length(5, 500, { message: 'El motivo debe tener entre 5 y 500 caracteres.' })
  motivo!: string;
}

export class CambiarPlanDto extends MotivoOperacionDto {
  /** Se valida contra el catálogo en el servicio: un plan que no existe es 422. */
  @Transform(recortar)
  @IsString()
  @Length(1, 40)
  plan!: string;
}
