"use client";

import type {
  Hueco,
  HuecoCubierto,
  Serie,
} from "@/modules/monitoreo/analisis-datos.api";
import { fmtDia, fmtMinutos } from "./formato";

/**
 * Los tramos sin ninguna lectura, dichos con palabras bajo el gráfico. En el
 * gráfico son una franja gris; aquí va cuánto duró cada uno, si el equipo
 * estaba apagado o encendido sin grabar, y en qué archivos se comprobó que no
 * hay nada. Responde lo que preguntó Sigma (24-09-2026) sobre lo que pasa
 * entre lectura y lectura: en estos tramos la respuesta honesta es que no se
 * sabe, y la pantalla tiene que decirlo en vez de unir los puntos.
 */

const MAX_FILAS = 8;

const hhmm = (iso: string) => iso.slice(11, 16);

/**
 * Archivos cuyo periodo abarca el hueco: los que deberían tener lecturas ahí
 * y no las tienen. Es "dónde se encontró" el hueco.
 */
function archivosQueLoCubren(serie: Serie, h: Hueco): string[] {
  return serie.fuentes
    .filter(
      (f) =>
        f.desde !== null &&
        f.hasta !== null &&
        f.desde <= h.inicio &&
        f.hasta >= h.fin,
    )
    .map((f) => f.nombreArchivo);
}

export function AvisoHuecos({ serie }: { serie: Serie }) {
  const huecos = serie.huecos;
  if (huecos.length === 0) return null;
  const variosDias =
    new Set(huecos.flatMap((h) => [h.inicio.slice(0, 10), h.fin.slice(0, 10)]))
      .size > 1;
  const encendido = huecos.filter((h) => !h.apagado).length;
  const total = huecos.reduce((s, h) => s + h.minutos, 0);

  return (
    <div className="mt-3 rounded-xl border border-[var(--lg-overlay-border)] p-3 text-xs leading-relaxed text-[var(--lg-on-surface-variant)]">
      <p className="text-[var(--lg-on-surface)]">
        <b>
          {huecos.length === 1 ? "Hay un tramo" : `Hay ${huecos.length} tramos`}{" "}
          de más de 10 minutos sin ninguna lectura
        </b>{" "}
        ({fmtMinutos(Math.round(total))} en total). Son las franjas grises del
        gráfico: ahí la línea medida se corta y la línea gris punteada solo une
        los dos extremos. No es una medición: no se sabe qué concentración hubo,
        y ese tramo no entra en el STEL ni en el TWA.
      </p>
      <ul className="mt-2 flex flex-col divide-y divide-[var(--lg-overlay-border)]">
        {huecos.slice(0, MAX_FILAS).map((h) => {
          const archivos = archivosQueLoCubren(serie, h);
          return (
            <li key={h.inicio} className="py-1.5">
              <span className="tabular-nums text-[var(--lg-on-surface)]">
                {variosDias && `${fmtDia(h.inicio)} · `}
                {hhmm(h.inicio)} → {hhmm(h.fin)} ·{" "}
                <b>{fmtMinutos(Math.round(h.minutos))}</b>
              </span>{" "}
              ·{" "}
              {h.apagado
                ? "el detector estaba apagado"
                : "el detector estaba encendido pero no grabó"}
              <br />
              {archivos.length > 0 ? (
                <>
                  Revisado en{" "}
                  {archivos.length === 1 ? "el archivo" : "los archivos"}{" "}
                  {archivos.map((a, i) => (
                    <span key={a}>
                      {i > 0 && (i === archivos.length - 1 ? " y " : ", ")}
                      <code className="rounded bg-[var(--lg-overlay-medium)] px-1 py-0.5 text-[10px]">
                        {a}
                      </code>
                    </span>
                  ))}
                  : {archivos.length === 1 ? "no trae" : "ninguno trae"}{" "}
                  lecturas en ese horario.
                </>
              ) : (
                "Ninguno de los archivos importados trae lecturas en ese horario."
              )}
            </li>
          );
        })}
      </ul>
      {huecos.length > MAX_FILAS && (
        <p className="mt-1">… y {huecos.length - MAX_FILAS} tramos más.</p>
      )}
      {encendido > 0 && (
        <p className="mt-2">
          Si el detector estaba encendido, primero revisa que se hayan subido
          los cinco archivos: el Device Log solo tiene tramos de hasta 30 min
          sin nada que el STEL.xlsx sí cubre. Si ya están los cinco, lo más
          probable es que el equipo se quedara sin señal. El export no dice qué
          pasó en esos minutos, ni siquiera si hubo alarma: conviene preguntarle
          al trabajador qué hacía en ese horario y anotarlo en la justificación
          de la hora.
        </p>
      )}
    </div>
  );
}

