/**
 * HT-22 · SIG-271: el oráculo de escritura. Mira la base con el dueño de las
 * tablas (sin RLS), no con la aplicación: lo que se compara es lo que quedó
 * escrito de verdad, no lo que el endpoint dice que hizo.
 *
 *   - huellaB: un md5 por tabla de todas las filas del tenant B, más sus
 *     usuarios. Si cambia después de una petición de A, A escribió en B.
 *   - referenciasCruzadas: filas de A que contienen el id de B o texto de B.
 *     Es la otra forma de cruzar tenants: A no toca las filas de B, pero se
 *     enlaza a ellas (un proyecto de A con el cliente de B) o las copia.
 *   - tablasVaciasDeA: para resembrar si un DELETE legítimo de A borró los
 *     datos que necesitan los siguientes intentos.
 */
import type postgres from 'postgres';
import { TENANT_A, TENANT_B } from './datos-tenants';

export type Huella = Record<string, string>;

function citar(t: string) {
  return `"${t.replace(/"/g, '""')}"`;
}

const lit = (v: string) => `'${v.replace(/'/g, "''")}'`;

/** El prefijo del id de B cubre también a sus usuarios (…-0000000000b1). */
const PREFIJO_B = TENANT_B.id.slice(0, 23);

export class Vigilancia {
  private readonly consultaHuella: string;
  private readonly consultaSemilla: string;

  constructor(
    private readonly sql: postgres.Sql,
    private readonly tablas: string[],
  ) {
    const b = `${lit(TENANT_B.id)}::uuid`;
    const a = `${lit(TENANT_A.id)}::uuid`;
    this.consultaHuella = [
      ...tablas.map(
        (t) =>
          `SELECT ${lit(t)} AS t, md5(coalesce(string_agg(x::text, '|' ORDER BY x::text), '')) AS h FROM ${citar(t)} x WHERE x.tenant_id = ${b}`,
      ),
      `SELECT 'usuarios' AS t, md5(coalesce(string_agg(x::text, '|' ORDER BY x::text), '')) AS h FROM usuarios x WHERE x.programa_id = ${b} OR x.id IN (${lit(TENANT_B.id)}, ${lit(TENANT_B.usuario.id)})`,
      `SELECT 'organizaciones' AS t, md5(coalesce(string_agg(x::text, '|' ORDER BY x::text), '')) AS h FROM organizaciones x WHERE x.id = ${b}`,
    ].join('\nUNION ALL\n');
    this.consultaSemilla = tablas
      .map(
        (t) =>
          `SELECT count(*)::int AS n FROM ${citar(t)} x WHERE x.tenant_id = ${a}`,
      )
      .join('\nUNION ALL\n');
  }

  async huellaB(): Promise<Huella> {
    const filas = await this.sql.unsafe(this.consultaHuella);
    return Object.fromEntries(filas.map((f) => [f.t as string, f.h as string]));
  }

  /** Tablas cuya huella cambió entre dos lecturas. */
  static diferencias(antes: Huella, despues: Huella): string[] {
    return Object.keys({ ...antes, ...despues }).filter(
      (t) => antes[t] !== despues[t],
    );
  }

  /**
   * Tabla → filas de A que contienen el id de B, o texto de B que NO venía en
   * la petición. Guardar en A el texto que A mismo mandó (el nombre de un
   * campo de catálogo, por ejemplo) no es leer B; enlazar su id o copiar sus
   * datos sí.
   */
  async referenciasCruzadas(
    enviados: string[] = [],
  ): Promise<Record<string, number>> {
    let texto = 'x::text';
    for (const v of enviados.filter((e) => e.includes(TENANT_B.marca)))
      texto = `replace(${texto}, ${lit(v)}, '')`;
    const consulta = this.tablas
      .map(
        (t) =>
          `SELECT ${lit(t)} AS t, count(*)::int AS n FROM ${citar(t)} x WHERE x.tenant_id = ${lit(TENANT_A.id)}::uuid AND (${texto} ILIKE '%${TENANT_B.marca}%' OR x::text LIKE '%${PREFIJO_B}%')`,
      )
      .join('\nUNION ALL\n');
    const filas = await this.sql.unsafe(consulta);
    return Object.fromEntries(
      filas.filter((f) => f.n > 0).map((f) => [f.t as string, f.n as number]),
    );
  }

  /**
   * Módulos de A apagados u ocultos. Un intento propio de A (configurar el
   * espacio, por ejemplo) puede apagarlos, y desde ahí todo endpoint de ese
   * módulo daría 403 a A: la suite dejaría de probar sin enterarse.
   */
  async modulosApagadosDeA(): Promise<number> {
    const [f] = await this.sql`
      SELECT (SELECT count(*) FROM programa_modulos WHERE programa_id = ${TENANT_A.id} AND NOT activo)
           + (SELECT count(*) FROM programa_rol_modulos WHERE programa_id = ${TENANT_A.id} AND NOT visible) AS n`;
    return Number(f.n);
  }

  /** Tablas de A que se quedaron sin filas (las vació un DELETE de A). */
  async tablasVaciasDeA(tablas: string[]): Promise<string[]> {
    const filas = await this.sql.unsafe(this.consultaSemilla);
    return tablas.filter((_, i) => (filas[i]?.n ?? 0) === 0);
  }
}
