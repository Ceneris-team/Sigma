import { IsOptional, IsString, Length, Matches } from 'class-validator';

export class UpdateProgramaDto {
  @IsOptional()
  @IsString()
  @Length(1, 200)
  nombre?: string;

  @IsOptional()
  @IsString()
  @Length(1, 20)
  @Matches(/^[A-Za-z0-9-]+$/, {
    message: 'El código solo puede contener letras, números y guiones.',
  })
  codigo?: string;
}
