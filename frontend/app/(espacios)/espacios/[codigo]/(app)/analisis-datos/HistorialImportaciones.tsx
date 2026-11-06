"use client";

import { useEffect, useState } from "react";
import { IconHistory, IconLoader2 } from "@tabler/icons-react";
import {
  obtenerHistorialImportaciones,
  type EliminacionImportacion,
} from "@/modules/monitoreo/analisis-datos.api";
import { getErrorMessage } from "@/lib/api";
import { DescargarOriginal } from "./DescargarOriginal";
import { btnSecundario } from "./ui";

export function HistorialImportaciones({ revision }: { revision: string }) {
  const [abierto, setAbierto] = useState(false);
  const [estado, setEstado] = useState<{
    revision: string;
    datos?: EliminacionImportacion[];
    error?: string;
  } | null>(null);
  useEffect(() => {
    if (!abierto) return;
    let vigente = true;
    obtenerHistorialImportaciones()
      .then((datos) => {
        if (vigente) setEstado({ revision, datos });
      })
      .catch((e) => {
        if (vigente)
          setEstado({
            revision,
            error: getErrorMessage(e, "No se pudo consultar el historial."),
          });
      });
    return () => {
      vigente = false;
    };
  }, [abierto, revision]);
  const actual = estado?.revision === revision ? estado : null;
  return (
    <section className="rounded-xl border border-[var(--lg-overlay-border)] p-3">
      <button
        type="button"
        className={btnSecundario}
        aria-expanded={abierto}
        onClick={() => setAbierto((v) => !v)}
      >
        <IconHistory size={16} /> Historial de eliminaciones
      </button>
      {abierto && (
        <div className="mt-3 text-[13px]">
          <p className="mb-3 text-[var(--lg-on-surface-variant)]">
            Últimas 100 eliminaciones. Los archivos originales se conservan como
            evidencia.
          </p>
          {!actual && (
            <p className="flex items-center gap-2">
              <IconLoader2 size={15} className="animate-spin" /> Cargando
              historial…
            </p>
          )}
          {actual?.error && (
            <p role="alert" className="text-red-600 dark:text-red-400">
              {actual.error}
            </p>
          )}
          {actual?.datos?.length === 0 && (
            <p>No hay importaciones eliminadas en este espacio.</p>
          )}
          {!!actual?.datos?.length && (
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead>
                  <tr className="border-b border-[var(--lg-overlay-border)]">
                    <th className="p-2">Archivo</th>
                    <th className="p-2">Eliminado por</th>
                    <th className="p-2">Fecha y hora (Lima)</th>
                    <th className="p-2">Evidencia</th>
                  </tr>
                </thead>
                <tbody>
                  {actual.datos.map((i) => (
                    <tr
                      key={i.id}
                      className="border-b border-[var(--lg-overlay-border)]"
                    >
                      <td className="break-words p-2">{i.nombreArchivo}</td>
                      <td className="p-2">
                        {i.usuario ?? i.usuarioId ?? "Usuario no disponible"}
                      </td>
                      <td className="whitespace-nowrap p-2">
                        {new Intl.DateTimeFormat("es-PE", {
                          dateStyle: "short",
                          timeStyle: "medium",
                          timeZone: "America/Lima",
                        }).format(new Date(i.fecha))}
                      </td>
                      <td className="p-2">
                        <DescargarOriginal
                          id={i.importacionId}
                          nombreArchivo={i.nombreArchivo}
                          disponible={i.originalDisponible}
                          sha256={i.originalSha256}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
