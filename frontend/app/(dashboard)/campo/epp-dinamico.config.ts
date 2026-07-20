/**
 * EPP dinámico por Agente de Higiene — FUENTE ÚNICA DE VERDAD.
 *
 * Catálogo real de EPP (marca/modelo específicos) organizado en 8 grupos por
 * parte del cuerpo. Cada agente muestra solo los grupos que le corresponden,
 * y cada grupo se selecciona con un dropdown de selección única.
 *
 * La sección solo se muestra cuando:
 *   1) el agente tiene al menos un grupo asignado, y
 *   2) la ficha está atada a un colaborador (vinculación "trabajador"): el EPP es
 *      protección personal → no aplica en mediciones de punto/área (ej. Biológicos,
 *      Sonometría, Estrés Térmico, Iluminación).
 */

export type GrupoEppCatalogo =
  | 'cabeza'
  | 'pies'
  | 'ojosYCara'
  | 'oidos'
  | 'manos'
  | 'respiratoria'
  | 'cuerpo'
  | 'otros';

export interface ItemEppCatalogo {
  /** Clave estable persistida en BD (no cambiar una vez en producción). */
  valor: string;
  /** Nombre del producto, tal como aparece en el catálogo. */
  label: string;
}

export interface ConfigGrupoEpp {
  grupo: GrupoEppCatalogo;
  /** Título del grupo, ej. "Protección para oídos". */
  titulo: string;
  items: ItemEppCatalogo[];
}

