/**
 * HU-28 (SIG-104): modelo del editor visual de agentes.
 *
 * Funciones puras (sin React ni imports con alias) para que `node --test` las
 * pruebe directamente. La validación de verdad es la del backend
 * (formulario-esquema.ts); aquí solo hay ayudas de edición.
 */

export type TipoCampo =
  | "texto"
  | "texto_largo"
  | "numero"
  | "fecha"
  | "hora"
  | "lista"
  | "si_no";

export interface CampoFormulario {
  id: string;
  clave: string;
  etiqueta: string;
  tipo: TipoCampo;
  obligatorio: boolean;
  ayuda?: string;
  unidad?: string;
  min?: number;
  max?: number;
  decimales?: number;
  opciones?: string[];
  maxLongitud?: number;
}

export interface SeccionFormulario {
  id: string;
  titulo: string;
  campos: CampoFormulario[];
}

export interface FormularioEsquema {
  version: 1;
  secciones: SeccionFormulario[];
}

export interface ErrorEsquema {
  ruta: string;
  mensaje: string;
}

export const TIPOS_CAMPO: {
  tipo: TipoCampo;
  etiqueta: string;
  icono: string;
}[] = [
  { tipo: "texto", etiqueta: "Texto corto", icono: "Aa" },
  { tipo: "texto_largo", etiqueta: "Texto largo", icono: "¶" },
  { tipo: "numero", etiqueta: "Número", icono: "#" },
  { tipo: "fecha", etiqueta: "Fecha", icono: "📅" },
  { tipo: "hora", etiqueta: "Hora", icono: "⏱" },
  { tipo: "lista", etiqueta: "Lista de opciones", icono: "☰" },
  { tipo: "si_no", etiqueta: "Sí / No", icono: "✓" },
];

export const etiquetaTipo = (t: TipoCampo) =>
  TIPOS_CAMPO.find((x) => x.tipo === t)?.etiqueta ?? t;

let contador = 0;
/** Id local estable para un elemento nuevo (no depende de crypto). */
export function nuevoId(prefijo: "s" | "c"): string {
  contador += 1;
  return `${prefijo}_${Date.now().toString(36)}${contador.toString(36)}`;
}

/** Clave de campo (minúsculas, números y guion bajo) a partir de la etiqueta. */
export function claveCampo(etiqueta: string): string {
  const base = etiqueta
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 60);
  return /^[a-z]/.test(base)
    ? base
    : `campo_${base}`.slice(0, 60).replace(/_+$/, "");
}

export function clavesUsadas(f: FormularioEsquema): Set<string> {
  return new Set(f.secciones.flatMap((s) => s.campos.map((c) => c.clave)));
}

/** Clave que no choca con las ya usadas: `nivel`, `nivel_2`, `nivel_3`… */
export function claveLibre(deseada: string, usadas: Set<string>): string {
  if (!usadas.has(deseada)) return deseada;
  for (let i = 2; ; i++) {
    const c = `${deseada.slice(0, 56)}_${i}`;
    if (!usadas.has(c)) return c;
  }
}

export function crearCampo(
  tipo: TipoCampo,
  f: FormularioEsquema,
): CampoFormulario {
  const etiqueta = `Nuevo campo (${etiquetaTipo(tipo).toLowerCase()})`;
  const campo: CampoFormulario = {
    id: nuevoId("c"),
    clave: claveLibre(claveCampo(etiquetaTipo(tipo)), clavesUsadas(f)),
    etiqueta,
    tipo,
    obligatorio: false,
  };
  if (tipo === "lista") campo.opciones = ["Opción 1", "Opción 2"];
  return campo;
}

export function crearSeccion(f: FormularioEsquema): SeccionFormulario {
  return {
    id: nuevoId("s"),
    titulo: `Sección ${f.secciones.length + 1}`,
    campos: [],
  };
}

/** Mueve un elemento de `desde` a `hasta` (índice final). No muta. */
export function mover<T>(lista: T[], desde: number, hasta: number): T[] {
  if (desde === hasta || desde < 0 || desde >= lista.length) return lista;
  const copia = lista.slice();
  const [x] = copia.splice(desde, 1);
  copia.splice(Math.max(0, Math.min(hasta, copia.length)), 0, x);
  return copia;
}

export interface PosCampo {
  seccion: number;
  campo: number;
}

/**
 * Mueve un campo a otra posición, también entre secciones. `destino.campo` es
 * el índice ANTES del que se inserta en la sección destino (= longitud para
 * ponerlo al final).
 */
