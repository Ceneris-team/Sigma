"use client";

import { useEffect, useRef, useState, type DragEvent } from "react";
import { createPortal } from "react-dom";
import {
  IconFileSpreadsheet,
  IconPlus,
  IconUpload,
  IconX,
} from "@tabler/icons-react";
import type { OrigenLecturas } from "@/modules/monitoreo/analisis-datos.api";
import { EXPORTS_CONSOLA, ORIGEN } from "./formato";
import { btnPrimario, btnSecundario } from "./ui";

/**
 * Ventana de subida: primero de qué consola vienen los archivos, después
 * cuáles.
 *
 * El paso del origen no elige el parser —eso se decide por las columnas del
 * archivo, que es lo único fiable— sino que enseña qué exports hay que sacar
 * de esa consola. Ese era el problema real: Blackline suelta cinco archivos
 * por jornada, cada uno aporta algo que a los demás les falta, y nadie sabe
 * cuáles pedirle a la consola.
 *
 * No exige los cinco. Quien solo tiene dos tiene que poder trabajar con ellos;
 * lo que se pierde se dice después, en el checklist de cobertura.
 */
export function ModalSubirArchivos({
  importando,
  onImportar,
  onCerrar,
}: {
  importando: boolean;
  onImportar: (archivos: File[]) => void;
  onCerrar: () => void;
}) {
  const [origen, setOrigen] = useState<OrigenLecturas | null>(null);
  const [elegidos, setElegidos] = useState<File[]>([]);
  const [arrastrando, setArrastrando] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !importando) onCerrar();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCerrar, importando]);

  // El mismo archivo dos veces en el lote no aporta nada y confunde el recuento.
  const agregar = (nuevos: File[]) =>
    setElegidos((previos) => [
      ...previos,
      ...nuevos.filter((n) => !previos.some((p) => p.name === n.name)),
    ]);

  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setArrastrando(false);
    if (!importando) agregar([...(e.dataTransfer.files ?? [])]);
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[500] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
      onClick={() => !importando && onCerrar()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="subir-archivos-titulo"
        onClick={(e) => e.stopPropagation()}
        className="glass-panel relative flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-[var(--lg-overlay-border-strong)] bg-[var(--lg-surface-container)]/95 p-6 shadow-2xl"
      >
        <button
          type="button"
          onClick={onCerrar}
          disabled={importando}
          aria-label="Cerrar"
          className="absolute right-3 top-3 rounded-md p-1 text-[var(--lg-on-surface-variant)] hover:bg-[var(--lg-overlay-medium)] hover:text-[var(--lg-on-surface)] disabled:opacity-40"
        >
          <IconX size={16} />
        </button>

        <h2
          id="subir-archivos-titulo"
          className="pr-8 text-[15px] font-semibold text-[var(--lg-on-surface)]"
        >
          Importar lecturas de detector
        </h2>

        {origen === null ? (
          <>
            <p className="mt-1 text-[13px] text-[var(--lg-on-surface-variant)]">
              ¿De qué consola salieron los archivos?
            </p>
            <div className="mt-4 grid gap-2">
              {(Object.keys(ORIGEN) as OrigenLecturas[]).map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setOrigen(k)}
                  className="flex items-start gap-3 rounded-xl border border-[var(--lg-overlay-border)] p-3 text-left transition-colors hover:border-[var(--lg-overlay-border-strong)] hover:bg-[var(--lg-overlay-soft)]"
                >
                  <IconFileSpreadsheet
                    size={18}
                    className="mt-0.5 shrink-0 text-[var(--lg-on-surface-variant)]"
                  />
                  <span className="min-w-0">
                    <span className="block text-[14px] font-medium text-[var(--lg-on-surface)]">
                      {ORIGEN[k].nombre}
                      <span className="ml-2 font-mono text-[11px] font-normal text-[var(--lg-on-surface-variant)]">
                        {ORIGEN[k].extension}
                      </span>
                    </span>
                    <span className="mt-0.5 block text-[12px] text-[var(--lg-on-surface-variant)]">
                      {EXPORTS_CONSOLA[k].length === 1
                        ? "Un solo archivo por jornada."
                        : `${EXPORTS_CONSOLA[k].length} exports por jornada; se suben juntos.`}
                    </span>
                  </span>
                </button>
              ))}
            </div>
          </>
        ) : (
          <div className="mt-3 min-h-0 flex-1 overflow-y-auto">
            <div className="flex items-center gap-2 text-[13px] text-[var(--lg-on-surface-variant)]">
              <span>
                Consola:{" "}
                <b className="text-[var(--lg-on-surface)]">
                  {ORIGEN[origen].nombre}
                </b>
              </span>
              <button
                type="button"
                onClick={() => {
                  setOrigen(null);
                  setElegidos([]);
                }}
                disabled={importando}
                className="text-[12px] underline underline-offset-2 hover:text-[var(--lg-on-surface)] disabled:opacity-40"
              >
                cambiar
              </button>
            </div>

            <div className="mt-3 rounded-xl border border-[var(--lg-overlay-border)] p-3">
              <p className="text-[12px] font-medium text-[var(--lg-on-surface)]">
                Qué exportar de la consola
              </p>
              <ul className="mt-1.5 grid gap-1 text-[12px] text-[var(--lg-on-surface-variant)]">
                {EXPORTS_CONSOLA[origen].map((e) => (
                  <li key={e.archivo} className="flex gap-1.5">
                    <span className="text-[var(--lg-on-surface-variant)]">
                      ·
                    </span>
                    <span>
                      <b className="font-medium text-[var(--lg-on-surface)]">
                        {e.archivo}
                      </b>{" "}
                      — {e.para}
                    </span>
                  </li>
                ))}
              </ul>
              {EXPORTS_CONSOLA[origen].length > 1 && (
                <p className="mt-2 text-[12px] text-[var(--lg-on-surface-variant)]">
                  Sube los que tengas: ninguno es obligatorio, pero cada uno que
                  falte se te dirá qué deja fuera.
                </p>
              )}
            </div>

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setArrastrando(true);
              }}
              onDragLeave={() => setArrastrando(false)}
              onDrop={onDrop}
              className={`mt-3 flex flex-col items-center gap-2 rounded-xl border border-dashed px-4 py-6 text-center transition-colors ${
                arrastrando
                  ? "border-[var(--lg-on-surface)] bg-[var(--lg-overlay-soft)]"
                  : "border-[var(--lg-overlay-border-strong)]"
              }`}
            >
              <p className="text-[13px] text-[var(--lg-on-surface-variant)]">
                Arrastra aquí los archivos o elígelos desde tu equipo.
              </p>
              <button
                type="button"
                onClick={() => input.current?.click()}
                disabled={importando}
                className={btnSecundario}
              >
                <IconPlus size={16} />
                Elegir archivos
              </button>
              <input
                ref={input}
                type="file"
                multiple
                accept=".xlsx,.csv"
                className="hidden"
                onChange={(e) => {
                  agregar([...(e.target.files ?? [])]);
                  e.target.value = "";
                }}
              />
            </div>

            {elegidos.length > 0 && (
              <ul className="mt-3 divide-y divide-[var(--lg-overlay-border)] border-y border-[var(--lg-overlay-border)]">
                {elegidos.map((f) => (
                  <li
                    key={f.name}
                    className="flex items-center gap-2 py-2 text-[13px] text-[var(--lg-on-surface-variant)]"
                  >
                    <IconFileSpreadsheet size={16} className="shrink-0" />
                    <span className="min-w-0 flex-1 truncate text-[var(--lg-on-surface)]">
                      {f.name}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setElegidos((p) => p.filter((x) => x.name !== f.name))
                      }
                      disabled={importando}
                      aria-label={`Quitar ${f.name}`}
                      className="rounded p-1 hover:bg-[var(--lg-overlay-medium)] hover:text-[var(--lg-on-surface)] disabled:opacity-40"
                    >
                      <IconX size={14} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        <div className="mt-5 flex shrink-0 justify-end gap-2">
          <button
            type="button"
            onClick={onCerrar}
            disabled={importando}
            className={btnSecundario}
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={() => onImportar(elegidos)}
            disabled={importando || elegidos.length === 0}
            className={btnPrimario}
          >
            <IconUpload size={16} />
            {importando
              ? "Importando…"
              : elegidos.length <= 1
                ? "Importar"
                : `Importar ${elegidos.length} archivos`}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
