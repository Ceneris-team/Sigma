import type { FichaGuardada } from '@/app/(espacios)/espacios/[codigo]/(app)/campo/useCargarBorrador';

/**
 * Reconstruye la ficha "tal como quedó" en una etapa (campo / oficina) a
 * partir del snapshot congelado que guarda el backend.
 *
 * El snapshot es `datosAgente` de esa etapa **más** una clave reservada
 * `__ficha` con las columnas de la propia fila `fichas_monitoreo` que el
 * formulario también rehidrata (fecha, horas, colaborador evaluado,
 * Min/Máx/Pico/TWA, notas). Sin ese añadido, el visor de Versiones mostraba
 * esas columnas **en vivo**: "Versión de campo" enseñaba lo que oficina o
 * gabinete escribió después. Ver `backend/.../snapshot-version-plantilla.util.ts`,
 * que es quien lo construye.
 *
 * ⚠ Las cadenas guardadas antes de ese cambio no traen `__ficha`; para ellas
 * se devuelven las columnas de fila en vivo, que es el comportamiento que ya
 * tenían. No hay forma de reconstruir un valor que nunca se guardó.
 */
export function aplicarSnapshotVersionPlantilla(
  ficha: FichaGuardada,
  snapshot: Record<string, unknown>,
): FichaGuardada {
  const { __ficha: campos, ...datosAgente } = snapshot;
  const columnasFila = campos && typeof campos === 'object' ? (campos as Record<string, unknown>) : {};
  return { ...ficha, ...columnasFila, datosAgente };
}
