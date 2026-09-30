import { Test, TestingModule } from '@nestjs/testing';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { DB } from './db/tokens';
import { IS_PUBLIC_KEY } from './modules/auth/decorators/public.decorator';

/** Doble de Drizzle: solo se usa `execute` para el `SELECT 1` del sondeo. */
function dbFalsa(execute: () => Promise<unknown>) {
  return { execute };
}

async function montar(execute: () => Promise<unknown>) {
  const app: TestingModule = await Test.createTestingModule({
    controllers: [AppController],
    providers: [AppService, { provide: DB, useValue: dbFalsa(execute) }],
  }).compile();
  return app.get<AppController>(AppController);
}

describe('AppController', () => {
  describe('root', () => {
    it('should return "Hello World!"', async () => {
      const appController = await montar(() => Promise.resolve([]));
      expect(appController.getHello()).toBe('Hello World!');
    });

    it('GET / no es público: el guard global le exige sesión', () => {
      // El sondeo vive en /health justamente para que la raíz no tenga que
      // abrirse. Si algún día alguien la marca @Public(), este test lo dice.
      expect(
        Reflect.getMetadata(IS_PUBLIC_KEY, AppController.prototype.getHello),
      ).toBeUndefined();
    });
  });

  describe('GET /health', () => {
    it('es público: nginx y pm2 lo sondean sin cookie', () => {
      expect(
        Reflect.getMetadata(IS_PUBLIC_KEY, AppController.prototype.getSalud),
      ).toBe(true);
    });

    it('con la base respondiendo devuelve estado ok', async () => {
      const appController = await montar(() => Promise.resolve([{ '?column?': 1 }]));
      const salud = await appController.getSalud();
      expect(salud.estado).toBe('ok');
      expect(salud.baseDatos).toBe(true);
      expect(Date.parse(salud.fecha)).not.toBeNaN();
    });

    it('con la base caída devuelve degradado en vez de lanzar', async () => {
      const appController = await montar(() => Promise.reject(new Error('ECONNREFUSED')));
      const salud = await appController.getSalud();
      expect(salud.estado).toBe('degradado');
      expect(salud.baseDatos).toBe(false);
    });

    it('no filtra ningún dato de negocio', async () => {
      const appController = await montar(() => Promise.resolve([]));
      const salud = await appController.getSalud();
      expect(Object.keys(salud).sort()).toEqual(['baseDatos', 'estado', 'fecha']);
    });
  });
});