/** Catálogo completo de EPP, agrupado por parte del cuerpo. */
export const CATALOGO_EPP: Record<GrupoEppCatalogo, ConfigGrupoEpp> = {
  cabeza: {
    grupo: 'cabeza',
    titulo: 'Protección para cabeza',
    items: [
      { valor: 'casco_amarillo_rachet', label: 'Casco amarillo c/rachet' },
      { valor: 'casco_blanco_rachet', label: 'Casco blanco c/rachet' },
      { valor: 'careta_soldar_jackson_wh10_hsl2', label: 'Careta de soldar Jackson WH10 HSL2' },
      { valor: 'gorra_cuero_soldar', label: 'Gorra de cuero para soldar' },
      { valor: 'barbiquejo', label: 'Barbiquejo' },
    ],
  },
  pies: {
    grupo: 'pies',
    titulo: 'Protección para pies',
    items: [
      { valor: 'bota_seguridad', label: 'Bota de seguridad' },
      { valor: 'bota_dielectrica_punta_reforzada', label: 'Bota dieléctrica punta reforzada' },
      { valor: 'bota_jebe_punta_acero', label: 'Bota de jebe punta acero' },
      { valor: 'bota_petrolera_punta_composite', label: 'Bota petrolera punta composite' },
      { valor: 'bota_cuero_soldar', label: 'Bota cuero p/soldar' },
    ],
  },
  ojosYCara: {
    grupo: 'ojosYCara',
    titulo: 'Protección para ojos y cara',
    items: [
      { valor: 'lente_seguridad_luna_clara', label: 'Lente de seguridad (luna clara)' },
      { valor: 'lente_seguridad_luna_oscura', label: 'Lente de seguridad (luna oscura)' },
      { valor: 'sobrelente_luna_clara', label: 'Sobre lente (luna clara)' },
      { valor: 'sobrelente_luna_oscura', label: 'Sobre lente (luna oscura)' },
      { valor: 'lente_turbine_af_claro_marco_gris', label: 'Lente Turbine A/F claro marco gris' },
      { valor: 'lente_vinilo_luna_oscura_gogglegear', label: 'Lente vinilo luna oscura tipo Gogglegear' },
      { valor: 'lente_vinilo_luna_clara_gogglegear', label: 'Lente vinilo luna clara tipo Gogglegear' },
      { valor: 'lente_soldador_autogena', label: 'Lente p/soldador autógena' },
      { valor: 'careta_facial_policarbonato', label: 'Careta facial policarbonato' },
      { valor: 'mica_careta', label: 'Mica p/careta' },
      { valor: 'mascara_fullface', label: 'Máscara fullface' },
      { valor: 'careta_soldador', label: 'Careta de soldador' },
      { valor: 'careta_esmerilar', label: 'Careta para esmerilar' },
      { valor: 'adaptador_casco_careta_esmerilar', label: 'Adaptador p/casco/careta de esmerilar' },
      { valor: 'luna_clara_careta_soldar', label: 'Luna clara careta soldar' },
      { valor: 'luna_oscura_careta_soldar', label: 'Luna oscura careta soldar' },
    ],
  },
  oidos: {
    grupo: 'oidos',
    titulo: 'Protección para oídos',
    items: [
      { valor: 'tapones_auditivo_cordon', label: 'Tapones auditivo c/cordón' },
      { valor: 'orejera_adaptador_casco', label: 'Orejera adaptador casco' },
      { valor: 'orejera_vincha_peltor', label: 'Orejera vincha Peltor' },
    ],
  },
  manos: {
    grupo: 'manos',
    titulo: 'Protección para manos',
    items: [
      { valor: 'guante_ansell_edge_48_705_anticorte', label: 'Guante Ansell Edge 48-705 (anticorte)' },
      { valor: 'guante_ansell_edge_48_919_aceites_grasas', label: 'Guante Ansell Edge 48-919 (aceites y grasas)' },
      { valor: 'guante_cuero_res_badana', label: 'Guante cuero-res badana (recubrimiento)' },
      { valor: 'guante_nitrilo_desechable', label: 'Guante nitrilo desechable (aceites y grasas)' },
      { valor: 'guante_hilo_punto_pvc_antides', label: 'Guante hilo c/punto PVC antides en palma' },
      { valor: 'guante_absorbedor_impacto', label: 'Guante absorbedor de impacto' },
      { valor: 'guante_jebe_protex_calibre_35', label: 'Guante jebe protex calibre 35' },
      { valor: 'guante_cuero_nutria_soldar', label: 'Guante cuero nutria p/soldar' },
    ],
  },
  respiratoria: {
    grupo: 'respiratoria',
    titulo: 'Protección respiratoria',
    items: [
      { valor: 'respirador_media_cara', label: 'Respirador de media cara' },
      { valor: 'respirador_full_face', label: 'Respirador Full Face' },
      { valor: 'mascarilla', label: 'Mascarilla' },
      { valor: 'cartucho', label: 'Cartucho(s)' },
      { valor: 'filtro', label: 'Filtro(s)' },
    ],
  },
  cuerpo: {
    grupo: 'cuerpo',
    titulo: 'Protección para el cuerpo',
    items: [
      { valor: 'camisa_vestir_sm_hombre', label: 'Camisa vestir SM hombre' },
      { valor: 'camisa_vestir_sm_dama', label: 'Camisa vestir SM dama' },
      { valor: 'pantalon_jean_hombre', label: 'Pantalón jean hombre' },
      { valor: 'pantalon_jean_dama', label: 'Pantalón jean dama' },
      { valor: 'pantalon_jean_polar_hombre', label: 'Pantalón jean c/polar hombre' },
      { valor: 'pantalon_jean_polar_dama', label: 'Pantalón jean c/polar dama' },
      { valor: 'chaleco_drill', label: 'Chaleco drill' },
      { valor: 'chompa_lana', label: 'Chompa de lana' },
      { valor: 'conjunto_drill_sin_forro_polar', label: 'Conjunto drill completo sin forro polar' },
      { valor: 'conjunto_drill_con_forro_polar', label: 'Conjunto drill completo con forro polar' },
      { valor: 'capotin_pvc_impermeable', label: 'Capotín PVC impermeable' },
      { valor: 'polo_naranja', label: 'Polo naranja' },
      { valor: 'conjunto_thinsulate_2pza_naranja', label: 'Conjunto Thinsulate 2pza naranja' },
      { valor: 'mameluco_bicolor', label: 'Mameluco bicolor' },
      { valor: 'cortaviento', label: 'Cortaviento' },
      { valor: 'overol_cuero_amarillo_soldar', label: 'Overol cuero amar p/soldar' },
      { valor: 'rodilleras_soldadores', label: 'Rodilleras p/soldadores' },
      { valor: 'pantalon_cuero_soldador', label: 'Pantalón cuero soldador' },
      { valor: 'chavitos_soldar', label: 'Chavitos p/soldar' },
      { valor: 'casaca_cuero_soldar', label: 'Casaca de cuero p/soldar' },
      { valor: 'escarpines_cuero_soldar', label: 'Escarpines de cuero p/soldar' },
      { valor: 'mandil_soldar_cuero', label: 'Mandil p/soldar cuero' },
    ],
  },
  otros: {
    grupo: 'otros',
    titulo: 'Otros',
    items: [
      { valor: 'bloqueador_solar', label: 'Bloqueador solar' },
      { valor: 'repelente', label: 'Repelente' },
    ],
  },
};