/**
 * Aclaración para quien abre un archivo suelto: los huecos que tiene un export
 * por sí solo y que otro rellena. El Device Log, por ejemplo, deja tramos de
 * 10 a 30 min sin filas que el STEL.xlsx cubre cada 5 min; sin esto, quien
 * compara el gráfico con el Device Log cree que la línea está inventada.
 * `compacto` es la versión de una línea para los gráficos pequeños.
 */
export function AclaracionCobertura({
  serie,
  compacto = false,
}: {
  serie: Serie;
  compacto?: boolean;
}) {
  if (serie.huecosCubiertos.length === 0) return null;
  const porArchivo = new Map<string, HuecoCubierto[]>();
  for (const h of serie.huecosCubiertos)
    porArchivo.set(h.archivo, [...(porArchivo.get(h.archivo) ?? []), h]);

  return (
    <div
      className={`${compacto ? "mt-2" : "mt-3"} rounded-xl bg-[var(--lg-overlay-medium)] px-3 py-2 text-xs leading-relaxed text-[var(--lg-on-surface-variant)]`}
    >
      {[...porArchivo].map(([archivo, tramos]) => {
        const cubren = [...new Set(tramos.flatMap((t) => t.cubiertoPor))];
        const mins = tramos.map((t) => Math.round(t.minutos));
        const rango =
          Math.min(...mins) === Math.max(...mins)
            ? fmtMinutos(mins[0])
            : `de ${Math.min(...mins)} a ${fmtMinutos(Math.max(...mins))}`;
        return (
          <p key={archivo} className="py-0.5">
            <b className="text-[var(--lg-on-surface)]">Aclaración:</b> el{" "}
            <Archivo nombre={archivo} /> por sí solo deja{" "}
            {tramos.length === 1 ? "un tramo" : `${tramos.length} tramos`} sin
            lecturas ({rango})
            {!compacto && (
              <>
                {": "}
                {tramos
                  .map(
                    (t) =>
                      `${hhmm(t.inicio)}→${hhmm(t.fin)} · ${fmtMinutos(Math.round(t.minutos))}`,
                  )
                  .join(", ")}
              </>
            )}
            . {cubren.length === 1 ? "El " : "Los archivos "}
            {cubren.map((a, i) => (
              <span key={a}>
                {i > 0 && (i === cubren.length - 1 ? " y " : ", ")}
                <Archivo nombre={a} />
              </span>
            ))}{" "}
            {cubren.length === 1 ? "sí trae" : "sí traen"} lecturas en{" "}
            {tramos.length === 1 ? "ese tramo" : "esos tramos"}, así que aquí no
            hay hueco: la línea es medida.
            {!compacto &&
              " Por eso conviene subir los cinco archivos juntos: cada uno cubre lo que a otro le falta."}
          </p>
        );
      })}
    </div>
  );
}

function Archivo({ nombre }: { nombre: string }) {
  return (
    <code className="rounded bg-[var(--lg-overlay-medium)] px-1 py-0.5 text-[10px] text-[var(--lg-on-surface)]">
      {nombre}
    </code>
  );
}
