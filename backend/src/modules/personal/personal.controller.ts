import { Controller, Get, Param, ParseUUIDPipe } from '@nestjs/common';
import { PersonalService } from './personal.service';

// TODO: descomentar cuando auth esté listo globalmente
// import { UseGuards } from '@nestjs/common';
// import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';

@Controller('personal')
// @UseGuards(JwtAuthGuard)
export class PersonalController {
  constructor(private readonly personalService: PersonalService) {}

  @Get('emos')
  async getEmosPersonal() {
    return this.personalService.getEmosPersonal();
  }

  @Get('emos/resumen')
  async getEmosResumen() {
    return this.personalService.getEmosResumen();
  }

  @Get(':id/emo')
  async getEmoPersonal(@Param('id', ParseUUIDPipe) id: string) {
    return this.personalService.getEmoPersonal(id);
  }
}
