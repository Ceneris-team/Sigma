/** Patrones ILIKE sobre tipos_equipo.nombre según tipo de servicio comercial. */
export function patronesEquipoPorTipoServicio(tipoServicio: string): { etiqueta: string; patrones: string[] } {
  const t = tipoServicio.toLowerCase();
  if (t.includes('dosimet')) {
    return { etiqueta: 'Dosímetros', patrones: ['dosimet', 'dosímet'] };
  }
  if (t.includes('sonomet') || t.includes('ruido')) {
    return { etiqueta: 'Sonómetros', patrones: ['sonomet', 'decibel'] };
  }
  if (t.includes('ilumin')) {
    return { etiqueta: 'Luxómetros', patrones: ['lux', 'ilumin'] };
  }
  if (t.includes('radiaci') && t.includes('uv')) {
    return { etiqueta: 'Radiómetros UV', patrones: ['radiomet', 'uv'] };
  }
  if (t.includes('vibraci')) {
    return { etiqueta: 'Acelerómetros / Vibración', patrones: ['vibr', 'aceler'] };
  }
  if (t.includes('gases') || t.includes('químic') || t.includes('quimic')) {
    return { etiqueta: 'Equipos de gases', patrones: ['gas', 'detector'] };
  }
  if (t.includes('térmic') || t.includes('termic') || t.includes('calor')) {
    return { etiqueta: 'Equipos térmicos', patrones: ['term', 'wbgt', 'calor'] };
  }
  return { etiqueta: 'Equipos de monitoreo', patrones: ['dosimet', 'sonomet', 'lux'] };
}
