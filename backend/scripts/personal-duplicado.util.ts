/**
 * Piezas comunes del informe y de la unificación de personas repetidas en
 * `personal` (ver `reporte-personal-duplicado.ts` y
 * `unificar-personal-duplicado.ts`).
 */
import type postgres from 'postgres';

/** Sirve tanto para la conexión normal como para la de una transacción: la
 *  primera tiene todo lo de la segunda y algo más. */
type Sql = postgres.TransactionSql<Record<string, never>>;

export interface FilaPersonal {
  id: string;
  nombres: string;
  apellidos: string;
  dni: string | null;
  activo: boolean;
  createdAt: string;
  usuarioId: string | null;
  usuarioEmail: string | null;
  usuarioActivo: boolean | null;
}

/** Columna que apunta a `personal(id)` o a `usuarios(id)`. */
export interface Referencia {
  tabla: string;
  columna: string;
}

/** Mismo criterio que `ReportesCampoService._tokensNombre`: sin tildes, en
 *  minúsculas y descartando partículas de menos de 3 letras. */
export function tokensNombre(texto: string): string[] {
  return texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 3);
}

/** Clave de identidad: el conjunto ORDENADO de palabras del nombre completo,
 *  para que "Curipuri / Israel" e "Israel / Curipuri," caigan en el mismo grupo.
 *  Devuelve null si el nombre no deja ninguna palabra utilizable. */
export function claveDePersona(
  apellidos: string,
  nombres: string,
): string | null {
  const tokens = tokensNombre(`${apellidos} ${nombres}`);
  if (tokens.length === 0) return null;
  return [...new Set(tokens)].sort().join(' ');
}

/** Columnas con FK a la tabla indicada, leídas del catálogo de Postgres: así el
 *  script no se queda corto cuando se agrega una tabla nueva. */
async function descubrirReferencias(
  sql: Sql,
  tablaDestino: string,
): Promise<Referencia[]> {
  const filas = await sql<Referencia[]>`
    SELECT src.relname AS tabla, att.attname AS columna
      FROM pg_constraint con
      JOIN pg_class src ON src.oid = con.conrelid
      JOIN pg_class tgt ON tgt.oid = con.confrelid
      JOIN unnest(con.conkey) WITH ORDINALITY AS k(attnum, ord) ON true
      JOIN pg_attribute att ON att.attrelid = src.oid AND att.attnum = k.attnum
     WHERE con.contype = 'f'
       AND tgt.relname = ${tablaDestino}
     ORDER BY 1, 2
  `;
  return filas.map((f) => ({ tabla: f.tabla, columna: f.columna }));
}

export function descubrirReferenciasAPersonal(sql: Sql): Promise<Referencia[]> {
  return descubrirReferencias(sql, 'personal');
}

export function descubrirReferenciasAUsuarios(sql: Sql): Promise<Referencia[]> {
  return descubrirReferencias(sql, 'usuarios');
}

export interface ConteoReferencias {
  /** Filas que apuntan a esta persona, columna por columna. */
  porColumna: Array<Referencia & { filas: number }>;
  total: number;
  /** Fichas de campo que quedarían huérfanas si la fila desapareciera sin unificar. */
  fichas: number;
  asignacionesActivas: number;
}

/** Cuenta todo lo que cuelga de una fila de `personal`. */
export async function contarReferencias(
  sql: Sql,
  personalId: string,
  referencias: Referencia[],
): Promise<ConteoReferencias> {
  const porColumna: Array<Referencia & { filas: number }> = [];

  for (const ref of referencias) {
    const [{ filas }] = await sql.unsafe<{ filas: string }[]>(
      `SELECT count(*)::text AS filas FROM "${ref.tabla}" WHERE "${ref.columna}" = $1`,
      [personalId],
    );
    const cantidad = Number(filas);
    if (cantidad > 0) porColumna.push({ ...ref, filas: cantidad });
  }

  const [{ fichas }] = await sql<{ fichas: string }[]>`
    SELECT count(*)::text AS fichas
      FROM fichas_monitoreo f
      LEFT JOIN usuarios u ON u.id = f.creado_por
     WHERE f.personal_id = ${personalId}
        OR u.personal_id = ${personalId}
        OR f.datos_agente->>'monitoristaPersonalId' = ${personalId}
        OR f.datos_agente_campo->>'monitoristaPersonalId' = ${personalId}
        OR f.datos_agente_oficina->>'monitoristaPersonalId' = ${personalId}
  `;

  const [{ asignaciones }] = await sql<{ asignaciones: string }[]>`
    SELECT count(*)::text AS asignaciones
      FROM proyecto_personal
     WHERE personal_id = ${personalId}
       AND fecha_desasignacion IS NULL
  `;

  return {
    porColumna,
    total: porColumna.reduce((acc, c) => acc + c.filas, 0),
    fichas: Number(fichas),
    asignacionesActivas: Number(asignaciones),
  };
}

/**
 * Fichas atribuibles a un conjunto de personas/cuentas. Es el número que tiene
 * que quedar igual antes y después de unificar: si baja, se perdió una ficha y
 * la unificación se revierte.
 */
export async function contarFichasDeLaPersona(
  sql: Sql,
  personalIds: string[],
  usuarioIds: string[],
): Promise<number> {
  const [{ total }] = await sql<{ total: string }[]>`
    SELECT count(*)::text AS total
      FROM fichas_monitoreo f
     WHERE f.personal_id::text = ANY(${personalIds})
        OR f.creado_por::text = ANY(${usuarioIds})
        OR f.datos_agente->>'monitoristaPersonalId' = ANY(${personalIds})
        OR f.datos_agente_campo->>'monitoristaPersonalId' = ANY(${personalIds})
        OR f.datos_agente_oficina->>'monitoristaPersonalId' = ANY(${personalIds})
  `;
  return Number(total);
}

/** Lee un argumento `--clave valor` de la línea de comandos. */
export function leerArg(nombre: string): string | undefined {
  const i = process.argv.indexOf(`--${nombre}`);
  if (i === -1) return undefined;
  return process.argv[i + 1];
}
