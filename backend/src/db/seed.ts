/**
 * seed.ts — Datos iniciales de SIGMA
 * Ejecutar: npx ts-node src/db/seed.ts
 * (solo una vez, después de la primera migración)
 */
import 'dotenv/config';
import { db } from './client';
import { roles, permisos, rolesPermisos, agentesMonitoreo, usuarios, tiposEquipo } from './schema';
import { hashSync } from 'bcrypt';
import { CATALOGO_17_AGENTES } from '../modules/agentes/agentes-catalogo.constants';
import { ROLES_BASE, PERMISOS_BASE, permisosDeRol } from './rbac-catalogo';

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
  const rolesCreados = await db.insert(roles).values(ROLES_BASE).returning();
  const rolAdmin = rolesCreados.find((r) => r.nombre === 'administrador')!;
  console.log(`  ✅ ${rolesCreados.length} roles creados`);

  // ── 2. Permisos ────────────────────────────────────────────────────────────
  const permisosCreados = await db.insert(permisos).values(PERMISOS_BASE).returning();
  console.log(`  ✅ ${permisosCreados.length} permisos creados`);

  // ── 3. Asignación de permisos por rol ─────────────────────────────────────
  const asignaciones = rolesCreados.flatMap((rol) =>
    permisosDeRol(rol.nombre).map((ref) => ({
      rolId: rol.id,
      permisoId: permisosCreados.find((p) => p.modulo === ref.modulo && p.accion === ref.accion)!.id,
    })),
  );

  await db.insert(rolesPermisos).values(asignaciones);
  console.log(`  ✅ ${asignaciones.length} asignaciones rol-permiso`);

  // ── 4. Agentes de monitoreo (17 — Req. #17) ───────────────────────────────
  await db.insert(agentesMonitoreo).values(
    CATALOGO_17_AGENTES.map((a) => ({
      nombre: a.nombre,
      clave: a.clave,
      descripcion: a.descripcion ?? null,
      metaPuntosPorDia: String(a.metaPuntosPorDia),
      tipoReferencia: a.tipoReferencia,
      activo: true,
    })),
  );
  console.log('  ✅ 17 agentes de monitoreo creados');

  // ── 5. Tipos de Equipo ───────────────────────────────────────────────────
  const tiposEquipoData = [
    { nombre: 'Sonómetro', descripcion: 'Equipo para medición de sonido ambiental.' },
    { nombre: 'Dosímetro', descripcion: 'Equipo para medición de exposición personal al ruido.' },
    { nombre: 'Luxómetro', descripcion: 'Equipo para medición de iluminación.' },
    { nombre: 'Radiómetro UV', descripcion: 'Equipo para medición de radiación ultravioleta (UVA/UVB).' },
  ];
  await db.insert(tiposEquipo).values(tiposEquipoData);
  console.log('  ✅ Tipos de equipo creados');

  // ── 6. Usuario administrador inicial ───────────────────────────────────────
  // La contraseña llega por SEED_ADMIN_PASSWORD: no se escriben contraseñas en el repo (HT-16).
  const password = process.env.SEED_ADMIN_PASSWORD?.trim();
  if (!password) throw new Error('Falta SEED_ADMIN_PASSWORD con la contraseña del admin inicial.');
  await db.insert(usuarios).values({
    rolId:        rolAdmin.id,
    nombres:      'Administrador',
    apellidos:    'Sistema',
    email:        'admin@sigma.ceneris.pe',
    passwordHash: hashSync(password, 12),
  });
  console.log('  ✅ Usuario admin creado (admin@sigma.ceneris.pe, contraseña de SEED_ADMIN_PASSWORD)\n');

  console.log('🌱 Seed completado exitosamente');
  process.exit(0);
}

seed().catch((err) => {
  console.error('❌ Error en seed:', err);
  process.exit(1);
});