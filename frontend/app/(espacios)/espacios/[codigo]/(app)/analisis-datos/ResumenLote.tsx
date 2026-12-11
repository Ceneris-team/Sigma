"use client";

import type { ArchivoLote } from "@/modules/monitoreo/analisis-datos.api";
import { TIPO_EXPORT, fmtEntero } from "./formato";

/**
 * Qué hizo cada archivo del lote. Una línea por archivo, porque los cinco
 * exports de Blackline no hacen lo mismo y el recuento global no lo explica:
 * dos de ellos no dejan ninguna lectura a propósito —traen los límites del
 * equipo, no la serie— y sin decirlo parecería que fallaron.
 *
 * Son `span` en bloque y no una lista porque el aviso que lo envuelve es un
 * párrafo: un `<ul>` dentro de un `<p>` no es HTML válido.
 */
export function ResumenLote({ archivos }: { archivos: ArchivoLote[] }) {
  return (
    <span className="grid gap-1.5">
      {archivos.map((a) => (
        <span key={a.nombreArchivo} className="block">
          <span className="font-medium text-[var(--lg-on-surface)]">
            {a.nombreArchivo}
          </span>
          {a.error ? (
            <> — {a.error}</>
          ) : a.importacion ? (
            <>
              {a.tipoExport !== "desconocido" && a.tipoExport !== "crowcon" && (
                <> · {TIPO_EXPORT[a.tipoExport].nombre}</>
              )}
              {" — "}
              {a.importacion.filasImportadas > 0 ? (
                <>
                  {fmtEntero(a.importacion.filasImportadas)} lecturas nuevas de{" "}
                  {fmtEntero(a.importacion.filasTotal)} filas
                  {a.importacion.filasDuplicadas > 0 && (
                    <>
                      {" · "}
                      {fmtEntero(a.importacion.filasDuplicadas)} ya estaban
                    </>
                  )}
                  .
                </>
              ) : (
                (a.nota ?? "sin lecturas nuevas.")
              )}
              {a.importacion.filasImportadas > 0 && a.nota && <span className="mt-1 block text-[var(--lg-on-surface-variant)]">{a.nota}</span>}
            </>
          ) : null}
        </span>
      ))}
    </span>
  );
}
