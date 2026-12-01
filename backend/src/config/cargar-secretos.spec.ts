import { cargarSecretos } from './cargar-secretos';

describe('cargarSecretos', () => {
  it('sin AWS_SECRET_ID no consulta AWS: en local manda el .env', async () => {
    const leer = jest.fn();
    const entorno: NodeJS.ProcessEnv = { JWT_SECRET: 'del-env' };

    await expect(cargarSecretos(entorno, leer)).resolves.toEqual([]);
    expect(leer).not.toHaveBeenCalled();
    expect(entorno.JWT_SECRET).toBe('del-env');
  });

  it('con AWS_SECRET_ID vuelca las claves del secreto y le ganan al .env', async () => {
    const leer = jest.fn().mockResolvedValue(
      JSON.stringify({
        JWT_SECRET: 'del-gestor',
        DATABASE_URL: 'postgres://gestor',
      }),
    );
    const entorno: NodeJS.ProcessEnv = {
      AWS_SECRET_ID: 'sigma/prod/backend',
      JWT_SECRET: 'del-env-viejo',
    };

    await expect(cargarSecretos(entorno, leer)).resolves.toEqual([
      'JWT_SECRET',
      'DATABASE_URL',
    ]);
    expect(leer).toHaveBeenCalledWith('sigma/prod/backend');
    expect(entorno.JWT_SECRET).toBe('del-gestor');
    expect(entorno.DATABASE_URL).toBe('postgres://gestor');
  });

  it('convierte números y booleanos a texto, como un .env', async () => {
    const leer = jest
      .fn()
      .mockResolvedValue(JSON.stringify({ SMTP_PORT: 587, FLAG: true }));
    const entorno: NodeJS.ProcessEnv = { AWS_SECRET_ID: 'x' };

    await cargarSecretos(entorno, leer);
    expect(entorno.SMTP_PORT).toBe('587');
    expect(entorno.FLAG).toBe('true');
  });

  it('si AWS no responde, falla el arranque en vez de seguir con el .env', async () => {
    const leer = jest
      .fn()
      .mockRejectedValue(new Error('AccessDeniedException'));
    const entorno: NodeJS.ProcessEnv = {
      AWS_SECRET_ID: 'sigma/prod/backend',
      JWT_SECRET: 'viejo',
    };

    await expect(cargarSecretos(entorno, leer)).rejects.toThrow(
      'No se pudo leer el secreto "sigma/prod/backend" de AWS Secrets Manager.',
    );
    expect(entorno.JWT_SECRET).toBe('viejo');
  });

  it('rechaza un secreto vacío, que no sea JSON o que no sea un objeto', async () => {
    const entorno = (): NodeJS.ProcessEnv => ({ AWS_SECRET_ID: 's' });

    await expect(
      cargarSecretos(entorno(), jest.fn().mockResolvedValue(undefined)),
    ).rejects.toThrow('no tiene valor de texto');
    await expect(
      cargarSecretos(entorno(), jest.fn().mockResolvedValue('JWT_SECRET=x')),
    ).rejects.toThrow('no es un JSON de pares clave/valor');
    await expect(
      cargarSecretos(entorno(), jest.fn().mockResolvedValue('["a"]')),
    ).rejects.toThrow('no es un JSON de pares clave/valor');
  });

  it('rechaza claves cuyo valor no es un texto, sin cargar nada a medias', async () => {
    const leer = jest
      .fn()
      .mockResolvedValue(JSON.stringify({ JWT_SECRET: { anidado: 1 } }));

    await expect(cargarSecretos({ AWS_SECRET_ID: 's' }, leer)).rejects.toThrow(
      'La clave "JWT_SECRET" del secreto "s" no es un texto.',
    );
  });

  it('nunca devuelve valores, solo los nombres de las claves', async () => {
    const leer = jest
      .fn()
      .mockResolvedValue(JSON.stringify({ SMTP_PASS: 'clave-real' }));

    const cargadas = await cargarSecretos({ AWS_SECRET_ID: 's' }, leer);
    expect(cargadas).toEqual(['SMTP_PASS']);
    expect(cargadas.join()).not.toContain('clave-real');
  });

  it('HT-10: un valor inválido al final no reemplaza ninguna credencial', async () => {
    const entorno: NodeJS.ProcessEnv = {
      AWS_SECRET_ID: 's',
      JWT_SECRET: 'anterior',
    };
    const leer = jest
      .fn()
      .mockResolvedValue(
        JSON.stringify({ JWT_SECRET: 'nuevo', SMTP_PASS: { invalido: true } }),
      );
    await expect(cargarSecretos(entorno, leer)).rejects.toThrow(
      'no es un texto',
    );
    expect(entorno).toEqual({ AWS_SECRET_ID: 's', JWT_SECRET: 'anterior' });
  });

  it('HT-10: no refleja mensajes del proveedor que podrían incluir valores', async () => {
    const leer = jest
      .fn()
      .mockRejectedValue(new Error('valor_privado_sintetico'));
    const error = await cargarSecretos({ AWS_SECRET_ID: 's' }, leer).catch(
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).not.toContain('valor_privado_sintetico');
  });
});
