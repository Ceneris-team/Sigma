"use client";

import { Aviso, Colapsable } from "./ui";
import {
  agruparAvisos,
  tituloAgrupados,
  type AvisoCalidad,
} from "./avisos-calidad";

/**
 * HU-11 (SIG-615): pinta como mucho dos avisos, los más graves, y pliega el
 * resto bajo «N observaciones de calidad del dato». Nada se pierde: al
 * desplegarlo aparecen con su mismo color y texto.
 */
export function AvisosAgrupados({
  avisos,
}: {
  /** Los `false` son avisos que no aplican: se descartan (`cond && {…}`). */
  avisos: Array<AvisoCalidad<React.ReactNode> | false>;
}) {
  const activos = avisos.filter(
    (a): a is AvisoCalidad<React.ReactNode> => a !== false,
  );
  if (activos.length === 0) return null;
  const { visibles, agrupados } = agruparAvisos(activos);
  return (
    <section aria-label="Avisos sobre los datos" className="flex flex-col gap-2" data-testid="avisos-calidad">
      <h3 className="text-sm font-semibold text-[var(--lg-on-surface)]">
        Avisos sobre los datos ({activos.length})
      </h3>
      <p className="text-xs text-[var(--lg-on-surface-variant)]">
        Revisa estos avisos antes de interpretar los resultados. Los más importantes aparecen primero.
      </p>
      {visibles.map((a) => (
        <Aviso key={a.clave} tono={a.tono}>
          {a.contenido}
        </Aviso>
      ))}
      {agrupados.length > 0 && (
        <div className="rounded-xl border border-[var(--lg-overlay-border)] px-3 py-2">
          <Colapsable titulo={tituloAgrupados(agrupados.length)}>
            <div className="flex flex-col gap-2">
              {agrupados.map((a) => (
                <Aviso key={a.clave} tono={a.tono}>
                  {a.contenido}
                </Aviso>
              ))}
            </div>
          </Colapsable>
        </div>
      )}
    </section>
  );
}
