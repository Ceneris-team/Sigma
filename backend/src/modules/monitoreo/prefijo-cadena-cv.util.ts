/**
 * Prefijo del código de cadena de Cerro Verde por agente (`{DD.MM}_{PREFIJO}-{correlativo}_...`).
 * Confirmado contra documentos reales del cliente: `DOS` (Dosimetría), `VIBCC`
 * (Vibración Cuerpo Completo, ver HANDOFF_2026-08-03_cerro-verde-vibracion.md)
 * y `PRYSI` (Polvo Respirable y Sílice, visto en la celda CÓDIGO de 3 Excel
 * reales: `20.07_PRYSI-01_...`, `20.07_PRYSI-05_...`, `02.01_PRYSI-02_...`).
 * El resto sigue la misma convención (siglas del nombre del agente) a falta de
 * un ejemplo real todavía.
 */
const PREFIJO_AGENTE_CV: Record<string, string> = {
  dosimetria: 'DOS',
  'vibracion cuerpo completo': 'VIBCC',
  'vibracion mano brazo': 'VIBMB',
  'polvo respirable y silice': 'PRYSI',
  'polvo inhalable total': 'POL',
  arsenico: 'ARS',
  'humos metalicos': 'HUM',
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
