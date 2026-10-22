/**
 * Arranque de la aplicación Nest. Se importa desde main.ts DESPUÉS de cargar
 * los secretos (config/cargar-secretos.ts): importar este archivo evalúa
 * AppModule y db/client.ts, que leen las credenciales en ese momento.
 */
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';
import { json, urlencoded } from 'express';
import { join } from 'path';
import { AppModule } from './app.module';
import { trustProxy } from './modules/auth/limite-login';

export async function arrancar() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);

  // req.ip = IP real del usuario detrás de nginx y apache (HU-15, límite de
  // login por IP). Ver trustProxy() en modules/auth/limite-login.ts.
  app.set('trust proxy', trustProxy());

  app.use(json({ limit: '10mb' }));
  app.use(urlencoded({ limit: '10mb', extended: true }));

  // Cookies (necesario para leer la cookie HttpOnly del JWT)
  app.use(cookieParser());

  // CORS — credentials: true exige origen explícito (no '*').
  // Debe registrarse ANTES de useStaticAssets: el middleware estático responde
  // y corta la cadena antes de llegar a CORS, dejando las respuestas de /uploads
  // sin cabecera Access-Control-Allow-Origin (rompe fetch() cross-origin, aunque
  // las <img src> sigan funcionando por no requerir CORS).
  const corsOrigins = [
    'http://localhost:3000',
    'http://127.0.0.1:3000',
    ...(process.env.CORS_ORIGINS?.split(',').map((o) => o.trim()).filter(Boolean) ??
      []),
  ];
  app.enableCors({ origin: corsOrigins, credentials: true });

  app.useStaticAssets(join(process.cwd(), 'uploads'), { prefix: '/uploads/' });

  const port = Number(process.env.PORT ?? 3001);
  await app.listen(port);
  console.log(`API listening on http://localhost:${port}`);
}
