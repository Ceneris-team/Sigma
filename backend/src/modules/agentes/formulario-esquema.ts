/**
 * HU-28 (SIG-104): esquema de formulario que arma el editor visual de agentes.
 *
 * Es la fuente de verdad de la validación. El frontend la pide por
 * POST /configuracion-espacio/:codigo/editor-agentes/validar antes de publicar
 * y la publicación vuelve a validarla: nunca se guarda un esquema inválido.
 *
 * Sin dependencias (ni ajv ni zod) para no tocar el package-lock.
 */
import {
  CATALOGO_AGENTES_HIGIENE,
  type AgenteCatalogoDef,
  type TipoReferenciaAgente,
} from './agentes-catalogo.constants';

export const TIPOS_CAMPO = [
  'texto',
  'texto_largo',
  'numero',
  'fecha',
  'hora',
  'lista',
  'si_no',
] as const;
export type TipoCampo = (typeof TIPOS_CAMPO)[number];

export interface CampoFormulario {
  id: string;
  clave: string;
  etiqueta: string;
  tipo: TipoCampo;
  obligatorio: boolean;
  ayuda?: string;
  /** Solo `numero`. */
  unidad?: string;
  min?: number;
  max?: number;
  decimales?: number;
  /** Solo `lista`. */
  opciones?: string[];
  /** Solo `texto` y `texto_largo`. */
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

export type ResultadoValidacion =
  | { valido: true; errores: []; esquema: FormularioEsquema }
  | { valido: false; errores: ErrorEsquema[]; esquema?: undefined };

export const LIMITES_FORMULARIO = {
  secciones: 30,
  camposPorSeccion: 60,
  camposTotales: 200,
  titulo: 120,
  etiqueta: 120,
  ayuda: 300,
  unidad: 20,
  opciones: 50,
  opcion: 120,
  maxLongitud: 4000,
  decimales: 4,
  id: 64,
} as const;

const CLAVE_CAMPO = /^[a-z][a-z0-9_]{0,59}$/;
const ID = /^[A-Za-z0-9_-]{1,64}$/;
const PROPS_CAMPO = new Set([
  'id',
  'clave',
  'etiqueta',
  'tipo',
  'obligatorio',
  'ayuda',
  'unidad',
  'min',
  'max',
  'decimales',
  'opciones',
  'maxLongitud',
]);

const esObjeto = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const texto = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
const numeroFinito = (v: unknown): v is number =>
  typeof v === 'number' && Number.isFinite(v);

/**
 * Valida y normaliza. Devuelve TODOS los errores con su ruta (p. ej.
 * `secciones[1].campos[0].clave`) para que el editor marque cada uno.
 * El esquema normalizado solo trae propiedades conocidas y recortadas.
 */
export function validarFormulario(entrada: unknown): ResultadoValidacion {
  const errores: ErrorEsquema[] = [];
  const err = (ruta: string, mensaje: string) =>
    errores.push({ ruta, mensaje });

  if (!esObjeto(entrada)) {
    return {
      valido: false,
      errores: [{ ruta: '', mensaje: 'El formulario debe ser un objeto.' }],
    };
  }
  if (entrada.version !== 1)
    err('version', 'Versión de esquema no soportada (se espera 1).');
  if (!Array.isArray(entrada.secciones)) {
    err('secciones', 'Faltan las secciones.');
    return { valido: false, errores };
  }
  if (entrada.secciones.length === 0)
    err('secciones', 'Agrega al menos una sección.');
  if (entrada.secciones.length > LIMITES_FORMULARIO.secciones)
    err('secciones', `Máximo ${LIMITES_FORMULARIO.secciones} secciones.`);

  const ids = new Set<string>();
  const claves = new Map<string, string>();
  let total = 0;
  const secciones: SeccionFormulario[] = [];

  entrada.secciones.forEach((s, i) => {
    const rs = `secciones[${i}]`;
    if (!esObjeto(s)) {
      err(rs, 'La sección no es válida.');
      return;
    }
    const id = texto(s.id);
    if (!ID.test(id)) err(`${rs}.id`, 'Identificador de sección inválido.');
    else if (ids.has(id)) err(`${rs}.id`, 'Identificador repetido.');
    ids.add(id);
    const titulo = texto(s.titulo);
    if (!titulo) err(`${rs}.titulo`, 'La sección necesita un título.');
    else if (titulo.length > LIMITES_FORMULARIO.titulo)
      err(`${rs}.titulo`, `Máximo ${LIMITES_FORMULARIO.titulo} caracteres.`);
    if (!Array.isArray(s.campos)) {
      err(`${rs}.campos`, 'Faltan los campos de la sección.');
      return;
    }
    if (s.campos.length === 0)
      err(`${rs}.campos`, `«${titulo || 'Sección'}» no tiene campos.`);
    if (s.campos.length > LIMITES_FORMULARIO.camposPorSeccion)
      err(
        `${rs}.campos`,
        `Máximo ${LIMITES_FORMULARIO.camposPorSeccion} campos por sección.`,
      );
    total += s.campos.length;

    const campos: CampoFormulario[] = [];
    s.campos.forEach((c, j) => {
      const rc = `${rs}.campos[${j}]`;
      if (!esObjeto(c)) {
        err(rc, 'El campo no es válido.');
        return;
      }
      const extra = Object.keys(c).filter((k) => !PROPS_CAMPO.has(k));
      if (extra.length)
        err(rc, `Propiedades no permitidas: ${extra.join(', ')}.`);
      const cid = texto(c.id);
      if (!ID.test(cid)) err(`${rc}.id`, 'Identificador de campo inválido.');
      else if (ids.has(cid)) err(`${rc}.id`, 'Identificador repetido.');
      ids.add(cid);

      const etiqueta = texto(c.etiqueta);
      if (!etiqueta) err(`${rc}.etiqueta`, 'El campo necesita una etiqueta.');
      else if (etiqueta.length > LIMITES_FORMULARIO.etiqueta)
        err(
          `${rc}.etiqueta`,
          `Máximo ${LIMITES_FORMULARIO.etiqueta} caracteres.`,
        );

      const clave = texto(c.clave);
      if (!CLAVE_CAMPO.test(clave))
        err(
          `${rc}.clave`,
          'La clave usa minúsculas, números y guion bajo, y empieza con letra.',
        );
      else if (claves.has(clave))
        err(
          `${rc}.clave`,
          `La clave «${clave}» ya la usa «${claves.get(clave)}».`,
        );
      else claves.set(clave, etiqueta || clave);

      const tipo = c.tipo as TipoCampo;
      if (!TIPOS_CAMPO.includes(tipo)) {
        err(`${rc}.tipo`, 'Tipo de campo no soportado.');
        return;
      }
      if (typeof c.obligatorio !== 'boolean')
        err(`${rc}.obligatorio`, 'Indica si el campo es obligatorio.');

      const campo: CampoFormulario = {
        id: cid,
        clave,
        etiqueta,
        tipo,
        obligatorio: c.obligatorio === true,
      };
      const ayuda = texto(c.ayuda);
      if (ayuda) {
        if (ayuda.length > LIMITES_FORMULARIO.ayuda)
          err(`${rc}.ayuda`, `Máximo ${LIMITES_FORMULARIO.ayuda} caracteres.`);
        campo.ayuda = ayuda;
      }

      const soloPara = (prop: string, tipos: TipoCampo[]) => {
        if (c[prop] !== undefined && c[prop] !== null && !tipos.includes(tipo))
          err(
            `${rc}.${prop}`,
            `«${prop}» no aplica a un campo de tipo ${tipo}.`,
          );
      };
      soloPara('unidad', ['numero']);
      soloPara('min', ['numero']);
      soloPara('max', ['numero']);
      soloPara('decimales', ['numero']);
      soloPara('opciones', ['lista']);
      soloPara('maxLongitud', ['texto', 'texto_largo']);

      if (tipo === 'numero') {
        const unidad = texto(c.unidad);
        if (unidad) {
          if (unidad.length > LIMITES_FORMULARIO.unidad)
            err(
              `${rc}.unidad`,
              `Máximo ${LIMITES_FORMULARIO.unidad} caracteres.`,
            );
          campo.unidad = unidad;
        }
        for (const p of ['min', 'max'] as const) {
          if (c[p] === undefined || c[p] === null) continue;
          if (!numeroFinito(c[p])) err(`${rc}.${p}`, 'Debe ser un número.');
          else campo[p] = c[p];
        }
        if (
          campo.min !== undefined &&
          campo.max !== undefined &&
          campo.min > campo.max
        )
          err(`${rc}.min`, 'El mínimo no puede ser mayor que el máximo.');
        if (c.decimales !== undefined && c.decimales !== null) {
          const d = c.decimales;
          if (
            !Number.isInteger(d) ||
            (d as number) < 0 ||
            (d as number) > LIMITES_FORMULARIO.decimales
          )
            err(
              `${rc}.decimales`,
              `Decimales entre 0 y ${LIMITES_FORMULARIO.decimales}.`,
            );
          else campo.decimales = d as number;
        }
      }

      if (tipo === 'lista') {
        if (!Array.isArray(c.opciones)) {
          err(`${rc}.opciones`, 'Una lista necesita opciones.');
        } else {
          const opciones = c.opciones.map(texto);
          if (opciones.length < 2)
            err(`${rc}.opciones`, 'Una lista necesita al menos 2 opciones.');
          if (opciones.length > LIMITES_FORMULARIO.opciones)
            err(
              `${rc}.opciones`,
              `Máximo ${LIMITES_FORMULARIO.opciones} opciones.`,
            );
          if (opciones.some((o) => !o))
            err(`${rc}.opciones`, 'Hay opciones vacías.');
          if (opciones.some((o) => o.length > LIMITES_FORMULARIO.opcion))
            err(
              `${rc}.opciones`,
              `Cada opción admite ${LIMITES_FORMULARIO.opcion} caracteres.`,
            );
          const vistas = new Set<string>();
          for (const o of opciones) {
            const k = o.toLocaleLowerCase('es');
            if (o && vistas.has(k)) {
              err(`${rc}.opciones`, `La opción «${o}» está repetida.`);
              break;
            }
            vistas.add(k);
          }
          campo.opciones = opciones;
        }
      }

      if (
        (tipo === 'texto' || tipo === 'texto_largo') &&
        c.maxLongitud !== undefined &&
        c.maxLongitud !== null
      ) {
        const m = c.maxLongitud;
        if (
          !Number.isInteger(m) ||
          (m as number) < 1 ||
          (m as number) > LIMITES_FORMULARIO.maxLongitud
        )
          err(
            `${rc}.maxLongitud`,
            `Longitud máxima entre 1 y ${LIMITES_FORMULARIO.maxLongitud}.`,
          );
        else campo.maxLongitud = m as number;
      }
      campos.push(campo);
    });
    secciones.push({ id, titulo, campos });
  });

  if (total > LIMITES_FORMULARIO.camposTotales)
    err(
      'secciones',
      `Máximo ${LIMITES_FORMULARIO.camposTotales} campos en el formulario.`,
    );
  if (errores.length) return { valido: false, errores };
  return { valido: true, errores: [], esquema: { version: 1, secciones } };
}

/** JSON con las claves de cada objeto ordenadas; los arreglos conservan su orden. */
function canonico(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(canonico);
  if (esObjeto(v))
    return Object.fromEntries(
      Object.keys(v)
        .sort()
        .map((k) => [k, canonico(v[k])]),
    );
  return v;
}

/**
 * El orden de secciones y campos SÍ cuenta; el de las claves de cada objeto
 * no, porque jsonb las reordena al guardar.
 */
export function mismoFormulario(a: unknown, b: unknown): boolean {
  return (
    JSON.stringify(canonico(a ?? null)) === JSON.stringify(canonico(b ?? null))
  );
}

// ── Biblioteca global ──────────────────────────────────────────────────────

/** Unidad del resultado principal según el agente del catálogo. */
const UNIDADES: Record<string, string> = {
  dosimetria: 'dB(A)',
  sonometria: 'dB(A)',
  'vibracion-mano-brazo': 'm/s²',
  'vibracion-cuerpo-completo': 'm/s²',
  'estres-termico-frio': '°C',
  'estres-termico-calor': '°C',
  'radiacion-uv': 'mW/cm²',
  iluminacion: 'lux',
  'particulas-inhalables': 'mg/m³',
  'particulas-respirables': 'mg/m³',
  silice: 'mg/m³',
  gases: 'ppm',
  cov: 'ppm',
  'humos-metalicos': 'mg/m³',
  biologicos: 'UFC/m³',
};

const REFERENCIA: Record<TipoReferenciaAgente, CampoFormulario> = {
  puesto: {
    id: 'c_puesto',
    clave: 'puesto',
    etiqueta: 'Puesto de trabajo',
    tipo: 'texto',
    obligatorio: true,
  },
  area: {
    id: 'c_area',
    clave: 'area',
    etiqueta: 'Área evaluada',
    tipo: 'texto',
    obligatorio: true,
  },
  fuente: {
    id: 'c_fuente',
    clave: 'fuente',
    etiqueta: 'Fuente o equipo evaluado',
    tipo: 'texto',
    obligatorio: true,
  },
};

/**
 * Formulario de partida de un agente de la biblioteca global. Es un punto de
 * partida editable, no una copia de los formularios de código de cada minera.
 */
export function plantillaFormulario(
  agente: Pick<AgenteCatalogoDef, 'clave' | 'tipoReferencia'>,
): FormularioEsquema {
  const unidad = UNIDADES[agente.clave];
  const resultado: CampoFormulario = {
    id: 'c_resultado',
    clave: 'resultado',
    etiqueta: 'Resultado de la medición',
    tipo: 'numero',
    obligatorio: true,
    min: 0,
    decimales: 2,
    ...(unidad ? { unidad } : {}),
  };
  const identificacion: CampoFormulario[] = [
    {
      id: 'c_fecha',
      clave: 'fecha',
      etiqueta: 'Fecha de monitoreo',
      tipo: 'fecha',
      obligatorio: true,
    },
    {
      id: 'c_hora_inicio',
      clave: 'hora_inicio',
      etiqueta: 'Hora de inicio',
      tipo: 'hora',
      obligatorio: true,
    },
    {
      id: 'c_hora_fin',
      clave: 'hora_fin',
      etiqueta: 'Hora de fin',
      tipo: 'hora',
      obligatorio: true,
    },
    { ...REFERENCIA[agente.tipoReferencia] },
  ];
  if (agente.tipoReferencia === 'puesto')
    identificacion.push({
      id: 'c_trabajador',
      clave: 'trabajador',
      etiqueta: 'Trabajador evaluado',
      tipo: 'texto',
      obligatorio: false,
    });
  return {
    version: 1,
    secciones: [
      {
        id: 's_identificacion',
        titulo: 'Identificación',
        campos: identificacion,
      },
      {
        id: 's_equipo',
        titulo: 'Equipo de medición',
        campos: [
          {
            id: 'c_equipo',
            clave: 'equipo',
            etiqueta: 'Equipo',
            tipo: 'texto',
            obligatorio: true,
          },
          {
            id: 'c_serie',
            clave: 'serie',
            etiqueta: 'N.° de serie',
            tipo: 'texto',
            obligatorio: true,
          },
          {
            id: 'c_calibracion',
            clave: 'calibracion',
            etiqueta: 'Fecha de calibración',
            tipo: 'fecha',
            obligatorio: false,
          },
        ],
      },
      {
        id: 's_resultados',
        titulo: 'Resultados',
        campos: [
          resultado,
          {
            id: 'c_condicion',
            clave: 'condicion',
            etiqueta: 'Condición del ambiente',
            tipo: 'lista',
            obligatorio: false,
            opciones: ['Normal', 'Atípica'],
          },
          {
            id: 'c_epp',
            clave: 'usa_epp',
            etiqueta: '¿Usa EPP?',
            tipo: 'si_no',
            obligatorio: false,
          },
          {
            id: 'c_observaciones',
            clave: 'observaciones',
            etiqueta: 'Observaciones',
            tipo: 'texto_largo',
            obligatorio: false,
            maxLongitud: 2000,
          },
        ],
      },
    ],
  };
}

export function agenteDeBiblioteca(clave: string) {
  return CATALOGO_AGENTES_HIGIENE.find((a) => a.clave === clave);
}

/** Clave de agente (`agentes_monitoreo.clave`) a partir de un nombre. */
export function claveDesdeNombre(nombre: string): string {
  return nombre
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/g, '');
}
