import { IsUUID, IsNumber, IsString, MinLength, IsNotEmpty } from 'class-validator';

export class CreateAjusteDescansoDto {
  @IsUUID()
  personalId: string;

  @IsNumber({ allowInfinity: false, allowNaN: false })
  delta: number;

  @IsString()
  @IsNotEmpty()
  @MinLength(10, { message: 'El motivo debe tener al menos 10 caracteres' })
  motivo: string;
}
