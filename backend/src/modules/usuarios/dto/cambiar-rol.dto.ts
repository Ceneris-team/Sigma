import { IsIn } from 'class-validator';
import { ROL_FRONTEND_VALUES } from '../usuarios.constants';
import type { RolFrontend } from '../usuarios.constants';

export class CambiarRolDto {
  @IsIn(ROL_FRONTEND_VALUES)
  rol!: RolFrontend;
}
