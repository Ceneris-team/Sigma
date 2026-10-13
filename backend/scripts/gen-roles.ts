/**
 * gen-roles.ts — genera frontend/modules/auth/roles.generated.ts a partir de
 * src/db/rbac-catalogo.ts, que es la única fuente de las listas de roles.
 *
 *   npm run gen:roles            → escribe el archivo
 *   npm run gen:roles -- --check → no escribe; sale con 1 si el archivo no
 *                                  coincide (lo usa scripts/guard-escalabilidad.sh)
 *
 * Se copian SOLO los valores serializables de la sección "Listas de roles":
 * constantes de texto, listas y el mapa de alias. Las funciones (como
 * `rolCanonico`) se reescriben aquí con la misma lógica, sin dependencias.
 */
import { readFileSync, writeFileSync } from 'fs';
import { join } from 'path';
import * as catalogo from '../src/db/rbac-catalogo';

const DESTINO = join(
  __dirname,
  '..',
  '..',
  'frontend',
  'modules',
  'auth',
  'roles.generated.ts',
);

/** Qué se exporta y en qué orden. Añadir una lista al catálogo = añadirla aquí. */
const CONSTANTES = [
  'ROL_OWNER',
  'ROL_ADMINISTRADOR',
  'ROL_MONITORISTA',
  'ROL_GABINETE',
  'ROL_SUPERVISOR',
  'ROL_LIDER_PROYECTO',
  'ROL_APROBADOR_FIRMANTE',
] as const;

const LISTAS = [
  'ROLES_ADMIN_MONITORISTAS',
  'ROLES_EQUIPO_TRABAJO',
  'ROLES_GESTION_CATALOGOS',
  'ROLES_CON_FIRMA_PROPIA',
  'ROLES_BASE_DATOS',
  'ROLES_FIRMA_FINAL',
] as const;

function texto(valor: string): string {
  return `'${valor.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
}

export function generar(): string {
  const lineas: string[] = [
    '// ARCHIVO GENERADO — NO EDITAR A MANO.',
    '// Fuente: backend/src/db/rbac-catalogo.ts. Regenerar con: npm --prefix backend run gen:roles',
    '// scripts/guard-escalabilidad.sh falla si este archivo no coincide con el catálogo.',
    '',
  ];
  for (const nombre of CONSTANTES) {
    lineas.push(`export const ${nombre} = ${texto(catalogo[nombre])};`);
  }
  lineas.push('');
  for (const nombre of LISTAS) {
    const valores = (catalogo[nombre] as readonly string[])
      .map(texto)
      .join(', ');
    lineas.push(`export const ${nombre}: readonly string[] = [${valores}];`);
  }
  lineas.push('');
  lineas.push(
    '/** Nombre anterior de un rol → nombre actual (roles.alias en la BD). */',
  );
  lineas.push('export const ALIAS_ROLES: Readonly<Record<string, string>> = {');
  for (const [viejo, nuevo] of Object.entries(catalogo.ALIAS_ROLES)) {
    lineas.push(`  ${viejo}: ${texto(nuevo)},`);
  }
  lineas.push('};');
  lineas.push('');
  lineas.push(
    '/** Nombre vigente de un rol: traduce un nombre anterior por su alias. */',
  );
  lineas.push(
    'export function rolCanonico(nombre: string | null | undefined): string | null {',
  );
  lineas.push('  if (!nombre) return null;');
  lineas.push('  return ALIAS_ROLES[nombre] ?? nombre;');
  lineas.push('}');
  lineas.push('');
  return lineas.join('\n');
}

function main() {
  const esperado = generar();
  if (process.argv.includes('--check')) {
    let actual = '';
    try {
      actual = readFileSync(DESTINO, 'utf8').replace(/\r\n/g, '\n');
    } catch {
      /* no existe: no coincide */
    }
    if (actual !== esperado) {
      console.error(
        `${DESTINO} no coincide con src/db/rbac-catalogo.ts. Ejecuta: npm --prefix backend run gen:roles`,
      );
      process.exit(1);
    }
    console.log('roles.generated.ts al día.');
    return;
  }
  writeFileSync(DESTINO, esperado);
  console.log(`Escrito ${DESTINO}`);
}

main();
