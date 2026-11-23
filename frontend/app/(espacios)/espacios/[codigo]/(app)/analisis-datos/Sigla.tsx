"use client";

import { Ayuda } from "./Glosario";
import {
  SIGLAS,
  nombreSigla,
  type ClaveSigla,
  type DefinicionSigla,
} from "./siglas";

export { nombreSigla, type ClaveSigla } from "./siglas";

/**
 * Sigla con su nombre simple delante y la definición al pasar el mouse (o con
 * foco de teclado / toque). `corta` deja solo la sigla subrayada para tablas
 * estrechas donde el nombre completo ya se leyó cerca; la definición sigue ahí.
 */
export function Sigla({
  s,
  corta = false,
  enFrase = false,
}: {
  s: ClaveSigla;
  corta?: boolean;
  /** A media oración: «el promedio de la jornada (TWA)», con minúscula. */
  enFrase?: boolean;
}) {
  const d: DefinicionSigla = SIGLAS[s];
  return (
    <Ayuda
      termino={{
        clave: `sigla-${s}`,
        titulo: nombreSigla(s),
        que: (
          <>
            {d.definicion}
            {d.original && (
              <span className="mt-1 block text-[11px] text-[var(--lg-on-surface-variant)]">
                {s}: del inglés «{d.original}».
              </span>
            )}
          </>
        ),
      }}
    >
      {corta ? s : nombreSigla(s, { enFrase })}
    </Ayuda>
  );
}