/** Mapa Agente de Higiene → grupos de catálogo que le aplican (orden de despliegue). */
const GRUPOS_POR_AGENTE: Record<string, GrupoEppCatalogo[] | null> = {
  Dosimetría: ['oidos'],
  Sonometría: null, // mide el punto, no al colaborador
  'Vibración Mano Brazo': null, // catálogo EPP retirado de la ficha de campo
  'Vibración Cuerpo Completo': null, // catálogo EPP retirado de la ficha de campo
  'Estrés Térmico por Frío': null, // medición de área
  'Estrés Térmico por Calor': null, // medición de área
  'Radiación UV': null, // usa su propio bloque "Medidas de protección" (filtro solar/prendas), no el catálogo EPP
  Iluminación: null, // medición de área
  'Partículas Inhalables': ['respiratoria'],
  'Partículas Respirables': ['respiratoria'],
  Sílice: ['respiratoria'],
  Gases: ['respiratoria'],
  COV: ['respiratoria'],
  'Humos Metálicos': ['respiratoria'],
  Biológicos: null, // se muestrea en punto físico, no hay colaborador
  'F. Disergonómicos': null, // riesgo ergonómico, sin EPP
  'F. Psicosociales': null, // sin EPP
};

/** Detalle por ítem de protección respiratoria (campos que se muestran al marcar el checkbox). */
export interface DetalleProteccionResp {
  [key: string]: string | undefined;
}

/** Configuración de sub-campos por ítem de protección respiratoria. */
export interface ConfigProteccionRespItem {
  campos: Array<{ key: string; label: string }>;
  /**
   * Sugerencias del catálogo para el campo "modelo" (combo editable: se puede
   * elegir una sugerencia o escribir un modelo que no esté en la lista).
   */
  sugerenciasModelo?: string[];
}

export const PROTECCION_RESP_CONFIG: Record<string, ConfigProteccionRespItem> = {
  respirador_media_cara: {
    campos: [
      { key: 'marca', label: 'Marca/Modelo' },
      { key: 'serie', label: 'N.° de Serie' },
      { key: 'frecuenciaCambio', label: 'Frecuencia de cambio' },
    ],
  },
  respirador_full_face: {
    campos: [
      { key: 'marca', label: 'Marca/Modelo' },
      { key: 'serie', label: 'N.° de Serie' },
      { key: 'frecuenciaCambio', label: 'Frecuencia de cambio' },
    ],
  },
  mascarilla: {
    campos: [
      { key: 'marca', label: 'Marca/Modelo' },
      { key: 'serie', label: 'N.° de Serie' },
      { key: 'frecuenciaCambio', label: 'Frecuencia de cambio' },
    ],
    sugerenciasModelo: ['Respirador contra partículas N95'],
  },
  cartucho: {
    campos: [
      { key: 'marca', label: 'Marca/Modelo' },
      { key: 'serie', label: 'N.° de Serie' },
      { key: 'frecuenciaCambio', label: 'Frecuencia de cambio' },
    ],
    sugerenciasModelo: ['Cartucho gas ácido/vapor orgánico 6003'],
  },
  filtro: {
    campos: [
      { key: 'marca', label: 'Marca/Modelo' },
      { key: 'serie', label: 'N.° de Serie' },
      { key: 'frecuenciaCambio', label: 'Frecuencia de cambio' },
    ],
    sugerenciasModelo: ['Filtro P100 respirador 2091/07000 (Polvo)'],
  },
};

/** Sub-campos para el campo "Otros" de protección respiratoria. */
export const PROTECCION_RESP_OTROS_CAMPOS: Array<{ key: string; label: string }> = [
  { key: 'marca', label: 'Marca/Modelo' },
  { key: 'serie', label: 'N.° de Serie' },
  { key: 'frecuenciaCambio', label: 'Frecuencia de cambio' },
];

