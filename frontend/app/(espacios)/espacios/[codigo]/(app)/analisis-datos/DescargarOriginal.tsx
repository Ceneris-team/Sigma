"use client";

import { useState } from "react";
import { IconDownload, IconLoader2 } from "@tabler/icons-react";
import { descargarOriginalImportacion } from "@/modules/monitoreo/analisis-datos.api";
import { getErrorMessage } from "@/lib/api";
import { btnEnlace } from "./ui";

export function DescargarOriginal({
  id,
  nombreArchivo,
  disponible,
  sha256,
}: {
  id: string;
  nombreArchivo: string;
  disponible: boolean;
  sha256?: string | null;
}) {
  const [descargando, setDescargando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function descargar() {
    setDescargando(true);
    setError(null);
    try {
      await descargarOriginalImportacion(id, nombreArchivo);
    } catch (e) {
      setError(getErrorMessage(e, "No se pudo descargar el original."));
    } finally {
      setDescargando(false);
    }
  }
  return (
    <div className="flex flex-col items-start gap-1">
      <button
        type="button"
        onClick={() => void descargar()}
        disabled={!disponible || descargando}
        aria-label={`Descargar original de ${nombreArchivo}`}
        className={`${btnEnlace} whitespace-nowrap disabled:opacity-50`}
        title={
          disponible
            ? `Archivo original sin modificaciones${sha256 ? ` · SHA-256: ${sha256}` : ""}`
            : "Esta importación es anterior a la conservación de originales. Vuelve a importar el archivo para conservarlo."
        }
      >
        {descargando ? (
          <IconLoader2 size={14} className="animate-spin" />
        ) : (
          <IconDownload size={14} />
        )}
        {descargando ? "Descargando…" : "Descargar original"}
      </button>
      {!disponible && (
        <span className="text-[11px] text-[var(--lg-on-surface-variant)]">
          Original no disponible
        </span>
      )}
      {error && (
        <span
          role="alert"
          className="max-w-xs text-[12px] text-red-600 dark:text-red-400"
        >
          {error}
        </span>
      )}
    </div>
  );
}
