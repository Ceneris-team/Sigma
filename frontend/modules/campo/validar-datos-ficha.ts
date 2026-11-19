/**
 * HT-43-T02 (SIG-343): validación de los valores de la ficha contra el esquema
 * del agente, en el CLIENTE.
 *
 * Es la misma función que `backend/src/modules/agentes/datos-ficha-esquema.ts`
 * (el servidor vuelve a validar y es quien decide). Las dos suites corren los
 * casos de `datos-ficha.casos.json`: si una regla o un mensaje se desvía, una
 * de las dos falla. Al cambiar una, cambia la otra y el JSON.
 */
import type { CampoFormulario, FormularioEsquema } from "../espacios/editor-agentes";

export type ModoValidacionDatos = "borrador" | "envio";

export interface ErrorDatoFicha {
  clave: string;
  mensaje: string;
}

export interface ResultadoDatosFicha {
  valido: boolean;
  errores: ErrorDatoFicha[];
  datos: Record<string, unknown>;
}

export const MAX_TEXTO_DATO = 4000;

const FECHA = /^(\d{4})-(\d{2})-(\d{2})$/;
const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;

const esObjeto = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

const vacio = (v: unknown) =>
  v === undefined || v === null || (typeof v === "string" && v.trim() === "");

function fechaValida(s: string): boolean {
  const m = FECHA.exec(s);
  if (!m) return false;
  const [a, me, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const f = new Date(Date.UTC(a, me - 1, d));
  return f.getUTCFullYear() === a && f.getUTCMonth() === me - 1 && f.getUTCDate() === d;
}

function decimalesDe(n: number): number {
  const s = String(n);
  if (s.includes("e-")) return Number(s.split("e-")[1]);
  const i = s.indexOf(".");
  return i < 0 ? 0 : s.length - i - 1;
}

const fmt = (n: number) => String(n);

function validarValor(
  c: CampoFormulario,
  v: unknown,
): { ok: true; valor: unknown } | { ok: false; mensaje: string } {
  switch (c.tipo) {
    case "texto":
    case "texto_largo": {
      if (typeof v !== "string") return { ok: false, mensaje: "Debe ser texto." };
      const t = c.tipo === "texto" ? v.trim() : v.replace(/\s+$/, "");
      const max = c.maxLongitud ?? MAX_TEXTO_DATO;
      if (t.length > max) return { ok: false, mensaje: `Máximo ${max} caracteres.` };
      return { ok: true, valor: t };
    }
    case "numero": {
      if (typeof v !== "number" || !Number.isFinite(v))
        return { ok: false, mensaje: "Debe ser un número." };
      if (c.min !== undefined && v < c.min)
        return { ok: false, mensaje: `Debe ser mayor o igual a ${fmt(c.min)}.` };
      if (c.max !== undefined && v > c.max)
        return { ok: false, mensaje: `Debe ser menor o igual a ${fmt(c.max)}.` };
      if (c.decimales !== undefined && decimalesDe(v) > c.decimales)
        return {
          ok: false,
          mensaje:
            c.decimales === 0
              ? "Debe ser un número entero."
              : c.decimales === 1
                ? "Máximo 1 decimal."
                : `Máximo ${c.decimales} decimales.`,
        };
      return { ok: true, valor: v };
    }
    case "fecha": {
      const t = typeof v === "string" ? v.trim() : "";
      if (!fechaValida(t)) return { ok: false, mensaje: "Fecha inválida (AAAA-MM-DD)." };
      return { ok: true, valor: t };
    }
    case "hora": {
      const t = typeof v === "string" ? v.trim() : "";
      if (!HORA.test(t)) return { ok: false, mensaje: "Hora inválida (HH:MM)." };
      return { ok: true, valor: t };
    }
    case "lista": {
      const t = typeof v === "string" ? v.trim() : "";
      if (!(c.opciones ?? []).includes(t))
        return { ok: false, mensaje: "Elige una de las opciones de la lista." };
      return { ok: true, valor: t };
    }
    case "si_no": {
      if (v === true || v === "si") return { ok: true, valor: "si" };
      if (v === false || v === "no") return { ok: true, valor: "no" };
      return { ok: false, mensaje: "Responde Sí o No." };
    }
    default:
      return { ok: false, mensaje: "Tipo de campo no soportado." };
  }
}

export function validarDatosFicha(
  formulario: FormularioEsquema,
  datos: unknown,
  modo: ModoValidacionDatos,
): ResultadoDatosFicha {
  if (!esObjeto(datos))
    return {
      valido: false,
      errores: [{ clave: "", mensaje: "Los datos de la ficha deben ser un objeto." }],
      datos: {},
    };

  const errores: ErrorDatoFicha[] = [];
  const salida: Record<string, unknown> = {};
  const campos = formulario.secciones.flatMap((s) => s.campos);
  const conocidas = new Set(campos.map((c) => c.clave));

  for (const c of campos) {
    const v = datos[c.clave];
    if (vacio(v)) {
      if (modo === "envio" && c.obligatorio)
        errores.push({ clave: c.clave, mensaje: "Este campo es obligatorio." });
      continue;
    }
    const r = validarValor(c, v);
    if (r.ok) salida[c.clave] = r.valor;
    else errores.push({ clave: c.clave, mensaje: r.mensaje });
  }

  for (const k of Object.keys(datos))
    if (!conocidas.has(k))
      errores.push({ clave: k, mensaje: "Este campo no existe en la ficha del agente." });

  return { valido: errores.length === 0, errores, datos: salida };
}

/**
 * Cabecera que exige pasar a firmas según a quién/qué evalúa el agente.
 * Espejo de `erroresCabecera` en monitoreo-ficha-dinamica.service.ts.
 */
export function erroresCabecera(
  tipo: "puesto" | "area" | "fuente",
  d: { dniEvaluado?: string; nombreEvaluado?: string; areaEvaluado?: string; puntoMonitoreo?: string },
): ErrorDatoFicha[] {
  const falta = (v?: string) => !v?.trim();
  const e: ErrorDatoFicha[] = [];
  const obligatorio = "Este campo es obligatorio.";
  if (tipo === "puesto") {
    if (falta(d.dniEvaluado)) e.push({ clave: "cabecera.dniEvaluado", mensaje: obligatorio });
    if (falta(d.nombreEvaluado)) e.push({ clave: "cabecera.nombreEvaluado", mensaje: obligatorio });
  } else if (tipo === "area") {
    if (falta(d.areaEvaluado)) e.push({ clave: "cabecera.areaEvaluado", mensaje: obligatorio });
  } else if (falta(d.puntoMonitoreo)) {
    e.push({ clave: "cabecera.puntoMonitoreo", mensaje: obligatorio });
  }
  return e;
}

/** Errores (lista) → mensaje por clave, el primero de cada una. */
export function erroresPorClave(errores: ErrorDatoFicha[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const e of errores) if (!(e.clave in out)) out[e.clave] = e.mensaje;
  return out;
}

/** Lee `errores` del cuerpo de un 422 del servidor (si los trae). */
export function erroresDeRespuesta(cuerpo: unknown): ErrorDatoFicha[] {
  const lista = (cuerpo as { errores?: unknown } | null)?.errores;
  if (!Array.isArray(lista)) return [];
  return lista.filter(
    (e): e is ErrorDatoFicha =>
      !!e && typeof e.clave === "string" && typeof e.mensaje === "string",
  );
}
