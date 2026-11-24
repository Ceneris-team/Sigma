/**
 * Datos de QA de HU-31 en la base LOCAL. Se niega a correr contra otra máquina.
 *
 *   node sembrar.cjs          crea el espacio QA31A, sus usuarios y dos cadenas emitidas con PDF
 *   node sembrar.cjs limpiar  los elimina y comprueba que no queda nada
 *
 * La clave de los usuarios de prueba sale de QA_HU31_CLAVE; no se guarda aquí.
 * Los PDF se escriben en backend/uploads/cadenas-custodia (el API de QA corre con ese directorio).
 */
const fs = require('fs');
const path = require('path');
const backend = path.resolve(__dirname, '..', '..', '..');
const req = (m) => require(path.join(backend, 'node_modules', m));
req('dotenv').config({ path: path.join(backend, '.env'), quiet: true });
const postgres = req('postgres');
const { hashSync } = req('bcrypt');
const { PDFDocument } = req('pdf-lib');

const ESPACIO = 'QA31A';
const USUARIOS = [
  ['supervisor@qa31.test', 'supervisor'],
  ['monitor@qa31.test', 'monitorista'],
];
const CODIGOS = ['QA31-CC-UI', 'QA31-CC-API'];
const url = new URL(process.env.DATABASE_URL);
if (!['localhost', '127.0.0.1'].includes(url.hostname)) throw new Error('Esta siembra solo corre en la base local.');
const sql = postgres(process.env.DATABASE_URL, { max: 1, onnotice() {} });
const carpeta = path.join(backend, 'uploads', 'cadenas-custodia');

async function limpiar() {
  const [p] = await sql`SELECT id FROM programas WHERE codigo = ${ESPACIO}`;
  const emails = USUARIOS.map((u) => u[0]);
  await sql.begin(async (tx) => {
    await tx.unsafe('SET LOCAL session_replication_role = replica');
    const usuarios = (await tx`SELECT id FROM usuarios WHERE email IN ${tx(emails)}`).map((u) => u.id);
    if (usuarios.length) {
      await tx`DELETE FROM usuario_programa_rol WHERE usuario_id IN ${tx(usuarios)}`;
      for (const { t, c } of await tx`
        SELECT tc.table_name t, kcu.column_name c FROM information_schema.table_constraints tc
        JOIN information_schema.key_column_usage kcu USING (constraint_name, table_schema)
        JOIN information_schema.constraint_column_usage ccu USING (constraint_name, table_schema)
        WHERE tc.constraint_type = 'FOREIGN KEY' AND ccu.table_name = 'usuarios' AND tc.table_schema = 'public' AND tc.table_name <> 'usuarios'`) {
        await tx.unsafe(`DELETE FROM "${t}" WHERE "${c}" = ANY($1::uuid[])`, [usuarios]);
      }
      await tx`DELETE FROM usuarios WHERE id IN ${tx(usuarios)}`;
    }
    if (p) {
      for (const { t } of await tx`
        SELECT table_name t FROM information_schema.columns
        WHERE column_name = 'programa_id' AND table_schema = 'public'
          AND table_name IN (SELECT table_name FROM information_schema.tables WHERE table_type = 'BASE TABLE' AND table_schema = 'public')`) {
        await tx.unsafe(`DELETE FROM "${t}" WHERE programa_id = $1`, [p.id]);
      }
      await tx`DELETE FROM programas WHERE id = ${p.id}`;
      await tx`DELETE FROM organizaciones WHERE id = ${p.id}`;
    }
    await tx`DELETE FROM cadenas_custodia WHERE codigo IN ${tx(CODIGOS)}`;
  });
  for (const c of CODIGOS) fs.rmSync(path.join(carpeta, `${c}.pdf`), { force: true });
  const quedan = await sql`SELECT
    (SELECT count(*)::int FROM programas WHERE codigo = ${ESPACIO}) programas,
    (SELECT count(*)::int FROM usuarios WHERE email IN ${sql(USUARIOS.map((u) => u[0]))}) usuarios,
    (SELECT count(*)::int FROM cadenas_custodia WHERE codigo IN ${sql(CODIGOS)}) cadenas`;
  console.log('Limpieza:', quedan[0], 'archivos:', CODIGOS.filter((c) => fs.existsSync(path.join(carpeta, `${c}.pdf`))).length);
}

