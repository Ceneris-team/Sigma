import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  compararVersiones,
  verificarRotacion,
} from './verificar-rotacion-secretos.mjs';

function datos() {
  const url = new URL('postgresql://control@example.invalid/base');
  url.password = randomBytes(24).toString('hex');
  return {
    JWT_SECRET: randomBytes(48).toString('base64url'),
    DATABASE_URL: url.href,
    CENERIS_DB_URL: url.href,
    SMTP_USER: 'control@example.invalid',
    SMTP_PASS: randomBytes(24).toString('hex'),
    RRHH_SYNC_API_KEY: randomBytes(32).toString('hex'),
  };
}
const env = {
  AWS_SECRET_ID_STAGING: 'sigma/staging/backend',
  AWS_SECRET_ID_PRODUCTION: 'sigma/prod/backend',
};
const fila = (filas, clave) => filas.find((f) => f.credencial === clave).estado;

test('detecta el cambio de cada credencial y nunca devuelve sus valores', () => {
  const a = datos(),
    b = datos();
  const filas = compararVersiones(a, b);
  assert(filas.every((f) => f.estado === 'CAMBIO_EN_GESTOR'));
  const salida = JSON.stringify(filas);
  for (const valor of [...Object.values(a), ...Object.values(b)])
    assert(!salida.includes(valor));
});
test('rechaza una rotación que solo cambia la versión o una sola credencial', () => {
  const anterior = datos();
  assert(
    compararVersiones(anterior, anterior).every(
      (f) => f.estado === 'SIN_CAMBIO',
    ),
  );
  const actual = { ...anterior, JWT_SECRET: datos().JWT_SECRET };
  const filas = compararVersiones(actual, anterior);
  assert.equal(fila(filas, 'JWT_SECRET'), 'CAMBIO_EN_GESTOR');
  assert.equal(fila(filas, 'DATABASE_URL'), 'SIN_CAMBIO');
});
test('cambiar el host, el usuario o la codificación sin cambiar la contraseña no cuenta', () => {
  const anterior = datos();
  const url = new URL(anterior.DATABASE_URL);
  url.hostname = 'otro.example.invalid';
  url.username = 'otro';
  const actual = { ...anterior, DATABASE_URL: url.href };
  assert.equal(
    fila(compararVersiones(actual, anterior), 'DATABASE_URL'),
    'SIN_CAMBIO',
  );
  url.password = '%61bc';
  anterior.DATABASE_URL = url.href;
  url.password = 'abc';
  actual.DATABASE_URL = url.href;
  assert.equal(
    fila(compararVersiones(actual, anterior), 'DATABASE_URL'),
    'SIN_CAMBIO',
  );
});
test('una URL inválida o sin contraseña no demuestra rotación', () => {
  const anterior = datos();
  for (const DATABASE_URL of [
    'incorrecta',
    'https://example.invalid',
    'postgresql://control@example.invalid/base',
  ]) {
    assert.equal(
      fila(
        compararVersiones({ ...datos(), DATABASE_URL }, anterior),
        'DATABASE_URL',
      ),
      'FALTA_CREDENCIAL_VIGENTE',
    );
  }
});
test('rechaza JWT cortos y secretos vacíos o sin versión base comparable', () => {
  const anterior = datos();
  assert.equal(
    fila(
      compararVersiones({ ...datos(), JWT_SECRET: 'corto' }, anterior),
      'JWT_SECRET',
    ),
    'CONFIGURACION_INVALIDA',
  );
  assert.equal(
    fila(
      compararVersiones({ ...datos(), JWT_SECRET: ' ' }, anterior),
      'JWT_SECRET',
    ),
    'FALTA_CREDENCIAL_VIGENTE',
  );
  assert.equal(
    fila(compararVersiones(datos(), {}), 'JWT_SECRET'),
    'SIN_BASE_COMPARABLE',
  );
});
test('SMTP inactivo en ambas versiones no se presenta como rotado', () => {
  const a = datos(),
    b = datos();
  delete a.SMTP_PASS;
  delete a.SMTP_USER;
  delete b.SMTP_PASS;
  delete b.SMTP_USER;
  assert.equal(fila(compararVersiones(a, b), 'SMTP_PASS'), 'NO_CONFIGURADA');
});
test('SMTP retirado, sin usuario o sin contraseña exige resolver la configuración', () => {
  const anterior = datos();
  const actual = datos();
  delete actual.SMTP_PASS;
  assert.equal(
    fila(compararVersiones(actual, anterior), 'SMTP_PASS'),
    'CONFIGURACION_INVALIDA',
  );
  delete actual.SMTP_USER;
  assert.equal(
    fila(compararVersiones(actual, anterior), 'SMTP_PASS'),
    'FALTA_CREDENCIAL_VIGENTE',
  );
  actual.SMTP_PASS = datos().SMTP_PASS;
  assert.equal(
    fila(compararVersiones(actual, anterior), 'SMTP_PASS'),
    'CONFIGURACION_INVALIDA',
  );
});
test('captura el identificador de la base sin revelar ni aplicar valores', async () => {
  const version = randomUUID();
  const solicitudes = [];
  const resultado = await verificarRotacion(
    ['staging', '--capturar-base'],
    env,
    async (p) => {
      solicitudes.push(p);
      return { VersionId: version, SecretString: JSON.stringify(datos()) };
    },
  );
  assert.deepEqual(solicitudes, [
    { SecretId: env.AWS_SECRET_ID_STAGING, VersionStage: 'AWSCURRENT' },
  ]);
  assert.equal(resultado.informe.versionBase, version);
  assert.equal(resultado.informe.estado, 'BASE_CAPTURADA');
});
test('compara contra la base explícita y mantiene pendientes revocación y continuidad', async () => {
  const base = randomUUID(),
    nueva = randomUUID(),
    llamadas = [];
  const resultado = await verificarRotacion(
    ['production', '--comparar-con', base],
    env,
    async (p) => {
      llamadas.push(p);
      return {
        VersionId: p.VersionId ?? nueva,
        SecretString: JSON.stringify(datos()),
      };
    },
  );
  assert.equal(resultado.codigo, 0);
  assert.equal(
    resultado.informe.revocacionEnProveedores,
    'PENDIENTE_DE_VERIFICAR',
  );
  assert.equal(
    resultado.informe.continuidadServicios,
    'PENDIENTE_DE_VERIFICAR',
  );
  assert.deepEqual(llamadas[1], {
    SecretId: env.AWS_SECRET_ID_PRODUCTION,
    VersionId: base,
  });
});
test('devuelve código 1 con credenciales sin cambios aunque exista una versión nueva', async () => {
  const base = randomUUID(),
    actual = randomUUID(),
    valor = JSON.stringify(datos());
  const resultado = await verificarRotacion(
    ['staging', '--comparar-con', base],
    env,
    async (p) => ({ VersionId: p.VersionId ?? actual, SecretString: valor }),
  );
  assert.equal(resultado.codigo, 1);
  assert.equal(resultado.informe.estado, 'CAMBIOS_INCOMPLETOS');
});
test('rechaza versión sin cambiar y versión base distinta de la solicitada', async () => {
  const base = randomUUID();
  await assert.rejects(
    verificarRotacion(['staging', '--comparar-con', base], env, async () => ({
      VersionId: base,
      SecretString: '{}',
    })),
  );
  await assert.rejects(
    verificarRotacion(['staging', '--comparar-con', base], env, async () => ({
      VersionId: randomUUID(),
      SecretString: '{}',
    })),
  );
});
test('no consulta AWS con entorno/argumentos inválidos, secreto ausente o entornos compartidos', async () => {
  const leer = () => {
    throw new Error('No debe consultarse');
  };
  for (const args of [
    [],
    ['local', '--capturar-base'],
    ['production', '--comparar-con', 'invalida'],
    ['staging', '--capturar-base', 'extra'],
  ]) {
    await assert.rejects(verificarRotacion(args, env, leer), /Uso:/);
  }
  await assert.rejects(
    verificarRotacion(['production', '--capturar-base'], {}, leer),
    /Configura/,
  );
  await assert.rejects(
    verificarRotacion(
      ['staging', '--capturar-base'],
      { ...env, AWS_SECRET_ID_PRODUCTION: env.AWS_SECRET_ID_STAGING },
      leer,
    ),
    /distintos/,
  );
});
test('rechaza SecretString ausente y JSON malformado sin reflejar el contenido', async () => {
  const base = randomUUID();
  await assert.rejects(
    verificarRotacion(['staging', '--capturar-base'], env, async () => ({
      VersionId: base,
    })),
    /versión de texto/,
  );
  for (const SecretString of ['{valor_privado_sintetico', '[]', 'null']) {
    await assert.rejects(
      verificarRotacion(
        ['staging', '--comparar-con', base],
        env,
        async (p) => ({ VersionId: p.VersionId ?? randomUUID(), SecretString }),
      ),
      (error) => {
        assert.equal(error.message, 'Formato de secreto inválido.');
        return true;
      },
    );
  }
});
test('la CLI falla sin credenciales y sin mostrar entorno sensible ni stack trace', () => {
  const marcador = randomBytes(32).toString('hex');
  const resultado = spawnSync(
    process.execPath,
    [
      fileURLToPath(
        new URL('./verificar-rotacion-secretos.mjs', import.meta.url),
      ),
      'production',
      '--capturar-base',
    ],
    {
      env: {
        ...process.env,
        AWS_SECRET_ID_PRODUCTION: '',
        JWT_SECRET: marcador,
      },
      encoding: 'utf8',
      timeout: 10000,
    },
  );
  assert.equal(resultado.status, 2);
  assert.match(resultado.stderr, /No se pudo verificar/);
  assert(!resultado.stderr.includes(marcador));
  assert(!resultado.stderr.includes('at file:'));
});
