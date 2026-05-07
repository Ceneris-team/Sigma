import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_PIPE } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';

// Infraestructura
import { DrizzleModule } from './db/drizzle.module';

// Módulos de negocio
import { UsuariosModule } from './modules/usuarios/usuarios.module';
import { EmosSyncModule } from './modules/emos-sync/emos-sync.module';
import { ProyectosModule } from './modules/proyectos/proyectos.module';
import { ClientesModule } from './modules/clientes/clientes.module';
import { SedesMinérasModule } from './modules/sedes-mineras/sedes-mineras.module';

// TODO: agregar AuthModule cuando esté listo
// import { AuthModule } from './modules/auth/auth.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    DrizzleModule,
    UsuariosModule,
    EmosSyncModule,
    ProyectosModule,
    ClientesModule,
    SedesMinérasModule,
  ],
  providers: [
    {
      provide: APP_PIPE,
      useValue: new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    },
  ],
})
export class AppModule {}