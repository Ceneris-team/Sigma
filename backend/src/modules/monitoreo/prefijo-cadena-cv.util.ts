/**
 * Prefijo del código de cadena de Cerro Verde por agente (`{DD.MM}_{PREFIJO}-{correlativo}_...`).
 *
 * Confirmados contra la celda CÓDIGO de Excel emitidos reales del cliente:
 * `DOS` (Dosimetría), `VIBCC` (Vibración Cuerpo Completo, ver
 * HANDOFF_2026-08-03_cerro-verde-vibracion.md), `PRYSI` (Polvo Respirable y
 * Sílice: `20.07_PRYSI-01_...`, `20.07_PRYSI-05_...`, `02.01_PRYSI-02_...`) y
 * `AS` (Arsénico: `25.06_AS-01_Desarrollo Metalurgico_Tecnico Metalurgia_68562`)
 * y `HM` (Humos Metálicos:
 * `02.07_HM-01_Pta Confiable Area Humeda C2_Técnico Mto Mecánico - Moly_73913`).
 *
 * ⚠ Los prefijos de Metales Pesados, Plomo y Neblina Ácida que hay aquí
 * (`MET`/`PLO`/`NEB`) **están mal**: las muestras reales del cliente usan
 * `MT.A`, `PB` y `NAC`. No se corrigieron todavía porque cambiarlos altera el
 * código de cadenas ya guardadas de esos agentes — hacerlo cuando a cada uno le
 * toque pasar por el prompt-guía, junto con su export. (Humos Metálicos ya pasó
 * por ahí: se corrigió `HUM` → `HM` tras verificar que no había ninguna ficha
 * suya guardada con el prefijo viejo.)
 */
const PREFIJO_AGENTE_CV: Record<string, string> = {
  dosimetria: 'DOS',
  'vibracion cuerpo completo': 'VIBCC',
  'vibracion mano brazo': 'VIBMB',
  'polvo respirable y silice': 'PRYSI',
  'polvo inhalable total': 'POL',
  arsenico: 'AS',
  'humos metalicos': 'HM',
  'metales pesados': 'MET',
  plomo: 'PLO',
  'acido sulfurico (neblinas acidas)': 'NEB',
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
