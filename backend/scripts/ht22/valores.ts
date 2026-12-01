/**
 * HT-22 · SIG-271: qué valor poner en cada parámetro, campo de cuerpo o query.
 *
 * Tres juegos de valores con la misma forma:
 *   - B: apuntan a recursos que existen en el tenant B (el que se ataca).
 *   - control: la misma forma, pero no existen en ningún tenant. Lo que
 *     responde el API al control es lo que debe responder a B.
 *   - A: los del propio atacante, para la variante que mezcla una ruta de A
 *     con referencias a B en el cuerpo o la query.
 *
 * Los ids son fáciles: todo el tenant B comparte un id (ver datos-tenants).
 * Las llaves de texto (`:codigo`, `:dni`, `:numeroSerie`…) se buscan en las
 * columnas del mismo nombre que sembró el generador, prefiriendo la tabla que
 * nombra la ruta.
 */
import type postgres from 'postgres';
import type { Catalogo, Tenant } from './datos-tenants';
import { TENANT_A, TENANT_B } from './datos-tenants';
import { camposDto, type CampoDto } from './inventario-endpoints';

export type Juego = 'B' | 'control' | 'A';

export const ID_CONTROL = 'c22c0000-0000-4000-8000-00000000000c';
export const MARCA_CONTROL = 'HT22X';
const NUMERO_CONTROL = 2299;

const snake = (s: string) =>
  s.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase();

/** Nombre que lleva un id: `id`, `proyectoId`, `proyecto_id`, `personalIds`… */
export const esId = (n: string) => /(^id$|Id$|_id$|Ids$|_ids$|^ids$)/.test(n);
/** Nombre que identifica el programa por su código. */
export const esPrograma = (n: string) =>
  /^(programa|programaCodigo|codigoPrograma|programa_codigo|espacio)$/.test(n);

export class Valores {
  /** columna → [tabla, valor de A, valor de B] */
  private texto = new Map<
    string,
    { tabla: string; a: unknown; b: unknown }[]
  >();
  /** tabla → llave numérica, para `:id` de tablas con id bigint. */
  private numericas = new Set<string>();

  private constructor(private readonly cat: Catalogo) {}

  static async cargar(sql: postgres.Sql, cat: Catalogo): Promise<Valores> {
    const v = new Valores(cat);
    for (const t of cat.tablas) {
      const pk = cat.llaves[t] ?? [];
      const col = cat.columnas[t].find((c) => c.nombre === pk[0]);
      if (pk.length === 1 && col?.categoria === 'N') v.numericas.add(t);
      const textos = cat.columnas[t].filter(
        (c) => c.categoria === 'S' && c.nombre !== 'tenant_id',
      );
      if (!textos.length) continue;
      const filas = await sql.unsafe(
        `SELECT tenant_id::text AS tenant, ${textos.map((c) => `"${c.nombre}"::text AS "${c.nombre}"`).join(', ')}
           FROM "${t}" WHERE tenant_id IN ($1, $2)`,
        [TENANT_A.id, TENANT_B.id],
      );
      const a = filas.find((f) => f.tenant === TENANT_A.id);
      const b = filas.find((f) => f.tenant === TENANT_B.id);
      if (!a || !b) continue;
      for (const c of textos) {
        if (a[c.nombre] == null || b[c.nombre] == null) continue;
        const lista = v.texto.get(c.nombre) ?? [];
        lista.push({ tabla: t, a: a[c.nombre], b: b[c.nombre] });
        v.texto.set(c.nombre, lista);
      }
    }
    return v;
  }

  private tenant(j: Juego): Tenant | null {
    return j === 'A' ? TENANT_A : j === 'B' ? TENANT_B : null;
  }

  /** Tabla que más probablemente consulta la ruta: el segmento antes del parámetro. */
  private tablaDeRuta(ruta: string, param: string): string | null {
    const segs = ruta.split('/').filter(Boolean);
    const i = segs.indexOf(`:${param}`);
    const candidatos = segs
      .slice(0, i < 0 ? segs.length : i)
      .reverse()
      .filter((s) => !s.startsWith(':'))
      .map((s) => s.replace(/-/g, '_'));
    for (const s of candidatos) {
      const t = this.cat.tablas.find(
        (x) => x === s || x === `${s}s` || x === `${s}es` || x.startsWith(s),
      );
      if (t) return t;
    }
    return null;
  }

  /** Valor de un parámetro de ruta. */
  param(nombre: string, ruta: string, j: Juego): string {
    const t = this.tenant(j);
    if (esPrograma(nombre)) return t?.codigo ?? MARCA_CONTROL;
    if (esId(nombre)) {
      const tabla = nombre === 'id' ? this.tablaDeRuta(ruta, nombre) : null;
      if (tabla && this.numericas.has(tabla))
        return String(t?.numero ?? NUMERO_CONTROL);
      if (/lectura/i.test(nombre)) return String(t?.numero ?? NUMERO_CONTROL);
      return t?.id ?? ID_CONTROL;
    }
    return String(this.texto_(nombre, ruta, j));
  }

