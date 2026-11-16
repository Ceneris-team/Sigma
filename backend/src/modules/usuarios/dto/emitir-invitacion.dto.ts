import { IsEmail, IsIn, IsOptional, IsString, Length } from 'class-validator';
import { ROL_FRONTEND_A_DB, ROL_FRONTEND_VALUES } from '../usuarios.constants';

export class EmitirInvitacionDto {
  @IsEmail()
  @Length(1, 150)
  email!: string;

  @IsIn(ROL_FRONTEND_VALUES)
  rol!: keyof typeof ROL_FRONTEND_A_DB;

  @IsOptional()
  @IsString()
  @Length(1, 20)
  programa?: string;
}
