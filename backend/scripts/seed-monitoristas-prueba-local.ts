// Script TEMPORAL solo para entorno local: crea/actualiza usuarios de prueba
// para validar las restricciones RBAC del rol Monitorista de Campo.
// No se ejecuta en producción ni se referencia desde ningún otro módulo.
import { and, eq, inArray, ne } from 'drizzle-orm';
import { hashSync } from 'bcrypt';
import { db } from '../src/db/client';
import { personal, roles, usuarios } from '../src/db/schema';
import { claveRequerida } from './clave-requerida';

// Los monitoristas van en orden alfabético por apellido (monitorista1 = apellido
// más próximo al inicio del abecedario), según lo pedido por ingeniería. Los
// apellidos deben escribirse igual que en MONITORISTAS_PREDEFINIDOS del frontend
// para que la firma predefinida se empareje.
// El `dni` enlaza la cuenta con su registro en `personal` (usuarios.personal_id):
// sin ese vínculo los reportes de campo no pueden atribuir las fichas a su autor.
const USUARIOS_PRUEBA = [
  { nombres: 'Israel', apellidos: 'Curipuri Curo', email: 'icuripuri@sigma.pe', emailAnterior: 'monitorista1@sigma.pe', dni: '73893293', password: claveRequerida('CLAVE_ICURIPURI'), rolNombre: 'monitorista' },
  { nombres: 'Vladimir', apellidos: 'Puma Sandoval', email: 'vpuma@sigma.pe', emailAnterior: 'monitorista2@sigma.pe', dni: '72500001', password: claveRequerida('CLAVE_VPUMA'), rolNombre: 'monitorista' },
  { nombres: 'Jim', apellidos: 'Rodriguez Tincopa', email: 'jrodriguez@sigma.pe', emailAnterior: 'monitorista3@sigma.pe', dni: '76967181', password: claveRequerida('CLAVE_JRODRIGUEZ'), rolNombre: 'monitorista' },
  { nombres: 'Liliana', apellidos: '', email: 'liliana@sigma.pe', emailAnterior: null, dni: null, password: claveRequerida('CLAVE_LILIANA'), rolNombre: 'lider_proyecto' },
];

/** Enlaza la cuenta con su ficha de `personal` por DNI. `usuarios.personal_id`
 *  tiene índice UNIQUE, así que se aborta si otra cuenta ya lo ocupa. */
async function vincularPersonal(email: string, dni: string): Promise<void> {
  const [p] = await db.select({ id: personal.id }).from(personal).where(eq(personal.dni, dni)).limit(1);
  if (!p) {
    console.log(`     ⚠️  Sin registro en personal para DNI ${dni}: personal_id queda en NULL.`);
    return;
  }

  const [ocupado] = await db
    .select({ email: usuarios.email })
    .from(usuarios)
    .where(and(eq(usuarios.personalId, p.id), ne(usuarios.email, email)))
    .limit(1);
  if (ocupado) {
    console.log(`     ⚠️  El personal ${dni} ya está enlazado a ${ocupado.email}: no se toca.`);
    return;
  }

  await db.update(usuarios).set({ personalId: p.id }).where(eq(usuarios.email, email));
  console.log(`     🔗 personal_id ← ${dni}`);
}

async function main() {
  for (const u of USUARIOS_PRUEBA) {
    const [rol] = await db.select().from(roles).where(eq(roles.nombre, u.rolNombre)).limit(1);
    if (!rol) {
      console.error(`  ❌ Rol "${u.rolNombre}" no existe. Ejecuta el seed principal primero.`);
      continue;
    }

    // Se busca también por el correo genérico anterior para renombrar la cuenta
    // existente en vez de crear una duplicada.
    const correos = u.emailAnterior ? [u.email, u.emailAnterior] : [u.email];
    const [existente] = await db.select().from(usuarios).where(inArray(usuarios.email, correos)).limit(1);
    const passwordHash = hashSync(u.password, 12);

    if (existente) {
      await db
        .update(usuarios)
        .set({ rolId: rol.id, nombres: u.nombres, apellidos: u.apellidos, email: u.email, passwordHash, activo: true })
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

    if (u.dni) await vincularPersonal(u.email, u.dni);
  }
  console.log('\n🌱 Usuarios de prueba listos (local).');
  process.exit(0);
}

main().catch((err) => {
  console.error('❌ Error:', err);
  process.exit(1);
});
