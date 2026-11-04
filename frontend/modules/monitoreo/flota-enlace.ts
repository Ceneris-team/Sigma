import { rutaEspacio } from "../../lib/rutas-espacio";

/** Conserva el periodo completo y elige el gas con más alarmas del detector. */
export function enlaceSerieFlota(
  codigo: string,
  equipo: string,
  gas: string,
  desde: string,
  hasta: string,
): string {
  const filtros = new URLSearchParams({
    equipo,
    gas,
    desde: desde + "T00:00:00",
    hasta: hasta + "T23:59:59",
  });
  return rutaEspacio(codigo, "/analisis-datos") + "?" + filtros;
}
