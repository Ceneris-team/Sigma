/**
 * HT-43-T02 (SIG-343): validación de los VALORES de una ficha contra el
 * esquema de su agente (`FormularioEsquema`, HU-28).
 *
 * `formulario-esquema.ts` valida la definición que arma el editor; este
 * módulo valida lo que el monitorista llena en campo con esa definición.
 *
 * El frontend tiene la MISMA función en `frontend/modules/campo/
 * validar-datos-ficha.ts`. Las dos suites de pruebas ejecutan los casos de
 * `datos-ficha.casos.json`, así que cualquier diferencia de reglas o de
 * mensajes entre cliente y servidor rompe una de las dos.
 *
 * Sin dependencias, como `formulario-esquema.ts`.
 */
import type { CampoFormulario, FormularioEsquema } from './formulario-esquema';

/**
 * - `borrador`: se guarda lo que haya; solo se rechazan valores mal formados.
 * - `envio`: además exige los campos obligatorios (pasar a firmas).
 */
export type ModoValidacionDatos = 'borrador' | 'envio';

export interface ErrorDatoFicha {
  /** `clave` del campo, o '' si el error es del objeto completo. */
  clave: string;
  mensaje: string;
}

export interface ResultadoDatosFicha {
  valido: boolean;
  errores: ErrorDatoFicha[];
  /** Solo claves del formulario, con valores normalizados; sin vacíos. */
  datos: Record<string, unknown>;
}

/** Tope de texto cuando el campo no fija `maxLongitud` (= LIMITES_FORMULARIO.maxLongitud). */
export const MAX_TEXTO_DATO = 4000;

const FECHA = /^(\d{4})-(\d{2})-(\d{2})$/;
const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;

const esObjeto = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const vacio = (v: unknown) =>
  v === undefined || v === null || (typeof v === 'string' && v.trim() === '');

function fechaValida(s: string): boolean {
  const m = FECHA.exec(s);
  if (!m) return false;
  const [a, me, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const f = new Date(Date.UTC(a, me - 1, d));
  return (
    f.getUTCFullYear() === a &&
    f.getUTCMonth() === me - 1 &&
    f.getUTCDate() === d
  );
}

function decimalesDe(n: number): number {
  const s = String(n);
  if (s.includes('e-')) return Number(s.split('e-')[1]);
  const i = s.indexOf('.');
  return i < 0 ? 0 : s.length - i - 1;
}

const fmt = (n: number) => String(n);

/** Valor válido y normalizado, o el mensaje de error. */
function validarValor(
  c: CampoFormulario,
  v: unknown,
): { ok: true; valor: unknown } | { ok: false; mensaje: string } {
  switch (c.tipo) {
    case 'texto':
    case 'texto_largo': {
      if (typeof v !== 'string')
        return { ok: false, mensaje: 'Debe ser texto.' };
      const t = c.tipo === 'texto' ? v.trim() : v.replace(/\s+$/, '');
      const max = c.maxLongitud ?? MAX_TEXTO_DATO;
      if (t.length > max)
        return { ok: false, mensaje: `Máximo ${max} caracteres.` };
      return { ok: true, valor: t };
    }
    case 'numero': {
      if (typeof v !== 'number' || !Number.isFinite(v))
        return { ok: false, mensaje: 'Debe ser un número.' };
      if (c.min !== undefined && v < c.min)
        return {
          ok: false,
          mensaje: `Debe ser mayor o igual a ${fmt(c.min)}.`,
        };
      if (c.max !== undefined && v > c.max)
        return {
          ok: false,
          mensaje: `Debe ser menor o igual a ${fmt(c.max)}.`,
        };
      if (c.decimales !== undefined && decimalesDe(v) > c.decimales)
        return {
          ok: false,
          mensaje:
            c.decimales === 0
              ? 'Debe ser un número entero.'
              : c.decimales === 1
                ? 'Máximo 1 decimal.'
                : `Máximo ${c.decimales} decimales.`,
        };
      return { ok: true, valor: v };
    }
    case 'fecha': {
      const t = typeof v === 'string' ? v.trim() : '';
      if (!fechaValida(t))
        return { ok: false, mensaje: 'Fecha inválida (AAAA-MM-DD).' };
      return { ok: true, valor: t };
    }
    case 'hora': {
      const t = typeof v === 'string' ? v.trim() : '';
      if (!HORA.test(t))
        return { ok: false, mensaje: 'Hora inválida (HH:MM).' };
      return { ok: true, valor: t };
    }
    case 'lista': {
      const t = typeof v === 'string' ? v.trim() : '';
      if (!(c.opciones ?? []).includes(t))
        return { ok: false, mensaje: 'Elige una de las opciones de la lista.' };
      return { ok: true, valor: t };
    }
    case 'si_no': {
      if (v === true || v === 'si') return { ok: true, valor: 'si' };
      if (v === false || v === 'no') return { ok: true, valor: 'no' };
      return { ok: false, mensaje: 'Responde Sí o No.' };
    }
    default:
      return { ok: false, mensaje: 'Tipo de campo no soportado.' };
  }
}

/**
 * Valida `datos` contra `formulario`. Devuelve TODOS los errores (uno por
 * campo como máximo) en el orden del formulario, más los de claves ajenas.
 */
export function validarDatosFicha(
  formulario: FormularioEsquema,
  datos: unknown,
  modo: ModoValidacionDatos,
): ResultadoDatosFicha {
  if (!esObjeto(datos))
    return {
      valido: false,
      errores: [
        { clave: '', mensaje: 'Los datos de la ficha deben ser un objeto.' },
      ],
      datos: {},
    };

  const errores: ErrorDatoFicha[] = [];
  const salida: Record<string, unknown> = {};
  const campos = formulario.secciones.flatMap((s) => s.campos);
  const conocidas = new Set(campos.map((c) => c.clave));

  for (const c of campos) {
    const v = datos[c.clave];
    if (vacio(v)) {
      if (modo === 'envio' && c.obligatorio)
        errores.push({ clave: c.clave, mensaje: 'Este campo es obligatorio.' });
      continue;
    }
    const r = validarValor(c, v);
    if (r.ok) salida[c.clave] = r.valor;
    else errores.push({ clave: c.clave, mensaje: r.mensaje });
  }

  for (const k of Object.keys(datos))
    if (!conocidas.has(k))
      errores.push({
        clave: k,
        mensaje: 'Este campo no existe en la ficha del agente.',
      });

  return { valido: errores.length === 0, errores, datos: salida };
}

/** Campos obligatorios del formulario que siguen vacíos en `datos`. */
export function obligatoriosVacios(
  formulario: FormularioEsquema,
  datos: Record<string, unknown> | null | undefined,
): CampoFormulario[] {
  return formulario.secciones
    .flatMap((s) => s.campos)
    .filter((c) => c.obligatorio && vacio(datos?.[c.clave]));
}
