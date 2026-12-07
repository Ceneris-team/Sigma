import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { BadRequestException } from '@nestjs/common';
import * as dotenv from 'dotenv';
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import {
  AnalisisDatosService,
  type GuardarUmbralInput,
} from './analisis-datos.service';

dotenv.config({ quiet: true });
const describeBase = process.env.DATABASE_URL ? describe : describe.skip;
if (!process.env.DATABASE_URL)
  console.warn('SIG-29: auditoría omitida sin DATABASE_URL, no aprobada.');

/** SQL y servicio reales; esquema exclusivo que se elimina al terminar. */
describeBase('CP-048 · SIG-29 auditoría de cada edición del umbral', () => {
  const esquema = `qa_sig29_${randomUUID().replace(/-/g, '')}`;
  let admin: ReturnType<typeof postgres>;
  let cx: ReturnType<typeof postgres>;
  let db: ReturnType<typeof drizzle>;
  const programaId = randomUUID();
  const otroPrograma = randomUUID();
  const usuarioId = randomUUID();
  const input: GuardarUmbralInput = {
    limiteInferior: null,
    limiteSuperior: 10,
    evacuacion: 15,
    holgura: null,
    stel: 15,
    twa: 10,
    umbralCambio: 1,
  };
  const archivo = (nombre: string) =>
    readFileSync(join(__dirname, '../../..', 'drizzle', nombre), 'utf8');
  const servicio = (programa = programaId) => {
    const svc = new AnalisisDatosService(db as never);
    jest.spyOn(svc, 'programaId').mockResolvedValue(programa);
    return svc;
  };

  beforeAll(async () => {
    admin = postgres(process.env.DATABASE_URL!, { max: 1 });
    await admin`CREATE SCHEMA ${admin(esquema)}`;
    cx = postgres(process.env.DATABASE_URL!, {
      max: 4,
      connection: { search_path: esquema },
    });
    db = drizzle(cx);
    await cx.unsafe(`CREATE TABLE programas (id uuid PRIMARY KEY);
      CREATE TABLE usuarios (id uuid PRIMARY KEY, nombres text, apellidos text);`);
    const base = archivo('0074_gas_lecturas.sql');
    await cx.unsafe(
      base.slice(base.indexOf('CREATE TABLE IF NOT EXISTS gas_umbrales')),
    );
    // La fixture conserva el DDL histórico; el esquema Drizzle actual de
    // HT-20 incluye esta columna también al seleccionar y devolver umbrales.
    await cx.unsafe('ALTER TABLE gas_umbrales ADD COLUMN tenant_id uuid');
    for (const nombre of [
      '0078_gas_umbrales_equipo.sql',
      '0079_gas_umbrales_setpoints.sql',
      '0121_gas_tolerancia_deriva.sql',
    ]) {
      for (const bloque of archivo(nombre).split(
        /-->\s*statement-breakpoint/,
      )) {
        // Solo DDL de las columnas, sin sembrar referencias de otros programas.
        if (/^ALTER TABLE gas_umbrales/m.test(bloque)) await cx.unsafe(bloque);
      }
    }
    const auditoria = archivo('0000_greedy_cable.sql')
      .split('--> statement-breakpoint')
      .find((bloque) => bloque.includes('CREATE TABLE "auditoria_acciones"'))!;
    await cx.unsafe(auditoria);
    await cx`INSERT INTO programas (id) VALUES (${programaId}), (${otroPrograma})`;
    await cx`INSERT INTO usuarios (id, nombres, apellidos) VALUES (${usuarioId}, 'Configurador', 'QA')`;
  });
  beforeEach(async () => {
    await cx`TRUNCATE gas_umbrales, auditoria_acciones`;
    await cx`INSERT INTO gas_umbrales
      (programa_id, gas, unidad, limite_superior, evacuacion, stel, twa, umbral_cambio, limite_superior_equipo)
      VALUES (${programaId}, 'H2S', 'ppm', 10, 15, 15, 10, 1, 20),
             (${otroPrograma}, 'H2S', 'ppm', 10, 15, 15, 10, 1, 20)`;
  });
  afterAll(async () => {
    try {
      if (cx) await cx.end();
    } finally {
      if (admin) {
        try {
          await admin`DROP SCHEMA IF EXISTS ${admin(esquema)} CASCADE`;
          const [resto] =
            await admin`SELECT COUNT(*)::int AS n FROM pg_namespace WHERE nspname = ${esquema}`;
          expect(resto.n).toBe(0);
        } finally {
          await admin.end();
        }
      }
    }
  });

  it('guarda actor, fecha, IP y antes/después para todos los campos editables', async () => {
    const inicio = Date.now();
    const cambiado = {
      limiteInferior: 1,
      limiteSuperior: 8,
      evacuacion: 12,
      holgura: 2,
      stel: 9,
      twa: 5,
      umbralCambio: 3,
      // HU-12: la tolerancia de deriva de cero se audita con los demás campos.
      toleranciaDeriva: 0.5,
    };
    await servicio().guardarUmbral(' h2s ', cambiado, usuarioId, '10.0.0.7');
    const [a] = await cx`SELECT * FROM auditoria_acciones`;
    expect(a.usuario_id).toBe(usuarioId);
    expect(a.ip_origen).toBe('10.0.0.7');
    expect(a.accion).toBe('gas_umbral.actualizar');
    expect(a.tabla_afectada).toBe('gas_umbrales');
    expect(new Date(a.created_at).getTime()).toBeGreaterThanOrEqual(
      inicio - 1000,
    );
    expect(new Date(a.created_at).getTime()).toBeLessThanOrEqual(
      Date.now() + 1000,
    );
    expect(a.datos_antes).toEqual({
      programaId,
      gas: 'H2S',
      fuenteNorma: null,
      ...input,
      toleranciaDeriva: 0,
    });
    expect(a.datos_despues).toEqual({
      programaId,
      gas: 'H2S',
      fuenteNorma: null,
      ...cambiado,
    });
    const [umbral] =
      await cx`SELECT id, limite_superior_equipo FROM gas_umbrales WHERE programa_id = ${programaId}`;
    expect(a.registro_id).toBe(umbral.id);
    expect(Number(umbral.limite_superior_equipo)).toBe(20);
    const [historial] = await servicio().historialUmbral('H2S');
    expect(historial.usuario).toBe('Configurador QA');
    expect(historial.cambios).toHaveLength(8);
    expect(await servicio(otroPrograma).historialUmbral('H2S')).toEqual([]);
  });

  it('un guardado sin cambios no inventa auditoría', async () => {
    await servicio().guardarUmbral('H2S', input, usuarioId);
    expect(await cx`SELECT * FROM auditoria_acciones`).toHaveLength(0);
  });

  it('registra cada guardado consecutivo con el valor anterior correcto', async () => {
    const svc = servicio();
    await svc.guardarUmbral('H2S', { ...input, twa: 5 }, usuarioId);
    await svc.guardarUmbral('H2S', { ...input, twa: 6 }, usuarioId);
    const registros =
      await cx`SELECT datos_antes, datos_despues FROM auditoria_acciones`;
    expect(registros).toHaveLength(2);
    expect(
      registros.map((a) => [a.datos_antes.twa, a.datos_despues.twa]),
    ).toEqual(
      expect.arrayContaining([
        [10, 5],
        [5, 6],
      ]),
    );
  });

  it('dos ediciones simultáneas mantienen una cadena de auditoría sin saltos', async () => {
    await Promise.all([
      servicio().guardarUmbral('H2S', { ...input, twa: 5 }, usuarioId),
      servicio().guardarUmbral('H2S', { ...input, twa: 6 }, usuarioId),
    ]);
    const registros =
      await cx`SELECT datos_antes, datos_despues FROM auditoria_acciones`;
    expect(registros).toHaveLength(2);
    const primero = registros.find((a) => a.datos_antes.twa === 10)!;
    expect(primero).toBeDefined();
    const segundo = registros.find(
      (a) => a.datos_antes.twa === primero.datos_despues.twa,
    )!;
    expect(segundo).toBeDefined();
    const [actual] =
      await cx`SELECT twa FROM gas_umbrales WHERE programa_id = ${programaId}`;
    expect(Number(actual.twa)).toBe(segundo.datos_despues.twa);
  });

  it('si falla la auditoría, el cambio del umbral también se revierte', async () => {
    // Una restricción temporal del fixture provoca un fallo real del INSERT.
    await cx`ALTER TABLE auditoria_acciones ADD CONSTRAINT qa_rechazar CHECK (accion <> 'gas_umbral.actualizar')`;
    try {
      await expect(
        servicio().guardarUmbral('H2S', { ...input, twa: 5 }, usuarioId),
      ).rejects.toThrow();
      const [actual] =
        await cx`SELECT twa FROM gas_umbrales WHERE programa_id = ${programaId}`;
      expect(Number(actual.twa)).toBe(10);
      expect(await cx`SELECT * FROM auditoria_acciones`).toHaveLength(0);
    } finally {
      await cx`ALTER TABLE auditoria_acciones DROP CONSTRAINT qa_rechazar`;
    }
  });

  it('un gas nuevo sin unidad se rechaza y no escribe auditoría', async () => {
    await expect(
      servicio().guardarUmbral('CO', input, usuarioId),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(await cx`SELECT * FROM gas_umbrales WHERE gas = 'CO'`).toHaveLength(
      0,
    );
    expect(await cx`SELECT * FROM auditoria_acciones`).toHaveLength(0);
  });
});
