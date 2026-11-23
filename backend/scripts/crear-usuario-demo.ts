/**
 * Crea (o repone) una cuenta dentro de un programa demo, para que un invitado
 * entre al dashboard de la plantilla que el demo replica (CV → /inicioCV) y
 * vea los módulos encendidos para ese demo en `programa_modulos`. La marca
 * `soloDemo` del menú de Cerro Verde ya no existe (HU-34): lo que ve cada
 * espacio lo decide su configuración.
 *
 * Uso:
 *   npx ts-node scripts/crear-usuario-demo.ts --programa CVDEMO --email jennie@sigma.pe \
 *     --password "..." --nombres Jennie --apellidos Torres --rol supervisor
 *
 * Sin --programa lista los programas demo disponibles y termina.
 */
import { eq, sql } from 'drizzle-orm';
import { hashSync } from 'bcrypt';
import { db } from '../src/db/client';
import { programas } from '../src/db/schema/proyectos';
import { roles, usuarios } from '../src/db/schema/auth';

function arg(nombre: string): string | undefined {
  const i = process.argv.indexOf(`--${nombre}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function main() {
  const codigoPrograma = arg('programa')?.trim();
  if (!codigoPrograma) {
    const demos = await db
      .select({ codigo: programas.codigo, nombre: programas.nombre, plantilla: programas.plantillaCodigo })
      .from(programas)
      .where(eq(programas.esDemo, true));
    console.log('Programas demo disponibles:');
    for (const d of demos) console.log(`  ${d.codigo}  —  ${d.nombre}  (plantilla: ${d.plantilla ?? '—'})`);
    console.log('\nVuelve a ejecutar con --programa <CODIGO>.');
    process.exit(demos.length ? 0 : 1);
  }

  const email = arg('email')?.trim().toLowerCase();
  const password = arg('password');
  const nombres = arg('nombres')?.trim() ?? 'Invitado';
  const apellidos = arg('apellidos')?.trim() ?? 'Demo';
  const rolNombre = arg('rol')?.trim() ?? 'supervisor';
  if (!email || !password) {
    console.error('Faltan --email y/o --password.');
    process.exit(1);
  }

  const [programa] = await db
    .select()
    .from(programas)
    .where(sql`upper(${programas.codigo}) = upper(${codigoPrograma})`)
    .limit(1);
  if (!programa) {
    console.error(`No existe el programa "${codigoPrograma}".`);
    process.exit(1);
  }
  if (!programa.esDemo) {
    console.error(`"${programa.codigo}" no es un entorno demo: no se crea la cuenta aquí.`);
    process.exit(1);
  }

  const [rol] = await db.select().from(roles).where(eq(roles.nombre, rolNombre)).limit(1);
  if (!rol) {
    console.error(`No existe el rol "${rolNombre}".`);
    process.exit(1);
  }

  const passwordHash = hashSync(password, 12);
  const [existente] = await db.select().from(usuarios).where(eq(usuarios.email, email)).limit(1);

  if (existente) {
    await db
      .update(usuarios)
      .set({ rolId: rol.id, programaId: programa.id, nombres, apellidos, passwordHash, activo: true, intentosFallidos: 0, bloqueadoHasta: null })
      .where(eq(usuarios.id, existente.id));
    console.log(`♻️  Cuenta actualizada: ${email}`);
  } else {
    await db.insert(usuarios).values({ rolId: rol.id, programaId: programa.id, nombres, apellidos, email, passwordHash });
    console.log(`✅ Cuenta creada: ${email}`);
  }

  console.log(`   Programa: ${programa.nombre} (${programa.codigo}) · plantilla ${programa.plantillaCodigo ?? '—'}`);
  console.log(`   Rol:      ${rol.etiqueta} (${rol.nombre})`);
  process.exit(0);
}

void main().catch((e) => {
  console.error(e);
  process.exit(1);
});
