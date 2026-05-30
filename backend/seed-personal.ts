import { db } from './src/db/client';
import { personal } from './src/db/schema/auth';

async function seed() {
  console.log('Iniciando carga de datos de prueba...');
  
  const sedes = [
    'c3278103-0436-4da2-b9e1-4c8cd997a3d1', // Antamina
    '2154a682-3a04-4dd4-91a0-2ba87e95d87e', // Las Bambas
    '5a7be877-6fea-4b22-9a1f-491fccb4dbb0'  // Sede Central
  ];

  const trabajadores = [
    { dni: '72521423', nombres: 'Trabajador', apellidos: 'Demo Campo', cargo: 'Operador de campo', sedeId: sedes[0], disponibilidad: 'disponible' },
    { dni: '10000001', nombres: 'Carlos', apellidos: 'Ruiz', cargo: 'Monitorista Senior', sedeId: sedes[0], disponibilidad: 'asignado' },
    { dni: '10000002', nombres: 'Ana', apellidos: 'Pérez', cargo: 'Monitorista Junior', sedeId: sedes[1], disponibilidad: 'gabinete' },
    { dni: '10000003', nombres: 'Luis', apellidos: 'García', cargo: 'Supervisor de Campo', sedeId: sedes[0], disponibilidad: 'descanso' },
    { dni: '10000004', nombres: 'María', apellidos: 'López', cargo: 'Monitorista Especialista', sedeId: sedes[2], disponibilidad: 'vacaciones' },
    { dni: '10000005', nombres: 'Jorge', apellidos: 'Martínez', cargo: 'Monitorista Senior', sedeId: sedes[1], disponibilidad: 'ausente' },
    { dni: '10000006', nombres: 'Elena', apellidos: 'Sánchez', cargo: 'Técnico de Monitoreo', sedeId: sedes[0], disponibilidad: 'asignado' },
    { dni: '10000007', nombres: 'Pedro', apellidos: 'Torres', cargo: 'Monitorista Junior', sedeId: sedes[2], disponibilidad: 'gabinete' },
    { dni: '10000008', nombres: 'Sofía', apellidos: 'Ramírez', cargo: 'Especialista SOMA', sedeId: sedes[1], disponibilidad: 'descanso' },
    { dni: '10000009', nombres: 'Miguel', apellidos: 'Castro', cargo: 'Monitorista Senior', sedeId: sedes[0], disponibilidad: 'vacaciones' },
    { dni: '10000010', nombres: 'Lucía', apellidos: 'Herrera', cargo: 'Monitorista Junior', sedeId: sedes[1], disponibilidad: 'ausente' },
  ];

  try {
    for (const t of trabajadores) {
      await db.insert(personal).values({
        dni: t.dni,
        nombres: t.nombres,
        apellidos: t.apellidos,
        cargo: t.cargo,
        sedeId: t.sedeId,
        disponibilidad: t.disponibilidad as any,
        activo: true
      }).onConflictDoUpdate({
        target: personal.dni,
        set: { 
          disponibilidad: t.disponibilidad as any,
          sedeId: t.sedeId,
          cargo: t.cargo
        }
      });
      console.log(`Trabajador ${t.nombres} ${t.apellidos} procesado.`);
    }
    console.log('Carga de datos finalizada con éxito.');
  } catch (error) {
    console.error('Error cargando datos:', error);
  } finally {
    process.exit(0);
  }
}

seed();
