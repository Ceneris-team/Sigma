import { Controller, Get } from '@nestjs/common';
import { ClientesService } from './clientes.service';

// TODO: descomentar cuando auth esté listo
// import { UseGuards } from '@nestjs/common';
// import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';

@Controller('clientes')
// @UseGuards(JwtAuthGuard)
export class ClientesController {
  constructor(private readonly clientesService: ClientesService) {}

  @Get()
  async listar() {
    return this.clientesService.listarActivos();
  }
}