/**
 * Reglas puras de la configuración de espacios (Fase 2). Sin BD, para poder
 * probarlas con objetos literales: el servicio carga el catálogo y delega aquí.
 */

import type { MotorExport } from '../../common/preset-programa';

export type FormatoExport = 'pdf' | 'excel';

export interface ModuloCatalogo {
  clave: string;
  etiqueta: string;
  esCore: boolean;
}

export interface Dependencia {
  moduloClave: string;
  requiereClave: string;
}

export interface ResultadoValidacionModulos {
  ok: boolean;
  /** Mensajes legibles, uno por problema. */
  errores: string[];
  /** Módulo que se quiso apagar → módulos encendidos que lo necesitan. */
  bloqueos: Record<string, string[]>;
  /** Módulo que se quiso encender → módulos apagados que necesita. */
  faltantes: Record<string, string[]>;
  /** Claves que no existen en el catálogo. */
  desconocidos: string[];
}

/**
 * Valida un conjunto de módulos encendidos contra el catálogo y sus
 * dependencias.
 *
 * `anteriores` (lo encendido antes del cambio) solo sirve para redactar el
 * mensaje: si `campo` estaba encendido y ahora no, el problema es que se quiso
 * APAGAR `campo` y hay que nombrar quién lo necesita; si `cronograma` es nuevo y
 * `personal` está apagado, el problema es que se quiso ENCENDER `cronograma`.
 */
export function validarModulosActivos(
  activos: Iterable<string>,
  catalogo: ModuloCatalogo[],
  dependencias: Dependencia[],
  anteriores: Iterable<string> = [],
): ResultadoValidacionModulos {
  const encendidos = new Set(activos);
  const antes = new Set(anteriores);
  const porClave = new Map(catalogo.map((m) => [m.clave, m]));
  const etiqueta = (clave: string) => porClave.get(clave)?.etiqueta ?? clave;

  const desconocidos = [...encendidos].filter((c) => !porClave.has(c)).sort();
  const errores: string[] = [];
  if (desconocidos.length) {
    errores.push(`Módulos que no existen en el catálogo: ${desconocidos.join(', ')}.`);
  }

  for (const m of catalogo) {
    if (m.esCore && !encendidos.has(m.clave)) {
      errores.push(`«${m.etiqueta}» es un módulo base y no se puede apagar.`);
    }
  }

  const bloqueos: Record<string, string[]> = {};
  const faltantes: Record<string, string[]> = {};
  for (const dep of dependencias) {
    if (!encendidos.has(dep.moduloClave) || encendidos.has(dep.requiereClave)) continue;
    if (antes.has(dep.requiereClave)) {
      // Lo requerido estaba encendido y se quiso apagar.
      (bloqueos[dep.requiereClave] ??= []).push(dep.moduloClave);
    } else {
      // Se quiso encender un módulo sin lo que necesita.
      (faltantes[dep.moduloClave] ??= []).push(dep.requiereClave);
    }
  }

  for (const [requerido, dependientes] of Object.entries(bloqueos)) {
    dependientes.sort();
    errores.push(
      `No se puede apagar «${etiqueta(requerido)}»: lo necesitan ${dependientes.map(etiqueta).join(', ')}. Apágalos antes.`,
    );
  }
  for (const [modulo, requeridos] of Object.entries(faltantes)) {
    requeridos.sort();
    errores.push(
      `«${etiqueta(modulo)}» necesita ${requeridos.map(etiqueta).join(', ')} encendido.`,
    );
  }

  return { ok: errores.length === 0, errores, bloqueos, faltantes, desconocidos };
}

/** Formato primario de cada motor de exportación (presets_ficha.motor_export, 0098). */
const FORMATO_DE_MOTOR: Record<MotorExport, FormatoExport> = {
  pdf_descriptor: 'pdf',
  excel_plantilla: 'excel',
};

/**
 * Regla dura del preset: el motor pdf_descriptor exporta PDF dibujado por
 * código; excel_plantilla exporta Excel (y el PDF que se deriva de ese Excel).
 * Pedir el formato ajeno es un error, no una opción oculta. Un programa sin
 * preset no exporta nada.
 *
 * Nota: el PDF derivado del Excel existe, pero aquí se valida el formato
 * PRIMARIO; sus endpoints se marcan 'excel'.
 */
export function formatoExportPermitido(
  motor: MotorExport | null | undefined,
  formato: FormatoExport,
): boolean {
  return !!motor && FORMATO_DE_MOTOR[motor] === formato;
}

export function formatoPrimarioDeMotor(motor: MotorExport): FormatoExport {
  return FORMATO_DE_MOTOR[motor];
}

/**
 * Módulo que exige preset de ficha: el preset decide en qué formato se
 * exportan las fichas. Todo lo demás de fichas (cadenas, informes, base de
 * datos, mi firma) depende de él en `modulo_dependencias`, así que basta con
 * mirar este. Un programa sin fichas (p. ej. solo Análisis de datos) no
 * necesita preset.
 */
export const MODULO_FICHAS = 'campo';

/** ¿Este conjunto de módulos se puede encender en un programa con o sin preset? */
export function modulosCompatiblesConPreset(activos: readonly string[], conPreset: boolean): boolean {
  return conPreset || !activos.includes(MODULO_FICHAS);
}

/** Mismo formato que guarda la BD: "r, g, b" con cada canal entre 0 y 255. */
export function esColorRgbValido(valor: string): boolean {
  const m = /^\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*$/.exec(valor);
  return !!m && m.slice(1).every((c) => Number(c) <= 255);
}
