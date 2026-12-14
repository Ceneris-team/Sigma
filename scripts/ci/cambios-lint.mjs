/** Lee git diff --name-status -z, manteniendo el origen de los renombres.
 * Los nombres separados por NUL admiten espacios, tabuladores y Unicode.
 */
export function cambiosLint(salida) {
  const campos = salida.split('\0');
  if (campos.at(-1) === '') campos.pop();
  const cambios = [];
  for (let i = 0; i < campos.length;) {
    const estado = campos[i++];
    const anterior = campos[i++];
    if (!estado || !anterior) throw new Error('Salida de git diff incompleta');
    const renombrado = /^R\d+$/.test(estado);
    const archivo = renombrado ? campos[i++] : anterior;
    if (!archivo) throw new Error('Renombre sin destino en git diff');
    if (estado !== 'D') cambios.push({ archivo, anterior: renombrado ? anterior : archivo });
  }
  return cambios;
}
