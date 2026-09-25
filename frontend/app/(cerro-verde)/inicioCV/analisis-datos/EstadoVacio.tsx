"use client";

import { useState, type DragEvent } from "react";
import { IconFileSpreadsheet, IconUpload } from "@tabler/icons-react";
import { ORIGEN } from "./formato";
import { PreguntasFrecuentes } from "./Glosario";
import { Aviso, Colapsable, btnPrimario } from "./ui";

/** Chips neutros con los formatos que se aceptan. */
export function ChipsFormato() {
  return (
    <span className="inline-flex flex-wrap gap-1.5">
      {(Object.keys(ORIGEN) as Array<keyof typeof ORIGEN>).map((k) => (
        <span
          key={k}
          className="inline-flex items-center gap-1 rounded-full border border-[var(--lg-overlay-border)] px-2 py-0.5 text-[11px] text-[var(--lg-on-surface-variant)]"
        >
          <span className="font-mono">{ORIGEN[k].extension}</span>
          {ORIGEN[k].nombre}
        </span>
      ))}
    </span>
  );
}

/** Texto largo de formatos: solo bajo demanda. */
export function FormatosAceptados() {
  return (
    <Colapsable titulo="Formatos aceptados">
      <dl className="grid gap-2 text-[13px] text-[var(--lg-on-surface-variant)]">
        <div>
          <dt className="font-medium text-[var(--lg-on-surface)]">
            Blackline ({ORIGEN.blackline.extension})
          </dt>
          <dd>
            Se leen las columnas Sensor Type, Date/Time, Device ID, User, Sensor
            Reading, Units y las coordenadas. El detector reporta cada 5 min.
          </dd>
        </div>
        <div>
          <dt className="font-medium text-[var(--lg-on-surface)]">
            Crowcon ({ORIGEN.crowcon.extension})
          </dt>
          <dd>
            Columna Time y una columna por gas, p. ej. &quot;O2 (%vol)&quot;. El
            equipo toma el nombre del archivo; las lecturas por minuto se
            promedian en intervalos de 5 min.
          </dd>
        </div>
        <div>
          <dd>Volver a subir el mismo archivo no duplica lecturas.</dd>
        </div>
      </dl>
    </Colapsable>
  );
}

/** Estado vacío: una sola zona de arrastrar y soltar con el botón de subir. */
export function EstadoVacio({
  importando,
  mensaje,
  onElegir,
  onArchivos,
}: {
  importando: boolean;
  mensaje: { tono: "info" | "red"; texto: React.ReactNode } | null;
  onElegir: () => void;
  onArchivos: (f: File[]) => void;
}) {
  const [arrastrando, setArrastrando] = useState(false);

  // Se sueltan los cinco exports de la jornada a la vez, no uno.
  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setArrastrando(false);
    const archivos = [...(e.dataTransfer.files ?? [])];
    if (archivos.length > 0 && !importando) onArchivos(archivos);
  };

  return (
    <div className="flex flex-col gap-4">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setArrastrando(true);
        }}
        onDragLeave={() => setArrastrando(false)}
        onDrop={onDrop}
        className={`flex flex-col items-center gap-3 rounded-2xl border border-dashed px-6 py-12 text-center transition-colors ${
          arrastrando
            ? "border-[var(--lg-on-surface)] bg-[var(--lg-overlay-soft)]"
            : "border-[var(--lg-overlay-border-strong)]"
        }`}
      >
        <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[var(--lg-overlay-medium)] text-[var(--lg-on-surface-variant)]">
          <IconFileSpreadsheet size={24} />
        </div>
        <div>
          <h2 className="text-base font-semibold text-[var(--lg-on-surface)]">
            Importa los exports del detector
          </h2>
          <p className="mt-1 text-[13px] text-[var(--lg-on-surface-variant)]">
            Arrastra aquí los exports o elígelos desde tu equipo. Blackline
            suelta cinco archivos por jornada y se suben juntos.
          </p>
        </div>
        <ChipsFormato />
        <button
          type="button"
          onClick={onElegir}
          disabled={importando}
          className={`${btnPrimario} mt-2`}
        >
          <IconUpload size={16} />
          {importando ? "Importando…" : "Subir archivos"}
        </button>
      </div>
      {mensaje && <Aviso tono={mensaje.tono}>{mensaje.texto}</Aviso>}
      <FormatosAceptados />
      <PreguntasFrecuentes />
    </div>
  );
}
