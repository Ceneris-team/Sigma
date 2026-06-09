/** Plantillas FICHA DE CAMPO disponibles por agente de monitoreo. */
export type PlantillaFichaCampo = 'dosimetria' | 'agentes_quimicos' | 'sonometria';

function normalizarNombreAgente(nombre: string): string {
  return nombre
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

export function plantillaFichaCampoPorAgente(nombre: string): PlantillaFichaCampo | null {
  const n = normalizarNombreAgente(nombre);
  if (n.includes('dosimet')) return 'dosimetria';
  if (n.includes('sonomet')) return 'sonometria';
  if (
    n.includes('silice') ||
    n.includes('particulas respirables') ||
    n.includes('particulas inhalables')
  ) {
    return 'agentes_quimicos';
  }
  return null;
}

export function agenteSoportaFichaCampo(nombre: string): boolean {
  return plantillaFichaCampoPorAgente(nombre) !== null;
}
