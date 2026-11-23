import type { PlantillaFichaCampo } from '../cadenas-custodia/ficha-campo-agentes.constants';
import type { FormularioEsquema } from '../agentes/formulario-esquema';
import {
  camposEsperadosDatosAgente,
  CLAVES_DATOS_AGENTE_TECNICAS,
  etiquetaDesdeClave,
  type DefinicionCampoAgente,
  type TipoCampoAgente,
} from './ficha-campos-agente.schema';

/**
 * Estados válidos de una ficha de campo en todo el sistema (estandarización):
 *
 *  - `borrador`  → Ficha en edición, con campos pendientes. Solo visible en Borradores.
 *  - `completa`  → **Pendiente**: todos los campos y firmas están completos, espera al líder.
 *  - `aprobada`  → El líder del proyecto aprobó la ficha.
 *  - `observado` → **Observada**: el líder devolvió la ficha para corrección.
 *  - `anulado`   → **Anulada**: ficha cancelada/invalidada.
 *
 * Los valores históricos `sincronizada` y `con_incidencia` del enum de base de
 * datos se tratan como **Pendiente** (equivalentes a `completa`).
 */
export const ESTADO_FICHA_PENDIENTE = 'completa' as const;
export const ESTADO_FICHA_BORRADOR = 'borrador' as const;

/** Estados que la UI muestra como "Pendiente" (esperando revisión del líder). */
export const ESTADOS_FICHA_PENDIENTE = [
  'completa',
  'sincronizada',
  'con_incidencia',
] as const;

/** Estados sobre los que el sistema recalcula automáticamente Borrador ↔ Pendiente.
 *  Una ficha aprobada o anulada nunca vuelve atrás sola; una observada sí regresa a
 *  Pendiente cuando el agente corrige y completa todo. */
export const ESTADOS_RECALCULABLES = [
  'borrador',
  'completa',
  'sincronizada',
  'con_incidencia',
  'observado',
] as const;

export function esEstadoPendiente(estado: string): boolean {
  return (ESTADOS_FICHA_PENDIENTE as readonly string[]).includes(estado);
}

export function esEstadoRecalculable(estado: string): boolean {
  return (ESTADOS_RECALCULABLES as readonly string[]).includes(estado);
}

export interface FirmaFichaResumen {
  rol: string;
  etiqueta: string;
  completa: boolean;
  /** `false` = se muestra en el desglose pero no bloquea el paso a Pendiente. */
  obligatoria: boolean;
}

export interface CampoFichaResumen {
  clave: string;
  etiqueta: string;
  /** Valor legible ingresado por el agente (null si está vacío). */
  valor: string | null;
  completo: boolean;
  /** `false` = no bloquea la transición Borrador → Pendiente (solo informativo). */
  obligatorio: boolean;
}

/** Plantillas cuya ficha evalúa un punto/área física en lugar de un colaborador. */
const PLANTILLAS_PUNTO_FISICO: PlantillaFichaCampo[] = [
  'sonometria',
  'iluminacion',
];

/** Plantillas que no usan instrumento de medición (cuestionarios/observación). */
const PLANTILLAS_SIN_EQUIPO: PlantillaFichaCampo[] = [
  'biologicos',
  'factores_disergonomicos',
  'factores_psicosociales',
  'uso_pantallas',
];

export interface FichaParaCompletitud {
  fechaCampo: string | Date | null;
  horaInicio: string | null;
  horaFin: string | null;
  dniEvaluado: string | null;
  nombreEvaluado: string | null;
  puestoEvaluado: string | null;
  areaEvaluado: string | null;
  puntoMonitoreo: string | null;
  codigoCadena: string | null;
  equipoId: string | null;
  datosAgente: Record<string, unknown> | null;
}

/** HT-43-T02: esquema de una ficha con formulario diseñado (definición congelada). */
export interface EsquemaFichaCompletitud {
  formulario: FormularioEsquema;
  tipoReferencia: string | null;
}