async function sembrar() {
  const clave = process.env.QA_HU31_CLAVE;
  if (!clave) throw new Error('Falta QA_HU31_CLAVE.');
  await limpiar();
  const hash = hashSync(clave, 10);
  fs.mkdirSync(carpeta, { recursive: true });
  const crypto = require('crypto');
  const salida = [];
  await sql.begin(async (tx) => {
    const [p] = await tx`INSERT INTO programas (nombre, codigo) VALUES ('QA HU-31', ${ESPACIO}) RETURNING id, tenant_id`;
    await tx`INSERT INTO organizaciones (id, nombre) VALUES (${p.tenant_id ?? p.id}, 'QA HU-31') ON CONFLICT DO NOTHING`;
    const rol = {};
    for (const r of await tx`SELECT id, nombre FROM roles WHERE nombre IN ('supervisor', 'monitorista')`) rol[r.nombre] = r.id;
    for (const modulo of ['cadenas', 'campo']) {
      await tx`INSERT INTO programa_modulos (programa_id, modulo_clave, activo) VALUES (${p.id}, ${modulo}, true)
        ON CONFLICT (programa_id, modulo_clave) DO UPDATE SET activo = true`;
      for (const r of Object.values(rol)) {
        await tx`INSERT INTO programa_rol_modulos (programa_id, rol_id, modulo_clave, visible) VALUES (${p.id}, ${r}, ${modulo}, true)
          ON CONFLICT (programa_id, rol_id, modulo_clave) DO UPDATE SET visible = true`;
      }
    }
    for (const [email, r] of USUARIOS) {
      const [u] = await tx`INSERT INTO usuarios (rol_id, nombres, apellidos, email, password_hash, activo, programa_id)
        VALUES (${rol[r]}, 'QA', 'HU-31', ${email}, ${hash}, true, ${p.id}) RETURNING id`;
      await tx`INSERT INTO usuario_programa_rol (usuario_id, programa_id, rol_id, activo) VALUES (${u.id}, ${p.id}, ${rol[r]}, true)`;
    }
    const [cliente] = await tx`INSERT INTO clientes (programa_id, razon_social) VALUES (${p.id}, 'Cliente QA 31') RETURNING id`;
    const [sede] = await tx`INSERT INTO sedes_mineras (programa_id, nombre) VALUES (${p.id}, 'Sede QA 31') RETURNING id`;
    const [proyecto] = await tx`INSERT INTO proyectos (programa_id, nombre, cliente_id, sede_minera_id, fecha_inicio, fecha_fin)
      VALUES (${p.id}, 'Proyecto QA 31', ${cliente.id}, ${sede.id}, '2026-11-01', '2026-11-30') RETURNING id`;
    const [agente] = await tx`INSERT INTO agentes_monitoreo (programa_id, nombre, clave) VALUES (${p.id}, 'Medición QA', 'medicion-qa') RETURNING id`;
    for (const codigo of CODIGOS) {
      const pdf = await PDFDocument.create();
      pdf.addPage().drawText(`Cadena de custodia ${codigo}`);
      const buf = Buffer.from(await pdf.save());
      fs.writeFileSync(path.join(carpeta, `${codigo}.pdf`), buf);
      await tx`INSERT INTO cadenas_custodia (proyecto_id, agente_id, sede_id, periodo_inicio, periodo_fin, codigo, estado,
          archivo_pdf_url, archivo_pdf_nombre, hash_documento)
        VALUES (${proyecto.id}, ${agente.id}, ${sede.id}, '2026-11-01', '2026-11-30', ${codigo}, 'emitida',
          ${`/uploads/cadenas-custodia/${codigo}.pdf`}, ${`${codigo}.pdf`}, ${crypto.createHash('sha256').update(buf).digest('hex')})`;
      salida.push(codigo);
    }
  });
  console.log('Sembrado:', ESPACIO, salida.join(', '));
}

(process.argv[2] === 'limpiar' ? limpiar() : sembrar())
  .catch((e) => { console.error(e.message); process.exitCode = 1; })
  .finally(() => sql.end());
