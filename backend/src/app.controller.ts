import { Controller, Get } from '@nestjs/common';
import { AppService, type EstadoSalud } from './app.service';
import { Public } from './modules/auth/decorators/public.decorator';

@Controller()
export class AppController {
  constructor(private readonly appService: AppService) {}

  @Get()
  getHello(): string {
    return this.appService.getHello();
  }

  /**
   * GET /health — sondeo sin sesión, para nginx, pm2 y el badge de conexión.
   *
   * Es uno de los tres únicos endpoints públicos que quedan (con POST
   * /auth/login y el sync de RRHH, que lleva su propia API key). No expone
   * ningún dato: estado del proceso, si Postgres contesta y la hora.
   *
   * `GET /` sigue exigiendo sesión a propósito: devuelve un saludo y no es un
   * healthcheck, aunque hasta ahora se usara como tal.
   */
  @Public()
  @Get('health')
  getSalud(): Promise<EstadoSalud> {
    return this.appService.getSalud();
  }
}
