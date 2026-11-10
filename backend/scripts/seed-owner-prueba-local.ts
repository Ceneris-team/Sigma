// Script TEMPORAL solo para entorno local: crea el rol "owner" (si no existe)
// y un usuario de prueba con ese rol, para validar el selector de espacios /
// panel de administración (frontend/app/(espacios)).
// No se ejecuta en producción ni se referencia desde ningún otro módulo.
import { eq } from 'drizzle-orm';
import { hashSync } from 'bcrypt';
import { db } from '../src/db/client';
import { roles, usuarios } from '../src/db/schema';
import { claveRequerida } from './clave-requerida';

const OWNER_EMAIL = 'owner@sigma.pe';
const OWNER_PASSWORD = claveRequerida('CLAVE_OWNER_LOCAL');

async function main() {
  let [rol] = await db.select().from(roles).where(eq(roles.nombre, 'owner')).limit(1);

  if (!rol) {
    [rol] = await db
      .insert(roles)
      .values({ nombre: 'owner', etiqueta: 'Owner', descripcion: 'Dueño de la plataforma — administra espacios/proyectos' })
      .returning();
    console.log('  ✅ Rol "owner" creado.');
  } else {
    console.log('  ℹ️  Rol "owner" ya existía.');
  }

  const [existente] = await db.select().from(usuarios).where(eq(usuarios.email, OWNER_EMAIL)).limit(1);
  const passwordHash = hashSync(OWNER_PASSWORD, 12);

  if (existente) {
    await db
      .update(usuarios)
      .set({ rolId: rol.id, passwordHash, activo: true })
      .where(eq(usuarios.id, existente.id));
    console.log(`  ♻️  Actualizado: ${OWNER_EMAIL}`);
  } else {
    await db.insert(usuarios).values({
      rolId: rol.id,
      nombres: 'Owner',
      apellidos: 'Sigma',
      email: OWNER_EMAIL,
      passwordHash,
    });
    console.log(`  ✅ Creado: ${OWNER_EMAIL}`);
  }

  console.log('\n🌱 Usuario owner de prueba listo (local).');
  console.log(`   Email:    ${OWNER_EMAIL}`);
  console.log('   Password: la que pasaste en CLAVE_OWNER_LOCAL');
  process.exit(0);
}

main().catch((err) => {
  console.error('❌ Error:', err);
  process.exit(1);
});
