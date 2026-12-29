const NUMERO_AGENTE: Record<string, string> = {
  'dosimetria': '01',
  'sonometria': '02',
  'vibracion mano brazo': '03',
  'vibracion mano-brazo': '03',
  'vibracion cuerpo completo': '04',
  'vibracion cuerpo entero': '04',
  'estres termico por frio': '05',
  'estres termico por calor': '06',
  'radiacion uv': '07',
  'iluminacion': '08',
  'particulas inhalables': '09',
  'particulas respirables': '10',
  'silice': '11',
  'gases': '12',
  'cov': '13',
  'humos metalicos': '14',
  'biologicos': '15',
  'f. disergonomicos': '16',
  'factores disergonomicos': '16',
  'f. psicosociales': '17',
  'factores psicosociales': '17',
  'uso de pantallas': '18',
  'uso de pantallas de visualizacion': '18',
};

function normalizarNombre(nombre: string): string {
  return nombre
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim();
}

export function numeroAgente(nombreAgente: string): string {
  const normalizado = normalizarNombre(nombreAgente);

  const numero = NUMERO_AGENTE[normalizado];
  if (numero) return numero;

  for (const [key, val] of Object.entries(NUMERO_AGENTE)) {
    if (normalizado.includes(key)) return val;
  }

  return '00';
}

/** Serie propia de una variante dentro del agente; vacía si usa la general. */
export function subtipoCodigoFicha(
  nombreAgente: string,
  datosAgente: unknown,
): string {
  const datos = (datosAgente ?? {}) as Record<string, unknown>;
  if (nombreAgente === 'Biológicos')
    return datos['tipoBiologico'] === 'aire' ? 'AMB' : 'SUP';
  if (
    nombreAgente === 'F. Disergonómicos' &&
    datos['tipoDisergonomico'] === 'pantallas'
  )
    return 'PVD';
  return '';
}

/**
 * Extrae el número de proyecto (2 dígitos) de un código con formato
 * `GLO.SM.NN-...`. Si no coincide, devuelve '01' por defecto.
 */
export function numeroProyectoDeCodigo(codigo: string | null | undefined): string {
  const m = codigo?.match(/^GLO\.SM\.(\d{2})-/);
  return m ? m[1] : '01';
}

/**
 * Reconoce un código de evaluación con el formato vigente
 * `GLO.SM.{proyecto}-{agente}-{año}[-{subtipo}]-{correlativo}`.
 *
 * Sirve para detectar códigos heredados de esquemas anteriores (`SM-DOS-0020-2026`,
 * `DOS-SM-0020`, `SM-0009-DOS-001`) y poder recalcularlos.
 */
export const FORMATO_CODIGO_VIGENTE = /^GLO\.SM\.\d{2}-\d{2}-\d{2}(?:-[A-Z]{2,4})?-\d{3}$/;

/** Código del encabezado de la ficha: `GLO.SM.{proyecto}-{agente}-{año}`. */
export function codigoInformePorAgente(
  nombreAgente: string,
  numeroProyecto = '01',
): string {
  const yy = String(new Date().getFullYear()).slice(-2);
  return `GLO.SM.${numeroProyecto}-${numeroAgente(nombreAgente)}-${yy}`;
}
