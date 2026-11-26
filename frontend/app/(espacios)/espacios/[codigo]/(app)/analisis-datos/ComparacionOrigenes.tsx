"use client";

import { EChart } from "@/components/fichas-plantilla/EChart";
import type {
  HuecoCubierto,
  Serie,
} from "@/modules/monitoreo/analisis-datos.api";
import type { Tema } from "./grafico";
import {
  cadenciaFuente,
  colorFuente,
  opcionComparacion,
} from "./comparar-origenes";
import { ORIGEN, fmtEntero, fmtHora, fmtMinutos, gasLabel } from "./formato";
import { Aviso, Tarjeta } from "./ui";

/**
 * "Comparar orígenes": deshace a propósito la fusión de los exports para ver
 * qué trae cada archivo por separado.
 *
 * La pantalla normalmente muestra una sola serie, porque los 5 exports de
 * Blackline describen el mismo stream de sensores y se fusionan por lectura.
 * Aquí se separan: la curva de cada archivo y, debajo, qué aporta cada uno
 * —cuántas lecturas trae solo él y cada cuánto muestrea—. Es lo que contesta
 * "¿este valor lo dice el archivo, o lo dice el promedio del archivo?".
 */
export function ComparacionOrigenes({
  serie,
  tema,
}: {
  serie: Serie;
  tema: Tema;
}) {
  const fuentes = serie.fuentes;
  const conDatos = (serie.comparacion ?? []).filter((c) => c.puntos.length > 0);
  // Procedencia sembrada por la migración 0080: para lo importado antes solo
  // se pudo recuperar el archivo que quedó en `importacion_id`, así que todas
  // las lecturas aparecen como exclusivas aunque varios exports las trajeran.
  const sinSolape =
    fuentes.length > 1 && fuentes.every((f) => f.exclusivas === f.lecturas);

  if (fuentes.length === 0)
    return (
      <Tarjeta titulo="Comparar orígenes">
        <Aviso tono="info">
          No hay lecturas de {gasLabel(serie.gas)} en este rango, así que no hay
          archivos que comparar.
        </Aviso>
      </Tarjeta>
    );

  return (
    <Tarjeta
      titulo={`Comparar orígenes · ${gasLabel(serie.gas)}`}
      extra={
        <span className="text-[12px] text-[var(--lg-on-surface-variant)]">
          {fuentes.length === 1
            ? "1 archivo aporta esta serie"
            : `${fuentes.length} archivos aportan esta serie`}
        </span>
      }
    >
      <p className="mb-3 text-[13px] leading-relaxed text-[var(--lg-on-surface-variant)]">
        Normalmente los exports se fusionan en una sola serie, porque describen
        el mismo stream de sensores con distinto detalle. Aquí se dibuja cada
        uno por su cuenta: donde una curva va escalonada y otra sigue el
        contorno, el archivo plano está promediando lo que el otro registró.
      </p>

      {fuentes.length === 1 && (
        <Aviso tono="info">
          Esta serie viene de un solo archivo ({fuentes[0].nombreArchivo}), así
          que no hay con qué contrastarla. Sube otro export de la misma jornada
          para comparar.
        </Aviso>
      )}

      {conDatos.length > 0 && (
        <EChart option={opcionComparacion({ serie, tema })} alto={340} />
      )}

      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[560px] text-[12px]">
          <thead>
            <tr className="border-b border-[var(--lg-overlay-border)] text-left text-[10px] uppercase tracking-wide text-[var(--lg-on-surface-variant)]">
              <th className="py-1.5 pr-3 font-semibold">Archivo</th>
              <th className="py-1.5 pr-3 text-right font-semibold">Lecturas</th>
              <th className="py-1.5 pr-3 text-right font-semibold">
                Solo aquí
              </th>
              <th className="py-1.5 pr-3 font-semibold">Muestreo</th>
              <th className="py-1.5 font-semibold">Rango medido</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--lg-overlay-border)]">
            {fuentes.map((f, i) => (
              <tr key={f.importacionId}>
                <td className="py-1.5 pr-3">
                  <span className="flex items-center gap-2">
                    <span
                      aria-hidden
                      className="inline-block h-0.5 w-4 shrink-0 rounded"
                      style={{ backgroundColor: colorFuente(tema, i) }}
                    />
                    <span className="min-w-0 truncate font-medium text-[var(--lg-on-surface)]">
                      {f.nombreArchivo}
                    </span>
                    <span className="shrink-0 text-[var(--lg-on-surface-variant)]">
                      {ORIGEN[f.origen].nombre}
                    </span>
                  </span>
                </td>
                <td className="py-1.5 pr-3 text-right tabular-nums">
                  {fmtEntero(f.lecturas)}
                </td>
                <td className="py-1.5 pr-3 text-right tabular-nums">
                  {f.exclusivas === 0 ? (
                    <span className="text-[var(--lg-on-surface-variant)]">
                      — ninguna
                    </span>
                  ) : (
                    fmtEntero(f.exclusivas)
                  )}
                </td>
                <td className="py-1.5 pr-3 text-[var(--lg-on-surface-variant)]">
                  {cadenciaFuente(f)}
                </td>
                <td className="py-1.5 tabular-nums text-[var(--lg-on-surface-variant)]">
                  {f.desde && f.hasta
                    ? `${fmtHora(f.desde)} → ${fmtHora(f.hasta)}`
                    : "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p className="mt-2 text-[12px] text-[var(--lg-on-surface-variant)]">
        <b>Solo aquí</b> son las lecturas que no trae ningún otro archivo: es lo
        que se perdería al borrarlo. Borrar un archivo ya no se lleva lo que
        otro también contiene.
      </p>

      <HuecosCubiertos serie={serie} />

      {sinSolape && (
        <div className="mt-2">
          <Aviso tono="amber">
            Ningún archivo comparte lecturas con otro, lo que en exports de la
            misma jornada no es esperable: la procedencia solo se guarda desde
            que existe la tabla puente, y para lo importado antes se recuperó un
            único archivo por lectura. Vuelve a subir los exports para
            reconstruirla.
          </Aviso>
        </div>
      )}
    </Tarjeta>
  );
}

const hhmm = (iso: string) => iso.slice(11, 16);

/**
 * Los huecos que tiene un export por sí solo y que otro rellena. El Device
 * Log, por ejemplo, deja tramos de 10 a 30 min sin filas que el STEL.xlsx
 * cubre cada 5 min; sin esto, quien compara el gráfico con el Device Log cree
 * que la línea está inventada. Va aquí y no bajo cada gráfico porque solo
 * importa al mirar los archivos por separado.
 */
function HuecosCubiertos({ serie }: { serie: Serie }) {
  if (serie.huecosCubiertos.length === 0) return null;
  const porArchivo = new Map<string, HuecoCubierto[]>();
  for (const h of serie.huecosCubiertos)
    porArchivo.set(h.archivo, [...(porArchivo.get(h.archivo) ?? []), h]);

  return (
    <div className="mt-3 rounded-xl bg-[var(--lg-overlay-medium)] px-3 py-2 text-xs leading-relaxed text-[var(--lg-on-surface-variant)]">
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
            lecturas ({rango}):{" "}
            {tramos
              .map(
                (t) =>
                  `${hhmm(t.inicio)}→${hhmm(t.fin)} · ${fmtMinutos(Math.round(t.minutos))}`,
              )
              .join(", ")}
            . {cubren.length === 1 ? "El " : "Los archivos "}
            {cubren.map((a, i) => (
              <span key={a}>
                {i > 0 && (i === cubren.length - 1 ? " y " : ", ")}
                <Archivo nombre={a} />
              </span>
            ))}{" "}
            {cubren.length === 1 ? "sí trae" : "sí traen"} lecturas en{" "}
            {tramos.length === 1 ? "ese tramo" : "esos tramos"}, así que en la
            serie fusionada no hay hueco: la línea es medida. Por eso los tres
            son obligatorios al importar: cada uno cubre lo que a otro le falta.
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
