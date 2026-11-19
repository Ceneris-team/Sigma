/**
 * HT-43 (SIG-342): modelo de la ficha única que se genera desde la definición
 * del agente (formulario del editor de HU-28).
 *
 * Funciones puras, sin React ni imports con alias, para probarlas con
 * `node --test`. El formulario guarda lo que el usuario escribe como texto
 * (`ValoresFicha`) y lo convierte a `datosAgente` tipado al enviar.
 */
import type {
  CampoFormulario,
  FormularioEsquema,
} from "../espacios/editor-agentes";

export type { CampoFormulario, FormularioEsquema };

/** Lo que hay en cada control, siempre como texto ("" = vacío). */
export type ValoresFicha = Record<string, string>;

export type TipoReferencia = "puesto" | "area" | "fuente";

export interface DefinicionFicha {
  agente: {
    id: string;
    nombre: string;
    clave: string;
    tipoReferencia: TipoReferencia;
  };
  version: number;
  versionId: string;
  formulario: FormularioEsquema;
}

/** Valores de `si_no` en `datosAgente`. */
export const SI = "si";
export const NO = "no";

export function camposDe(formulario: FormularioEsquema): CampoFormulario[] {
  return formulario.secciones.flatMap((s) => s.campos);
}

/** Todos los campos vacíos. */
export function valoresIniciales(formulario: FormularioEsquema): ValoresFicha {
  return Object.fromEntries(camposDe(formulario).map((c) => [c.clave, ""]));
}

/** Texto del control → valor de `datosAgente`. `undefined` = no se envía. */
export function aValorDato(campo: CampoFormulario, texto: string): unknown {
  const t = (texto ?? "").trim();
  if (!t) return undefined;
  if (campo.tipo === "numero") {
    // Acepta coma decimal (teclados en español). Lo que no sea número se
    // envía tal cual para que la validación lo marque, no se pierde en silencio.
    const n = Number(t.replace(",", "."));
    return Number.isFinite(n) ? n : t;
  }
  if (campo.tipo === "texto_largo") return texto.replace(/\s+$/, "");
  return t;
}

/** Valores de los controles → `datosAgente` (solo claves del formulario). */
export function aDatosAgente(
  formulario: FormularioEsquema,
  valores: ValoresFicha,
): Record<string, unknown> {
  const datos: Record<string, unknown> = {};
  for (const c of camposDe(formulario)) {
    const v = aValorDato(c, valores[c.clave] ?? "");
    if (v !== undefined) datos[c.clave] = v;
  }
  return datos;
}

/** `datosAgente` guardado → valores de los controles (rehidratar un borrador). */
export function desdeDatosAgente(
  formulario: FormularioEsquema,
  datos: Record<string, unknown> | null | undefined,
): ValoresFicha {
  const valores = valoresIniciales(formulario);
  for (const c of camposDe(formulario)) {
    const v = datos?.[c.clave];
    if (v === null || v === undefined) continue;
    if (c.tipo === "si_no" && typeof v === "boolean") valores[c.clave] = v ? SI : NO;
    else if (typeof v === "string" || typeof v === "number") valores[c.clave] = String(v);
  }
  return valores;
}

/** Formulario congelado en una ficha (HU-26), si la ficha es de este motor. */
export function formularioDeFicha(
  agenteDefinicion: unknown,
): FormularioEsquema | null {
  const f = (agenteDefinicion as { formulario?: unknown } | null)?.formulario;
  if (!f || typeof f !== "object") return null;
  const secciones = (f as { secciones?: unknown }).secciones;
  return Array.isArray(secciones) ? (f as FormularioEsquema) : null;
}

/** Ruta de la ficha única para un agente (y opcionalmente un borrador). */
export function rutaFichaDinamica(p: {
  agenteId: string;
  proyectoId?: string | null;
  fichaId?: string | null;
}): string {
  const qs = new URLSearchParams({ agente_id: p.agenteId });
  if (p.proyectoId) qs.set("proyecto_id", p.proyectoId);
  if (p.fichaId) qs.set("ficha_id", p.fichaId);
  return `/campo/ficha?${qs}`;
}
