import type { PlantillaFichaCampo } from '../cadenas-custodia/ficha-campo-agentes.constants';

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

/**
 * Campos de `datos_agente` propios de cada plantilla que se muestran en el
 * resumen del borrador. Son **informativos**: se listan con ✅/❌ pero no
 * bloquean el paso automático a Pendiente (cada agente decide su nivel de
 * detalle en campo). Punto único de extensión si el cliente pide volverlos
 * obligatorios.
 */
const CAMPOS_EXTRA_POR_PLANTILLA: Partial<
  Record<PlantillaFichaCampo, { clave: string; etiqueta: string }[]>
> = {
  gases: [
    { clave: 'tiempoExposicion', etiqueta: 'Tiempo de exposición' },
    { clave: 'medidasControl', etiqueta: 'Medidas de control' },
  ],
  agentes_quimicos: [
    { clave: 'tareaMonitoreo', etiqueta: 'Tarea monitoreada' },
    { clave: 'medidasControl', etiqueta: 'Medidas de control' },
  ],
  humos_metalicos: [
    { clave: 'materialAporte', etiqueta: 'Material de aporte' },
    { clave: 'metalBase', etiqueta: 'Metal base' },
  ],
  biologicos: [{ clave: 'zonaEvaluada', etiqueta: 'Zona evaluada' }],
  estres_termico_calor: [
    { clave: 'zonaLabora', etiqueta: 'Zona donde labora' },
    { clave: 'horaMonitoreoInicio', etiqueta: 'Hora inicio de monitoreo' },
    { clave: 'horaMonitoreoFin', etiqueta: 'Hora fin de monitoreo' },
  ],
  radiacion_uv: [
    { clave: 'tiempoExpDiaria', etiqueta: 'Tiempo de exposición diaria' },
    { clave: 'medidasProteccion', etiqueta: 'Medidas de protección' },
  ],
  iluminacion: [
    { clave: 'descripcionAmbiente', etiqueta: 'Descripción del ambiente' },
  ],
};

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

/** Normaliza a texto legible; los valores no primitivos no cuentan como campo
 *  completo (el resumen solo muestra datos que el agente escribió). */
function texto(valor: unknown): string | null {
  if (valor === null || valor === undefined) return null;
  if (valor instanceof Date) return valor.toISOString().slice(0, 10);
  if (typeof valor === 'string') return valor.trim() || null;
  if (typeof valor === 'number' || typeof valor === 'boolean') {
    return String(valor);
  }
  return null;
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

/**
 * Lista los campos de la ficha con su estado ✅/❌ para el resumen del borrador
 * y para decidir la transición automática Borrador → Pendiente.
 *
 * `sinColaborador` cubre los casos en que la ficha no evalúa a una persona
 * (sonometría/iluminación siempre; biológicos cuando se marca "colaborador no
 * aplica"), donde el punto de monitoreo reemplaza a los datos del trabajador.
 */
export function evaluarCamposFicha(
  ficha: FichaParaCompletitud,
  plantilla: PlantillaFichaCampo | null,
  sinColaborador: boolean,
): CampoFichaResumen[] {
  const datos = ficha.datosAgente ?? {};
  const esPuntoFisico =
    sinColaborador ||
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

  const extras = plantilla ? (CAMPOS_EXTRA_POR_PLANTILLA[plantilla] ?? []) : [];
  for (const extra of extras) {
    campos.push(campo(extra.clave, extra.etiqueta, datos[extra.clave], false));
  }

  return campos;
}

/** Todos los campos obligatorios están completos (las firmas se evalúan aparte). */
export function camposObligatoriosCompletos(
  campos: CampoFichaResumen[],
): boolean {
  return campos.every((c) => !c.obligatorio || c.completo);
}
