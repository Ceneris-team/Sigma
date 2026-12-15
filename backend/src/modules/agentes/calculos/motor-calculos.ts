import { createHash } from 'node:crypto';

export type Operacion =
  | 'suma'
  | 'resta'
  | 'producto'
  | 'division'
  | 'promedio'
  | 'potencia'
  | 'raiz'
  | 'log10'
  | 'minimo'
  | 'maximo'
  | 'redondear';
export type Expresion =
  | number
  | { campo: string }
  | {
      operacion: Operacion;
      entradas: Expresion[];
    };
export interface VariableFormula {
  unidad: string;
  minimo?: number;
  maximo?: number;
  positivo?: boolean;
}
export interface FormulaDeclarativa {
  id: string;
  version: string;
  destino: string;
  unidad: string;
  fuente: string;
  variables: Record<string, VariableFormula>;
  expresion: Expresion;
  cuando?: { campo: string; valor: string | number | boolean };
}
export interface ResultadoFormula {
  formulaId: string;
  formulaVersion: string;
  formulaHash: string;
  valor: number;
  unidad: string;
  entradas: Record<string, number>;
  dependencias: Record<string, string>;
}
export interface EvaluacionCalculos {
  datos: Record<string, unknown>;
  resultados: Record<string, ResultadoFormula>;
  pendientes: { destino: string; faltantes: string[] }[];
}

const CLAVE = /^[a-zA-Z][a-zA-Z0-9_]{0,79}$/;
const RESERVADAS = new Set(['constructor', 'prototype', '__proto__']);
const ARIDAD: Record<Operacion, [number, number]> = {
  suma: [1, 100],
  resta: [2, 2],
  producto: [1, 100],
  division: [2, 2],
  promedio: [1, 100],
  potencia: [2, 2],
  raiz: [1, 1],
  log10: [1, 1],
  minimo: [1, 100],
  maximo: [1, 100],
  redondear: [2, 2],
};
function objeto(v: unknown): v is Record<string, unknown> {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  const proto: unknown = Object.getPrototypeOf(v);
  if (proto === null) return true;
  // structuredClone/Jest pueden devolver objetos de otro realm.
  const constructor: unknown = Object.getOwnPropertyDescriptor(
    proto,
    'constructor',
  )?.value;
  return (
    Object.getPrototypeOf(proto) === null &&
    typeof constructor === 'function' &&
    constructor.name === 'Object'
  );
}
function exigir(condicion: unknown, mensaje: string): asserts condicion {
  if (!condicion) throw new Error(`Fórmula inválida: ${mensaje}`);
}
function clave(v: unknown): v is string {
  return typeof v === 'string' && CLAVE.test(v) && !RESERVADAS.has(v);
}
function soloClaves(v: Record<string, unknown>, permitidas: string[]) {
  exigir(
    Object.keys(v).every((k) => permitidas.includes(k)),
    'propiedad no admitida',
  );
  exigir(
    Object.values(Object.getOwnPropertyDescriptors(v)).every(
      (d) => 'value' in d,
    ),
    'no se admiten accesores',
  );
}
function numero(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}
/** Serialización estable: el orden de las claves del JSON no cambia la huella. */
function canonico(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonico).join(',')}]`;
  if (objeto(v))
    return `{${Object.keys(v)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonico(v[k])}`)
      .join(',')}}`;
  return JSON.stringify(v);
}
export function huellaFormula(formula: FormulaDeclarativa): string {
  return createHash('sha256').update(canonico(formula)).digest('hex');
}

