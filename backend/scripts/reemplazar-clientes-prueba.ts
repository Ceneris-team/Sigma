import { eq, ne, isNotNull } from 'drizzle-orm';
import { db } from '../src/db';
import { clientes, proyectos, oportunidadesComerciales } from '../src/db/schema';

/**
 * Script: reemplazar-clientes-prueba.ts
 * Limpia la tabla clientes e inserta un único cliente de prueba.
 * Los proyectos existentes se reasignan al nuevo cliente para no romper FK.
 */

const NUEVO_CLIENTE_ID = 'c5c5c5c5-c5c5-45c5-a5c5-c5c5c5c5c5c5';

async function main() {
  console.log('Insertando cliente de prueba...');
  await db
    .insert(clientes)
    .values({
      id: NUEVO_CLIENTE_ID,
      razonSocial: 'Cliente de Prueba',
      ruc: '20123456789',
      contacto: 'Contacto de Prueba',
      email: 'prueba@cliente.pe',
      telefono: '999888777',
      activo: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    })
    .onConflictDoUpdate({
      target: clientes.id,
      set: {
        razonSocial: 'Cliente de Prueba',
        ruc: '20123456789',
        contacto: 'Contacto de Prueba',
        email: 'prueba@cliente.pe',
        telefono: '999888777',
        activo: true,
        updatedAt: new Date().toISOString(),
      },
    });

  console.log('Reasignando proyectos existentes al cliente de prueba...');
  const proyectosActualizados = await db
    .update(proyectos)
    .set({ clienteId: NUEVO_CLIENTE_ID })
    .where(ne(proyectos.clienteId, NUEVO_CLIENTE_ID));
  console.log(`  → ${proyectosActualizados.rowCount} proyectos reasignados`);

  console.log('Reasignando oportunidades comerciales al cliente de prueba...');
  const oportunidadesActualizadas = await db
    .update(oportunidadesComerciales)
    .set({ clienteId: NUEVO_CLIENTE_ID })
    .where(isNotNull(oportunidadesComerciales.clienteId));
  console.log(`  → ${oportunidadesActualizadas.rowCount} oportunidades reasignadas`);

  console.log('Eliminando clientes anteriores...');
  const clientesEliminados = await db
    .delete(clientes)
    .where(ne(clientes.id, NUEVO_CLIENTE_ID));
  console.log(`  → ${clientesEliminados.rowCount} clientes eliminados`);

  const restantes = await db.select({ id: clientes.id, razonSocial: clientes.razonSocial }).from(clientes);
  console.log('\nClientes finales:');
  console.table(restantes);
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('Error:', err.message);
    process.exit(1);
  });
