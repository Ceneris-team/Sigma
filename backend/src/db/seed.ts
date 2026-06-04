/**
 * seed.ts — Datos iniciales de SIGMA
 * Ejecutar: npx ts-node src/db/seed.ts
 * (solo una vez, después de la primera migración)
 */
import 'dotenv/config';
import { db } from './client';
import { roles, permisos, rolesPermisos, agentesMonitoreo, usuarios, tiposEquipo } from './schema';
import { hashSync } from 'bcrypt';

async function seed() {
  console.log('🌱 Iniciando seed...');

  // ── 0. LIMPIEZA PREVIA (Solo para desarrollo) ──────────────────────────────
  console.log('🧹 Limpiando base de datos...');
  // Borramos en orden inverso a las dependencias para evitar errores de llaves foráneas
  await db.delete(usuarios);
  await db.delete(tiposEquipo);
  await db.delete(agentesMonitoreo);
  await db.delete(rolesPermisos);
  await db.delete(permisos);
  await db.delete(roles);
  console.log('  ✅ Base de datos limpia');

  // ── 1. Roles ───────────────────────────────────────────────────────────────
  const [
    rolAdmin, rolLider, rolMonitorista, rolGabinete, rolSoporte, rolLectura,
  ] = await db.insert(roles).values([
    { nombre: 'administrador',  etiqueta: 'Administrador',       descripcion: 'Acceso total al sistema.' },
    { nombre: 'lider_proyecto', etiqueta: 'Líder de Proyecto',   descripcion: 'Gestión de proyectos, cronograma y aprobación de informes.' },
    { nombre: 'monitorista',    etiqueta: 'Monitorista de Campo',descripcion: 'Completar fichas digitales y firmas en campo.' },
    { nombre: 'gabinete',       etiqueta: 'Analista de Gabinete',descripcion: 'Generación y validación de informes técnicos.' },
    { nombre: 'soporte_tecnico',etiqueta: 'Soporte Técnico',     descripcion: 'Gestión de calibraciones y equipos.' },
    { nombre: 'solo_lectura',   etiqueta: 'Solo Lectura',        descripcion: 'Visualización sin escritura.' },
  ]).returning();
  console.log('  ✅ Roles creados');

  // ── 2. Permisos ────────────────────────────────────────────────────────────
  const permisosData = [
    // Usuarios
    { modulo: 'usuarios',    accion: 'ver',               descripcion: 'Ver listado y detalle de usuarios' },
    { modulo: 'usuarios',    accion: 'crear',             descripcion: 'Crear nuevos usuarios' },
    { modulo: 'usuarios',    accion: 'editar',            descripcion: 'Editar datos de usuarios' },
    { modulo: 'usuarios',    accion: 'desactivar',        descripcion: 'Activar o desactivar cuentas' },
    { modulo: 'roles',       accion: 'gestionar',         descripcion: 'Gestionar roles y permisos' },
    // Personal y EMOs
    { modulo: 'personal',    accion: 'ver',               descripcion: 'Ver listado y perfil del personal' },
    { modulo: 'personal',    accion: 'crear',             descripcion: 'Registrar nuevo personal' },
    { modulo: 'personal',    accion: 'editar',            descripcion: 'Editar datos del personal' },
    { modulo: 'emos',        accion: 'ver',               descripcion: 'Ver EMOs y aptitud del personal' },
    { modulo: 'emos',        accion: 'sincronizar',       descripcion: 'Ejecutar sync con sistema externo de EMOs' },
    { modulo: 'ausencias',   accion: 'ver',               descripcion: 'Ver ausencias del personal' },
    { modulo: 'ausencias',   accion: 'registrar',         descripcion: 'Registrar ausencias' },
    { modulo: 'ausencias',   accion: 'aprobar',           descripcion: 'Aprobar o rechazar ausencias' },
    // Equipos
    { modulo: 'equipos',     accion: 'ver',               descripcion: 'Ver estado y ubicación de equipos' },
    { modulo: 'equipos',     accion: 'crear',             descripcion: 'Registrar nuevos equipos' },
    { modulo: 'equipos',     accion: 'editar',            descripcion: 'Editar información de equipos' },
    { modulo: 'equipos',     accion: 'calibracion_cargar',descripcion: 'Cargar certificados de calibración' },
    // Proyectos
    { modulo: 'proyectos',   accion: 'ver',               descripcion: 'Ver cronograma y detalle de proyectos' },
    { modulo: 'proyectos',   accion: 'crear',             descripcion: 'Crear nuevos proyectos' },
    { modulo: 'proyectos',   accion: 'editar',            descripcion: 'Editar proyectos' },
    { modulo: 'proyectos',   accion: 'asignar_recursos',  descripcion: 'Asignar equipos y personal' },
    { modulo: 'proyectos',   accion: 'reprogramar',       descripcion: 'Reprogramar fechas de proyectos' },
    { modulo: 'cronograma',  accion: 'registrar_dias',    descripcion: 'Registrar días de cronograma' },
    // Campo
    { modulo: 'campo',       accion: 'fichas_completar',  descripcion: 'Completar fichas digitales' },
    { modulo: 'campo',       accion: 'fichas_ver',        descripcion: 'Ver fichas completadas' },
    { modulo: 'campo',       accion: 'fotos_adjuntar',    descripcion: 'Adjuntar fotografías a fichas' },
    { modulo: 'campo',       accion: 'firmas_capturar',   descripcion: 'Capturar firmas digitales' },
    { modulo: 'campo',       accion: 'data_cargar',       descripcion: 'Cargar archivos de data del equipo' },
    // Informes
    { modulo: 'informes',    accion: 'ver',               descripcion: 'Ver informes generados' },
    { modulo: 'informes',    accion: 'generar',           descripcion: 'Generar informes técnicos' },
    { modulo: 'informes',    accion: 'aprobar',           descripcion: 'Aprobar informes para entrega' },
    { modulo: 'informes',    accion: 'exportar',          descripcion: 'Descargar informes en PDF/Excel' },
  ];

  const permisosCreados = await db.insert(permisos).values(permisosData).returning();
  console.log(`  ✅ ${permisosCreados.length} permisos creados`);

  // Helper: buscar permiso por modulo+accion
  const perm = (mod: string, acc: string) =>
    permisosCreados.find((p) => p.modulo === mod && p.accion === acc)!;

  // ── 3. Asignación de permisos por rol ─────────────────────────────────────
  const asignaciones: { rolId: string; permisoId: string }[] = [];

  // Administrador: todos
  permisosCreados.forEach((p) =>
    asignaciones.push({ rolId: rolAdmin.id, permisoId: p.id }),
  );

  // Líder de Proyecto
  [
    perm('personal','ver'), perm('emos','ver'),
    perm('ausencias','ver'), perm('ausencias','registrar'), perm('ausencias','aprobar'),
    perm('equipos','ver'),
    perm('proyectos','ver'), perm('proyectos','crear'), perm('proyectos','editar'),
    perm('proyectos','asignar_recursos'), perm('proyectos','reprogramar'),
    perm('cronograma','registrar_dias'),
    perm('campo','fichas_ver'),
    perm('informes','ver'), perm('informes','generar'), perm('informes','aprobar'), perm('informes','exportar'),
  ].forEach((p) => asignaciones.push({ rolId: rolLider.id, permisoId: p.id }));

  // Monitorista
  [
    perm('proyectos','ver'), perm('equipos','ver'),
    perm('campo','fichas_completar'), perm('campo','fichas_ver'),
    perm('campo','fotos_adjuntar'), perm('campo','firmas_capturar'), perm('campo','data_cargar'),
  ].forEach((p) => asignaciones.push({ rolId: rolMonitorista.id, permisoId: p.id }));

  // Gabinete
  [
    perm('personal','ver'), perm('emos','ver'), perm('proyectos','ver'), perm('equipos','ver'),
    perm('campo','fichas_ver'),
    perm('informes','ver'), perm('informes','generar'), perm('informes','exportar'),
  ].forEach((p) => asignaciones.push({ rolId: rolGabinete.id, permisoId: p.id }));

  // Soporte Técnico
  [
    perm('equipos','ver'), perm('equipos','crear'), perm('equipos','editar'),
    perm('equipos','calibracion_cargar'), perm('proyectos','ver'),
  ].forEach((p) => asignaciones.push({ rolId: rolSoporte.id, permisoId: p.id }));

  // Solo Lectura: solo los 'ver'
  permisosCreados
    .filter((p) => p.accion === 'ver')
    .forEach((p) => asignaciones.push({ rolId: rolLectura.id, permisoId: p.id }));

  await db.insert(rolesPermisos).values(asignaciones);
  console.log(`  ✅ ${asignaciones.length} asignaciones rol-permiso`);

  // ── 4. Agentes de monitoreo (25 agentes — catálogo SIGMA) ─────────────────
  await db.insert(agentesMonitoreo).values([
    { id: '0c7ad889-7351-4b5a-9ae1-2909252900c6', nombre: 'Ergonomía - Carga Física', metaPuntosPorDia: '3' },
    { id: '0ccf5fa3-2c4b-48ca-9745-7e1874972dd0', nombre: 'Vibración Mano-Brazo', metaPuntosPorDia: '4' },
    { id: '14b7aab0-3507-4a18-ae53-99757189d3bf', nombre: 'Temperatura (WBGT)', metaPuntosPorDia: '5' },
    { id: '1867ca86-d8f5-4807-930a-148b68305746', nombre: 'Campos Electromagnéticos', metaPuntosPorDia: '4' },
    { id: '44837c30-dee5-4069-8c5b-ca040f56bec4', nombre: 'Agentes Biológicos', metaPuntosPorDia: '3' },
    { id: '4a959c96-3acc-4761-875c-991a5eef88e3', nombre: 'Gases y Vapores', metaPuntosPorDia: '4' },
    { id: '59b1e7fb-f5aa-49f9-8783-2a3c82420d5b', nombre: 'Iluminación', metaPuntosPorDia: '6' },
    { id: '5a247dcc-e588-4736-b608-4586bd6426e8', nombre: 'Radiación Infrarroja', metaPuntosPorDia: '4' },
    { id: '616dc18e-ea55-44a3-b8b1-8b4575c61d5d', nombre: 'Polvo Inhalable Total', metaPuntosPorDia: '5' },
    { id: '6d266f93-0d43-477b-9088-e1dc6f605f97', nombre: 'Sílice', metaPuntosPorDia: '5' },
    { id: '787bd1c5-df42-477a-a7b3-fd62f81db62a', nombre: 'Sonometría', metaPuntosPorDia: '5' },
    { id: '7add373e-5ad1-4567-9f64-5c5ba926c632', nombre: 'Vibración Cuerpo Completo', metaPuntosPorDia: '4' },
    { id: '8ce7f1cd-6cc2-470b-8bf5-b61a36840618', nombre: 'Radiación UV Natural', metaPuntosPorDia: '5' },
    { id: '8d760e39-b2a3-4e6f-866d-6b8ccd4d267c', nombre: 'Radiación UV Artificial', metaPuntosPorDia: '5' },
    { id: '97c0cc0d-51ee-498d-bab4-55dda9bebdeb', nombre: 'Estrés Térmico por Calor', metaPuntosPorDia: '4' },
    { id: '9fd0fc94-4583-477a-b9d9-8f3f3c4158d1', nombre: 'Dosimetría', metaPuntosPorDia: '5' },
    { id: 'eb0fe41a-dc02-4cb4-83ab-1bd3f83daaa2', nombre: 'Humos Metálicos', metaPuntosPorDia: '4' },
    { id: 'f301a001-0001-4a5b-9c01-000000000001', nombre: 'Arsenio', metaPuntosPorDia: '4' },
    { id: 'f301a001-0002-4a5b-9c01-000000000002', nombre: 'Plomo', metaPuntosPorDia: '4' },
    { id: 'f301a001-0003-4a5b-9c01-000000000003', nombre: 'Neblina ácida', metaPuntosPorDia: '4' },
    { id: 'f301a001-0004-4a5b-9c01-000000000004', nombre: 'Gases VOC Blackline', metaPuntosPorDia: '4' },
    { id: 'f301a001-0005-4a5b-9c01-000000000005', nombre: 'Borradores ocupacionales', metaPuntosPorDia: '4' },
    { id: 'f301a001-0006-4a5b-9c01-000000000006', nombre: 'Partículas Respirables', metaPuntosPorDia: '5' },
    { id: 'f301a001-0007-4a5b-9c01-000000000007', nombre: 'Compuestos Mecánicos Volátiles', metaPuntosPorDia: '4' },
    { id: 'f301a001-0008-4a5b-9c01-000000000008', nombre: 'Partículas Inhalables', metaPuntosPorDia: '5' },
  ]);
  console.log('  ✅ 25 agentes de monitoreo creados');

  // ── 5. Tipos de Equipo ───────────────────────────────────────────────────
  const tiposEquipoData = [
    { nombre: 'Sonómetro', descripcion: 'Equipo para medición de sonido ambiental.' },
    { nombre: 'Dosímetro', descripcion: 'Equipo para medición de exposición personal al ruido.' },
    { nombre: 'Luxómetro', descripcion: 'Equipo para medición de iluminación.' },
  ];
  await db.insert(tiposEquipo).values(tiposEquipoData);
  console.log('  ✅ Tipos de equipo creados');

  // ── 6. Usuario administrador inicial ───────────────────────────────────────
  // ⚠️ Cambiar estas credenciales ANTES de producción
  const password = 'Admin.Sigma2026!';
  await db.insert(usuarios).values({
    rolId:        rolAdmin.id,
    nombres:      'Administrador',
    apellidos:    'Sistema',
    email:        'admin@sigma.ceneris.pe',
    passwordHash: hashSync(password, 12),
  });
  console.log('  ✅ Usuario admin creado (admin@sigma.ceneris.pe / Admin.Sigma2026!)');
  console.log('  ⚠️  Cambia la contraseña del admin antes de ir a producción\n');

  console.log('🌱 Seed completado exitosamente');
  process.exit(0);
}

seed().catch((err) => {
  console.error('❌ Error en seed:', err);
  process.exit(1);
});