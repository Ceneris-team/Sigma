import { Controller, Get } from '@nestjs/common';
import { ClientesService } from './clientes.service';
import { Public } from '../auth/decorators/public.decorator';

@Public()
@Controller('clientes')
export class ClientesController {
  constructor(private readonly clientesService: ClientesService) {}

  @Get()
  async listar() {
    return this.clientesService.listarActivos();
  }
}