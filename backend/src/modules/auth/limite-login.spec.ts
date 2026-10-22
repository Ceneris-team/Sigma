/**
 * HU-15 (SIG-36), CA4: límite de intentos de login por IP.
 *
 * Se levanta un controlador real con el mismo ThrottlerModule/ThrottlerGuard
 * que AuthModule y el mismo `trust proxy` que arranque.ts, y se simula la
 * cadena de producción: el usuario llega por nginx → apache → backend, los
 * dos proxies en 127.0.0.1 (supertest también conecta desde 127.0.0.1).
 */
import {
  Controller,
  HttpCode,
  INestApplication,
  Post,
  UseGuards,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { NestExpressApplication } from '@nestjs/platform-express';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import request from 'supertest';
import {
  MENSAJE_LIMITE_LOGIN,
  NOMBRE_LIMITE_LOGIN,
  POLITICA_LIMITE_IP_POR_DEFECTO,
  politicaLimiteIp,
  trustProxy,
} from './limite-login';

describe('Política del límite por IP (HU-15, CA4)', () => {
  it('por defecto: 30 intentos por minuto', () => {
    expect(POLITICA_LIMITE_IP_POR_DEFECTO).toEqual({
      limite: 30,
      ventanaSeg: 60,
    });
    expect(politicaLimiteIp({})).toEqual({ limite: 30, ventanaSeg: 60 });
  });

  it('se configura por entorno y 0 lo apaga', () => {
    expect(
      politicaLimiteIp({ LOGIN_LIMITE_IP: '10', LOGIN_VENTANA_SEG: '30' }),
    ).toEqual({
      limite: 10,
      ventanaSeg: 30,
    });
    expect(politicaLimiteIp({ LOGIN_LIMITE_IP: '0' }).limite).toBe(0);
  });

  it('ignora valores inválidos', () => {
    expect(
      politicaLimiteIp({ LOGIN_LIMITE_IP: 'x', LOGIN_VENTANA_SEG: '0' }),
    ).toEqual({
      limite: 30,
      ventanaSeg: 60,
    });
  });

  it('trust proxy por defecto confía solo en los proxies locales', () => {
    expect(trustProxy({})).toBe('loopback');
    expect(trustProxy({ TRUST_PROXY: '2' })).toBe(2);
    expect(trustProxy({ TRUST_PROXY: 'false' })).toBe(false);
  });
});

@Controller('auth')
class LoginDePrueba {
  @UseGuards(ThrottlerGuard)
  @Post('login')
  @HttpCode(200)
  login() {
    return { ok: true };
  }
}

describe('Límite por IP con la cadena nginx → apache → backend (HU-15, CA4)', () => {
  let app: INestApplication;
  const LIMITE = 5;
  const entornoOriginal = { ...process.env };

  beforeAll(async () => {
    process.env.LOGIN_LIMITE_IP = String(LIMITE);
    process.env.LOGIN_VENTANA_SEG = '60';
    const modulo = await Test.createTestingModule({
      imports: [
        ThrottlerModule.forRoot({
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
      ],
      controllers: [LoginDePrueba],
    }).compile();
    app = modulo.createNestApplication<NestExpressApplication>();
    (app as NestExpressApplication).set('trust proxy', trustProxy({}));
    await app.init();
  });

  afterAll(async () => {
    process.env = entornoOriginal;
    await app.close();
  });

  // nginx agrega la IP del usuario; apache agrega la de nginx (127.0.0.1).
  const desde = (ipUsuario: string, falsificada?: string) =>
    request(app.getHttpServer())
      .post('/auth/login')
      .set(
        'X-Forwarded-For',
        [falsificada, ipUsuario, '127.0.0.1'].filter(Boolean).join(', '),
      );

  it('deja pasar hasta el límite y responde 429 con mensaje claro al pasarlo', async () => {
    for (let i = 0; i < LIMITE; i++) await desde('203.0.113.10').expect(200);
    const r = await desde('203.0.113.10').expect(429);
    expect(r.body.message).toBe(MENSAJE_LIMITE_LOGIN);
  });

  it('el límite es por IP: otro usuario no queda afectado', async () => {
    await desde('198.51.100.20').expect(200);
  });

  it('no se puede evadir inventando un X-Forwarded-For distinto en cada intento', async () => {
    for (let i = 0; i < LIMITE; i++)
      await desde('192.0.2.30', `10.0.0.${i + 1}`).expect(200);
    await desde('192.0.2.30', '10.9.9.9').expect(429);
  });

  it('con LOGIN_LIMITE_IP=0 no hay límite (pruebas de carga)', async () => {
    process.env.LOGIN_LIMITE_IP = '0';
    for (let i = 0; i < LIMITE + 3; i++)
      await desde('203.0.113.10').expect(200);
    process.env.LOGIN_LIMITE_IP = String(LIMITE);
  });
});
