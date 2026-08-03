/** Plantillas FICHA DE CAMPO disponibles por agente de monitoreo. */
export type PlantillaFichaCampo =
  | 'dosimetria'
  | 'agentes_quimicos'
  | 'humos_metalicos'
  | 'gases'
  | 'biologicos'
  | 'estres_termico_calor'
  | 'sonometria'
  | 'vibracion_mano_brazo'
  | 'vibracion_cuerpo_completo'
  | 'factores_disergonomicos'
  | 'factores_psicosociales'
  | 'iluminacion'
  | 'radiacion_uv'
  | 'uso_pantallas'
  | 'estres_termico_frio';

/** Roles que firman una ficha de campo, en el mismo orden que las columnas del PDF
 *  (Colaborador → Monitorista → Jefe SSOMAC / Supervisor).
 *
 *  `soma` queda deliberadamente fuera: es un rol legacy que el panel de captura
 *  nunca guarda — el Jefe SSOMAC siempre se firma como `cliente` —, así que sus
 *  filas quedan vacías y no corresponden a ninguna firma real de la ficha. */
export type RolFirmaFichaCampo = 'trabajador_evaluado' | 'monitorista' | 'cliente';

export const ROLES_FIRMA_FICHA_CAMPO: readonly RolFirmaFichaCampo[] = [
  'trabajador_evaluado',
  'monitorista',
  'cliente',
] as const;

export function requiereFirmaMonitoristaPlantilla(plantilla: PlantillaFichaCampo | null): boolean {
  return (
    plantilla === 'dosimetria' ||
    plantilla === 'agentes_quimicos' ||
    plantilla === 'humos_metalicos' ||
    plantilla === 'gases' ||
    plantilla === 'biologicos' ||
    plantilla === 'estres_termico_calor' ||
    plantilla === 'sonometria' ||
    plantilla === 'vibracion_mano_brazo' ||
    plantilla === 'vibracion_cuerpo_completo' ||
    plantilla === 'factores_psicosociales' ||
    plantilla === 'iluminacion' ||
    plantilla === 'radiacion_uv' ||
    plantilla === 'uso_pantallas' ||
    plantilla === 'estres_termico_frio'
  );
}

/** En ficha de campo: si hay colaborador evaluado, factores disergonómicos no piden firma de monitorista. */
export function requiereFirmaMonitoristaEnFicha(
  plantilla: PlantillaFichaCampo | null,
  sinColaborador: boolean,
): boolean {
  if (!plantilla) return false;
  if (plantilla === 'factores_disergonomicos' && !sinColaborador) return false;
  return requiereFirmaMonitoristaPlantilla(plantilla);
}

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
  if (n.includes('vibracion mano brazo') || n.includes('vibracion mano-brazo')) {
    return 'vibracion_mano_brazo';
  }
  if (n.includes('vibracion cuerpo completo') || n.includes('vibracion cuerpo entero')) {
    return 'vibracion_cuerpo_completo';
  }
  if (n.includes('humos metalicos') || n.includes('humos met')) {
    return 'humos_metalicos';
  }
  if (n.includes('cov')) {
    return 'gases';
  }
  if (n === 'gases' || n.includes('gases')) {
    return 'gases';
  }
  if (n.includes('biolog')) {
    return 'biologicos';
  }
  if (n.includes('estres termico') && n.includes('calor')) {
    return 'estres_termico_calor';
  }
  if (n.includes('estres termico') && (n.includes('frio') || n.includes('frío'))) {
    return 'estres_termico_frio';
  }
  if (n.includes('disergon')) {
    return 'factores_disergonomicos';
  }
  if (n.includes('psicosocial')) {
    return 'factores_psicosociales';
  }
  if (n.includes('iluminacion')) {
    return 'iluminacion';
  }
  if (n.includes('radiacion') && n.includes('uv')) {
    return 'radiacion_uv';
  }
  if (n.includes('pantalla') || n.includes('pantallas')) {
    return 'uso_pantallas';
  }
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
