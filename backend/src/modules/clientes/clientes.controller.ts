import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ClientesService } from './clientes.service';
import { CreateClienteDto } from './dto/create-cliente.dto';
import { UpdateClienteDto } from './dto/update-cliente.dto';
import { Public } from '../auth/decorators/public.decorator';

@Public()
@Controller('clientes')
export class ClientesController {
  constructor(private readonly clientesService: ClientesService) {}

  @Get()
  async listar(@Query('q') q?: string) {
    return this.clientesService.listarActivos(q);
  }

  @Get('admin')
  async listarTodos(@Query('q') q?: string) {
    return this.clientesService.listarTodos(q);
  }

  @Get(':id')
  async obtener(@Param('id', ParseUUIDPipe) id: string) {
    return this.clientesService.obtenerPorId(id);
  }

  @Post()
  async crear(@Body() dto: CreateClienteDto) {
    return this.clientesService.crear(dto);
  }

  @Patch(':id')
  async actualizar(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateClienteDto,
  ) {
    return this.clientesService.actualizar(id, dto);
  }

  @Delete(':id')
  async eliminar(@Param('id', ParseUUIDPipe) id: string) {
    return this.clientesService.eliminar(id);
  }
}
