"use client";
import "@/components/espacios/ui/dialog.css";

import { useEffect } from "react";
import { createPortal } from "react-dom";
import { IconAlertTriangle, IconX } from "@tabler/icons-react";
import type { AlertaImportacion } from "@/modules/monitoreo/analisis-datos.api";
import { fmtEntero, fmtHora, fmtValor, gasLabel } from "./formato";
import { btnPrimario, btnSecundario } from "./ui";

/**
 * Ventana emergente que aparece justo después de importar un archivo cuando
 * alguna de sus series salió de los límites del gas. Es el único aviso que
 * interrumpe: el resto de la pantalla usa el banner y la tabla.
 */
export function ModalAlertaImportacion({
  subtitulo,
  alertas,
  onVerSerie,
  onCerrar,
}: {
  /** De dónde salieron: el nombre del archivo, o el recuento del lote. */
  subtitulo: string;
  alertas: AlertaImportacion[];
  onVerSerie: (a: AlertaImportacion) => void;
  onCerrar: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCerrar();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCerrar]);

  if (alertas.length === 0) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[500] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
      onClick={onCerrar}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="alerta-importacion-titulo"
        onClick={(e) => e.stopPropagation()}
        data-tone="danger"
        className="sigma-dialog relative w-full max-w-lg overflow-hidden rounded-2xl border p-6 shadow-2xl"
      >
        <button
          type="button"
          onClick={onCerrar}
          aria-label="Cerrar"
          className="absolute right-3 top-3 rounded-md p-1 text-[var(--lg-on-surface-variant)] hover:bg-[var(--lg-overlay-medium)] hover:text-[var(--lg-on-surface)]"
        >
          <IconX size={16} />
        </button>

        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-red-500/15 text-red-600 dark:text-red-300">
            <IconAlertTriangle size={20} />
          </span>
          <div className="min-w-0">
            <h2
              id="alerta-importacion-titulo"
              className="text-[15px] font-semibold text-red-700 dark:text-red-300"
            >
              Alerta: lecturas fuera de límite
            </h2>
            <p className="mt-0.5 truncate text-[12px] text-[var(--lg-on-surface-variant)]">
              {subtitulo}
            </p>
          </div>
        </div>

        <p className="mt-4 text-[13px] text-[var(--lg-on-surface-variant)]">
          El archivo importado contiene lecturas por fuera de los límites
          configurados. Revisa la serie y anota la justificación de cada hora
          afectada.
        </p>

        <ul className="mt-4 divide-y divide-[var(--lg-overlay-border)] border-y border-[var(--lg-overlay-border)]">
          {alertas.map((a) => (
            <li
              key={`${a.equipo}|${a.gas}`}
              className="flex items-start gap-3 py-3 text-[13px]"
            >
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-[var(--lg-on-surface)]">
                  {gasLabel(a.gas)}
                  <span className="ml-2 font-normal text-[var(--lg-on-surface-variant)]">
                    {a.equipo}
                  </span>
                </p>
                <p className="mt-0.5 text-[var(--lg-on-surface-variant)]">
                  {a.bajoLimite > 0 && (
                    <>
                      Mínimo{" "}
                      <b className="text-red-600 dark:text-red-300">
                        {fmtValor(a.minimo.valor)} {a.unidad}
                      </b>{" "}
                      el {fmtHora(a.minimo.hora)} (límite inferior{" "}
                      {fmtValor(a.limiteInferior)}) · {fmtEntero(a.bajoLimite)}{" "}
                      {a.bajoLimite === 1 ? "lectura" : "lecturas"} por debajo.
                    </>
                  )}
                  {a.bajoLimite > 0 && a.sobreLimite > 0 && <br />}
                  {a.sobreLimite > 0 && (
                    <>
                      Máximo{" "}
                      <b className="text-red-600 dark:text-red-300">
                        {fmtValor(a.maximo.valor)} {a.unidad}
                      </b>{" "}
                      el {fmtHora(a.maximo.hora)} (límite superior{" "}
                      {fmtValor(a.limiteSuperior)}) · {fmtEntero(a.sobreLimite)}{" "}
                      {a.sobreLimite === 1 ? "lectura" : "lecturas"} por encima.
                    </>
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onVerSerie(a)}
                className={`${btnSecundario} shrink-0`}
              >
                Ver serie
              </button>
            </li>
          ))}
        </ul>

        <div className="mt-5 flex justify-end">
          <button type="button" onClick={onCerrar} className={btnPrimario}>
            Entendido
          </button>
        </div>
      </div>
    </div>,
    document.getElementById('operacion-portales') ?? document.body,
  );
}
