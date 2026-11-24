import Ajv from 'ajv';
import contrato from './contrato-v1.schema.json';

export interface Condicion {
  campo: string;
  valor: string | number | boolean;
}
export interface Calculo {
  destino: string;
  operacion: 'promedio' | 'suma' | 'producto' | 'division';
  entradas: (string | number)[];
  cuando?: Condicion;
}
export interface EsquemaAgente {
  $schema: string;
  $id: string;
  type: 'object';
  properties: Record<string, Record<string, unknown>>;
  required?: string[];
  additionalProperties: false;
  allOf?: object[];
  'x-sigma': {
    contrato: 1;
    agente: string;
    revision: string;
    secciones: {
      id: string;
      titulo: string;
      campos: string[];
      cuando?: Condicion;
    }[];
    fotos: {
      campo: string;
      mime: string[];
      maxBytes: number;
      maxCantidad: number;
    };
    condicionesAmbientales: string[];
    calculos: Calculo[];
  };
}

const crearAjv = () =>
  new Ajv({
    allErrors: true,
    jsonPointers: true,
    coerceTypes: false,
    strictNumbers: true,
    useDefaults: false,
    removeAdditional: false,
  }).addKeyword('x-sigma', {});

/** Verifica el contrato, JSON Schema Draft-07 y referencias del motor antes de usarlo. */
export function validarEsquema(entrada: unknown): string[] {
  const ajv = crearAjv();
  const validar = ajv.compile(contrato);
  if (!validar(entrada))
    return (validar.errors ?? []).map((e) => `${e.dataPath}: ${e.message}`);
  const e = entrada as EsquemaAgente;
  const errores: string[] = [];
  if (
    e.$id !==
    `urn:sigma:higiene:${e['x-sigma'].agente}:${e['x-sigma'].revision}`
  )
    errores.push('$id no coincide con agente y revisión');
  const campos = new Set(Object.keys(e.properties));
  const usados = new Set<string>();
  const ids = new Set<string>();
  const referencia = (campo: string) => {
    if (!campos.has(campo)) errores.push(`Campo desconocido: ${campo}`);
  };
  for (const s of e['x-sigma'].secciones) {
    if (ids.has(s.id)) errores.push(`Sección repetida: ${s.id}`);
    ids.add(s.id);
    if (s.cuando) referencia(s.cuando.campo);
    for (const campo of s.campos) {
      referencia(campo);
      if (usados.has(campo)) errores.push(`Campo repetido: ${campo}`);
      usados.add(campo);
    }
  }
  for (const campo of campos)
    if (!usados.has(campo)) errores.push(`Campo sin sección: ${campo}`);
  e['x-sigma'].condicionesAmbientales.forEach(referencia);
  referencia(e['x-sigma'].fotos.campo);
  const fotos = e['x-sigma'].fotos;
  const esquemaFotos = e.properties[fotos.campo];
  const itemFoto = esquemaFotos?.items as
    | { properties?: Record<string, { enum?: string[]; maximum?: number }> }
    | undefined;
  if (
    esquemaFotos?.type !== 'array' ||
    esquemaFotos.maxItems !== fotos.maxCantidad ||
    itemFoto?.properties?.bytes?.maximum !== fotos.maxBytes ||
    JSON.stringify(itemFoto?.properties?.mime?.enum) !==
      JSON.stringify(fotos.mime)
  )
    errores.push('Metadatos de fotos no coinciden con su JSON Schema');
  const destinos = new Set<string>();
  for (const c of e['x-sigma'].calculos) {
    referencia(c.destino);
    if (destinos.has(c.destino)) errores.push(`Destino repetido: ${c.destino}`);
    destinos.add(c.destino);
    if (e.properties[c.destino]?.type !== 'number')
      errores.push(`Destino no numérico: ${c.destino}`);
    if (c.cuando) referencia(c.cuando.campo);
    if (c.operacion === 'division' && c.entradas.length !== 2)
      errores.push('División requiere dos entradas');
  }
  const disponibles = new Set([...campos].filter((k) => !destinos.has(k)));
  for (const c of e['x-sigma'].calculos) {
    for (const k of c.entradas) {
      if (typeof k === 'string') {
        referencia(k);
        if (!disponibles.has(k))
          errores.push(`Dependencia circular o fuera de orden: ${k}`);
        if (e.properties[k]?.type !== 'number')
          errores.push(`Entrada no numérica: ${k}`);
      }
    }
    disponibles.add(c.destino);
  }
  // Solo referencias locales: el motor no descarga contratos ni ejecuta funciones del documento.
  const revisar = (v: unknown) => {
    if (!v || typeof v !== 'object') return;
    for (const [k, valor] of Object.entries(v)) {
      if (
        k === '$ref' &&
        (typeof valor !== 'string' || !valor.startsWith('#/'))
      )
        errores.push('Solo se admiten $ref locales');
      if (k === '$async') errores.push('No se admiten esquemas asíncronos');
      if (k === '__proto__' || k === 'constructor' || k === 'prototype')
        errores.push(`Clave reservada: ${k}`);
      revisar(valor);
    }
  };
  revisar(e);
  if (errores.length) return errores;
  try {
    ajv.compile(e);
  } catch (error) {
    errores.push(String(error));
  }
  return errores;
}

