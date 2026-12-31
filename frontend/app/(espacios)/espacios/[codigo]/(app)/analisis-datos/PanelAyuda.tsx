"use client";

/**
 * HU-06 (CA3): ayuda del módulo en un panel lateral, accesible desde todas las
 * pantallas con el botón «Ayuda y glosario».
 *
 * Antes las preguntas frecuentes y el glosario de origen de datos estaban al
 * pie del Panel, debajo de la lista de archivos: había que bajar toda la página
 * para encontrarlos y desde otras pantallas no existían. El contenido es el
 * mismo (`Glosario.tsx`); solo cambia dónde vive.
 */

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { IconHelpCircle, IconX } from "@tabler/icons-react";
import type { Serie } from "@/modules/monitoreo/analisis-datos.api";
import { SIGLAS } from "./siglas";
import {
  GlosarioOrigenes,
  PreguntasFrecuentes,
  terminosKpi,
  terminosTabla,
  type Termino,
} from "./Glosario";

type Seccion = "preguntas" | "glosario";

export function PanelAyuda({
  abierto,
  onCerrar,
  serie,
  conGraficos,
  sinPuntosRojos,
}: {
  abierto: boolean;
  onCerrar: () => void;
  /** Serie en pantalla: el glosario usa su unidad, umbral y cadencia. */
  serie: Serie | null;
  /** Si los gráficos están en pantalla (Panel) y se puede saltar a ellos. */
  conGraficos: boolean;
  sinPuntosRojos: boolean;
}) {
  const [seccion, setSeccion] = useState<Seccion>("preguntas");
  const dialogoRef = useRef<HTMLDialogElement>(null);
  const cerrarRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const dialogo = dialogoRef.current;
    if (!abierto || !dialogo) return;

    const origen = document.activeElement;
    dialogo.showModal();
    cerrarRef.current?.focus();

    return () => {
      dialogo.close();
      if (origen instanceof HTMLElement && origen.isConnected) {
        origen.focus({ preventScroll: true });
      }
    };
  }, [abierto]);

  if (!abierto || typeof document === "undefined") return null;

  // Los tokens --lg-* viven en .lumina-glass / .lumina-light; como el panel se
  // porta a <body> hay que llevarle la clase del tema o queda sin fondo. Va en
  // el panel y no en el diálogo: la clase pinta el fondo del tema y
  // taparía la pantalla en vez de oscurecerla.
  const tema = document.querySelector(".lumina-light")
    ? "lumina-light"
    : "lumina-glass";

  // Indicadores de la serie en pantalla, sin repetir los que la tabla y los
  // KPIs comparten (STEL, TWA…).
  const terminos: Termino[] = [];
  if (serie) {
    const vistos = new Set<string>();
    for (const t of [...terminosKpi(serie), ...terminosTabla(serie)]) {
      if (vistos.has(t.titulo)) continue;
      vistos.add(t.titulo);
      terminos.push(t);
    }
  }

  return createPortal(
    <dialog
      ref={dialogoRef}
      aria-modal="true"
      aria-labelledby="panel-ayuda-titulo"
      onCancel={(e) => {
        e.preventDefault();
        onCerrar();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onCerrar();
      }}
      className="fixed inset-0 m-0 h-full max-h-none w-full max-w-none overflow-hidden bg-transparent backdrop:bg-black/40"
    >
      <aside
        className={`${tema} absolute right-0 top-0 flex h-full w-full max-w-md flex-col border-l border-[var(--lg-overlay-border)] bg-[var(--lg-surface)] shadow-2xl`}
      >
        <header className="flex items-center gap-2 border-b border-[var(--lg-overlay-border)] px-5 py-4">
          <IconHelpCircle size={18} className="text-[var(--lg-on-surface-variant)]" />
          <h2
            id="panel-ayuda-titulo"
            className="flex-1 text-[15px] font-semibold text-[var(--lg-on-surface)]"
          >
            Ayuda y glosario
          </h2>
          <button
            ref={cerrarRef}
            type="button"
            onClick={onCerrar}
            aria-label="Cerrar la ayuda"
            className="rounded-md p-1 text-[var(--lg-on-surface-variant)] hover:bg-[var(--lg-overlay-medium)] hover:text-[var(--lg-on-surface)]"
          >
            <IconX size={16} />
          </button>
        </header>

        <div
          role="tablist"
          aria-label="Secciones de la ayuda"
          className="flex gap-1 border-b border-[var(--lg-overlay-border)] px-5 py-2"
        >
          {(
            [
              ["preguntas", "Preguntas frecuentes"],
              ["glosario", "Glosario"],
            ] as Array<[Seccion, string]>
          ).map(([id, etiqueta]) => (
            <button
              key={id}
              type="button"
              role="tab"
              id={`ayuda-tab-${id}`}
              aria-selected={seccion === id}
              aria-controls={`ayuda-panel-${id}`}
              onClick={() => setSeccion(id)}
              className={`rounded-lg px-3 py-1.5 text-[13px] transition-colors ${
                seccion === id
                  ? "bg-[var(--lg-surface-container-highest)] font-semibold text-[var(--lg-on-surface)] shadow-sm"
                  : "text-[var(--lg-on-surface-variant)] hover:bg-[var(--lg-overlay-soft)] hover:text-[var(--lg-on-surface)]"
              }`}
            >
              {etiqueta}
            </button>
          ))}
        </div>

        <div
          id={`ayuda-panel-${seccion}`}
          role="tabpanel"
          aria-labelledby={`ayuda-tab-${seccion}`}
          className="min-h-0 flex-1 overflow-y-auto px-5 py-4"
        >
          {seccion === "preguntas" ? (
            <PreguntasFrecuentes
              abiertoInicial
              conGraficos={conGraficos}
              sinPuntosRojos={sinPuntosRojos}
              alIrAGrafico={onCerrar}
            />
          ) : (
            <div className="flex flex-col gap-5">
              <section aria-label="Siglas y unidades">
                <h3 className="text-sm font-semibold text-[var(--lg-on-surface)]">
                  Siglas y unidades
                </h3>
                <dl className="divide-y divide-[var(--lg-overlay-border)] text-xs">
                  {Object.entries(SIGLAS).map(([sigla, definicion]) => (
                    <div key={sigla} className="py-3">
                      <dt className="font-semibold text-[var(--lg-on-surface)]">
                        {definicion.nombre} ({sigla})
                      </dt>
                      <dd className="mt-1 text-[var(--lg-on-surface-variant)]">
                        {definicion.definicion}
                        {"original" in definicion && (
                          <span className="mt-1 block">{definicion.original}</span>
                        )}
                      </dd>
                    </div>
                  ))}
                </dl>
              </section>
              {terminos.length > 0 ? (
                <dl className="flex flex-col divide-y divide-[var(--lg-overlay-border)] text-[12px] leading-snug">
                  {terminos.map((t) => (
                    <div key={t.clave} className="py-3">
                      <dt className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-[var(--lg-on-surface)]">
                        {t.titulo}
                      </dt>
                      <dd className="text-[var(--lg-on-surface)]">{t.que}</dd>
                      {t.como && (
                        <dd className="mt-1 text-[var(--lg-on-surface-variant)]">
                          <b className="font-semibold">Aquí: </b>
                          {t.como}
                        </dd>
                      )}
                      {t.para && (
                        <dd className="mt-1 text-[var(--lg-on-surface-variant)]">
                          <b className="font-semibold">Para qué sirve: </b>
                          {t.para}
                        </dd>
                      )}
                    </div>
                  ))}
                </dl>
              ) : (
                <p className="text-[12px] text-[var(--lg-on-surface-variant)]">
                  Las siglas se explican arriba. Cuando importes lecturas y
                  elijas un equipo y un gas, también verás la explicación de
                  cada indicador con los valores de tu selección.
                </p>
              )}
              <GlosarioOrigenes abiertoInicial={terminos.length === 0} />
            </div>
          )}
        </div>
      </aside>
    </dialog>,
    document.getElementById('operacion-portales') ?? document.body,
  );
}
