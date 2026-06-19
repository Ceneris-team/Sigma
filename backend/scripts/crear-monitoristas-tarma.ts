import { eq, inArray } from 'drizzle-orm';
import { db } from '../src/db';
import { usuarios, roles } from '../src/db/schema';
import { hashSync } from 'bcrypt';

/**
 * Script de producción para crear 3 usuarios monitoristas.
 * Uso: node -r ts-node/register scripts/crear-monitoristas-tarma.ts
 *
 * Edita los datos de los 3 usuarios antes de ejecutar en producción.
 * El password temporal por defecto es 'Monitorista2026!'.
 */

const PASSWORD_TEMPORAL = 'Monitorista2026!';
const ROL_MONITORISTA_ID = '35e68c9f-34d8-46a1-8ba5-1a31ab86bd11';

const monitoristas = [
  {
    id: '071bbf4f-63a0-4a7a-bdbb-3952e7eaa15f',
    nombres: 'Monitorista',
    apellidos: 'Uno',
    email: 'monitorista1@sigma.pe',
  },
  {
    id: 'dd9ebc6b-f1db-489b-9fff-8e96e72e9f0a',
    nombres: 'Monitorista',
    apellidos: 'Dos',
    email: 'monitorista2@sigma.pe',
  },
  {
    id: 'f801ad35-ee31-407d-9103-3c7acd687045',
    nombres: 'Monitorista',
    apellidos: 'Tres',
    email: 'monitorista3@sigma.pe',
  },
];

async function main() {
  const passwordHash = hashSync(PASSWORD_TEMPORAL, 12);

  console.log('Verificando que el rol monitorista existe...');
  const [rol] = await db.select({ id: roles.id }).from(roles).where(eq(roles.nombre, 'monitorista')).limit(1);
  if (!rol) throw new Error('Rol monitorista no encontrado');
  if (rol.id !== ROL_MONITORISTA_ID) {
    console.warn(`ADVERTENCIA: el ID del rol monitorista en BD (${rol.id}) difiere del esperado.`);
  }

  console.log('Insertando/actualizando usuarios monitoristas...');
  for (const m of monitoristas) {
    const [existente] = await db
      .select({ id: usuarios.id })
      .from(usuarios)
      .where(eq(usuarios.email, m.email))
      .limit(1);

    if (existente) {
      await db
        .update(usuarios)
        .set({
          passwordHash,
          intentosFallidos: 0,
          bloqueadoHasta: null,
          activo: true,
          updatedAt: new Date().toISOString(),
        })
        .where(eq(usuarios.id, existente.id));
      console.log(`  → Actualizado: ${m.email} (${m.nombres} ${m.apellidos})`);
    } else {
      await db.insert(usuarios).values({
        id: m.id,
        rolId: ROL_MONITORISTA_ID,
        nombres: m.nombres,
        apellidos: m.apellidos,
        email: m.email,
        passwordHash,
        activo: true,
        intentosFallidos: 0,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
      console.log(`  → Creado: ${m.email} (${m.nombres} ${m.apellidos})`);
    }
  }

  const creados = await db
    .select({
      id: usuarios.id,
      email: usuarios.email,
      nombres: usuarios.nombres,
      apellidos: usuarios.apellidos,
      passwordHash: usuarios.passwordHash,
      intentosFallidos: usuarios.intentosFallidos,
      activo: usuarios.activo,
    })
    .from(usuarios)
    .where(
      inArray(
        usuarios.id,
        monitoristas.map((m) => m.id),
      ),
    )
    .orderBy(usuarios.email);

  console.log('\nUsuarios finales:');
  console.table(creados);
  console.log(`\nPassword temporal: ${PASSWORD_TEMPORAL}`);
  console.log('Recuerda cambiar los nombres, apellidos y emails antes de entregar credenciales en producción.');
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('Error:', err.message);
    process.exit(1);
  });
