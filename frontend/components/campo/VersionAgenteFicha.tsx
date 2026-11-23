"use client";
import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { apiFetch, getErrorMessage } from "@/lib/api";
interface Definicion {
  nombre?: string;
  descripcion?: string;
  version?: number;
  autor?: string;
  publicadaEn?: string;
  origen?: string;
  metaPuntosPorDia?: number;
  tipoReferencia?: string;
}
export function VersionAgenteFicha() {
  const params = useSearchParams();
  const id = params.get("ficha_id");
  const [estado, setEstado] = useState<{
    id: string;
    def: Definicion | null;
    error: string;
  } | null>(null);
  useEffect(() => {
    if (!id) return;
    let vigente = true;
    apiFetch<{ agenteDefinicion: Definicion }>(
      `/monitoreo/fichas/${encodeURIComponent(id)}`,
    )
      .then((f) => {
        if (vigente) setEstado({ id, def: f.agenteDefinicion, error: "" });
      })
      .catch((e) => {
        if (vigente)
          setEstado({
            id,
            def: null,
            error: getErrorMessage(
              e,
              "No se pudo consultar la versión del agente.",
            ),
          });
      });
    return () => {
      vigente = false;
    };
  }, [id]);
  if (!id) return null;
  const d = estado?.id === id ? estado.def : null;
  return (
    <aside
      aria-label="Versión del agente de esta ficha"
      className="m-4 rounded-xl border border-[var(--lg-overlay-border)] bg-[var(--lg-surface-container)] p-4 text-sm text-[var(--lg-on-surface)]"
    >
      {!d ? (
        <p role="status">
          {estado?.id === id && estado.error
            ? estado.error
            : "Consultando definición de la ficha…"}
        </p>
      ) : (
        <details>
          <summary className="cursor-pointer font-semibold">
            {d.nombre} · Versión de agente {d.version}
          </summary>
          <p className="mt-2">
            {d.autor} ·{" "}
            {d.publicadaEn
              ? new Date(d.publicadaEn).toLocaleString("es-PE", {
                  timeZone: "America/Lima",
                })
              : "Fecha no disponible"}
          </p>
          <p className="mt-2">{d.descripcion || "Sin descripción."}</p>
          <p className="mt-2 text-xs">
            Esta ficha conserva la definición original. Las publicaciones nuevas
            no cambian sus datos.
          </p>
          {d.origen === "linea_base" && (
            <p className="mt-2 text-xs">
              Línea base registrada al activar el versionado. No reconstruye
              definiciones anteriores.
            </p>
          )}
        </details>
      )}
    </aside>
  );
}