/** Estructura persistida en `datosAgente.epp`. */
export interface EppFichaValor {
  /** Ítems marcados por grupo (valores de ItemEppCatalogo). Multi-selección. */
  seleccion: Partial<Record<GrupoEppCatalogo, string[]>>;
  /** Texto libre "Otros" por grupo (cuando se marca la casilla Otros del grupo). */
  otros?: Partial<Record<GrupoEppCatalogo, string>>;
  /** Campos de detalle por ítem respiratorio (marca, serie, frecuencia, modelo seleccionado). */
  detalles?: Record<string, DetalleProteccionResp>;
  /** Campos de detalle para "Otros" de protección respiratoria. */
  otrosDetalles?: Partial<Record<GrupoEppCatalogo, DetalleProteccionResp>>;
}

/**
 * Normaliza el valor de selección de un grupo a un arreglo de ítems.
 * Tolera el formato heredado (un solo string por grupo) de borradores antiguos.
 */
export function itemsDeGrupo(valor: unknown): string[] {
  if (Array.isArray(valor)) {
    return valor.filter((v): v is string => typeof v === 'string' && v.length > 0);
  }
  if (typeof valor === 'string' && valor) return [valor];
  return [];
}

/** Migra una selección persistida (string | string[] por grupo) al formato multi-selección. */
export function normalizarSeleccionEpp(
  sel: unknown,
): Partial<Record<GrupoEppCatalogo, string[]>> {
  const out: Partial<Record<GrupoEppCatalogo, string[]>> = {};
  if (sel && typeof sel === 'object') {
    for (const [grupo, valor] of Object.entries(sel as Record<string, unknown>)) {
      const arr = itemsDeGrupo(valor);
      if (arr.length) out[grupo as GrupoEppCatalogo] = arr;
    }
  }
  return out;
}

/** Migra el mapa "otros" persistido a un `Record` de texto libre por grupo. */
export function normalizarOtrosEpp(
  otros: unknown,
): Partial<Record<GrupoEppCatalogo, string>> {
  const out: Partial<Record<GrupoEppCatalogo, string>> = {};
  if (otros && typeof otros === 'object') {
    for (const [grupo, valor] of Object.entries(otros as Record<string, unknown>)) {
      if (typeof valor === 'string' && valor.trim()) out[grupo as GrupoEppCatalogo] = valor.trim();
    }
  }
  return out;
}

/**
 * Resuelve los grupos de catálogo aplicables a un agente y una vinculación efectiva.
 * Devuelve `[]` cuando NO debe mostrarse la sección (agente sin EPP, o la ficha no
 * está atada a un colaborador).
 */
export function gruposEppPorAgente(
  agenteNombre: string | undefined,
  vinculacionEfectiva: string | undefined,
): ConfigGrupoEpp[] {
  if (!agenteNombre) return [];
  const grupos = GRUPOS_POR_AGENTE[agenteNombre];
  if (!grupos?.length) return [];
  // El EPP es protección personal: requiere un colaborador.
  if (vinculacionEfectiva && vinculacionEfectiva !== 'trabajador') return [];

  return grupos.map((g) => CATALOGO_EPP[g]);
}

/** ¿Este agente lleva EPP (independiente de la vinculación)? Útil para reportes. */
export function agenteLlevaEpp(agenteNombre: string | undefined): boolean {
  return !!agenteNombre && !!GRUPOS_POR_AGENTE[agenteNombre]?.length;
}

/** Busca el label de un ítem dado su grupo y valor (para render de PDF/lectura). */
export function labelItemEpp(grupo: GrupoEppCatalogo, valor: string | undefined): string | undefined {
  if (!valor) return undefined;
  return CATALOGO_EPP[grupo]?.items.find((i) => i.valor === valor)?.label;
}

/** Mapeo de claves legacy → padre + campo en detalles (para migrar borradores antiguos). */
const LEGACY_RESP_MAP: Record<string, { parent: string; detalleKey: string; label: string }> = {
  respirador_particulas_n95: {
    parent: 'mascarilla',
    detalleKey: 'modelo',
    label: 'Respirador contra partículas N95',
  },
  cartucho_gas_acido_vapor_org_6003: {
    parent: 'cartucho',
    detalleKey: 'modelo',
    label: 'Cartucho gas ácido/vapor orgánico 6003',
  },
  filtro_p100_respir_2091_07000: {
    parent: 'filtro',
    detalleKey: 'modelo',
    label: 'Filtro P100 respirador 2091/07000 (Polvo)',
  },
};

