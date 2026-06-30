// Script TEMPORAL solo para entorno local: crea/actualiza usuarios de prueba
// para validar las restricciones RBAC del rol Monitorista de Campo.
// No se ejecuta en producción ni se referencia desde ningún otro módulo.
import { eq } from 'drizzle-orm';
import { hashSync } from 'bcrypt';
import { db } from '../src/db/client';
import { roles, usuarios } from '../src/db/schema';

const USUARIOS_PRUEBA = [
  { nombres: 'Monitorista', apellidos: 'Uno', email: 'monitorista1@sigma.pe', password: 'M0n1t0r1st@2026!Tarma', rolNombre: 'monitorista' },
  { nombres: 'Monitorista', apellidos: 'Dos', email: 'monitorista2@sigma.pe', password: 'M0n1t0r2st@2026!Tarma', rolNombre: 'monitorista' },
  { nombres: 'Monitorista', apellidos: 'Tres', email: 'monitorista3@sigma.pe', password: 'M0n1t0r3st@2026!Tarma', rolNombre: 'monitorista' },
  { nombres: 'Liliana', apellidos: 'Líder', email: 'liliana@sigma.pe', password: 'L1l1@n@2026!Sigma', rolNombre: 'lider_proyecto' },
];

async function main() {
  for (const u of USUARIOS_PRUEBA) {
    const [rol] = await db.select().from(roles).where(eq(roles.nombre, u.rolNombre)).limit(1);
    if (!rol) {
      console.error(`  ❌ Rol "${u.rolNombre}" no existe. Ejecuta el seed principal primero.`);
      continue;
    }

    const [existente] = await db.select().from(usuarios).where(eq(usuarios.email, u.email)).limit(1);
    const passwordHash = hashSync(u.password, 12);

    if (existente) {
      await db
        .update(usuarios)
        .set({ rolId: rol.id, nombres: u.nombres, apellidos: u.apellidos, passwordHash, activo: true })
        .where(eq(usuarios.id, existente.id));
      console.log(`  ♻️  Actualizado: ${u.email}`);
    } else {
      await db.insert(usuarios).values({
        rolId: rol.id,
        nombres: u.nombres,
        apellidos: u.apellidos,
        email: u.email,
        passwordHash,
      });
      console.log(`  ✅ Creado: ${u.email}`);
    }
  }
  console.log('\n🌱 Usuarios de prueba listos (local).');
  process.exit(0);
}

main().catch((err) => {
  console.error('❌ Error:', err);
  process.exit(1);
});