/** Esquema de la definición congelada en la ficha, o null si es de código. */
export function esquemaDeDefinicionFicha(
  agenteDefinicion: unknown,
): EsquemaFichaCompletitud | null {
  const d = agenteDefinicion as
    | { formulario?: FormularioEsquema; tipoReferencia?: string }
    | null
    | undefined;
  if (!d?.formulario || !Array.isArray(d.formulario.secciones)) return null;
  return { formulario: d.formulario, tipoReferencia: d.tipoReferencia ?? null };
}

/** Marcadores que los formularios escriben en celdas vacías: no son un valor.
 *  Ojo: solo el em-dash `—` es marcador del sistema; el guion normal `-` que el
 *  agente teclea se acepta como respuesta válida (equivale a "no aplica"). */
const PLACEHOLDERS_VACIO = new Set(['—', 'N/A', 'NA', 'n/a', 's/d']);

/** Normaliza a texto legible; los valores no primitivos no cuentan como campo
 *  completo (el resumen solo muestra datos que el agente escribió). */
function texto(valor: unknown): string | null {
  if (valor === null || valor === undefined) return null;
  if (valor instanceof Date) return valor.toISOString().slice(0, 10);
  if (typeof valor === 'string') {
    const v = valor.trim();
    return v && !PLACEHOLDERS_VACIO.has(v) ? v : null;
  }
  if (typeof valor === 'number' || typeof valor === 'boolean') {
    return String(valor);
  }
  return null;
}

interface Hoja {
  /** Última clave del recorrido, para poder exceptuar sub-campos anotativos. */
  clave: string | null;
  valor: unknown;
}

/** Valores simples contenidos en un valor cualquiera (recorre listas y objetos). */
function hojas(valor: unknown, clave: string | null = null): Hoja[] {
  if (Array.isArray(valor)) return valor.flatMap((v) => hojas(v, clave));
  if (valor !== null && typeof valor === 'object' && !(valor instanceof Date)) {
    return Object.entries(valor as Record<string, unknown>).flatMap(([k, v]) =>
      hojas(v, k),
    );
  }
  return [{ clave, valor }];
}

function hojaLlena(hoja: Hoja): boolean {
  return texto(hoja.valor) !== null;
}

/** Hojas que el campo exige llenas (excluye las sub-claves opcionales). */
function hojasExigidas(valor: unknown, clavesOpcionales?: string[]): Hoja[] {
  const todas = hojas(valor);
  if (!clavesOpcionales?.length) return todas;
  const opcionales = new Set(clavesOpcionales);
  return todas.filter((h) => !h.clave || !opcionales.has(h.clave));
}

/** Una fila cuenta como completa cuando todas sus celdas tienen valor. */
function filaCompleta(fila: unknown, clavesOpcionales?: string[]): boolean {
  const celdas = hojasExigidas(fila, clavesOpcionales);
  return celdas.length > 0 && celdas.every(hojaLlena);
}

/**
 * Filas de una tabla que no llegó como lista.
 *
 * La mayoría de los formularios envían sus tablas como arreglo de filas planas,
 * pero algunas grillas son un objeto anidado (las mediciones de estrés térmico
 * son posición → altura → celdas). Ahí la fila es cada registro de celdas, no
 * la grilla entera: exigir la grilla completa obligaría a llenar posiciones que
 * no se midieron.
 */
function filasDeGrilla(valor: unknown): unknown[] {
  if (Array.isArray(valor)) return valor.flatMap(filasDeGrilla);
  if (valor === null || typeof valor !== 'object' || valor instanceof Date) {
    return [valor];
  }
  const anidados = Object.values(valor as Record<string, unknown>).filter(
    (v) => v !== null && typeof v === 'object' && !(v instanceof Date),
  );
  // Objeto de celdas simples: ya es una fila.
  if (anidados.length === 0) return [valor];
  return anidados.flatMap(filasDeGrilla);
}

/** Deduce el tipo de un valor que llegó sin definición en el catálogo. */
function tipoInferido(valor: unknown): TipoCampoAgente {
  if (Array.isArray(valor)) return 'tabla';
  if (valor !== null && typeof valor === 'object' && !(valor instanceof Date)) {
    return 'objeto';
  }
  return 'texto';
}