export function migrarSeleccionRespiratoriaLegacy(
  seleccion: string[],
  detallesExistentes?: Record<string, DetalleProteccionResp>,
): { seleccion: string[]; detalles: Record<string, DetalleProteccionResp> } {
  const nuevaSel: string[] = [];
  const detalles: Record<string, DetalleProteccionResp> = { ...detallesExistentes };
  for (const item of seleccion) {
    const m = LEGACY_RESP_MAP[item];
    if (m) {
      if (!nuevaSel.includes(m.parent)) nuevaSel.push(m.parent);
      if (!detalles[m.parent]) detalles[m.parent] = {};
      if (!detalles[m.parent].modelo) detalles[m.parent].modelo = m.label;
    } else {
      nuevaSel.push(item);
    }
  }
  return { seleccion: nuevaSel, detalles };
}

/** Estructura legacy `proteccionRespiratoria` que consume el PDF (backend). */
export interface ProteccionRespiratoriaLegacy {
  cuentaRespirador: boolean;
  marcaModeloSerie?: string;
  frecuenciaCambio?: string;
  cuentaFiltro: boolean;
  filtroTipo?: string;
  filtroCodigo?: string;
  filtroFrecuencia?: string;
  cuentaMascarilla: boolean;
  mascarillaModelo?: string;
  mascarillaFrecuencia?: string;
  mascarillaMarcaSerie?: string;
  cuentaOtros: boolean;
  otrosEspecifique?: string;
  otrosMarcaSerie?: string;
  otrosFrecuencia?: string;
  cuentaCaretaSoldar: boolean;
  caretaMarcaModeloSerie?: string;
}

/**
 * Deriva la estructura legacy `proteccionRespiratoria` (que consume el PDF) a
 * partir de la selección de checkboxes + subcampos del grupo "respiratoria".
 * - Respirador media cara / full face → marca/modelo/N° serie + frecuencia.
 * - Cartucho(s) y Filtro(s) → tipo (modelo seleccionado) + frecuencia.
 * - Mascarilla → modelo seleccionado + frecuencia.
 */
