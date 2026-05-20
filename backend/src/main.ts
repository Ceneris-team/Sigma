import { NestFactory } from '@nestjs/core';
import cookieParser from 'cookie-parser';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  // Cookies (necesario para leer la cookie HttpOnly del JWT)
  app.use(cookieParser());

  // CORS — credentials: true exige origen explícito (no '*')
  app.enableCors({
    origin: ['http://localhost:3001', 'http://localhost:3000'],
    credentials: true,
  });

  const port = process.env.PORT ?? 3000;
  await app.listen(3001);
  console.log(`API listening on http://localhost:${port}`);
}
bootstrap();