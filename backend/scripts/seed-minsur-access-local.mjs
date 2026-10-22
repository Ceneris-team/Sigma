/**
 * Crea acceso local al análisis de gases de MINSUR. No siembra lecturas:
 * la pantalla se llena al importar los archivos XLSX/CSV del detector.
 * Solo permite una base local de desarrollo.
 */
import 'dotenv/config';
import { createRequire } from 'node:module';
import postgres from 'postgres';

const require = createRequire(import.meta.url);
const { hash } = require('bcrypt');
const url = new URL(process.env.DATABASE_URL ?? 'postgres://invalid/invalid');
if (!['localhost', '127.0.0.1', '::1'].includes(url.hostname) || !url.pathname.endsWith('_local')) {
  throw new Error('Este script solo se ejecuta en una base PostgreSQL local de desarrollo.');
}

const sql = postgres(process.env.DATABASE_URL, { max: 1 });
const password = 'MinsurLocal!2026';
const cuentas = [
  { email: 'minsur.higienista@local.test', nombres: 'Elena', apellidos: 'Higienista', rol: 'supervisor' },
  { email: 'minsur.admin@local.test', nombres: 'Mario', apellidos: 'Administrador', rol: 'administrador' },
];

try {
  const passwordHash = await hash(password, 12);
  await sql.begin(async (tx) => {
    let [programa] = await tx`SELECT id FROM programas WHERE codigo = 'MINSUR'`;
    if (!programa) {
      [programa] = await tx`
        INSERT INTO programas (nombre, codigo, ubicacion, color_rgb)
        VALUES ('Minsur (entorno local)', 'MINSUR', 'Prueba local', '235, 155, 52')
        RETURNING id
      `;
    }
    for (const cuenta of cuentas) {
      const [rol] = await tx`SELECT id FROM roles WHERE nombre = ${cuenta.rol} AND activo`;
      if (!rol) throw new Error(`No existe el rol ${cuenta.rol}.`);
      await tx`
        INSERT INTO usuarios (rol_id, programa_id, nombres, apellidos, email, password_hash, activo)
        VALUES (${rol.id}, ${programa.id}, ${cuenta.nombres}, ${cuenta.apellidos},
                ${cuenta.email}, ${passwordHash}, TRUE)
        ON CONFLICT (email) DO UPDATE SET
          rol_id = EXCLUDED.rol_id, programa_id = EXCLUDED.programa_id,
          nombres = EXCLUDED.nombres, apellidos = EXCLUDED.apellidos,
          password_hash = EXCLUDED.password_hash, activo = TRUE,
          intentos_fallidos = 0, bloqueado_hasta = NULL, updated_at = now()
      `;
      await tx`
        INSERT INTO programa_rol_modulos (programa_id, rol_id, modulo_clave, visible)
        VALUES (${programa.id}, ${rol.id}, 'analisis_datos', TRUE)
        ON CONFLICT (programa_id, rol_id, modulo_clave)
        DO UPDATE SET visible = TRUE, updated_at = now()
      `;
    }
    await tx`
      INSERT INTO programa_modulos (programa_id, modulo_clave, activo)
      VALUES (${programa.id}, 'analisis_datos', TRUE)
      ON CONFLICT (programa_id, modulo_clave)
      DO UPDATE SET activo = TRUE, updated_at = now()
    `;
  });
  console.log('Acceso local MINSUR preparado. Importa archivos XLSX/CSV desde Análisis de datos para ver lecturas.');
  for (const cuenta of cuentas) console.log(`${cuenta.rol}: ${cuenta.email}`);
  console.log(`Contraseña local: ${password}`);
} finally {
  await sql.end();
}
