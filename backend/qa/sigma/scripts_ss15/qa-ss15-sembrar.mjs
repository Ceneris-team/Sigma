// SS-252 · QA de SS-15 (SS HU-08) · siembra de datos por la API real de develop.
//
//   node qa-ss15-sembrar.mjs cv     <base> <carpeta evidencias>
//     Estado «copia de Cerro Verde»: CV con datos de gases importados por su administrador
//     (el módulo se enciende solo para cargar y se vuelve a apagar, como quedó tras 0112).
//   node qa-ss15-sembrar.mjs minsur <base> <carpeta evidencias>
//     Escenario B: MINSUR ya existe con datos propios, parte idénticos a CV (lecturas que se
//     fusionan), su propio límite de H2S (se conserva) y un veto de visibilidad para gabinete.
//
// Usuarios *@sigma.test con SS15_CLAVE. Requiere la API levantada contra <base>.
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { conectar, bcrypt, CLAVE, login, gases, importar, csvGas, espera, conteos, huellas, registrador } from './lib-ss15.mjs';

const [fase, base, EV] = process.argv.slice(2);
if (!['cv', 'minsur'].includes(fase) || !base || !EV) throw new Error('Uso: node qa-ss15-sembrar.mjs cv|minsur <base> <evidencias>');
if (!CLAVE) throw new Error('Falta SS15_CLAVE.');
mkdirSync(EV, { recursive: true });
const sql = conectar(base);
const { resultados, log, anota, registra } = registrador();
const rolId = async (n) => (await sql`SELECT id FROM roles WHERE nombre = ${n}`)[0].id;
const hash = await bcrypt.hash(CLAVE, 10);
async function usuario(email, rol, programaId, nombre) {
  await sql`INSERT INTO usuarios (rol_id, nombres, apellidos, email, password_hash, programa_id, activo)
    VALUES (${await rolId(rol)}, ${nombre}, 'QA SS15', ${email}, ${hash}, ${programaId}, true)
    ON CONFLICT (email) DO UPDATE SET password_hash = EXCLUDED.password_hash, rol_id = EXCLUDED.rol_id,
      programa_id = EXCLUDED.programa_id, activo = true, intentos_fallidos = 0, bloqueado_hasta = NULL`;
  return email;
}
const ok201 = (r) => r.status === 201 || r.status === 200;

