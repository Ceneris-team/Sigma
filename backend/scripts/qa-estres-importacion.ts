/**
 * PE-01, PE-02 y PE-06 · las pruebas de estrés que importan de verdad.
 *
 *   $env:QA_EMAIL="owner@…"; $env:QA_PASSWORD="…"; npm run test:estres:importacion
 *
 * `qa-estres.mjs` las deja fuera a propósito: escriben lecturas en la base de
 * quien las corre. Este script las ejecuta igual que un usuario —por HTTP
 * contra el backend levantado, con multer, guards y todo— pero dentro de
 * programas propios (`QA-PE-…`) que crea al empezar y borra al terminar, pase
 * lo que pase. Todo lo que escribe cuelga de esos programas con `on delete
 * cascade`; al final audita que no quedó nada. Ningún programa que no haya
 * creado él se toca.
 *
 * - PE-01 · una jornada completa: los cinco exports de Blackline de un turno de
 *   12 h en una sola operación. Se mide hasta que la pantalla queda utilizable:
 *   el lote, el resumen y la serie del equipo.
 * - PE-02 · diez jornadas de equipos distintos enviadas al endpoint de lote a la
 *   vez. Se mide el tiempo total y la memoria del proceso del backend, y que no
 *   se reinicie.
 * - PE-06 · una jornada de 24 h registrada íntegramente a 10 s por lectura. Se
 *   mide el tiempo de importación, el tamaño en base y si el coste por lectura
 *   crece respecto de PE-01 (degradación).
 *
 * La sesión tiene que poder elegir programa con `X-Programa`: hace falta el owner.
 * Las credenciales se leen solo del entorno, como en `qa-estres.mjs`.
 */
