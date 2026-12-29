/**
 * QA SS-551 · espacios y cuentas para probar el inicio del monitorista.
 * Solo corre contra una base local desechable cuyo nombre contenga «ss551».
 * La contraseña se lee de QA_CLAVE: no se guarda en el repositorio.
 */
const path = require('node:path');
const requerir = require('node:module').createRequire(path.resolve(__dirname, '../../../package.json'));
const postgres = requerir('postgres');
const { hash } = requerir('bcrypt');

const url = new URL(process.env.DATABASE_URL ?? 'postgres://x/x');
if (!['127.0.0.1', 'localhost'].includes(url.hostname) || !url.pathname.includes('ss551')) {
  throw new Error('Solo corre contra la base local desechable de SS-551.');
}
if (!process.env.QA_CLAVE) throw new Error('Falta QA_CLAVE.');

// ocultos: módulos encendidos en el espacio que el rol monitorista no ve.
const espacios = [
  { codigo: 'QAGAS', preset: 'sm', modulos: ['inicio', 'analisis_datos'] },
  { codigo: 'QACAMPO', preset: 'sm', modulos: ['inicio', 'campo', 'analisis_datos', 'equipos', 'informes', 'mi_firma'] },
  { codigo: 'QAEQUIPOS', preset: 'sm', modulos: ['inicio', 'equipos'] },
  { codigo: 'QAINFORMES', preset: 'sm', modulos: ['inicio', 'campo', 'informes'], ocultos: ['campo'] },
  { codigo: 'QANADA', preset: 'sm', modulos: ['inicio', 'personal', 'catalogos'] },
  { codigo: 'QAGASOCULTO', preset: 'sm', modulos: ['inicio', 'analisis_datos'], ocultos: ['analisis_datos'] },
  { codigo: 'QAFIRMA', preset: 'sm', modulos: ['inicio', 'campo', 'mi_firma'], ocultos: ['campo'] },
  { codigo: 'QAOCULTO', preset: 'sm', modulos: ['inicio', 'campo', 'analisis_datos'], ocultos: ['campo'] },
  { codigo: 'QAAPAGA', preset: 'sm', modulos: ['inicio', 'campo', 'analisis_datos'] },
  { codigo: 'QAEXCEL', preset: 'cv', modulos: ['inicio', 'campo', 'cadenas', 'analisis_datos'] },
  { codigo: 'QAEXCELGAS', preset: 'cv', modulos: ['inicio', 'analisis_datos'] },
];

(async () => {
  const sql = postgres(url.href, { max: 1, onnotice: () => {} });
  try {
    const clave = await hash(process.env.QA_CLAVE, 10);
    const rol = Object.fromEntries((await sql`SELECT nombre, id FROM roles`).map((r) => [r.nombre, r.id]));
    for (const e of espacios) {
      const [p] = await sql`
        INSERT INTO programas (nombre, codigo, ubicacion, preset_ficha_id)
        SELECT ${'QA ' + e.codigo}, ${e.codigo}, 'Prueba local', id FROM presets_ficha WHERE clave = ${e.preset}
        ON CONFLICT (codigo) DO UPDATE SET preset_ficha_id = EXCLUDED.preset_ficha_id RETURNING id`;
      await sql`DELETE FROM programa_modulos WHERE programa_id = ${p.id}`;
      await sql`DELETE FROM programa_rol_modulos WHERE programa_id = ${p.id}`;
      for (const m of e.modulos) {
        await sql`INSERT INTO programa_modulos (programa_id, modulo_clave, activo) VALUES (${p.id}, ${m}, TRUE)`;
      }
      // Igual que el panel y la migración 0111: una fila explícita por módulo. El rol
      // monitorista solo ve los suyos; los de oficina quedan apagados para él.
      for (const m of e.modulos) {
        const suyo = ['campo', 'informes', 'mi_firma', 'equipos', 'analisis_datos'].includes(m);
        const visible = suyo && !(e.ocultos ?? []).includes(m);
        await sql`INSERT INTO programa_rol_modulos (programa_id, rol_id, modulo_clave, visible)
                  VALUES (${p.id}, ${rol.monitorista}, ${m}, ${visible}), (${p.id}, ${rol.supervisor}, ${m}, TRUE)`;
      }
      for (const r of ['monitorista', 'supervisor']) {
        const email = `${r}.${e.codigo.toLowerCase()}@sigma.test`;
        await sql`
          INSERT INTO usuarios (rol_id, programa_id, nombres, apellidos, email, password_hash)
          VALUES (${rol[r]}, ${p.id}, 'Prueba', ${r}, ${email}, ${clave})
          ON CONFLICT (email) DO UPDATE SET password_hash = EXCLUDED.password_hash, activo = TRUE,
            intentos_fallidos = 0, bloqueado_hasta = NULL`;
      }
      // Dato propio de QACAMPO: ninguna sesión de otro espacio debe verlo (CP-644).
      if (e.codigo === 'QACAMPO') {
        await sql`DELETE FROM gas_importaciones WHERE programa_id = ${p.id}`;
        await sql`INSERT INTO gas_importaciones (programa_id, nombre_archivo) VALUES (${p.id}, 'solo-de-qacampo.csv')`;
      }
      console.log(`${e.codigo} · ${e.modulos.join(', ')}${e.ocultos ? ` · ocultos: ${e.ocultos.join(', ')}` : ''}`);
    }
  } finally {
    await sql.end();
  }
})().catch((e) => { console.error(e.message); process.exit(1); });
