import { Module } from '@nestjs/common';
import { AlmacenLimiteLogin } from './limite-login-redis';

/** SS-274: dónde se guarda el conteo del límite de login por IP (Redis o memoria). */
@Module({
  providers: [
    { provide: AlmacenLimiteLogin, useFactory: () => new AlmacenLimiteLogin() },
  ],
  exports: [AlmacenLimiteLogin],
})
export class LimiteLoginModule {}