export function derivarProteccionRespiratoria(
  epp: EppFichaValor | null,
): ProteccionRespiratoriaLegacy {
  const items = itemsDeGrupo(epp?.seleccion.respiratoria);
  const det = epp?.detalles ?? {};
  const d = (item: string): DetalleProteccionResp => det[item] ?? {};

  // Etiqueta cada valor con su tipo para que, cuando se marquen ambos ítems de
  // una misma columna del PDF, se distinga a cuál pertenece cada dato. Las líneas
  // se separan con "\n" (el PDF las dibuja en renglones dentro de la misma celda).
  const guion = '—';

  const tieneMediaCara = items.includes('respirador_media_cara');
  const tieneFullFace = items.includes('respirador_full_face');
  const cuentaRespirador = tieneMediaCara || tieneFullFace;

  const RESP_TIPO_LABEL: Record<string, string> = {
    respirador_media_cara: 'Media cara',
    respirador_full_face: 'Full face',
  };
  const partesMs: string[] = [];
  const partesFc: string[] = [];
  for (const key of ['respirador_media_cara', 'respirador_full_face'] as const) {
    if (!items.includes(key)) continue;
    const dd = d(key);
    const ms = [dd.marca, dd.serie].filter(Boolean).join(' / ') || guion;
    const fc = dd.frecuenciaCambio?.trim() || guion;
    partesMs.push(`${RESP_TIPO_LABEL[key]}: ${ms}`);
    partesFc.push(`${RESP_TIPO_LABEL[key]}: ${fc}`);
  }

  const tieneCartucho = items.includes('cartucho');
  const tieneFiltro = items.includes('filtro');
  const cuentaFiltro = tieneCartucho || tieneFiltro;
  const FILTRO_TIPO_LABEL: Record<string, string> = {
    cartucho: 'Cartucho',
    filtro: 'Filtro',
  };
  const filtroLabels: string[] = [];
  const filtroFrecs: string[] = [];
  const filtroCodigos: string[] = [];
  for (const key of ['cartucho', 'filtro'] as const) {
    if (!items.includes(key)) continue;
    const dd = d(key);
    const modelo = dd.modelo?.trim() || (key === 'cartucho' ? 'Cartucho(s)' : 'Filtro(s)');
    const cod = [dd.marca, dd.serie].filter(Boolean).join(' / ') || guion;
    const frec = dd.frecuenciaCambio?.trim() || guion;
    filtroLabels.push(`${FILTRO_TIPO_LABEL[key]}: ${modelo}`);
    filtroCodigos.push(`${FILTRO_TIPO_LABEL[key]}: ${cod}`);
    filtroFrecs.push(`${FILTRO_TIPO_LABEL[key]}: ${frec}`);
  }

  const cuentaMascarilla = items.includes('mascarilla');
  const mascarillaDet = d('mascarilla');
  const mascarillaModelo = cuentaMascarilla ? mascarillaDet.modelo?.trim() || undefined : undefined;
  const mascarillaMarcaSerie = cuentaMascarilla
    ? [mascarillaDet.marca, mascarillaDet.serie].filter(Boolean).join(' / ') || undefined
    : undefined;

  const otrosTexto = epp?.otros?.respiratoria?.trim() || '';
  const otrosDet = epp?.otrosDetalles?.respiratoria ?? {};
  const cuentaOtros = !!otrosTexto;
  const otrosMarcaSerie = cuentaOtros
    ? [otrosDet.marca, otrosDet.serie].filter(Boolean).join(' / ') || undefined
    : undefined;

  return {
    cuentaRespirador,
    marcaModeloSerie: cuentaRespirador ? (partesMs.join('\n') || undefined) : undefined,
    frecuenciaCambio: cuentaRespirador ? (partesFc.join('\n') || undefined) : undefined,
    cuentaFiltro,
    filtroTipo: cuentaFiltro ? (filtroLabels.join('\n') || undefined) : undefined,
    filtroCodigo: cuentaFiltro ? (filtroCodigos.join('\n') || undefined) : undefined,
    filtroFrecuencia: cuentaFiltro ? (filtroFrecs.join('\n') || undefined) : undefined,
    cuentaMascarilla,
    mascarillaModelo: mascarillaModelo ?? undefined,
    mascarillaFrecuencia: cuentaMascarilla ? (mascarillaDet.frecuenciaCambio || undefined) : undefined,
    mascarillaMarcaSerie: mascarillaMarcaSerie ?? undefined,
    cuentaOtros,
    otrosEspecifique: cuentaOtros ? otrosTexto : undefined,
    otrosMarcaSerie: otrosMarcaSerie ?? undefined,
    otrosFrecuencia: cuentaOtros ? (otrosDet.frecuenciaCambio?.trim() || undefined) : undefined,
    cuentaCaretaSoldar: false,
    caretaMarcaModeloSerie: undefined,
  };
}

/**
 * Resuelve los labels legibles de una selección (multi-ítem + "Otros"), para
 * persistirlos junto al código. El PDF (backend) usa estos textos directamente,
 * sin necesidad de conocer el catálogo. Los ítems de un grupo se unen con ", ".
 */
export function resolverLabelsEpp(
  seleccion: Partial<Record<GrupoEppCatalogo, string[] | string>>,
  otros?: Partial<Record<GrupoEppCatalogo, string>>,
): Partial<Record<GrupoEppCatalogo, string>> {
  const labels: Partial<Record<GrupoEppCatalogo, string>> = {};
  const grupos = new Set<GrupoEppCatalogo>([
    ...(Object.keys(seleccion) as GrupoEppCatalogo[]),
    ...((otros ? (Object.keys(otros) as GrupoEppCatalogo[]) : [])),
  ]);
  grupos.forEach((grupo) => {
    const partes = itemsDeGrupo(seleccion[grupo])
      .map((v) => labelItemEpp(grupo, v))
      .filter((l): l is string => !!l);
    const txtOtros = otros?.[grupo]?.trim();
    if (txtOtros) partes.push(`Otros: ${txtOtros}`);
    if (partes.length) labels[grupo] = partes.join(', ');
  });
  return labels;
}
