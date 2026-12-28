/** SS-18 / DEF-48: la agrupación selecciona días de inicio, no instantes. */
export function fechasCalendarioDeJornadas<T extends { desde: string; hasta: string }>(params: T): T {
  const fechaLocal = (valor: string) => {
    // datetime-local del filtro. No convertir a Date/UTC: podría cambiar el día.
    const coincidencia = /^(\d{4}-\d{2}-\d{2})T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,3})?)?$/.exec(valor);
    return coincidencia?.[1] ?? valor;
  };
  return { ...params, desde: fechaLocal(params.desde), hasta: fechaLocal(params.hasta) };
}

const DIAS_POR_PAGINA = 93;
const DIA_MS = 86_400_000;

/** Página cero = fechas más recientes. UTC solo sirve para contar días de calendario. */
export function paginaDeJornadas(inicio: string, fin: string, indice = 0) {
  const { desde, hasta } = fechasCalendarioDeJornadas({ desde: inicio, hasta: fin });
  const fecha = (ms: number) => new Date(ms).toISOString().slice(0, 10);
  const primerDia = Date.parse(desde + 'T00:00:00Z');
  const ultimoDia = Date.parse(hasta + 'T00:00:00Z');
  if (!Number.isFinite(primerDia) || !Number.isFinite(ultimoDia) ||
      fecha(primerDia) !== desde || fecha(ultimoDia) !== hasta ||
      desde.startsWith('0000-') || hasta.startsWith('0000-') || primerDia > ultimoDia) {
    return { desde, hasta, paginas: 1 };
  }
  const dias = (ultimoDia - primerDia) / DIA_MS + 1;
  const paginas = Math.ceil(dias / DIAS_POR_PAGINA);
  const pagina = Math.max(0, Math.min(indice, paginas - 1));
  const final = ultimoDia - pagina * DIAS_POR_PAGINA * DIA_MS;
  const inicial = Math.max(primerDia, final - (DIAS_POR_PAGINA - 1) * DIA_MS);
  return { desde: fecha(inicial), hasta: fecha(final), paginas };
}
