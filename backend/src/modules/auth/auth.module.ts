import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ThrottlerModule } from '@nestjs/throttler';
import { AuthService } from './auth.service';
import { AlmacenLimiteLogin } from './limite-login-redis';
import { LimiteLoginModule } from './limite-login.module';
import {
  MENSAJE_LIMITE_LOGIN,
  NOMBRE_LIMITE_LOGIN,
  politicaLimiteIp,
} from './limite-login';
import { AuthController } from './auth.controller';
import { AuthCorreoService } from './auth-correo.service';
import { politicaSesion } from './sesiones';
import { JwtStrategy } from './strategies/jwt.strategy';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { RolesGuard } from './guards/roles.guard';
import { MonitoristaScopeGuard } from './guards/monitorista-scope.guard';

@Module({
  imports: [
    PassportModule.register({ defaultStrategy: 'jwt' }),
    JwtModule.registerAsync({
      imports: [ConfigModule],
      useFactory: (configService: ConfigService) => ({
        secret: configService.get<string>('JWT_SECRET'),
        // HU-19: el acceso es corto; AuthService firma con la vida de
        // `politicaSesion()` (JWT_ACCESS_MINUTOS). Esto es solo el respaldo.
        signOptions: {
          expiresIn: politicaSesion().accesoMinutos * 60,
        },
      }),
      inject: [ConfigService],
    }),
    // Límite de intentos de login por IP (HU-15). Solo lo aplica el
    // ThrottlerGuard de POST /auth/login; el resto del API no tiene límite.
    // Los valores se leen en cada petición (ver limite-login.ts). SS-274: el
    // conteo va a Redis si hay REDIS_URL (limite-login-redis.ts).
    ThrottlerModule.forRootAsync({
      imports: [LimiteLoginModule],
      inject: [AlmacenLimiteLogin],
      useFactory: (almacen: AlmacenLimiteLogin) => ({
        storage: almacen,
        throttlers: [
          {
            name: NOMBRE_LIMITE_LOGIN,
            limit: () => politicaLimiteIp().limite,
            ttl: () => politicaLimiteIp().ventanaSeg * 1000,
            skipIf: () => politicaLimiteIp().limite === 0,
          },
        ],
        errorMessage: MENSAJE_LIMITE_LOGIN,
      }),
    }),
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    AuthCorreoService,
    JwtStrategy,
    JwtAuthGuard,
    RolesGuard,
    MonitoristaScopeGuard,
  ],
  exports: [
    AuthService,
    AuthCorreoService,
    JwtAuthGuard,
    RolesGuard,
    MonitoristaScopeGuard,
    JwtModule,
  ],
})
export class AuthModule {}
