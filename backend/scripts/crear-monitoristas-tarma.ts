import { and, eq, inArray, ne, or } from 'drizzle-orm';
import { db } from '../src/db';
import { personal, usuarios, roles } from '../src/db/schema';
import { hashSync } from 'bcrypt';
import { claveRequerida } from './clave-requerida';

/**
 * Script de producción para crear los 3 usuarios monitoristas.
 * Uso: node -r ts-node/register scripts/crear-monitoristas-tarma.ts
 *
 * Cada monitorista tiene su propia contraseña temporal; entrégalas por canal
 * privado y pide que las cambien en el primer ingreso.
 */

const ROL_MONITORISTA_ID = '35e68c9f-34d8-46a1-8ba5-1a31ab86bd11';

// Orden alfabético por apellido (monitorista1 = apellido más próximo al inicio
// del abecedario), según lo pedido por ingeniería.
// `emailAnterior` es el correo genérico con el que se creó la cuenta: el script
// busca por id, así que la fila se renombra en vez de duplicarse.
const monitoristas = [
  {
    id: '071bbf4f-63a0-4a7a-bdbb-3952e7eaa15f',
    nombres: 'Israel',
    apellidos: 'Curipuri Curo',
    email: 'icuripuri@sigma.pe',
    emailAnterior: 'monitorista1@sigma.pe',
    dni: '73893293',
    password: claveRequerida('CLAVE_ICURIPURI'),
  },
  {
    id: 'dd9ebc6b-f1db-489b-9fff-8e96e72e9f0a',
    nombres: 'Vladimir',
    apellidos: 'Puma Sandoval',
    email: 'vpuma@sigma.pe',
    emailAnterior: 'monitorista2@sigma.pe',
    dni: '72500001',
    password: claveRequerida('CLAVE_VPUMA'),
  },
  {
    id: 'f801ad35-ee31-407d-9103-3c7acd687045',
    nombres: 'Jim',
    apellidos: 'Rodriguez Tincopa',
    email: 'jrodriguez@sigma.pe',
    emailAnterior: 'monitorista3@sigma.pe',
    dni: '76967181',
    password: claveRequerida('CLAVE_JRODRIGUEZ'),
  },
];

/** Enlaza la cuenta con su ficha de `personal` por DNI. Sin `usuarios.personal_id`
 *  los reportes de campo no pueden atribuir las fichas a su autor. La columna
 *  tiene índice UNIQUE, así que se aborta si otra cuenta ya la ocupa. */
async function vincularPersonal(email: string, dni: string): Promise<void> {
  const [p] = await db.select({ id: personal.id }).from(personal).where(eq(personal.dni, dni)).limit(1);
  if (!p) {
    console.log(`     ADVERTENCIA: sin registro en personal para DNI ${dni}; personal_id queda en NULL.`);
    return;
  }

  const [ocupado] = await db
    .select({ email: usuarios.email })
    .from(usuarios)
    .where(and(eq(usuarios.personalId, p.id), ne(usuarios.email, email)))
    .limit(1);
  if (ocupado) {
    console.log(`     ADVERTENCIA: el personal ${dni} ya está enlazado a ${ocupado.email}; no se toca.`);
    return;
  }

  await db.update(usuarios).set({ personalId: p.id }).where(eq(usuarios.email, email));
  console.log(`     personal_id ← DNI ${dni}`);
}

async function main() {
  console.log('Verificando que el rol monitorista existe...');
  const [rol] = await db.select({ id: roles.id }).from(roles).where(eq(roles.nombre, 'monitorista')).limit(1);
  if (!rol) throw new Error('Rol monitorista no encontrado');
  if (rol.id !== ROL_MONITORISTA_ID) {
    console.warn(`ADVERTENCIA: el ID del rol monitorista en BD (${rol.id}) difiere del esperado.`);
  }

  console.log('Insertando/actualizando usuarios monitoristas...');
  for (const m of monitoristas) {
    const passwordHash = hashSync(m.password, 12);

    // Se busca por id y por ambos correos: así la cuenta creada con el correo
    // genérico se renombra en lugar de duplicarse.
    const [existente] = await db
      .select({ id: usuarios.id })
      .from(usuarios)
      .where(or(eq(usuarios.id, m.id), eq(usuarios.email, m.email), eq(usuarios.email, m.emailAnterior)))
      .limit(1);

    if (existente) {
      await db
        .update(usuarios)
        .set({
          nombres: m.nombres,
          apellidos: m.apellidos,
          email: m.email,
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

    await vincularPersonal(m.email, m.dni);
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
        usuarios.email,
        monitoristas.map((m) => m.email),
      ),
    )
    .orderBy(usuarios.email);

  console.log('\nUsuarios finales:');
  console.table(creados);
  console.log('\nContraseñas temporales (entregar por canal privado):');
  for (const m of monitoristas) {
    console.log(`  ${m.email}: ${m.password}`);
  }
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('Error:', err.message);
    process.exit(1);
  });
