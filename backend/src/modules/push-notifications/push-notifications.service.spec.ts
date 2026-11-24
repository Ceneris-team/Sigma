import { generateKeyPairSync, verify } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import { sql } from 'drizzle-orm';
import { PushNotificationService } from './push-notifications.service';

describe('HU-40 · transporte Firebase HTTP v1', () => {
  it('renueva y reutiliza OAuth, y distingue un token descartado de un envío aceptado', async () => {
    const claves = generateKeyPairSync('rsa', { modulusLength: 2048 });
    const actualizar = jest
      .fn()
      .mockReturnValue({ where: jest.fn().mockResolvedValue([]) });
    const tokens = [
      { id: 'token-1', token: 'destino-activo', plataforma: 'fcm' },
      { id: 'token-2', token: 'destino-inactivo', plataforma: 'fcm' },
    ];
    const db = {
      select: (columnas?: object) => ({
        from: () => ({
          where: () => (columnas ? sql`SELECT 1` : Promise.resolve(tokens)),
        }),
      }),
      update: () => ({ set: actualizar }),
    };
    const config = new ConfigService({
      FCM_PROJECT_ID: 'sigma-qa',
      FCM_CLIENT_EMAIL: 'fcm@sigma.test',
      FCM_PRIVATE_KEY: claves.privateKey
        .export({ format: 'pem', type: 'pkcs8' })
        .toString(),
    });
    const servicio = new PushNotificationService(db as never, config);
    const fetchFalso = jest
      .spyOn(globalThis, 'fetch')
      .mockImplementation(async (url, opciones) => {
        if (url === 'https://oauth2.googleapis.com/token') {
          const [cabecera, cuerpo, firma] = (opciones?.body as URLSearchParams)
            .get('assertion')!
            .split('.');
          expect(
            verify(
              'RSA-SHA256',
              Buffer.from(`${cabecera}.${cuerpo}`),
              claves.publicKey,
              Buffer.from(firma, 'base64url'),
            ),
          ).toBe(true);
          expect(
            JSON.parse(Buffer.from(cuerpo, 'base64url').toString()),
          ).toMatchObject({
            iss: 'fcm@sigma.test',
            scope: 'https://www.googleapis.com/auth/firebase.messaging',
          });
          return Response.json({
            access_token: 'oauth-prueba',
            expires_in: 3600,
          });
        }
        expect(url).toBe(
          'https://fcm.googleapis.com/v1/projects/sigma-qa/messages:send',
        );
        expect(opciones?.headers).toMatchObject({
          Authorization: 'Bearer oauth-prueba',
        });
        const solicitud = JSON.parse(String(opciones?.body));
        return solicitud.message.token === 'destino-activo'
          ? Response.json({ name: 'enviado' })
          : Response.json(
              { error: { details: [{ errorCode: 'UNREGISTERED' }] } },
              { status: 404 },
            );
      });
    try {
      await expect(
        servicio.enviarConResultado('qa', {
          title: 'Aviso QA',
          body: 'Prueba',
        }),
      ).resolves.toEqual({
        activo: true,
        enviados: 1,
        errores: 0,
        rebotes: 1,
      });
      expect(fetchFalso).toHaveBeenCalledTimes(3);
      expect(actualizar).toHaveBeenCalledWith(
        expect.objectContaining({ activo: false }),
      );
    } finally {
      fetchFalso.mockRestore();
    }
  });
});