/** Gramática de datos cerrada; no acepta texto ejecutable, funciones ni rutas de propiedades. */
export function validarFormulas(entrada: unknown): FormulaDeclarativa[] {
  exigir(
    Array.isArray(entrada) && entrada.length <= 100,
    'se requieren como máximo 100 fórmulas',
  );
  const ids = new Set<string>(),
    destinos = new Set<string>();
  for (const f of entrada as unknown[]) {
    exigir(objeto(f), 'cada fórmula debe ser un objeto');
    soloClaves(f, [
      'id',
      'version',
      'destino',
      'unidad',
      'fuente',
      'variables',
      'expresion',
      'cuando',
    ]);
    exigir(
      clave(f.id) && clave(f.destino),
      'identificador o destino no válido',
    );
    exigir(
      !ids.has(f.id) && !destinos.has(f.destino),
      'identificador o destino repetido',
    );
    ids.add(f.id);
    destinos.add(f.destino);
    exigir(
      typeof f.version === 'string' && /^\d+\.\d+\.\d+$/.test(f.version),
      'falta versión semántica',
    );
    exigir(
      typeof f.unidad === 'string' && f.unidad.length <= 60,
      'unidad no válida',
    );
    exigir(
      typeof f.fuente === 'string' &&
        f.fuente.length > 0 &&
        f.fuente.length <= 1000,
      'falta la fuente',
    );
    exigir(
      objeto(f.variables) && Object.keys(f.variables).length <= 100,
      'variables no válidas',
    );
    for (const [k, variable] of Object.entries(f.variables)) {
      exigir(clave(k) && objeto(variable), 'variable no válida');
      soloClaves(variable, ['unidad', 'minimo', 'maximo', 'positivo']);
      exigir(
        typeof variable.unidad === 'string' && variable.unidad.length <= 60,
        'unidad de variable no válida',
      );
      for (const limite of ['minimo', 'maximo']) {
        exigir(
          variable[limite] === undefined || numero(variable[limite]),
          'límite no finito',
        );
      }
      exigir(
        variable.positivo === undefined ||
          typeof variable.positivo === 'boolean',
        'restricción positiva inválida',
      );
      exigir(
        variable.minimo === undefined ||
          variable.maximo === undefined ||
          Number(variable.minimo) <= Number(variable.maximo),
        'rango invertido',
      );
    }
    if (f.cuando !== undefined) {
      exigir(objeto(f.cuando), 'condición no válida');
      soloClaves(f.cuando, ['campo', 'valor']);
      exigir(
        clave(f.cuando.campo) &&
          (typeof f.cuando.valor === 'string' ||
            typeof f.cuando.valor === 'boolean' ||
            numero(f.cuando.valor)),
        'condición no válida',
      );
    }
    let nodos = 0;
    const referencias = new Set<string>();
    const visitar = (v: unknown, nivel: number) => {
      exigir(++nodos <= 500 && nivel <= 24, 'expresión demasiado compleja');
      if (numero(v)) return;
      exigir(objeto(v), 'solo se admiten números, campos y operaciones');
      if (Object.hasOwn(v, 'campo')) {
        soloClaves(v, ['campo']);
        exigir(
          clave(v.campo) && Object.hasOwn(f.variables as object, v.campo),
          'campo no declarado',
        );
        referencias.add(v.campo);
        return;
      }
      soloClaves(v, ['operacion', 'entradas']);
      exigir(
        typeof v.operacion === 'string' && Object.hasOwn(ARIDAD, v.operacion),
        'operación no admitida',
      );
      const [min, max] = ARIDAD[v.operacion as Operacion];
      exigir(
        Array.isArray(v.entradas) &&
          v.entradas.length >= min &&
          v.entradas.length <= max,
        'cantidad de operandos no válida',
      );
      v.entradas.forEach((e) => visitar(e, nivel + 1));
    };
    visitar(f.expresion, 0);
    exigir(
      Object.keys(f.variables).every((k) => referencias.has(k)),
      'variable declarada sin uso',
    );
  }
  const disponibles = new Set<string>();
  for (const f of entrada as FormulaDeclarativa[]) {
    for (const k of Object.keys(f.variables)) {
      exigir(
        !destinos.has(k) || disponibles.has(k),
        'dependencia circular o fuera de orden',
      );
    }
    disponibles.add(f.destino);
  }
  return structuredClone(entrada) as FormulaDeclarativa[];
}

