import { Controller, Get } from '@nestjs/common';
import { SedesMinérasService } from './sedes-mineras.service';

// TODO: descomentar cuando auth esté listo
// import { UseGuards } from '@nestjs/common';
// import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';

@Controller('sedes-mineras')
// @UseGuards(JwtAuthGuard)
export class SedesMinérasController {
  constructor(private readonly sedesService: SedesMinérasService) {}

  @Get()
  async listar() {
    return this.sedesService.listarActivas();
  }
}