function plural(n: number, singular: string, pluralForma: string): string {
  return `${n} ${n === 1 ? singular : pluralForma}`;
}

/**
 * Evalúa un campo de `datos_agente` según su tipo:
 *  - `texto`: debe tener un valor (los marcadores «—» no cuentan).
 *  - `tabla`: al menos una fila con todas sus celdas llenas.
 *  - `cuestionario`: todas sus respuestas llenas.
 *  - `objeto`: al menos un dato ingresado.
 */
function evaluarValorCampo(
  tipo: TipoCampoAgente,
  valor: unknown,
  clavesOpcionales?: string[],
): { completo: boolean; valor: string | null } {
  if (valor === null || valor === undefined) return { completo: false, valor: null };

  const tipoEfectivo =
    tipo === 'texto' && tipoInferido(valor) !== 'texto' ? tipoInferido(valor) : tipo;

  if (tipoEfectivo === 'tabla') {
    const filas = Array.isArray(valor) ? valor : filasDeGrilla(valor);
    const completas = filas.filter((f) => filaCompleta(f, clavesOpcionales)).length;
    return {
      completo: completas > 0,
      valor: completas > 0 ? plural(completas, 'fila completa', 'filas completas') : null,
    };
  }

  if (tipoEfectivo === 'cuestionario') {
    const respuestas = hojasExigidas(valor, clavesOpcionales);
    const llenas = respuestas.filter(hojaLlena).length;
    const completo = respuestas.length > 0 && llenas === respuestas.length;
    return {
      completo,
      valor: completo ? plural(llenas, 'respuesta', 'respuestas') : null,
    };
  }

  if (tipoEfectivo === 'objeto') {
    const llenas = hojas(valor).filter(hojaLlena).length;
    return {
      completo: llenas > 0,
      valor: llenas > 0 ? plural(llenas, 'dato registrado', 'datos registrados') : null,
    };
  }

  const v = texto(valor);
  return { completo: v !== null, valor: v };
}

function campo(
  clave: string,
  etiqueta: string,
  valor: unknown,
  obligatorio = true,
): CampoFichaResumen {
  const v = texto(valor);
  return { clave, etiqueta, valor: v, completo: v !== null, obligatorio };
}

function campoAgente(
  def: DefinicionCampoAgente,
  datos: Record<string, unknown>,
): CampoFichaResumen {
  const { completo, valor } = evaluarValorCampo(
    def.tipo,
    datos[def.clave],
    def.clavesOpcionales,
  );
  return {
    clave: def.clave,
    etiqueta: def.etiqueta,
    valor,
    completo,
    // Regla de negocio: todo campo que existe en la ficha es obligatorio, salvo
    // los que el catálogo marca explícitamente como opcionales.
    obligatorio: !def.opcional,
  };
}

/**
 * Lista los campos de la ficha con su estado ✅/❌ para el resumen del borrador
 * y para decidir la transición automática Borrador → Pendiente.
 *
 * Todos los campos son obligatorios: los de cabecera de la ficha, los que el
 * catálogo declara para el agente (aunque nunca hayan llegado en
 * `datos_agente`) y cualquier otro dato que el formulario haya enviado.
 *
 * `sinColaborador` cubre los casos en que la ficha no evalúa a una persona
 * (sonometría/iluminación siempre; biológicos cuando se marca "colaborador no
 * aplica"), donde el punto de monitoreo reemplaza a los datos del trabajador.
 */
