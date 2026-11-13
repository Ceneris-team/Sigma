import { BadRequestException } from '@nestjs/common';

export const TIPOS_ENTREGABLE = ['informe', 'cadena'] as const;
export type TipoEntregable = (typeof TIPOS_ENTREGABLE)[number];
export const SECCIONES = [
  'proyecto',
  'resumen',
  'resultados',
  'sustento',
  'firmas',
  'legal',
] as const;
export type Seccion = (typeof SECCIONES)[number];
export interface AjusteSeccion {
  titulo?: string;
  visible?: boolean;
}
export interface AjustesPlantilla {
  titulo?: string;
  textoLegal?: string;
  omitirVacios?: boolean;
  orden?: Seccion[];
  secciones?: Partial<Record<Seccion, AjusteSeccion>>;
}
export interface ConfiguracionPlantilla {
  titulo: string;
  textoLegal: string;
  omitirVacios: boolean;
  orden: Seccion[];
  secciones: Record<Seccion, Required<AjusteSeccion>>;
}
export interface PlantillaResuelta {
  motor: 'sigma-entregables-1';
  tipo: TipoEntregable;
  programaId: string;
  agenteId: string | null;
  baseId: string | null;
  agenteVersionId: string | null;
  versionBase: number;
  versionAgente: number;
  revision: string;
  configuracion: ConfiguracionPlantilla;
}
export function basePlantilla(tipo: TipoEntregable): ConfiguracionPlantilla {
  return {
    titulo: tipo === 'informe' ? 'INFORME TÉCNICO' : 'CADENA DE CUSTODIA',
    textoLegal: '',
    omitirVacios: false,
    orden: [...SECCIONES],
    secciones: {
      proyecto: { titulo: 'Datos del proyecto', visible: true },
      resumen: { titulo: 'Resumen', visible: true },
      resultados: {
        titulo: tipo === 'informe' ? 'Resultados' : 'Registro de muestras',
        visible: true,
      },
      sustento: { titulo: 'Sustento técnico', visible: true },
      firmas: { titulo: 'Firmas y responsables', visible: true },
      legal: { titulo: 'Condiciones y textos legales', visible: true },
    },
  };
}
function objeto(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}
/** Esquema cerrado: texto plano, sin HTML evaluado, URLs, consultas ni código. */
export function validarAjustes(
  value: unknown,
): asserts value is AjustesPlantilla {
  const error = () => {
    throw new BadRequestException(
      'Configuración de plantilla inválida. Revise secciones, textos y orden.',
    );
  };
  if (!objeto(value)) return error();
  if (
    Object.keys(value).some(
      (k) =>
        ![
          'titulo',
          'textoLegal',
          'omitirVacios',
          'orden',
          'secciones',
        ].includes(k),
    )
  )
    return error();
  for (const [key, max] of [
    ['titulo', 120],
    ['textoLegal', 8000],
  ] as const) {
    const text = value[key];
    if (
      text !== undefined &&
      (typeof text !== 'string' ||
        text.length > max ||
        [...text].some(
          (c) => c.charCodeAt(0) < 32 && !['\t', '\n', '\r'].includes(c),
        ) ||
        (key === 'titulo' && !text.trim()))
    )
      return error();
  }
  if (
    value.omitirVacios !== undefined &&
    typeof value.omitirVacios !== 'boolean'
  )
    return error();
  if (
    value.orden !== undefined &&
    (!Array.isArray(value.orden) ||
      value.orden.length !== SECCIONES.length ||
      new Set(value.orden).size !== SECCIONES.length ||
      value.orden.some((k) => !SECCIONES.includes(k as Seccion)))
  )
    return error();
  if (value.secciones !== undefined) {
    if (!objeto(value.secciones)) return error();
    for (const [key, section] of Object.entries(value.secciones)) {
      if (
        !SECCIONES.includes(key as Seccion) ||
        !objeto(section) ||
        Object.keys(section).some((k) => !['titulo', 'visible'].includes(k))
      )
        return error();
      if (section.visible !== undefined && typeof section.visible !== 'boolean')
        return error();
      if (
        section.titulo !== undefined &&
        (typeof section.titulo !== 'string' ||
          !section.titulo.trim() ||
          section.titulo.length > 100 ||
          [...section.titulo].some((c) => c.charCodeAt(0) < 32))
      )
        return error();
    }
  }
}
export function aplicarAjustes(
  base: ConfiguracionPlantilla,
  ajustes: AjustesPlantilla,
): ConfiguracionPlantilla {
  validarAjustes(ajustes);
  const result = structuredClone(base);
  for (const key of [
    'titulo',
    'textoLegal',
    'omitirVacios',
    'orden',
  ] as const) {
    if (ajustes[key] !== undefined)
      Object.assign(result, { [key]: ajustes[key] });
  }
  for (const key of SECCIONES)
    Object.assign(result.secciones[key], ajustes.secciones?.[key]);
  return result;
}
export const esVacio = (value: unknown): boolean =>
  value == null ||
  (typeof value === 'string' && !value.trim()) ||
  (Array.isArray(value) && !value.length);
export function etiquetaVersion(p: PlantillaResuelta): string {
  return `SIGMA ${p.motor} | ${p.tipo} | base v${p.versionBase} | agente v${p.versionAgente}`;
}
