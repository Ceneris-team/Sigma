import { randomBytes } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { verificarAccesos } from './verificar-accesos-rotacion.mjs';

/** Demostración aislada: ningún adaptador abre conexiones ni lee secretos reales. */
export async function simularEvidencia(ahora = Date.now()) {
  const prefijo = 'SS26_STAGING_'; // Espacio de nombres requerido por el verificador, sin ambiente real.
  const env = datos => Object.fromEntries(Object.entries(datos).map(([k, v]) => [prefijo + k, v]));
  const clave = () => randomBytes(24).toString('hex');
  const token = id => `simulado.${Buffer.from(JSON.stringify({ sub: id, exp: ahora / 1000 + 3600 })).toString('base64url')}.sinFirmaReal`;
  const sql = env({ POSTGRES_ACTUAL: `postgresql://nuevo:${clave()}@example.invalid/prueba`, POSTGRES_ANTERIOR: `postgresql://anterior:${clave()}@example.invalid/prueba` });
  const jwt = env({ JWT_ENDPOINT: 'https://example.invalid/auth/me', JWT_ACTUAL: token('nuevo'), JWT_ANTERIOR: token('anterior') });
  const smtp = env({ SMTP_HOST: 'example.invalid', SMTP_PORT: '465', SMTP_USER_ACTUAL: 'nuevo', SMTP_PASS_ACTUAL: clave(), SMTP_USER_ANTERIOR: 'anterior', SMTP_PASS_ANTERIOR: clave() });
  const emos = env({ EMOS_ANTERIOR: `postgresql://historico:${clave()}@example.invalid/prueba` });
  const rechazarSql = async () => { throw { code: '28P01' }; };
  const casos = [
    ['postgres', 'Nuevo aceptado y anterior rechazado', sql, { postgres: async url => url.includes('//nuevo:') ? true : rechazarSql() }, 0],
    ['postgres', 'Credencial anterior aún aceptada', sql, { postgres: async () => true }, 1],
    ['postgres', 'Fallo de red no acredita revocación', sql, { postgres: async () => { throw { code: 'ETIMEDOUT' }; } }, 1],
    ['jwt', 'Token nuevo aceptado y anterior rechazado', jwt, { jwt: async (_url, t) => t === jwt[prefijo + 'JWT_ACTUAL'] ? 200 : 401 }, 0],
    ['jwt', 'Token anterior aún aceptado', jwt, { jwt: async () => 200 }, 1],
    ['smtp', 'Login nuevo aceptado y anterior rechazado', smtp, { smtp: async (_h, _p, auth) => { if (auth.user === 'anterior') throw { code: 'EAUTH', responseCode: 535 }; return true; } }, 0],
    ['smtp', 'Login anterior aún aceptado', smtp, { smtp: async () => true }, 1],
    ['emos-retirado', 'Acceso histórico rechazado', emos, { postgres: rechazarSql }, 0],
    ['emos-retirado', 'Acceso histórico aún aceptado', emos, { postgres: async () => true }, 1],
  ];
  const resultados = [];
  for (const [familia, escenario, datos, adaptadores, esperado] of casos) {
    const r = await verificarAccesos(['staging', familia], datos, adaptadores, ahora);
    resultados.push({ familia, escenario, codigoEsperado: esperado, codigoObservado: r.codigo,
      accesoNuevoSimulado: r.informe.accesoNuevo, accesoAnteriorSimulado: r.informe.accesoAnterior,
      pruebaDelVerificador: r.codigo === esperado ? 'PASA' : 'NO_PASA' });
  }
  return {
    titulo: 'SS-26 / HT-10 — REPORTE DE PRUEBA SIMULADA',
    tipoEvidencia: 'SIMULACION_SIN_ACCESOS_REALES',
    fecha: new Date(ahora).toISOString(), entorno: 'simulacion-local',
    advertencia: 'No acredita retiro de EMOs, rotación, revocación ni continuidad en staging o producción. No es un comprobante del proveedor ni aprobación de QA.',
    acreditaCP391: false, acreditaCP395aCP398: false, acreditaCP402: false,
    aptoParaCierreSS26: false, conexionesReales: 0,
    origen: 'scripts/simular-evidencia-ss26.mjs con adaptadores sintéticos inyectados',
    comando: 'node scripts/simular-evidencia-ss26.mjs',
    resultados,
    resultadoSimulacion: resultados.every(r => r.pruebaDelVerificador === 'PASA') ? 'PASA' : 'NO_PASA',
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const reporte = await simularEvidencia();
  console.log(JSON.stringify(reporte, null, 2));
  process.exitCode = reporte.resultadoSimulacion === 'PASA' ? 0 : 1;
}
