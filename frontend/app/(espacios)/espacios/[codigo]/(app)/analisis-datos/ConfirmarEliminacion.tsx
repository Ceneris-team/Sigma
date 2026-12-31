"use client";
import "@/components/espacios/ui/dialog.css";

import { useEffect, useId, useRef } from "react";
import { createPortal } from "react-dom";
import {
  IconFileSpreadsheet,
  IconLoader2,
  IconShieldCheck,
  IconTrash,
  IconX,
} from "@tabler/icons-react";
import { btnSecundario } from "./ui";

export function ConfirmarEliminacion({
  nombreArchivo,
  cantidad,
  eliminando,
  error,
  onCerrar,
  onConfirmar,
}: {
  nombreArchivo?: string;
  cantidad: number;
  eliminando: boolean;
  error: string | null;
  onCerrar: () => void;
  onConfirmar: () => void;
}) {
  const titulo = useId();
  const descripcion = useId();
  const panel = useRef<HTMLDivElement>(null);
  const cancelar = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const anterior = document.activeElement as HTMLElement | null;
    const scroll = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    cancelar.current?.focus();
    return () => {
      document.body.style.overflow = scroll;
      if (anterior?.isConnected) anterior.focus();
    };
  }, []);
  useEffect(() => {
    const teclado = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        if (!eliminando) onCerrar();
      }
      if (e.key !== "Tab") return;
      const botones = panel.current?.querySelectorAll<HTMLElement>(
        'button:not(:disabled), [tabindex="0"]',
      );
      if (!botones?.length) {
        e.preventDefault();
        return;
      }
      const primero = botones[0];
      const ultimo = botones[botones.length - 1];
      if (e.shiftKey && document.activeElement === primero) {
        e.preventDefault();
        ultimo.focus();
      } else if (!e.shiftKey && document.activeElement === ultimo) {
        e.preventDefault();
        primero.focus();
      }
    };
    window.addEventListener("keydown", teclado);
    return () => window.removeEventListener("keydown", teclado);
  }, [eliminando, onCerrar]);
  return createPortal(
    <div
      className="fixed inset-0 z-[600] flex items-center justify-center bg-black/45 p-4 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget && !eliminando) onCerrar();
      }}
    >
      <div
        ref={panel}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titulo}
        aria-describedby={descripcion}
        aria-busy={eliminando}
        data-tone="danger"
        className="sigma-dialog relative w-full max-w-md overflow-hidden rounded-3xl border p-6 shadow-2xl sm:p-7"
      >
        <button
          type="button"
          onClick={onCerrar}
          disabled={eliminando}
          aria-label="Cerrar confirmación"
          className="absolute right-4 top-4 rounded-lg p-1.5 text-[var(--lg-on-surface-variant)] transition-colors hover:bg-[var(--lg-overlay-medium)] disabled:opacity-50"
        >
          <IconX size={18} />
        </button>
        <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-2xl bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300">
          <IconTrash size={24} stroke={1.7} />
        </div>
        <h2 id={titulo} className="text-xl font-semibold tracking-tight">
          {nombreArchivo
            ? "¿Quitar esta importación?"
            : "¿Limpiar las importaciones?"}
        </h2>
        {nombreArchivo && (
          <div className="mt-4 flex items-center gap-2.5 rounded-xl border border-[var(--lg-overlay-border)] bg-[var(--lg-overlay-soft)] px-3 py-2.5">
            <IconFileSpreadsheet
              size={20}
              className="shrink-0 text-[var(--lg-on-surface-variant)]"
            />
            <span className="min-w-0 break-all text-sm font-medium">
              {nombreArchivo}
            </span>
          </div>
        )}
        <p
          id={descripcion}
          className="mt-4 text-sm leading-relaxed text-[var(--lg-on-surface-variant)]"
        >
          {nombreArchivo
            ? "Se quitarán las lecturas que solo pertenecen a este archivo. Las compartidas con otros archivos se conservarán."
            : `Se quitarán ${cantidad} ${cantidad === 1 ? "importación y sus lecturas" : "importaciones y sus lecturas"}. Los límites configurados y las notas se conservarán.`}
        </p>
        <div className="mt-4 flex gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-[13px] leading-relaxed text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-100">
          <IconShieldCheck
            size={19}
            className="mt-0.5 shrink-0 text-emerald-600 dark:text-emerald-400"
          />
          <p>
            El original seguirá disponible en el historial, junto con quién
            eliminó la importación y cuándo.
          </p>
        </div>
        {error && (
          <p
            role="alert"
            className="mt-4 rounded-xl border border-red-200 bg-red-100 p-3 text-sm text-red-800 dark:border-red-800 dark:bg-red-950 dark:text-red-200"
          >
            {error}
          </p>
        )}
        <div className="mt-6 flex justify-end gap-3">
          <button
            ref={cancelar}
            type="button"
            onClick={onCerrar}
            disabled={eliminando}
            className={btnSecundario}
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={onConfirmar}
            disabled={eliminando}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-red-700 disabled:cursor-wait disabled:opacity-60"
          >
            {eliminando ? (
              <IconLoader2 size={16} className="animate-spin" />
            ) : (
              <IconTrash size={16} />
            )}
            {eliminando
              ? "Eliminando…"
              : nombreArchivo
                ? "Sí, quitar importación"
                : "Sí, limpiar todo"}
          </button>
        </div>
      </div>
    </div>,
    document.getElementById('operacion-portales') ?? document.body,
  );
}
