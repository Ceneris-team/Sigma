/** Sitúa una ayuda dentro del área visible, incluso con zoom o teclado móvil. */
export function posicionAyuda(
  ancla: { left: number; top: number; bottom: number },
  contenido: { width: number; height: number },
  vista: { width: number; height: number; left?: number; top?: number },
) {
  const margen = 8,
    separacion = 6;
  const izquierda = (vista.left ?? 0) + margen;
  const arriba = (vista.top ?? 0) + margen;
  const derecha = (vista.left ?? 0) + vista.width - margen;
  const abajo = (vista.top ?? 0) + vista.height - margen;
  const width = Math.max(1, Math.min(contenido.width, derecha - izquierda));
  const inferior = Math.max(0, abajo - ancla.bottom - separacion);
  const superior = Math.max(0, ancla.top - separacion - arriba);
  const haciaArriba = inferior < contenido.height && superior > inferior;
  const maxHeight = Math.max(
    1,
    Math.min(abajo - arriba, haciaArriba ? superior : inferior),
  );
  const height = Math.min(contenido.height, maxHeight);
  return {
    left: Math.max(izquierda, Math.min(ancla.left - margen, derecha - width)),
    top: Math.max(
      arriba,
      Math.min(
        haciaArriba
          ? ancla.top - separacion - height
          : ancla.bottom + separacion,
        abajo - height,
      ),
    ),
    width,
    maxHeight,
    lado: haciaArriba ? "arriba" : "abajo",
  };
}
