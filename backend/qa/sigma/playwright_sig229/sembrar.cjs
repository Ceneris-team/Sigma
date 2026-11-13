// SIG-229 · crea (o borra con --borrar) las cuentas de prueba de la pantalla.
// Contraseña: QA_SIG229_CLAVE. Solo en sigma_db local.
const path = require('node:path');
const backend = path.resolve(__dirname, '..', '..', '..');
require(path.join(backend, 'node_modules', 'dotenv')).config({ path: path.join(backend, '.env'), quiet: true });
const postgres = require(path.join(backend, 'node_modules', 'postgres'));
const { hash } = require(path.join(backend, 'node_modules', 'bcrypt'));

const CUENTAS = ['pw.recupera@sig229.test', 'pw.refresco@sig229.test', 'pw.proxy@sig229.test', 'pw.todas@sig229.test'];

(async () => {
  const sql = postgres(process.env.DATABASE_URL, { onnotice: () => {} });
  await sql`delete from usuarios where email like 'pw.%@sig229.test'`;
  if (!process.argv.includes('--borrar')) {
    const clave = process.env.QA_SIG229_CLAVE;
    if (!clave) throw new Error('Falta QA_SIG229_CLAVE');
    const h = await hash(clave, 10);
    for (const email of CUENTAS) {
      await sql`
        insert into usuarios (rol_id, nombres, apellidos, email, password_hash, programa_id)
        select r.id, 'QA', 'SIG-229', ${email}, ${h}, p.id
        from roles r, programas p where r.nombre = 'administrador' and p.codigo = 'CV'`;
    }
    console.log(`Sembradas ${CUENTAS.length} cuentas`);
  } else console.log('Cuentas borradas');
  await sql.end();
})();
