"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { rutaEspacio } from "@/lib/rutas-espacio";
import type { Detector } from "./analisis-datos.api";

export function AvisoDetector({
  detector,
  mostrarCatalogo = true,
}: {
  detector: Detector | null | undefined;
  mostrarCatalogo?: boolean;
}) {
  const { codigo } = useParams<{ codigo: string }>();
  if (!detector) return null;
  return (
    <section
      aria-label="Estado del detector"
      className="flex flex-col gap-2 text-sm"
    >
      <p className="text-[var(--lg-on-surface-variant)]">
        Detector {detector.serie} · {detector.marca ?? "Marca pendiente"} ·{" "}
        {detector.modelo ?? "Modelo pendiente"} · Último bump:{" "}
        {detector.ultimoBump?.replace("T", " ") ?? "Sin registro"}
      </p>
      {(detector.estado === "vencida" ||
        detector.estado === "sin_certificado") && (
        <div
          role="alert"
          className={`rounded-lg border px-4 py-3 ${detector.estado === "vencida" ? "border-red-500/40 bg-red-500/10 text-red-700 dark:text-red-300" : "border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300"}`}
        >
          {detector.estado === "vencida"
            ? `Calibración vencida desde ${detector.fechaVencimiento}.`
            : "El detector no tiene una vigencia de calibración registrada."}{" "}
          El estado corresponde a la fecha actual; no modifica las mediciones
          históricas.{" "}
          {mostrarCatalogo && (
            <Link
              className="underline underline-offset-2"
              href={rutaEspacio(codigo, "/analisis-datos/detectores")}
            >
              Revisar catálogo
            </Link>
          )}
        </div>
      )}
    </section>
  );
}
