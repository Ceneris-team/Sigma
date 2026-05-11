import { Module, ValidationPipe } from '@nestjs/common';
import { APP_GUARD, APP_PIPE } from '@nestjs/core';
import { ConfigModule } from '@nestjs/config';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AuthModule } from './modules/auth/auth.module';
import { UsuariosModule } from './modules/usuarios/usuarios.module';
import { EmosSyncModule } from './modules/emos-sync/emos-sync.module';
import { JwtAuthGuard } from './modules/auth/guards/jwt-auth.guard';
import { ProyectosModule } from './modules/proyectos/proyectos.module';
import { ClientesModule } from './modules/clientes/clientes.module';
import { SedesMinérasModule } from './modules/sedes-mineras/sedes-mineras.module';
import { PersonalModule } from './modules/personal/personal.module';
import { DrizzleModule } from './db/drizzle.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    DrizzleModule,
    AuthModule,
    UsuariosModule,
    EmosSyncModule,
    ProyectosModule,
    ClientesModule,
    SedesMinérasModule,
    PersonalModule,
  ],
  controllers: [AppController],
  providers: [
    {
      provide: APP_PIPE,
      useValue: new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    },
    AppService,
//    {
  //      provide: APP_GUARD,
//      useClass: JwtAuthGuard,
 //   },
  ],
})
export class AppModule {}