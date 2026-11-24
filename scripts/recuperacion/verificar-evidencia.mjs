import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export const CONTROLES = [
  'baseRestaurada', 'archivosCoherentes', 'salud', 'autenticacion',
  'aislamiento', 'flujoNegocio', 'secretosDestino', 'colasReconciliadas',
  'rutaServicio', 'copiaRemotaCifrada',
];
const REFERENCIAS = ['operacionPitr', 'manifiestoArchivos', 'validacionFuncional', 'marcadorRecuperado'];
const texto = (v) => typeof v === 'string' && v.trim().length > 0;

function instante(v) {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/.test(v)) return NaN;
  const n = Date.parse(v);
  if (!Number.isFinite(n)) return NaN;
  const normal = v.includes('.') ? v : v.replace('Z', '.000Z');
  return new Date(n).toISOString() === normal ? n : NaN;
}

/** Evalúa declaraciones y tiempos; no conecta con infraestructura ni autentica evidencias. */
export function evaluar(registro) {
  const errores = [];
  if (!registro || typeof registro !== 'object' || Array.isArray(registro)) {
    return { estado: 'incompleto', errores: ['El registro debe ser un objeto.'] };
  }
  if (!['simulacro', 'incidente'].includes(registro.tipo)) errores.push('Indica simulacro o incidente.');
  for (const campo of ['ejercicioId', 'responsable', 'origenRegion', 'destinoRegion', 'backupId', 'commit']) {
    if (!texto(registro[campo])) errores.push('Falta ' + campo + '.');
  }
  const inicio = instante(registro.incidenteEn);
  const punto = instante(registro.puntoCoherenteEn);
  const fin = instante(registro.servicioRestablecidoEn);
  if (![inicio, punto, fin].every(Number.isFinite)) {
    errores.push('Los tres instantes deben ser fechas válidas UTC ISO 8601 con Z.');
  } else {
    if (punto > inicio || fin < inicio) errores.push('Secuencia inválida: punto recuperado ≤ incidente ≤ servicio restablecido.');
    if (fin > Date.now()) errores.push('El servicio restablecido no puede estar en el futuro.');
  }
  for (const control of CONTROLES) {
    if (typeof registro.controles?.[control] !== 'boolean') errores.push('Falta resultado booleano de ' + control + '.');
  }
  for (const ref of REFERENCIAS) {
    if (!texto(registro.evidencias?.[ref])) errores.push('Falta referencia de evidencia: ' + ref + '.');
  }
  if (errores.length) return { estado: 'incompleto', errores };
  const rpoSegundos = (inicio - punto) / 1000;
  const rtoSegundos = (fin - inicio) / 1000;
  const incumplimientos = [];
  if (rpoSegundos > 900) incumplimientos.push('RPO supera 15 minutos.');
  if (rtoSegundos > 14400) incumplimientos.push('RTO supera 4 horas.');
  if (registro.origenRegion.trim().toLowerCase() === registro.destinoRegion.trim().toLowerCase()) {
    incumplimientos.push('La copia no está en otra región.');
  }
  for (const control of CONTROLES) {
    if (!registro.controles[control]) incumplimientos.push('Control fallido: ' + control + '.');
  }
  return {
    estado: incumplimientos.length ? 'incumple' : 'metas_declaradas_cumplidas',
    alcance: 'Validación del registro aportado; no acredita por sí sola una restauración.',
    rpoSegundos, rtoSegundos, incumplimientos,
  };
}

export function codigoSalida(resultado) {
  return resultado.estado === 'incompleto' ? 2 : resultado.estado === 'incumple' ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    if (process.argv.length !== 3) throw new Error('argumentos');
    const resultado = evaluar(JSON.parse(readFileSync(process.argv[2], 'utf8').replace(/^\uFEFF/, '')));
    console.log(JSON.stringify(resultado, null, 2));
    process.exitCode = codigoSalida(resultado);
  } catch {
    // No imprimir el JSON de entrada: podría contener información sensible.
    console.error('No se pudo evaluar el registro. Uso: node scripts/recuperacion/verificar-evidencia.mjs registro.json');
    process.exitCode = 2;
  }
}

