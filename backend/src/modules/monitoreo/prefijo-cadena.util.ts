/**
 * Prefijo del código de cadena por día (motor excel_plantilla) por agente (`{DD.MM}_{PREFIJO}-{correlativo}_...`).
 *
 * Confirmados contra la celda CÓDIGO de Excel emitidos reales del cliente:
 * `DOS` (Dosimetría), `VIBCC` (Vibración Cuerpo Completo, ver
 * docs/archive/cerro-verde/handoffs/HANDOFF_2026-08-03_cerro-verde-vibracion.md), `PRYSI` (Polvo Respirable y
 * Sílice: `20.07_PRYSI-01_...`, `20.07_PRYSI-05_...`, `02.01_PRYSI-02_...`) y
 * `AS` (Arsénico: `25.06_AS-01_Desarrollo Metalurgico_Tecnico Metalurgia_68562`),
 * `HM` (Humos Metálicos:
 * `02.07_HM-01_Pta Confiable Area Humeda C2_Técnico Mto Mecánico - Moly_73913`)
 * `PB` (Plomo:
 * `23.05_PB-01_Ventas_Controlador Calidad Ventas_67894`) y `NAC` (Ácido
 * Sulfúrico / Neblinas Ácidas:
 * `27.01_NAC-01_Logistica, Contratos y Servicios_Analista Logistica - Matarani_74454`)
 * y `MT.A` (Metales Pesados:
 * `23.04_MT.A-01_C1 Produccion Segura_Patio Concentrado C1_01`).
 *
 * `MT.A` reemplazó al `MET` inventado que había antes (2026-08-09, al construir
 * el export de Metales Pesados; se verificó en BD que no existía ninguna ficha
 * guardada con el prefijo viejo). Mismo criterio con el que ya se corrigieron
 * `HUM` → `HM`, `PLO` → `PB` y `NEB` → `NAC`.
 */
const PREFIJO_AGENTE_CV: Record<string, string> = {
  dosimetria: 'DOS',
  'vibracion cuerpo completo': 'VIBCC',
  'vibracion mano brazo': 'VIBMB',
  'polvo respirable y silice': 'PRYSI',
  'polvo inhalable total': 'POL',
  arsenico: 'AS',
  'humos metalicos': 'HM',
  'metales pesados': 'MT.A',
  plomo: 'PB',
  'acido sulfurico (neblinas acidas)': 'NAC',
  // 'IL' confirmado 2026-08-20 contra el Excel real emitido por el cliente
  // (`14.05_IL-01_C1 Produccion Segura_Laboratorio Metalúrgico C1.xlsx`,
  // celda CÓDIGO: `14.05_IL-01_...`). Reemplaza al `ILU` provisional del
  // 2026-08-10, que nunca se había contrastado contra una cadena real.
  iluminacion: 'IL',
  // 'SON' confirmado 2026-08-20 contra el Excel real emitido por el cliente
  // (`28.01_SON-01_C2 Produccion Segura Area Seca_Chancado Secundario -
  // Nivel Superior Túnel CV023.xlsx`). Sin esta entrada caía en el
  // generador de siglas por defecto, que para una sola palabra sin espacios
  // ("sonometria") solo toma su primera letra ("S") — habría salido mal.
  sonometria: 'SON',
  // 'VOC' confirmado contra el Excel real emitido por el cliente
  // (`06.08_VOC-01_Pta Confiable Area Humeda C1_Técnico Mto Mecánico - Aguas
  // C2_71129.xlsx`, compartido 2026-08-11). El nombre del agente en
  // `agentes_monitoreo` es 'COV' (canónico) / 'COVs' (legado).
  //
  // Blackline usa el MISMO prefijo 'VOC' — confirmado contra el Excel real
  // emitido por el cliente para este formato
  // (`07.08_VOC-01_Pta Confiable Area Humeda C2_Técnico Mto Mecánico -
  // Moly_9990410391.xlsx`, compartido 2026-08-12): su código de cadena
  // también es "VOC-01", no "VOCB-01" como se había asumido antes sin
  // verificar. No hay colisión de correlativo con COV/COVs: el contador se
  // calcula por `agenteId`, no por el texto del prefijo (ver
  // `codigos-ficha.service.ts`, `generarCodigoCadenaPorDia`).
  cov: 'VOC',
  covs: 'VOC',
  'gases voc blackline': 'VOC',
  // 'SO2YH2S' confirmado contra el Excel real emitido por el cliente
  // (`06.08_SO2YH2S-01_Pta Confiable Area Humeda C1_Técnico Mto Mecánico -
  // Moly y Filtros C1_67216.xlsx`, compartido 2026-08-12).
  'gases so2 y h2s': 'SO2YH2S',
  // 'ACIV' confirmado contra el Excel real emitido por el cliente
  // (`28.07_ACIV-01_Laboratorio Quimico y Caracterizacion_Técnico Lab.
  // Químico Abastecimiento de Reactivos_80284.xlsx`, compartido 2026-08-12).
  'acido inorganico volatil': 'ACIV',
};

function normalizarNombre(nombre: string): string {
  return nombre
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim();
}

export function prefijoCadenaPorAgente(nombreAgente: string): string {
  const normalizado = normalizarNombre(nombreAgente);

  const prefijo = PREFIJO_AGENTE_CV[normalizado];
  if (prefijo) return prefijo;

  for (const [key, val] of Object.entries(PREFIJO_AGENTE_CV)) {
    if (normalizado.includes(key)) return val;
  }

  return normalizado
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .map((palabra) => palabra[0])
    .join('')
    .toUpperCase()
    .slice(0, 5) || 'AGT';
}
