import { PdfWorkerClienteModule } from './pdf-worker/lifecycle';
import { IdentidadModule } from './modules/identidad/identidad.module';
import { RolTenantPermisosGuard } from './modules/roles-tenant/rol-tenant-permisos.guard';
import { RolesTenantModule } from './modules/roles-tenant/roles-tenant.module';
import { MiddlewareConsumer, Module, NestModule, ValidationPipe } from '@nestjs/common';
import { APP_GUARD, APP_PIPE } from '@nestjs/core';
import { ConfigModule } from '@nestjs/config';
import { join } from 'path';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AuthModule } from './modules/auth/auth.module';
import { UsuariosModule } from './modules/usuarios/usuarios.module';
import { PersonalModule } from './modules/personal/personal.module';
import { SedesMinérasModule } from './modules/sedes-mineras/sedes-mineras.module';
import { JwtAuthGuard } from './modules/auth/guards/jwt-auth.guard';
import { MonitoristaScopeGuard } from './modules/auth/guards/monitorista-scope.guard';
import { ModuloActivoGuard } from './common/guards/modulo-activo.guard';
import { ProyectoDelProgramaGuard } from './common/guards/proyecto-del-programa.guard';
import { ProgramaContextoMiddleware } from './modules/programas/programa-contexto.middleware';
import { ProyectosModule } from './modules/proyectos/proyectos.module';
import { ProgramasModule } from './modules/programas/programas.module';
import { ClientesModule } from './modules/clientes/clientes.module';
import { DrizzleModule } from './db/drizzle.module';
import { CronogramaModule } from './modules/cronograma/cronograma.module';
import { UploadModule } from './modules/upload/upload.module';
import { EquiposModule } from './modules/equipos/equipos.module';
import { AusenciasModule } from './modules/ausencias/ausencias.module';
import { InformesModule } from './modules/informes/informes.module';
import { MonitoreoModule } from './modules/monitoreo/monitoreo.module';
import { AnalisisGasesModule } from './modules/analisis-gases/analisis-gases.module';
import { CadenasCustodiaModule } from './modules/cadenas-custodia/cadenas-custodia.module';
import { ReportesCampoModule } from './modules/reportes-campo/reportes-campo.module';
import { PushNotificationsModule } from './modules/push-notifications/push-notifications.module';
import { NotificacionesOrganizacionModule } from './modules/notificaciones-organizacion/notificaciones.module';
import { HeadcountsModule } from './modules/headcounts/headcounts.module';
import { CatalogosModule } from './modules/catalogos/catalogos.module';
import { ConfiguracionEspacioModule } from './modules/configuracion-espacio/configuracion-espacio.module';
import { validarEntorno } from './config/validar-entorno';
import { RetencionModule } from './modules/retencion/retencion.module';
import { OrganizacionesModule } from './modules/organizaciones/organizaciones.module';
import { ColaTrabajosModule } from './modules/cola-trabajos/cola-trabajos.module';

@Module({
  imports: [
    PdfWorkerClienteModule,
    IdentidadModule,
    RolesTenantModule,
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: join(__dirname, '..', '.env'),
      // En producción no arranca sin DATABASE_URL ni con un JWT_SECRET débil (HT-16).
      validate: validarEntorno,
    }),
    DrizzleModule,
    ColaTrabajosModule,
    AuthModule,
    UsuariosModule,
    PersonalModule,
    SedesMinérasModule,
    ProyectosModule,
    ProgramasModule,
    ClientesModule,
    CronogramaModule,
    UploadModule,
    EquiposModule,
    AusenciasModule,
    InformesModule,
    MonitoreoModule,
    AnalisisGasesModule,
    CadenasCustodiaModule,
    ReportesCampoModule,
    PushNotificationsModule,
    NotificacionesOrganizacionModule,
    HeadcountsModule,
    CatalogosModule,
    ConfiguracionEspacioModule,
    RetencionModule,
    OrganizacionesModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    {
      provide: APP_PIPE,
      useValue: new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    },
    {
      provide: APP_GUARD,
      useClass: MonitoristaScopeGuard,
    },
    {
      provide: APP_GUARD,
      useClass: JwtAuthGuard,
    },
    // Después de la sesión: 403 en los endpoints de un módulo apagado en el
    // programa de la petición (@RequiereModulo). Ver common/guards/modulo-activo.guard.
    {
      provide: APP_GUARD,
      useClass: ModuloActivoGuard,
    },
    {
      provide: APP_GUARD,
      useClass: RolTenantPermisosGuard,
    },
    // 404 cuando la ruta o el cuerpo traen un proyecto de otro programa.
    // Ver common/guards/proyecto-del-programa.guard.
    {
      provide: APP_GUARD,
      useClass: ProyectoDelProgramaGuard,
    },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    // Resuelve el espacio/programa de cada petición (req.programa +
    // programaActual()) para que los servicios aíslen los entornos demo.
    // Nunca bloquea; corre antes que los guards, también en rutas @Public.
    consumer.apply(ProgramaContextoMiddleware).forRoutes('*');
  }
}