function operar(e: Expresion, datos: Record<string, number>): number {
  if (typeof e === 'number') return e;
  if ('campo' in e) return datos[e.campo];
  const n = e.entradas.map((v) => operar(v, datos));
  let r: number;
  switch (e.operacion) {
    case 'suma':
      r = n.reduce((a, b) => a + b, 0);
      break;
    case 'resta':
      r = n[0] - n[1];
      break;
    case 'producto':
      r = n.reduce((a, b) => a * b, 1);
      break;
    case 'division':
      if (n[1] === 0) throw new Error('División por cero');
      r = n[0] / n[1];
      break;
    case 'promedio':
      r = n.reduce((a, b) => a + b, 0) / n.length;
      break;
    case 'potencia':
      r = n[0] ** n[1];
      break;
    case 'raiz':
      r = Math.sqrt(n[0]);
      break;
    case 'log10':
      r = Math.log10(n[0]);
      break;
    case 'minimo':
      r = Math.min(...n);
      break;
    case 'maximo':
      r = Math.max(...n);
      break;
    case 'redondear':
      if (!Number.isInteger(n[1]) || n[1] < 0 || n[1] > 12)
        throw new Error('Precisión de redondeo inválida');
      r = Math.round(n[0] * 10 ** n[1]) / 10 ** n[1];
      break;
  }
  if (!Number.isFinite(r))
    throw new Error('Resultado no finito o fuera del dominio matemático');
  return r;
}

export function compilarCalculos(entrada: unknown) {
  const formulas = validarFormulas(entrada);
  const huellas = formulas.map(huellaFormula);
  return {
    evaluar(entradaDatos: Record<string, unknown>): EvaluacionCalculos {
      exigir(objeto(entradaDatos), 'los datos deben ser un objeto');
      exigir(
        Object.keys(entradaDatos).every((k) => !RESERVADAS.has(k)),
        'los datos contienen claves reservadas',
      );
      exigir(
        Object.values(Object.getOwnPropertyDescriptors(entradaDatos)).every(
          (d) => 'value' in d,
        ),
        'datos con accesores',
      );
      const datos = structuredClone(entradaDatos);
      const resultados: Record<string, ResultadoFormula> = {};
      const pendientes: EvaluacionCalculos['pendientes'] = [];
      for (const f of formulas) delete datos[f.destino];
      formulas.forEach((f, i) => {
        if (
          f.cuando &&
          (!Object.hasOwn(datos, f.cuando.campo) ||
            datos[f.cuando.campo] !== f.cuando.valor)
        )
          return;
        const faltantes = Object.keys(f.variables).filter(
          (k) =>
            !Object.hasOwn(datos, k) ||
            datos[k] === undefined ||
            datos[k] === null ||
            datos[k] === '',
        );
        if (faltantes.length) {
          pendientes.push({ destino: f.destino, faltantes });
          return;
        }
        const entradas: Record<string, number> = {},
          dependencias: Record<string, string> = {};
        for (const [k, variable] of Object.entries(f.variables)) {
          const v = datos[k];
          if (
            !numero(v) ||
            (variable.minimo !== undefined && v < variable.minimo) ||
            (variable.maximo !== undefined && v > variable.maximo) ||
            (variable.positivo && v <= 0)
          ) {
            throw new Error(`Entrada inválida en ${f.id}: ${k}`);
          }
          entradas[k] = v;
          if (Object.hasOwn(resultados, k))
            dependencias[k] = resultados[k].formulaHash;
        }
        let valor: number;
        try {
          valor = operar(f.expresion, entradas);
        } catch (error) {
          throw new Error(
            `No se pudo calcular ${f.id}: ${error instanceof Error ? error.message : 'error matemático'}`,
          );
        }
        datos[f.destino] = valor;
        resultados[f.destino] = {
          formulaId: f.id,
          formulaVersion: f.version,
          formulaHash: huellas[i],
          valor,
          unidad: f.unidad,
          entradas,
          dependencias,
        };
      });
      return { datos, resultados, pendientes };
    },
  };
}
