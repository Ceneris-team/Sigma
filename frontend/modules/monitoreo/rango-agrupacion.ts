/** SS-18 / DEF-48: la agrupación selecciona días de inicio, no instantes. */
export function fechasCalendarioDeJornadas<T extends { desde: string; hasta: string }>(params: T): T {
  const fechaLocal = (valor: string) => {
    // datetime-local del filtro. No convertir a Date/UTC: podría cambiar el día.
    const coincidencia = /^(\d{4}-\d{2}-\d{2})T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,3})?)?$/.exec(valor);
    return coincidencia?.[1] ?? valor;
  };
  return { ...params, desde: fechaLocal(params.desde), hasta: fechaLocal(params.hasta) };
}
