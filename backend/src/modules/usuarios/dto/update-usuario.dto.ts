import { IsEmail, IsString, Length } from 'class-validator';

export class UpdateUsuarioDto {
  @IsString()
  @Length(1, 150)
  nombre!: string;

  @IsEmail()
  @Length(1, 150)
  email!: string;
}