import { randomUUID } from 'node:crypto';
import { execSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import * as dotenv from 'dotenv';
import * as ExcelJS from 'exceljs';
import postgres from 'postgres';

dotenv.config({ quiet: true });

const arg = (n: string, def: string): string => {
  const p = process.argv.slice(2).find((a) => a.startsWith(`--${n}=`));
  return p ? p.slice(n.length + 3) : def;
};
const BASE = arg('base', 'http://localhost:3001').replace(/\/$/, '');
const EMAIL = process.env.QA_EMAIL;
const PASSWORD = process.env.QA_PASSWORD;
if (!EMAIL || !PASSWORD || !process.env.DATABASE_URL) {
  console.error('Faltan QA_EMAIL, QA_PASSWORD o DATABASE_URL en el entorno.');
  process.exit(2);
}
if (!['localhost', '127.0.0.1'].includes(new URL(BASE).hostname)) {
  console.error(`${BASE} no es local: este script importa jornadas de verdad.`);
  process.exit(2);
}

const DIA = '2026-08-24';
const n = (x: number) => x.toLocaleString('es-PE');
const seg = (ms: number) => `${(ms / 1000).toFixed(2)} s`;

// ─────────────────────────────────────────────────────────────────────────────
// La jornada: los cinco exports de un equipo, `lecturas` instantes cada 10 s.

/** Instante `i` desde `horaInicio`, una lectura cada 10 s. */
const instante = (horaInicio: number, i: number): string => {
  const s = horaInicio * 3600 + i * 10;
  const d = String(24 + Math.floor(s / 86400)).padStart(2, '0');
  const hh = String(Math.floor(s / 3600) % 24).padStart(2, '0');
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return `2026-08-${d} ${hh}:${mm}:${ss}`;
};
const valor = (i: number) => Number((20.9 - (i % 7) * 0.05).toFixed(2));

async function libro(encabezado: string[], filas: unknown[][]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Export');
  ws.addRow(encabezado);
  for (const f of filas) ws.addRow(f);
  return Buffer.from(await wb.xlsx.writeBuffer());
}

/** Los cinco exports de una jornada, igual que los entrega Blackline. */
async function jornada(equipo: string, lecturas: number, horaInicio: number) {
  const idx = Array.from({ length: lecturas }, (_, i) => i);
  const t = (i: number) => instante(horaInicio, i);
  return [
    {
      nombre: 'STEL.xlsx',
      buffer: await libro(
        ['Date/Time', 'Device ID', 'Sensor Type', 'Sensor Reading', 'Peak Reading', 'STEL Reading', 'TWA Reading', 'Sensor Units'],
        idx.map((i) => [t(i), equipo, 'O2', valor(i), '', 0.8, 0.3, '%vol']),
      ),
    },
    {
      nombre: 'DeviceLog.xlsx',
      buffer: await libro(
        ['Date/Time', 'Event Type', 'Device ID', 'Sensor 1 Type', 'Sensor 1 Reading', 'Sensor 1 Unit'],
        idx.map((i) => [t(i), 'Location', equipo, 'O2', valor(i), '%vol']),
      ),
    },
    {
      nombre: 'PROMEDIO.xlsx',
      buffer: await libro(
        ['User', 'Incident Date', 'Sensor Type', 'Promedio de Sensor Reading (Err Adj)', 'Units', 'Promedio de Low Limit', 'Promedio de High Limit', 'Over Limit'],
        [[equipo, `${DIA} 05:39 AM`, 'O2', 20.9, '%vol', 25, 22.5, 0]],
      ),
    },
    {
      nombre: 'TWA.xlsx',
      buffer: await libro(
        ['User', 'Incident Date', 'Sensor Type', 'Promedio de TWA Reading', 'Units', 'Promedio de TWA Limit', 'Over Limit'],
        [[equipo, `${DIA} 05:39 AM`, 'H2S', 0.4, 'ppm', 10, 0]],
      ),
    },
    {
      nombre: `DATA ${equipo}.xlsx`,
      buffer: await libro(
        ['User_DateTime', 'Event_Type', 'Unit_ID', 'Sensor_1_Gas', 'Sensor_1_Reading', 'Sensor_1_Unit'],
        idx.map((i) => [t(i), 'Location', equipo, 'O2', valor(i), 'vol']),
      ),
    },
  ];
}

// ─────────────────────────────────────────────────────────────────────────────
// HTTP con la sesión del owner.

let galletas = '';

async function entrar() {
  const r = await fetch(`${BASE}/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
  });
  if (!r.ok) throw new Error(`Login rechazado (${r.status}).`);
  galletas = (r.headers.getSetCookie?.() ?? []).map((c) => c.split(';')[0]).join('; ');
}

async function pedir(codigo: string, ruta: string, init: RequestInit = {}) {
  const t0 = performance.now();
  const r = await fetch(BASE + ruta, {
    ...init,
    headers: { ...(init.headers ?? {}), cookie: galletas, 'X-Programa': codigo },
  });
  const texto = await r.text();
  return { ms: performance.now() - t0, estado: r.status, texto };
}

async function subirLote(codigo: string, archivos: Array<{ nombre: string; buffer: Buffer }>) {
  // HU-03: el lote sintético declara explícitamente el alta de sus Blackline.
  const revisar = new FormData();
  for (const a of archivos) revisar.append('archivos', new Blob([new Uint8Array(a.buffer)]), a.nombre);
  const revision = await pedir(codigo, '/monitoreo/analisis-datos/revisar-detectores', { method: 'POST', body: revisar });
  if (revision.estado !== 200) return revision;
  const { pendientes } = JSON.parse(revision.texto) as { pendientes: Array<{ clave: string; origen: string }> };
  if (pendientes.some((p) => p.origen !== 'blackline')) throw new Error('El lote de estrés debe traer identificadores Blackline.');
  const form = new FormData();
  for (const a of archivos) form.append('archivos', new Blob([new Uint8Array(a.buffer)]), a.nombre);
  form.append('detectores', JSON.stringify(pendientes.map((p) => ({ clave: p.clave, registrar: true }))));
  return pedir(codigo, '/monitoreo/analisis-datos/importar-lote', { method: 'POST', body: form });
}

/** La pantalla queda utilizable cuando responden el resumen y la serie del equipo. */
async function pantalla(codigo: string, equipo: string) {
  const r = await pedir(codigo, '/monitoreo/analisis-datos/resumen');
  const s = await pedir(
    codigo,
    `/monitoreo/analisis-datos/serie?equipo=${encodeURIComponent(equipo)}&gas=O2&desde=${DIA}&hasta=2026-08-25`,
  );
  return { ms: r.ms + s.ms, ok: r.estado === 200 && s.estado === 200, serieMs: s.ms, estados: [r.estado, s.estado] };
}

// ─────────────────────────────────────────────────────────────────────────────
// El proceso del backend: memoria y que no se reinicie.

function pidBackend(): number | null {
  const puerto = new URL(BASE).port || '80';
  const out = execSync('netstat -ano -p tcp', { encoding: 'utf8' });
  const linea = out.split(/\r?\n/).find((l) => new RegExp(`:${puerto}\\s+\\S+\\s+LISTENING`).test(l));
  return linea ? Number(linea.trim().split(/\s+/).at(-1)) : null;
}

function memoriaMb(pid: number): number | null {
  try {
    const out = execSync(`powershell -NoProfile -Command "(Get-Process -Id ${pid}).WorkingSet64"`, { encoding: 'utf8' });
    const b = Number(out.trim());
    return Number.isFinite(b) && b > 0 ? Math.round(b / 1048576) : null;
  } catch {
    return null;
  }
}

// ─────────────────────────────────────────────────────────────────────────────

async function main() {
  const cx = postgres(process.env.DATABASE_URL!, { max: 1 });
  const creados: string[] = [];

  /** Un programa de usar y tirar con el módulo encendido, para que la API lo acepte. */
  const nuevoPrograma = async (etiqueta: string) => {
    const codigo = `QA-PE-${randomUUID().slice(0, 6).toUpperCase()}`;
    const [p] = await cx<{ id: string }[]>`
      INSERT INTO programas (nombre, codigo) VALUES (${'QA estrés ' + etiqueta}, ${codigo}) RETURNING id`;
    creados.push(p.id);
    await cx`INSERT INTO programa_modulos (programa_id, modulo_clave, activo)
             VALUES (${p.id}, 'inicio', true), (${p.id}, 'analisis_datos', true)`;
    return { id: p.id, codigo };
  };
  const lecturasDe = async (programaId: string) => {
    const [r] = await cx<{ n: number; bytes: number }[]>`
      SELECT COUNT(*)::int AS n, COALESCE(SUM(pg_column_size(l.*)), 0)::bigint AS bytes
      FROM gas_lecturas l WHERE l.programa_id = ${programaId}`;
    return { n: r.n, bytes: Number(r.bytes) };
  };

  const resultado: Record<string, unknown> = {
    fecha: new Date().toISOString(),
    base: BASE,
    nota: 'Medido en el portátil contra localhost. Un solo gas (O₂) a 10 s por lectura, 120 veces más denso que la jornada real de Minsur (5 min).',
  };

  try {
    await entrar();
    // El backend guarda los programas en caché 60 s: los tres se crean al
    // empezar y se espera a que la API los reconozca antes de medir nada.
    const prog = {
      pe01: await nuevoPrograma('PE-01'),
      pe02: await nuevoPrograma('PE-02'),
      pe06: await nuevoPrograma('PE-06'),
    };
    const tEspera = Date.now();
    for (const p of Object.values(prog)) {
      for (;;) {
        const r = await pedir(p.codigo, '/monitoreo/analisis-datos/resumen');
        if (r.estado === 200 && !/"codigo":"SM"/.test(r.texto)) break;
        if (Date.now() - tEspera > 120_000) throw new Error(`La API no reconoce ${p.codigo} (${r.estado}).`);
        await new Promise((res) => setTimeout(res, 3000));
      }
    }
    console.log(`Programas de prueba visibles para la API tras ${seg(Date.now() - tEspera)}.`);
    const pid0 = pidBackend();
    if (!pid0) throw new Error(`No hay nada escuchando en ${BASE}.`);
    console.log(`Backend en ${BASE} · PID ${pid0} · ${memoriaMb(pid0)} MB al empezar\n`);

    // ── PE-01 ────────────────────────────────────────────────────────────────
    {
      const L = 12 * 360; // 12 h a 10 s
      const p = prog.pe01;
      const equipo = 'QA-PE01-DETECTOR';
      const archivos = await jornada(equipo, L, 6);
      const lote = await subirLote(p.codigo, archivos);
      const vista = await pantalla(p.codigo, equipo);
      const total = lote.ms + vista.ms;
      const guardadas = await lecturasDe(p.id);
      const ok = lote.estado === 201 && vista.ok;
      resultado['PE-01'] = {
        ok, lecturasPorArchivo: L, guardadas: guardadas.n, loteMs: lote.ms, pantallaMs: vista.ms, totalMs: total,
        estados: [lote.estado, ...vista.estados], meta: '< 60 s',
        cumple: ok && total < 60_000,
        texto: `Turno de 12 h a 10 s (${n(L)} lecturas por export, 5 exports, ${n(guardadas.n)} lecturas guardadas). Lote ${seg(lote.ms)} + pantalla (resumen y serie) ${seg(vista.ms)} = ${seg(total)} hasta que la pantalla queda utilizable. HTTP ${lote.estado}.`,
      };
      console.log('PE-01', (resultado['PE-01'] as { texto: string }).texto);
    }

    // ── PE-02 ────────────────────────────────────────────────────────────────
    {
      const L = 12 * 360;
      const p = prog.pe02;
      const jornadas = await Promise.all(
        Array.from({ length: 10 }, (_, k) => jornada(`QA-PE02-EQ${String(k + 1).padStart(2, '0')}`, L, 6)),
      );
      const muestras: number[] = [];
      const mem0 = memoriaMb(pid0) ?? 0;
      let midiendo = true;
      const vigia = (async () => {
        while (midiendo) {
          const m = memoriaMb(pid0);
          if (m) muestras.push(m);
          await new Promise((r) => setTimeout(r, 1000));
        }
      })();
      const t0 = performance.now();
      const lotes = await Promise.all(jornadas.map((j) => subirLote(p.codigo, j)));
      const total = performance.now() - t0;
      midiendo = false;
      await vigia;
      const pid1 = pidBackend();
      const pico = Math.max(mem0, ...muestras);
      const errores = lotes.filter((l) => l.estado !== 201);
      const guardadas = await lecturasDe(p.id);
      const sinReinicio = pid1 === pid0;
      resultado['PE-02'] = {
        totalMs: total, lentoMs: Math.max(...lotes.map((l) => l.ms)), errores: errores.map((e) => `${e.estado} ${e.texto.slice(0, 120)}`),
        guardadas: guardadas.n, memoriaInicialMb: mem0, memoriaPicoMb: pico, pidAntes: pid0, pidDespues: pid1, sinReinicio,
        meta: '< 10 min / sin reinicio',
        cumple: errores.length === 0 && total < 600_000 && sinReinicio,
        texto: `10 jornadas de equipos distintos (5 exports y ${n(L)} lecturas por export cada una) enviadas a la vez al endpoint de lote: ${seg(total)} en total, ${10 - errores.length} de 10 con HTTP 201, ${n(guardadas.n)} lecturas guardadas. Memoria del backend ${mem0} MB → pico ${pico} MB. ${sinReinicio ? 'El proceso no se reinició (mismo PID).' : `El PID cambió: ${pid0} → ${pid1}.`}`,
      };
      console.log('PE-02', (resultado['PE-02'] as { texto: string }).texto);
    }

    // ── PE-06 ────────────────────────────────────────────────────────────────
    {
      const L = 24 * 360; // 24 h a 10 s = 8 640
      const p = prog.pe06;
      const equipo = 'QA-PE06-DETECTOR';
      const archivos = await jornada(equipo, L, 0);
      const mb = archivos.reduce((a, x) => a + x.buffer.length, 0) / 1048576;
      const lote = await subirLote(p.codigo, archivos);
      const vista = await pantalla(p.codigo, equipo);
      const guardadas = await lecturasDe(p.id);
      const pe01 = resultado['PE-01'] as { loteMs: number; guardadas: number };
      const porMil06 = lote.ms / (guardadas.n / 1000);
      const porMil01 = pe01.loteMs / (pe01.guardadas / 1000);
      const factor = porMil06 / porMil01;
      const ok = lote.estado === 201 && vista.ok;
      resultado['PE-06'] = {
        ok, lecturasPorArchivo: L, archivosMb: mb, guardadas: guardadas.n, bytesEnBase: guardadas.bytes, loteMs: lote.ms,
        serieMs: vista.serieMs, msPorMilLecturas: porMil06, msPorMilLecturasPE01: porMil01, factor,
        meta: 'sin degradación',
        // Sin degradación: la jornada doble no cuesta más del 50 % por lectura
        // que la de 12 h, y la serie del día sigue dentro de la meta de PE-03.
        cumple: ok && factor <= 1.5 && vista.serieMs < 5000,
        texto: `Jornada de 24 h a 10 s (${n(L)} lecturas por export, ${mb.toFixed(1)} MB en 5 archivos, ${n(guardadas.n)} lecturas guardadas, ${(guardadas.bytes / 1048576).toFixed(1)} MB de filas en base). Importación ${seg(lote.ms)}: ${porMil06.toFixed(0)} ms por cada 1 000 lecturas frente a ${porMil01.toFixed(0)} ms en PE-01 (×${factor.toFixed(2)}). La serie del día responde en ${seg(vista.serieMs)}.`,
      };
      console.log('PE-06', (resultado['PE-06'] as { texto: string }).texto);
    }
  } finally {
    let restan = 0;
    for (const id of creados) {
      await cx`DELETE FROM programas WHERE id = ${id}`;
      const [{ n: queda }] = await cx<{ n: number }[]>`
        SELECT (SELECT COUNT(*) FROM programas WHERE id = ${id})
             + (SELECT COUNT(*) FROM gas_lecturas WHERE programa_id = ${id}) AS n`;
      restan += Number(queda);
    }
    resultado.limpieza = restan === 0 ? `${creados.length} programas de prueba borrados, no queda nada` : `${restan} filas SIN BORRAR`;
    console.log(`\nLimpieza: ${resultado.limpieza}.`);
    await cx.end();
    const dir = join(__dirname, '..', 'reportes');
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'pe-importacion-resultado.json'), JSON.stringify(resultado, null, 2) + '\n', 'utf8');
  }
}

main().catch((e: Error) => {
  console.error(e);
  process.exit(1);
});
