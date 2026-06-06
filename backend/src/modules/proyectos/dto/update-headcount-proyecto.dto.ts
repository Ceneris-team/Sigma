import { IsInt, Min } from 'class-validator';

export class UpdateHeadcountProyectoDto {
  @IsInt({ message: 'headcount debe ser un número entero.' })
  @Min(0, { message: 'headcount no puede ser negativo.' })
  headcount: number;
}