try {
  if (fase === 'cv') {
    const [cv] = await sql`SELECT id FROM programas WHERE codigo = 'CV'`;
    const [sm] = await sql`SELECT id FROM programas WHERE codigo = 'SM'`;
    await usuario('qa-ss15-cv-admin@sigma.test', 'administrador', cv.id, 'Admin CV');
    await usuario('qa-ss15-sm-admin@sigma.test', 'administrador', sm.id, 'Admin SM');
    await sql`INSERT INTO programa_modulos (programa_id, modulo_clave, activo) VALUES (${cv.id}, 'analisis_datos', true)
      ON CONFLICT (programa_id, modulo_clave) DO UPDATE SET activo = true, updated_at = now()`;
    anota('CV: módulo analisis_datos encendido temporalmente para cargar la «copia». Espera de 61 s (caché de programas).');
    await espera(61_000);
    const s = await login('qa-ss15-cv-admin@sigma.test');
    const archivos = [
      ['QA_SS15_comun_h2s.csv', csvGas('H2S (ppm)', '10/11/2026', 480, 600, 1.0), 'QA-SS15-001'],
      ['QA_SS15_solo_cv_h2s.csv', csvGas('H2S (ppm)', '11/11/2026', 480, 540, 1.4), 'QA-SS15-001'],
      ['QA_SS15_solo_cv_o2.csv', csvGas('O2 (%vol)', '11/11/2026', 480, 540, 20.8), 'QA-SS15-002'],
      ['QA_SS15_solo_cv_co.csv', csvGas('CO (ppm)', '11/11/2026', 480, 540, 3.0, 0.2), 'QA-SS15-004'],
    ];
    for (const [n, c, serie] of archivos) {
      const r = await importar(s, n, c, serie, 'CV');
      registra('SEED-CV', `importar ${n} en CV`, '201', String(r.status), ok201(r));
    }
    const u = await gases(s, 'PUT', '/umbrales/H2S', { limiteSuperior: 7, evacuacion: 12, umbralCambio: 1, fuenteNorma: 'Criterio propio de CV (QA SS-15)' }, 'CV');
    registra('SEED-CV', 'CV fija su propio límite de H2S 7 / 12', '200', `${u.status}`, u.status < 300);
    const j = await gases(s, 'PUT', '/justificaciones', { equipo: 'QA-SS15-001', gas: 'H2S', hora: '2026-11-11T08:00:00', texto: 'Justificación QA SS-15 en CV' }, 'CV');
    registra('SEED-CV', 'CV registra una justificación horaria', '2xx', `${j.status}`, j.status < 300);
    await sql`UPDATE programa_modulos SET activo = false, updated_at = now() WHERE programa_id = ${cv.id} AND modulo_clave = 'analisis_datos'`;
    anota('CV: módulo analisis_datos apagado de nuevo (estado real tras 0112).');
  } else {
    // MINSUR ya existe (escenario B): misma forma que crea el comando del dev.
    let [mn] = await sql`SELECT id FROM programas WHERE codigo = 'MINSUR'`;
    if (!mn) {
      const id = randomUUID();
      await sql`INSERT INTO organizaciones (id, nombre) VALUES (${id}, 'Minsur')`;
      [mn] = await sql`INSERT INTO programas (id, tenant_id, nombre, codigo, es_demo, activo)
        VALUES (${id}, ${id}, 'Minsur', 'MINSUR', false, true) RETURNING id`;
    }
    await sql`INSERT INTO programa_modulos (programa_id, modulo_clave, activo) VALUES (${mn.id}, 'analisis_datos', true)
      ON CONFLICT (programa_id, modulo_clave) DO UPDATE SET activo = true`;
    // Veto explícito configurado por Minsur: gabinete no ve gases. El comando debe conservarlo.
    await sql`INSERT INTO programa_rol_modulos (programa_id, rol_id, modulo_clave, visible)
      VALUES (${mn.id}, ${await rolId('gabinete')}, 'analisis_datos', false)
      ON CONFLICT (programa_id, rol_id, modulo_clave) DO UPDATE SET visible = false`;
    await usuario('qa-ss15-mn-admin@sigma.test', 'administrador', mn.id, 'Admin Minsur');
    await usuario('qa-ss15-mn-supervisor@sigma.test', 'supervisor', mn.id, 'Supervisor Minsur');
    await usuario('qa-ss15-mn-gabinete@sigma.test', 'gabinete', mn.id, 'Gabinete Minsur');
    anota('MINSUR creado con gases, veto de gabinete y tres usuarios. Espera de 61 s (caché de programas).');
    await espera(61_000);
    const s = await login('qa-ss15-mn-admin@sigma.test');
    const r1 = await importar(s, 'QA_SS15_comun_h2s.csv', csvGas('H2S (ppm)', '10/11/2026', 480, 600, 1.0), 'QA-SS15-001', 'MINSUR');
    registra('SEED-MN', 'importar en MINSUR el mismo archivo común que tiene CV', '201', String(r1.status), ok201(r1));
    const r2 = await importar(s, 'QA_SS15_solo_minsur_h2s.csv', csvGas('H2S (ppm)', '12/11/2026', 480, 540, 1.8), 'QA-SS15-003', 'MINSUR');
    registra('SEED-MN', 'importar un archivo propio de MINSUR', '201', String(r2.status), ok201(r2));
    const u = await gases(s, 'PUT', '/umbrales/H2S', { limiteSuperior: 10, evacuacion: 15, umbralCambio: 1, fuenteNorma: 'Criterio propio de Minsur (QA SS-15)' }, 'MINSUR');
    registra('SEED-MN', 'MINSUR fija su límite de H2S 10 / 15 (distinto del 7 / 12 de CV)', '200', `${u.status}`, u.status < 300);
  }
  const estado = { conteos: await conteos(sql), huellas: { CV: await huellas(sql, 'CV'), MINSUR: await huellas(sql, 'MINSUR') } };
  writeFileSync(join(EV, `EV-SS15-siembra_${fase}.json`), JSON.stringify({ base, fase, resultados, estado }, null, 2));
  anota(JSON.stringify(estado.conteos));
} finally {
  writeFileSync(join(EV, `EV-SS15-siembra_${fase}.log`), log.join('\n') + '\n');
  await sql.end();
}
if (resultados.some((r) => r.resultado !== 'Aprobado')) process.exitCode = 1;
