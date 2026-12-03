import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import * as dotenv from 'dotenv';
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import * as ExcelJS from 'exceljs';
import * as schema from '../../db/schema';
import { programaContextoStorage } from '../../common/programa-contexto';
import { actualizarDetectoresImportados, consultarDetectores, estadoDetector, guardarDetector, validarDetector } from './detectores';
import { AnalisisDatosService } from './analisis-datos.service';
import { ImportacionGasesService } from './importacion/importacion.service';
import * as registroDetector from './registro-detector';

dotenv.config({ quiet: true });
const valido = { serie: 'DET-1', marca: 'Blackline', modelo: 'G7', fechaCalibracion: '2026-01-01', fechaVencimiento: '2027-01-01' };
describe('HU-22 reglas del catálogo', () => {
  it.each([['2026-09-30','vencida'],['2026-10-01','por_vencer'],['2026-10-31','por_vencer'],['2026-11-01','vigente'],[null,'sin_certificado']])('vigencia %s: %s', (fecha,estado) => {
    expect(estadoDetector(fecha,'2026-10-01')).toBe(estado);
  });
  it.each(['marca','modelo','serie','fechaCalibracion','fechaVencimiento'])('rechaza el campo incompleto %s', (campo) => {
    expect(() => validarDetector({ ...valido, [campo]: '' })).toThrow(BadRequestException);
  });
  it.each([{ fechaCalibracion:'2026-02-30' }, { fechaVencimiento:'2025-12-31' }, { fechaCalibracion:'2999-01-01',fechaVencimiento:'2999-02-01' }, { ultimoBump:'2026-01-01T25:00' }])('rechaza fechas incoherentes %j', (cambios) => {
    expect(() => validarDetector({ ...valido,...cambios })).toThrow(BadRequestException);
  });
});

