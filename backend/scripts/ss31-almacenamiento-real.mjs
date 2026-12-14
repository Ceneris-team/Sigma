import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { randomBytes } from 'node:crypto';
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve, relative, isAbsolute, sep } from 'node:path';
import { createServer } from 'node:net';

const require = createRequire(import.meta.url);
const postgres = require('postgres');
const { drizzle } = require('drizzle-orm/postgres-js');
const { AlmacenamientoService } = require('../dist/src/modules/upload/almacenamiento.service.js');
const { AntivirusService } = require('../dist/src/modules/upload/antivirus.service.js');
const { programaContextoStorage } = require('../dist/src/common/programa-contexto.js');

/** Fixtures desechables. No se aplican migraciones ni se escriben datos de negocio. */
export async function verificarAlmacenamientoReal(antivirus, limpio, detectado) {
  const url = new URL(process.env.DATABASE_URL || '');
  if (!['localhost', '127.0.0.1', 'postgres'].includes(url.hostname))
    throw new Error('La integración solo se ejecuta en PostgreSQL local o el servicio postgres del CI.');
  const namespace = `ss31_motor_${randomBytes(8).toString('hex')}`;
  const client = postgres(url.toString(), { max: 1, onnotice: () => {}, connection: { search_path: namespace } });
  const cwd = process.cwd();
  const puertoOriginal = process.env.CLAMAV_PORT;
  const hostOriginal = process.env.CLAMAV_HOST;
  const a = 'a3100000-0000-4000-8000-000000000001';
  const b = 'b3100000-0000-4000-8000-000000000002';
  const mib = 1024 * 1024;
  let carpeta;
  const contexto = (id, fn) => programaContextoStorage.run({ id, codigo: id === a ? 'PRUEBA-A' : 'PRUEBA-B', esDemo: false, plantillaCodigo: null }, fn);
  const noContinuar = () => { throw new Error('Una subida rechazada no debe llegar al negocio ni al directorio público.'); };
  try {
    await client.unsafe(`CREATE SCHEMA "${namespace}"`);
    await client.unsafe(`
      CREATE TABLE organizaciones(id uuid PRIMARY KEY,nombre text,configuracion jsonb DEFAULT '{}',updated_at timestamptz);
      CREATE TABLE programas(id uuid,tenant_id uuid,imagen_url text);
      CREATE TABLE usuarios(id uuid,firma_imagen_url text);
      CREATE TABLE usuario_programa_rol(usuario_id uuid,programa_id uuid);
      CREATE TABLE retencion_recursos_vivos(programa_id uuid,urls text[]);
      CREATE TABLE retencion_archivos_pendientes(tenant_id uuid,url text,estado text);
      CREATE TABLE gas_archivos_originales(tenant_id uuid,contenido bytea);
      CREATE TABLE ausencias(tenant_id uuid,documento_respaldo_url text);
      CREATE TABLE personal_habilitaciones(tenant_id uuid,archivo_pdf_url text);
    `);
    await client.unsafe(await readFile(join(cwd, 'drizzle/0149_ss31_cuotas_seguridad_archivos.sql'), 'utf8'));
    await client`INSERT INTO organizaciones(id,nombre,configuracion) VALUES(${a},'Organización sintética A',jsonb_build_object('archivos',jsonb_build_object('cuotaBytes',${mib}::bigint))),(${b},'Organización sintética B','{}')`;
    carpeta = await mkdtemp(join(tmpdir(), 'sigma-ss31-motor-'));
    process.chdir(carpeta);
    await mkdir(join(carpeta, 'uploads'), { recursive: true });
    const servicio = new AlmacenamientoService(drizzle(client), antivirus);
    const file = { path: '' };
    await contexto(a, () => servicio.proteger([{ nombre: 'limpio.txt', buffer: limpio, file }], async () => {
      file.path = join(carpeta, 'uploads/limpio.txt');
      await writeFile(file.path, limpio);
    }, () => Promise.resolve('aceptado')));
    assert.equal((await contexto(a, () => servicio.consumo())).usadosBytes, limpio.length);

    await assert.rejects(contexto(a, () => servicio.proteger([
      { nombre: 'muestra-detectada.txt', buffer: detectado },
      { nombre: 'otro-limpio.txt', buffer: limpio },
    ], noContinuar, noContinuar)), error => error.status === 422 && error.getResponse().codigo === 'ARCHIVO_INFECTADO');
    const [registro] = await client`SELECT id,url,tamano_bytes,sha256 FROM almacenamiento_subidas WHERE tenant_id=${a} AND estado='cuarentena'`;
    assert.ok(registro, 'Debe persistir el registro de cuarentena aunque la respuesta sea 422.');
    assert.equal(registro.url, null);
    const bytesAislados = await readFile(join(carpeta, '.sigma-quarantine', registro.id));
    assert.ok(bytesAislados.equals(detectado));
    assert.deepEqual(await readdir(join(carpeta, 'uploads')), ['limpio.txt']);
    const usoA = await contexto(a, () => servicio.consumo());
    assert.equal(usoA.cuotaBytes, mib, 'El fixture debe aplicar su cuota explícita de 1 MiB.');
    assert.equal(usoA.usadosBytes, limpio.length + detectado.length);
    assert.equal(usoA.archivosEnCuarentena, 1);
    const usoB = await contexto(b, () => servicio.consumo());
    assert.equal(usoB.usadosBytes, 0);
    assert.equal(usoB.archivosEnCuarentena, 0);

    await client`INSERT INTO gas_archivos_originales VALUES(${a},${Buffer.alloc(mib - usoA.usadosBytes)})`;
    await assert.rejects(contexto(a, () => servicio.proteger([{ nombre: 'sin-espacio.txt', buffer: limpio }], noContinuar, noContinuar)),
      error => error.status === 413 && error.getResponse().codigo === 'CUOTA_ALMACENAMIENTO_AGOTADA');

    // Puerto local cerrado: verifica fallo seguro sin detener el ClamAV usado por otras personas.
    const servidor = createServer();
    await new Promise((ok, fail) => { servidor.once('error', fail); servidor.listen(0, '127.0.0.1', ok); });
    const puertoCerrado = servidor.address().port;
    await new Promise((ok, fail) => servidor.close(error => error ? fail(error) : ok()));
    process.env.CLAMAV_HOST = '127.0.0.1';
    process.env.CLAMAV_PORT = String(puertoCerrado);
    const sinMotor = new AlmacenamientoService(drizzle(client), new AntivirusService());
    await assert.rejects(contexto(b, () => sinMotor.proteger([{ nombre: 'sin-motor.txt', buffer: limpio }], noContinuar, noContinuar)),
      error => error.status === 503);
    assert.equal((await client`SELECT count(*)::int AS n FROM almacenamiento_subidas WHERE tenant_id=${b}`)[0].n, 0);
    return { archivoLimpioPersistido: true, loteDetectadoRechazado422: true, cuarentenaPrivadaConfirmada: true,
      sinPublicacionDelDetectado: true, consumoAisladoPorTenant: true, cuotaAgotadaRechazada413: true, motorNoDisponibleRechazado503: true };
  } finally {
    process.chdir(cwd);
    if (puertoOriginal === undefined) delete process.env.CLAMAV_PORT; else process.env.CLAMAV_PORT = puertoOriginal;
    if (hostOriginal === undefined) delete process.env.CLAMAV_HOST; else process.env.CLAMAV_HOST = hostOriginal;
    try { await client.unsafe(`DROP SCHEMA IF EXISTS "${namespace}" CASCADE`); }
    finally {
      try { await client.end(); }
      finally {
        if (carpeta) {
          // Antes del borrado recursivo, comprobar la ruta absoluta dentro del temporal propio.
          const destino = resolve(carpeta), raiz = resolve(tmpdir()), rel = relative(raiz, destino);
          if (!rel || isAbsolute(rel) || rel.startsWith(`..${sep}`) || !rel.startsWith('sigma-ss31-motor-'))
            throw new Error('Se rechaza limpiar un directorio fuera del temporal de SS-31.');
          await rm(destino, { recursive: true, force: true });
        }
      }
    }
  }
}
