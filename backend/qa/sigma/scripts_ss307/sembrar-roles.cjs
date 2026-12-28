/**
 * QA SS-307 / SS-308 · siembra de cuentas para validar el acceso de consulta.
 * Crea un monitorista y un solo_lectura en el espacio MINSUR local, sin tocar
 * programa_rol_modulos: así se prueba el camino real (el espacio no fijó la
 * visibilidad del módulo para esos roles).
 * Solo corre contra una base local cuyo nombre termina en «_local».
 */
const postgres = require('postgres');
const { hash } = require('bcrypt');

const url = process.env.DATABASE_URL;
if (!url || !/_local(\?|$)/.test(url)) {
  throw new Error('Este script solo corre contra una base local (*_local).');
}

const password = 'MinsurLocal!2026';
const cuentas = [
  { email: 'minsur.monitorista@local.test', nombres: 'Mila', apellidos: 'Monitorista', rol: 'monitorista' },
  { email: 'minsur.lectura@local.test', nombres: 'Lucas', apellidos: 'Lectura', rol: 'solo_lectura' },
];

(async () => {
  const sql = postgres(url, { max: 1, onnotice: () => {} });
  try {
    const [programa] = await sql`SELECT id, codigo FROM programas WHERE codigo = 'MINSUR'`;
    if (!programa) throw new Error('No existe el espacio MINSUR en esta base.');
    const passwordHash = await hash(password, 12);
    for (const c of cuentas) {
      const [rol] = await sql`SELECT id FROM roles WHERE nombre = ${c.rol} AND activo`;
      if (!rol) throw new Error(`No existe el rol ${c.rol}.`);
      await sql`
        INSERT INTO usuarios (rol_id, programa_id, nombres, apellidos, email, password_hash, activo)
        VALUES (${rol.id}, ${programa.id}, ${c.nombres}, ${c.apellidos}, ${c.email}, ${passwordHash}, TRUE)
        ON CONFLICT (email) DO UPDATE SET
          rol_id = EXCLUDED.rol_id, programa_id = EXCLUDED.programa_id,
          password_hash = EXCLUDED.password_hash, activo = TRUE, hibrido = FALSE
      `;
      console.log(`${c.rol}: ${c.email}`);
    }
    console.log(`Contraseña local: ${password}`);
  } finally {
    await sql.end();
  }
})().catch((e) => { console.error(e.message); process.exit(1); });