const describeBase = process.env.DATABASE_URL ? describe : describe.skip;
describeBase('HU-22 migración, catálogo e importación en PostgreSQL aislado', () => {
  let fechaPrueba: jest.SpyInstance;
  let admin: ReturnType<typeof postgres>;
  let cx: ReturnType<typeof postgres>;
  let db: ReturnType<typeof drizzle<typeof schema>>;
  let svc: AnalisisDatosService;
  const esquema = 'qa_hu22_' + randomUUID().replace(/-/g,'');
  const programa = randomUUID(); const otro = randomUUID();
  const archivo = (nombre: string) => readFileSync(join(__dirname,'../../../drizzle',nombre),'utf8');
  beforeAll(async () => {
    // SS-21: fijar la fecha de la fixture; su vigencia no depende del día del CI.
    fechaPrueba = jest.spyOn(registroDetector, 'hoyLima').mockReturnValue('2026-10-01');
    admin = postgres(process.env.DATABASE_URL!, { max:1, onnotice: () => {} });
    await admin`CREATE SCHEMA ${admin(esquema)}`;
    cx = postgres(process.env.DATABASE_URL!, { max:1, connection:{search_path:esquema}, onnotice: () => {} });
    await cx.unsafe('CREATE TABLE programas(id uuid PRIMARY KEY, codigo text, plantilla_codigo text, norma_gases text); CREATE TABLE usuarios(id uuid PRIMARY KEY);');
    await cx.unsafe(`CREATE TABLE tipos_equipo (id uuid PRIMARY KEY, programa_id uuid, nombre text);
      CREATE TABLE equipos (id uuid PRIMARY KEY, tipo_equipo_id uuid, programa_id uuid,
        numero_serie text, marca text, nombre_modelo text, activo boolean);`);
    for (const m of ['0074_gas_lecturas.sql','0075_gas_lecturas_origen.sql','0076_gas_justificaciones.sql','0077_gas_lecturas_evento.sql','0078_gas_umbrales_equipo.sql','0079_gas_umbrales_setpoints.sql','0080_gas_lectura_fuentes.sql','0083_gas_importaciones_tipo.sql','0086_gas_lecturas_eventos.sql','0116_catalogo_detectores.sql','0121_gas_tolerancia_deriva.sql']) await cx.unsafe(archivo(m));
    await cx.unsafe('ALTER TABLE gas_importaciones ADD COLUMN IF NOT EXISTS jornada_horas smallint NOT NULL DEFAULT 8;');
    // La fixture histórica ejercita las migraciones del catálogo, mientras el
    // servicio actual también persiste tenant_id y los originales de HU-05.
    for (const tabla of ['gas_importaciones', 'gas_lecturas', 'gas_lectura_fuentes', 'gas_umbrales', 'gas_justificaciones']) {
      await cx.unsafe(`ALTER TABLE ${tabla} ADD COLUMN IF NOT EXISTS tenant_id uuid`);
    }
    await cx.unsafe('CREATE TABLE auditoria_acciones (LIKE public.auditoria_acciones INCLUDING ALL)');
    await cx.unsafe(archivo('0116b_gas_archivos_originales.sql'));
    // 0126 (HT-14): el original también tiene dueño.
    await cx.unsafe('ALTER TABLE gas_archivos_originales ADD COLUMN IF NOT EXISTS tenant_id uuid');
    await cx`INSERT INTO programas VALUES (${programa},'QA',NULL),(${otro},'OTRO',NULL)`;
    db = drizzle(cx,{schema});
    svc = new AnalisisDatosService(db);
    jest.spyOn(svc,'programaId').mockResolvedValue(programa);
  });
  afterAll(async () => { fechaPrueba.mockRestore();
    if (cx) await cx.end();
    if (admin) { await admin`DROP SCHEMA IF EXISTS ${admin(esquema)} CASCADE`; await admin.end(); }
  });
  beforeEach(async () => { await cx.unsafe('TRUNCATE gas_detectores, gas_lecturas, gas_importaciones, gas_lectura_fuentes, gas_umbrales CASCADE'); });

  it('registra el detector y rechaza duplicados normalizados solo en el mismo programa', async () => {
    const d = await guardarDetector(db,programa,{ ...valido,ultimoBump:'' });
    expect(d).toMatchObject({ serie:'DET-1',marca:'Blackline',pendienteCompletar:false,estado:'vigente' });
    await expect(guardarDetector(db,programa,{...valido,serie:' det-1 '})).rejects.toBeInstanceOf(ConflictException);
    await expect(guardarDetector(db,otro,valido)).resolves.toHaveProperty('serie','DET-1');
    expect((await consultarDetectores(db,programa)).length).toBe(1);
    await expect(guardarDetector(db,otro,valido,d.id)).rejects.toBeInstanceOf(NotFoundException);
  });
  it('no cambia la serie de un detector ni pierde datos manuales al importar', async () => {
    const d = await guardarDetector(db,programa,valido);
    await expect(guardarDetector(db,programa,{...valido,serie:'OTRA'},d.id)).rejects.toBeInstanceOf(BadRequestException);
    await actualizarDetectoresImportados(db,programa,[{equipo:'det-1',fechaLocal:'2026-08-24T07:00:00',eventos:['Gas bump']}]);
    const [actual] = await consultarDetectores(db,programa);
    expect(actual).toMatchObject({ marca:'Blackline',modelo:'G7',fechaVencimiento:'2027-01-01',ultimoBump:'2026-08-24T07:00:00' });
  });
  it('agrupa gases/eventos, no retrocede fechas y no considera fallos o alarmas como bump', async () => {
    await actualizarDetectoresImportados(db,programa,[
      {equipo:'A',fechaLocal:'2026-08-24T07:00:00',eventos:['Gas bump']},
      {equipo:' a ',fechaLocal:'2026-08-24T08:00:00',eventos:['Calibración']},
      {equipo:'A',fechaLocal:'2026-08-24T09:00:00',eventos:['Bump test failed','High threshold detected']},
    ]);
    await actualizarDetectoresImportados(db,programa,[{equipo:'A',fechaLocal:'2026-08-23T07:00:00',eventos:['bump test']}]);
    const ds = await consultarDetectores(db,programa);
    expect(ds).toHaveLength(1);
    expect(ds[0]).toMatchObject({ ultimoBump:'2026-08-24T08:00:00',ultimaCalibracionEvento:'2026-08-24T08:00:00',fechaCalibracion:null,fechaVencimiento:null,estado:'sin_certificado',pendienteCompletar:true });
  });
  it('la migración recupera los eventos históricos y es idempotente', async () => {
    await cx`INSERT INTO gas_importaciones(id,programa_id,nombre_archivo) VALUES (${randomUUID()},${programa},'legacy')`;
    await cx`INSERT INTO gas_lecturas(programa_id,importacion_id,equipo,gas,fecha_local,valor,unidad,hash,eventos)
      SELECT ${programa},id,'LEGACY','H2S','2026-08-01 06:00',0,'ppm','legacy',ARRAY['Gas bump'] FROM gas_importaciones`;
    await cx.unsafe(archivo('0116_catalogo_detectores.sql'));
    await cx.unsafe(archivo('0116_catalogo_detectores.sql'));
    expect(await consultarDetectores(db,programa)).toHaveLength(1);
    expect((await consultarDetectores(db,programa))[0].ultimoBump).toBe('2026-08-01T06:00:00');
  });
  async function leido(evento: string, fecha = '2026-08-24T07:00:00') {
    const wb = new ExcelJS.Workbook(); const hoja = wb.addWorksheet('lecturas');
    hoja.addRow(['Sensor Type','Date/Time','Device ID','Sensor Reading','Units','Event Type']);
    hoja.addRow(['H2S',fecha,'IMP-1',0,'ppm',evento]);
    // Se prueban las etapas reales de parseo/persistencia, sin el checklist del lote de archivos.
    // HT-09: leer y guardar viven en el servicio de importación.
    return new ImportacionGasesService(db).leerArchivo(Buffer.from(await wb.xlsx.writeBuffer()),'eventos.xlsx');
  }
  async function guardarParseado(r: unknown) {
    return new ImportacionGasesService(db).guardarArchivo(() => svc.programaId(),r as never,'eventos.xlsx',null);
  }
  it('el Excel procesado actualiza el último bump mediante la transacción real de importación', async () => {
    await guardarParseado(await leido('Gas bump'));
    expect((await consultarDetectores(db,programa))[0].ultimoBump).toBe('2026-08-24T07:00:00');
    await guardarParseado(await leido('Calibration','2026-08-25T07:00:00'));
    expect((await consultarDetectores(db,programa))[0]).toMatchObject({ ultimoBump:'2026-08-25T07:00:00',ultimaCalibracionEvento:'2026-08-25T07:00:00' });
  });
  it('la serie identifica el detector y entrega su calibración vencida para el aviso', async () => {
    await guardarDetector(db,programa,{ ...valido,serie:'IMP-1',fechaVencimiento:'2026-01-02' });
    await guardarParseado(await leido('Location'));
    const serie = await svc.serie({ equipo:'IMP-1',gas:'H2S',desde:'2026-08-24',hasta:'2026-08-24' });
    expect(serie.detector).toMatchObject({ serie:'IMP-1',marca:'Blackline',modelo:'G7',estado:'vencida',fechaVencimiento:'2026-01-02' });
  });
  it('importa eventos sin lectura de concentración y no inventa mediciones', async () => {
    const wb = new ExcelJS.Workbook(); const hoja = wb.addWorksheet('eventos');
    hoja.addRow(['Device ID','Date/Time','Event Type']);
    hoja.addRow(['SOLO-EVENTOS','2026-08-24T07:00:00','Gas bump']);
    await guardarDetector(db, programa, { ...valido, serie: 'SOLO-EVENTOS' });
    const buffer = Buffer.from(await wb.xlsx.writeBuffer());
    const resultado = await programaContextoStorage.run(
      { id: programa, codigo: 'QA', esDemo: false, plantillaCodigo: null },
      () => svc.importar(buffer, 'eventos.xlsx', null),
    );
    expect(resultado.importacion.filasImportadas).toBe(0);
    expect((await consultarDetectores(db,programa))[0]).toMatchObject({serie:'SOLO-EVENTOS',ultimoBump:'2026-08-24T07:00:00'});
    const [conteo] = await cx`SELECT COUNT(*)::int AS n FROM gas_lecturas`;
    expect(conteo.n).toBe(0);
  });
  it('un fallo al actualizar el catálogo revierte también las lecturas y la importación', async () => {
    await cx.unsafe("CREATE FUNCTION rechazar_detector() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'fallo de prueba'; END $$; CREATE TRIGGER fallo_catalogo BEFORE INSERT ON gas_detectores FOR EACH ROW EXECUTE FUNCTION rechazar_detector();");
    try {
      await expect(guardarParseado(await leido('Gas bump'))).rejects.toThrow();
      const [conteo] = await cx`SELECT (SELECT COUNT(*) FROM gas_importaciones)::int AS importaciones, (SELECT COUNT(*) FROM gas_lecturas)::int AS lecturas`;
      expect(conteo).toEqual({importaciones:0,lecturas:0});
    } finally { await cx.unsafe('DROP TRIGGER fallo_catalogo ON gas_detectores; DROP FUNCTION rechazar_detector();'); }
  });
});