  private texto_(nombre: string, ruta: string, j: Juego): unknown {
    const t = this.tenant(j);
    // SS-43 (DEF-33): un DNI (dni, dniEvaluado, dniMonitorista…) debe ser
    // numérico; es el mismo valor que se sembró en personal.dni.
    if (/dni/i.test(nombre))
      return j === 'A' ? '72000001' : j === 'B' ? '72000002' : '72999999';
    const lista = this.texto.get(snake(nombre)) ?? this.texto.get(nombre) ?? [];
    if (!lista.length) return t?.marca ?? MARCA_CONTROL;
    const tabla = this.tablaDeRuta(ruta, nombre);
    const elegido = lista.find((x) => x.tabla === tabla) ?? lista[0];
    if (!t) {
      // Control: la misma forma que el valor de B, sin existir en ningún lado.
      return String(elegido.b).replace(TENANT_B.marca, MARCA_CONTROL);
    }
    return j === 'A' ? elegido.a : elegido.b;
  }

  /** ¿Es una llave de texto conocida (columna sembrada con ese nombre)? */
  esLlaveTexto(nombre: string): boolean {
    return (
      /codigo|dni|cod_?sap|numero_?serie|serie|clave|campo/i.test(nombre) &&
      (this.texto.has(snake(nombre)) || this.texto.has(nombre))
    );
  }

  /**
   * Cuerpo o query a partir del DTO. Las referencias (ids, códigos, programa)
   * van con el juego pedido; el resto, con un valor válido del atacante, para
   * que la petición pase la validación y llegue al servicio.
   */
  objeto(
    campos: CampoDto[],
    ruta: string,
    refs: Juego,
    soloReferencias: boolean,
    profundidad = 0,
  ): Record<string, unknown> {
    const salida: Record<string, unknown> = {};
    for (const c of campos) {
      const v = this.campo(c, ruta, refs, soloReferencias, profundidad);
      if (v !== undefined) salida[c.nombre] = v;
    }
    return salida;
  }

  private campo(
    c: CampoDto,
    ruta: string,
    refs: Juego,
    soloReferencias: boolean,
    profundidad: number,
  ): unknown {
    const lista = (x: unknown) => (c.esArreglo && !Array.isArray(x) ? [x] : x);
    const t = this.tenant(refs);
    if (
      c.nombre === 'destinatarios' &&
      ruta.startsWith('/notificaciones-organizacion/')
    )
      return [t?.usuario.id ?? ID_CONTROL];
    if (esId(c.nombre) || c.reglas.includes('isUuid'))
      return lista(this.param(c.nombre.replace(/s$/, ''), ruta, refs));
    if (esPrograma(c.nombre)) return lista(t?.codigo ?? MARCA_CONTROL);
    if (this.esLlaveTexto(c.nombre))
      return lista(this.texto_(c.nombre, ruta, refs));
    // GET: solo se mandan las referencias y lo que el DTO declara obligatorio
    // (SS-43 · DEF-33: sin ello un 400 por «falta el equipo» no prueba nada).
    if (c.opcional) return undefined;
    if (soloReferencias && !c.reglas.length) return undefined;
    if (c.anidado && profundidad < 3) {
      const sub = this.objeto(
        camposDto(c.anidado),
        ruta,
        refs,
        false,
        profundidad + 1,
      );
      return lista(sub);
    }
    return lista(valorValido(c));
  }
}

/** Textos que suelen pasar los @Matches del proyecto (horas, fechas, DNI, color…). */
const MUESTRAS_TEXTO = [
  '08:00',
  '2026-11-12',
  '2026-11',
  '2026-11-12T08:00:00',
  '2026-11-12T08:00',
  '12345678',
  '#112233',
  'ht22a_rol',
  'ht22a-clave',
  'a'.repeat(64),
  'HT22A',
];

function valorValido(c: CampoDto): unknown {
  const v = valorBasico(c);
  const r = c.restricciones;
  if (!r) return v;
  if (typeof v === 'string' && r.patrones?.length) {
    const pasa = (s: string) => r.patrones!.every((p) => p.test(s));
    if (!pasa(v)) {
      const m = MUESTRAS_TEXTO.find(pasa);
      if (m !== undefined) return m;
    }
  }
  if (
    typeof v === 'string' &&
    r.largoMax !== undefined &&
    v.length > r.largoMax
  )
    return v.slice(v.length - r.largoMax);
  if (
    typeof v === 'string' &&
    r.largoMin !== undefined &&
    v.length < r.largoMin
  )
    return v.padEnd(r.largoMin, 'x');
  if (typeof v === 'number') {
    if (r.minimo !== undefined && v < r.minimo) return r.minimo;
    if (r.maximo !== undefined && v > r.maximo) return r.maximo;
  }
  return v;
}

/** Un valor que pase los validadores de class-validator del campo. */
function valorBasico(c: CampoDto): unknown {
  const r = new Set(c.reglas);
  if (c.valores?.length) return c.valores[0];
  if (r.has('isHexColor')) return '#112233';
  if (r.has('isUrl')) return 'https://ht22.test';
  if (r.has('isBoolean')) return false;
  if (
    r.has('isInt') ||
    r.has('isNumber') ||
    r.has('isPositive') ||
    r.has('min') ||
    r.has('max') ||
    r.has('isNumberString')
  )
    return r.has('isNumberString') ? '1' : 1;
  if (r.has('isDateString') || r.has('isISO8601') || r.has('isDate'))
    return '2026-11-12';
  if (r.has('isMilitaryTime')) return '09:00';
  if (r.has('isEmail'))
    return `${TENANT_A.marca.toLowerCase()}-${c.nombre}@ht22.test`;
  if (r.has('isObject')) return {};
  if (r.has('isArray') || r.has('arrayNotEmpty') || r.has('arrayMinSize'))
    return r.has('arrayNotEmpty') || r.has('arrayMinSize')
      ? [`${TENANT_A.marca}-${c.nombre}`]
      : [];
  return `${TENANT_A.marca}-${c.nombre}`;
}