export function cumpleCondicion(
  c: Condicion | undefined,
  datos: Record<string, unknown>,
): boolean {
  return !c || (Object.hasOwn(datos, c.campo) && datos[c.campo] === c.valor);
}

/** Instancia aislada por revisión: nunca interpreta una ficha usando la versión más reciente. */
export function compilarAgente(entrada: unknown) {
  const errores = validarEsquema(entrada);
  if (errores.length)
    throw new Error(`Esquema inválido: ${errores.join('; ')}`);
  const esquema = structuredClone(entrada) as EsquemaAgente;
  const validar = crearAjv().compile(esquema);
  const meta = esquema['x-sigma'];
  return {
    identidad: {
      agente: meta.agente,
      revision: meta.revision,
      contrato: meta.contrato,
    },
    seccionesVisibles(datos: Record<string, unknown>) {
      return structuredClone(
        meta.secciones.filter((s) => cumpleCondicion(s.cuando, datos)),
      );
    },
    evaluar(datos: unknown) {
      if (!datos || typeof datos !== 'object' || Array.isArray(datos)) {
        return {
          valido: false,
          datos: {},
          errores: [
            {
              ruta: '',
              regla: 'type',
              mensaje: 'La ficha debe ser un objeto.',
            },
          ],
        };
      }
      const resultado = structuredClone(datos) as Record<string, unknown>;
      const erroresCalculo: string[] = [];
      // No confiar en resultados enviados por cliente, ni conservar derivados antiguos.
      for (const c of meta.calculos) delete resultado[c.destino];
      for (const c of meta.calculos) {
        if (!cumpleCondicion(c.cuando, resultado)) continue;
        const valores = c.entradas.map((k) =>
          typeof k === 'number' ? k : resultado[k],
        );
        if (valores.some((v) => v === undefined)) continue;
        if (
          !valores.every((v) => typeof v === 'number' && Number.isFinite(v))
        ) {
          erroresCalculo.push(`Entradas no numéricas: ${c.destino}`);
          continue;
        }
        const n = valores as number[];
        let valor: number;
        switch (c.operacion) {
          case 'suma':
            valor = n.reduce((a, b) => a + b, 0);
            break;
          case 'promedio':
            valor = n.reduce((a, b) => a + b, 0) / n.length;
            break;
          case 'producto':
            valor = n.reduce((a, b) => a * b, 1);
            break;
          case 'division':
            valor = n[0] / n[1];
            break;
        }
        if (!Number.isFinite(valor))
          erroresCalculo.push(`Resultado no finito: ${c.destino}`);
        else resultado[c.destino] = valor;
      }
      const valido = validar(resultado) as boolean;
      const erroresDatos = (validar.errors ?? []).map((e) => ({
        ruta: e.dataPath,
        regla: e.keyword,
        mensaje: e.message ?? 'Dato inválido',
      }));
      return {
        valido: valido && !erroresCalculo.length,
        datos: resultado,
        errores: [
          ...erroresDatos,
          ...erroresCalculo.map((mensaje) => ({
            ruta: '',
            regla: 'calculo',
            mensaje,
          })),
        ],
      };
    },
  };
}