export function moverCampo(
  f: FormularioEsquema,
  origen: PosCampo,
  destino: PosCampo,
): FormularioEsquema {
  const sOrigen = f.secciones[origen.seccion];
  const sDestino = f.secciones[destino.seccion];
  const campo = sOrigen?.campos[origen.campo];
  if (!campo || !sDestino) return f;
  if (origen.seccion === destino.seccion) {
    const hasta =
      destino.campo > origen.campo ? destino.campo - 1 : destino.campo;
    return reemplazarSeccion(f, origen.seccion, {
      ...sOrigen,
      campos: mover(sOrigen.campos, origen.campo, hasta),
    });
  }
  const secciones = f.secciones.map((s, i) => {
    if (i === origen.seccion)
      return { ...s, campos: s.campos.filter((_, j) => j !== origen.campo) };
    if (i === destino.seccion) {
      const campos = s.campos.slice();
      campos.splice(Math.min(destino.campo, campos.length), 0, campo);
      return { ...s, campos };
    }
    return s;
  });
  return { ...f, secciones };
}

/** Inserta un campo nuevo en la posición indicada. */
export function insertarCampo(
  f: FormularioEsquema,
  campo: CampoFormulario,
  destino: PosCampo,
): FormularioEsquema {
  const s = f.secciones[destino.seccion];
  if (!s) return f;
  const campos = s.campos.slice();
  campos.splice(Math.min(destino.campo, campos.length), 0, campo);
  return reemplazarSeccion(f, destino.seccion, { ...s, campos });
}

export function reemplazarSeccion(
  f: FormularioEsquema,
  i: number,
  s: SeccionFormulario,
): FormularioEsquema {
  return { ...f, secciones: f.secciones.map((x, j) => (j === i ? s : x)) };
}

const OPCIONALES = [
  "ayuda",
  "unidad",
  "min",
  "max",
  "decimales",
  "maxLongitud",
] as const;

export function actualizarCampo(
  f: FormularioEsquema,
  pos: PosCampo,
  cambios: Partial<CampoFormulario>,
): FormularioEsquema {
  const s = f.secciones[pos.seccion];
  if (!s?.campos[pos.campo]) return f;
  const campos = s.campos.map((c, j) => {
    if (j !== pos.campo) return c;
    const nuevo: CampoFormulario = { ...c, ...cambios };
    // Al cambiar de tipo se quitan las propiedades que ya no aplican.
    if (cambios.tipo && cambios.tipo !== c.tipo) {
      delete nuevo.unidad;
      delete nuevo.min;
      delete nuevo.max;
      delete nuevo.decimales;
      delete nuevo.opciones;
      delete nuevo.maxLongitud;
      if (cambios.tipo === "lista") nuevo.opciones = ["Opción 1", "Opción 2"];
    }
    for (const k of OPCIONALES)
      if (nuevo[k] === undefined || (nuevo[k] as unknown) === "")
        delete nuevo[k];
    return nuevo;
  });
  return reemplazarSeccion(f, pos.seccion, { ...s, campos });
}

export function quitarCampo(
  f: FormularioEsquema,
  pos: PosCampo,
): FormularioEsquema {
  const s = f.secciones[pos.seccion];
  if (!s) return f;
  return reemplazarSeccion(f, pos.seccion, {
    ...s,
    campos: s.campos.filter((_, j) => j !== pos.campo),
  });
}

/**
 * Agrupa los errores del backend por elemento del editor:
 * `s0` sección 0, `s0c2` campo 2 de la sección 0 y `form` el formulario.
 */
export function erroresPorElemento(
  errores: ErrorEsquema[],
): Map<string, string[]> {
  const m = new Map<string, string[]>();
  for (const e of errores) {
    const r = /^secciones\[(\d+)\](?:\.campos\[(\d+)\])?/.exec(e.ruta);
    const k = !r
      ? "form"
      : r[2] === undefined
        ? `s${r[1]}`
        : `s${r[1]}c${r[2]}`;
    m.set(k, [...(m.get(k) ?? []), e.mensaje]);
  }
  return m;
}

/** JSON con las claves ordenadas: jsonb las reordena al guardar. */
function canonico(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(canonico);
  if (v && typeof v === "object")
    return Object.fromEntries(
      Object.keys(v)
        .sort()
        .map((k) => [k, canonico((v as Record<string, unknown>)[k])]),
    );
  return v;
}

/** El orden de secciones y campos cuenta; el de las claves de cada objeto no. */
export const mismoFormulario = (a: unknown, b: unknown) =>
  JSON.stringify(canonico(a ?? null)) === JSON.stringify(canonico(b ?? null));

export const totalCampos = (f: FormularioEsquema) =>
  f.secciones.reduce((n, s) => n + s.campos.length, 0);