export function evaluarCamposFicha(
  ficha: FichaParaCompletitud,
  plantilla: PlantillaFichaCampo | null,
  sinColaborador: boolean,
  /** HT-43-T02: ficha con formulario diseñado → manda su esquema. */
  esquema: EsquemaFichaCompletitud | null = null,
): CampoFichaResumen[] {
  const datos = ficha.datosAgente ?? {};
  const esPuntoFisico = esquema
    ? esquema.tipoReferencia !== 'puesto'
    : sinColaborador ||
      (plantilla !== null && PLANTILLAS_PUNTO_FISICO.includes(plantilla));
  const requiereEquipo =
    plantilla === null || !PLANTILLAS_SIN_EQUIPO.includes(plantilla);

  const campos: CampoFichaResumen[] = [
    campo('fechaCampo', 'Fecha de campo', ficha.fechaCampo),
    campo('horaInicio', 'Hora de inicio', ficha.horaInicio),
    campo('horaFin', 'Hora de fin', ficha.horaFin),
    campo('codigoCadena', 'Código de evaluación', ficha.codigoCadena),
  ];

  if (requiereEquipo) {
    campos.push(campo('equipoId', 'Equipo (N° de serie)', ficha.equipoId));
  }

  if (esPuntoFisico) {
    campos.push(
      campo(
        'puntoMonitoreo',
        'Punto / área de monitoreo',
        ficha.puntoMonitoreo ?? ficha.areaEvaluado,
      ),
    );
  } else {
    campos.push(
      campo('dniEvaluado', 'DNI del colaborador', ficha.dniEvaluado),
      campo('nombreEvaluado', 'Nombre del colaborador', ficha.nombreEvaluado),
      campo('puestoEvaluado', 'Puesto del colaborador', ficha.puestoEvaluado),
      campo(
        'areaEvaluado',
        'Área evaluada',
        ficha.areaEvaluado ?? ficha.puntoMonitoreo,
      ),
    );
  }

  campos.push(campo('monitorista', 'Monitorista', datos['monitorista']));

  // HT-43-T02: con esquema, los campos y su obligatoriedad salen de la
  // definición congelada en la ficha. No hay barrido dinámico: un campo
  // opcional del diseño no bloquea el paso a Pendiente.
  if (esquema) {
    for (const c of esquema.formulario.secciones.flatMap((s) => s.campos)) {
      const v = datos[c.clave];
      const legible =
        c.tipo === 'si_no' && (v === 'si' || v === 'no')
          ? v === 'si'
            ? 'Sí'
            : 'No'
          : v;
      campos.push(campo(c.clave, c.etiqueta, legible, c.obligatorio));
    }
    return campos;
  }

  // Campos declarados para el agente: se evalúan aunque la clave no exista en
  // `datos_agente` (clave ausente = campo sin completar).
  const declarados = camposEsperadosDatosAgente(plantilla, datos);
  const clavesDeclaradas = new Set(declarados.map((d) => d.clave));
  for (const def of declarados) {
    campos.push(campoAgente(def, datos));
  }

  // Barrido dinámico: cualquier otro dato que el formulario haya enviado y que
  // no esté en el catálogo también es obligatorio. Así un campo nuevo queda
  // cubierto sin depender de que se actualice la lista.
  for (const [clave, valor] of Object.entries(datos)) {
    if (clavesDeclaradas.has(clave)) continue;
    if (CLAVES_DATOS_AGENTE_TECNICAS.has(clave)) continue;
    if (campos.some((c) => c.clave === clave)) continue;
    // Biológicos manda siempre ambas claves de tabla ('muestras'/'muestrasAire'),
    // dejando vacía la de la variante (superficie/aire) que no aplica. Solo la
    // variante activa está en `clavesDeclaradas`; la otra no debe exigirse.
    // También manda `horarioTrabajo` como placeholder fijo ('—') porque el
    // formulario de Biológicos no tiene ese campo: nunca debe exigirse.
    if (
      plantilla === 'biologicos' &&
      (clave === 'muestras' || clave === 'muestrasAire' || clave === 'horarioTrabajo')
    ) {
      continue;
    }
    campos.push(
      campoAgente(
        { clave, etiqueta: etiquetaDesdeClave(clave), tipo: tipoInferido(valor) },
        datos,
      ),
    );
  }

  return campos;
}

/** Todos los campos obligatorios están completos (las firmas se evalúan aparte). */
export function camposObligatoriosCompletos(
  campos: CampoFichaResumen[],
): boolean {
  return campos.every((c) => !c.obligatorio || c.completo);
}

/** Etiquetas de los campos obligatorios que faltan por rellenar. */
export function camposFaltantes(campos: CampoFichaResumen[]): string[] {
  return campos.filter((c) => c.obligatorio && !c.completo).map((c) => c.etiqueta);
}
