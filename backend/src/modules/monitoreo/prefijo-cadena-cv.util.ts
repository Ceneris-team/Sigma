/**
 * Prefijo del código de cadena de Cerro Verde por agente (`{DD.MM}_{PREFIJO}-{correlativo}_...`).
 *
 * Confirmados contra la celda CÓDIGO de Excel emitidos reales del cliente:
 * `DOS` (Dosimetría), `VIBCC` (Vibración Cuerpo Completo, ver
 * HANDOFF_2026-08-03_cerro-verde-vibracion.md), `PRYSI` (Polvo Respirable y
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
  // ⚠ PROVISIONAL (2026-08-10): 'ILU' es convención razonable, NO verificada
  // contra un Excel emitido real de Iluminación (a diferencia de DOS/VIBCC/
  // PRYSI/AS/HM/PB/NAC/MT.A). Corregir en cuanto haya una cadena real del
  // cliente para este agente. Confirmado con el usuario como valor temporal.
  iluminacion: 'ILU',
  // ⚠ PROVISIONAL (2026-08-11): 'VOC'/'VOCB' son convención razonable, NO
  // verificadas contra ningún Excel/cadena emitida real del cliente para
  // Gases VOC — el proyecto no tiene todavía un ejemplo real de este agente
  // (a diferencia de DOS/VIBCC/PRYSI/AS/HM/PB/NAC/MT.A). Mismo tratamiento
  // que 'ILU': corregir en cuanto aparezca una cadena real. El nombre del
  // agente en `agentes_monitoreo` es 'COV' (canónico) / 'COVs' (legado).
  cov: 'VOC',
  covs: 'VOC',
  'gases voc blackline': 'VOCB',
};

function normalizarNombre(nombre: string): string {
  return nombre
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim();
}

export function prefijoCadenaCerroVerde(nombreAgente: string): string {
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
