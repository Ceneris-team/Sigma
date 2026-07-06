import { Body, Controller, Get, Param, Patch } from '@nestjs/common';
import { ProgramasService } from './programas.service';
import { UpdateProgramaDto } from './dto/update-programa.dto';
import { Public } from '../auth/decorators/public.decorator';

@Public()
@Controller('programas')
export class ProgramasController {
  constructor(private readonly programasService: ProgramasService) {}

  /**
   * GET /programas/:codigo — datos generales del programa (San Martín, Cerro Verde, etc.)
   */
  @Get(':codigo')
  async obtenerPorCodigo(@Param('codigo') codigo: string) {
    return this.programasService.obtenerPorCodigo(codigo);
  }

  /**
   * PATCH /programas/:codigo — edita nombre y/o código del programa.
   */
  @Patch(':codigo')
  async actualizar(
    @Param('codigo') codigo: string,
    @Body() dto: UpdateProgramaDto,
  ) {
    return this.programasService.actualizar(codigo, dto);
  }
}
