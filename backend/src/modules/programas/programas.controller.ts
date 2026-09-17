import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post } from '@nestjs/common';
import { ProgramasService } from './programas.service';
import { UpdateProgramaDto } from './dto/update-programa.dto';
import { CrearDemoDto } from './dto/crear-demo.dto';
import { Public } from '../auth/decorators/public.decorator';

@Public()
@Controller('programas')
export class ProgramasController {
  constructor(private readonly programasService: ProgramasService) {}

  /**
   * GET /programas — todos los programas activos (San Martín, Cerro Verde y
   * los entornos demo), para el selector de espacios.
   */
  @Get()
  async listar() {
    return this.programasService.listar();
  }

  /**
   * POST /programas/demo — crea un entorno de prueba aislado que replica la
   * estructura (módulos, formularios, catálogos) de SM o CV sin sus datos.
   */
  @Post('demo')
  @HttpCode(HttpStatus.CREATED)
  async crearDemo(@Body() dto: CrearDemoDto) {
    return this.programasService.crearDemo(dto);
  }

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

  /**
   * DELETE /programas/:codigo — elimina un entorno demo con toda su isla de
   * datos. San Martín y Cerro Verde son permanentes: responde 403.
   */
  @Delete(':codigo')
  @HttpCode(HttpStatus.NO_CONTENT)
  async eliminarDemo(@Param('codigo') codigo: string) {
    await this.programasService.eliminarDemo(codigo);
  }
}
