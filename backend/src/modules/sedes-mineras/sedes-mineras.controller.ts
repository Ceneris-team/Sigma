import { Controller, Get } from '@nestjs/common';
import { SedesMinérasService } from './sedes-mineras.service';
import { Public } from '../auth/decorators/public.decorator';

@Public()
@Controller('sedes-mineras')
export class SedesMinérasController {
  constructor(private readonly sedesService: SedesMinérasService) {}

  @Get()
  async listar() {
    return this.sedesService.listarActivas();
  }
}