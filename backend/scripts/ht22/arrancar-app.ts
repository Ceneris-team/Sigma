/**
 * HT-22: arranca la aplicación real (AppModule, los mismos guards, pipes y
 * middleware que producción) sin escuchar en un puerto; las peticiones van por
 * supertest. Se importa con `import()` DESPUÉS de fijar el entorno, porque
 * `db/client.ts` lee DATABASE_URL al evaluarse.
 */
import { Module } from '@nestjs/common';
import { DiscoveryModule, NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';
import { json, urlencoded } from 'express';
import { AppModule } from '../../src/app.module';

/** AppModule + DiscoveryModule, para poder listar los controladores montados. */
@Module({ imports: [AppModule, DiscoveryModule] })
class AppConInventario {}

export async function arrancarApp(): Promise<NestExpressApplication> {
  const app = await NestFactory.create<NestExpressApplication>(
    AppConInventario,
    { logger: ['error'] },
  );
  // Igual que src/arranque.ts, salvo CORS y el puerto, que aquí no aplican.
  app.use(json({ limit: '10mb' }));
  app.use(urlencoded({ limit: '10mb', extended: true }));
  app.use(cookieParser());
  await app.init();
  return app;
}
