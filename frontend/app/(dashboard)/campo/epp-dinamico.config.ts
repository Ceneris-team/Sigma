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
      { valor: 'respirador_particulas_n95', label: 'Respirador contra partículas N95' },
      { valor: 'cartucho_gas_acido_vapor_org_6003', label: 'Cartucho gas ácido/vapor org 6003' },
      { valor: 'filtro_p100_respir_2091_07000', label: 'Filtro P100 respir 2091/07000 (polvo)' },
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
  'Vibración Mano Brazo': ['manos'],
  'Vibración Cuerpo Completo': ['manos', 'pies'],
  'Estrés Térmico por Frío': null, // medición de área
  'Estrés Térmico por Calor': null, // medición de área
  'Radiación UV': ['cabeza', 'ojosYCara', 'cuerpo', 'otros'],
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

/** Estructura persistida en `datosAgente.epp`. */
export interface EppFichaValor {
  /** Ítems marcados por grupo (valores de ItemEppCatalogo). Multi-selección. */
  seleccion: Partial<Record<GrupoEppCatalogo, string[]>>;
  /** Texto libre "Otros" por grupo (cuando se marca la casilla Otros del grupo). */
  otros?: Partial<Record<GrupoEppCatalogo, string>>;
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
