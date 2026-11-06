"use client";

import { useState, type DragEvent } from "react";
import { IconFileSpreadsheet, IconUpload } from "@tabler/icons-react";
import type { OrigenLecturas } from "@/modules/monitoreo/analisis-datos.api";
import { ORIGEN } from "./formato";
import { SelectorMarca } from "./SelectorMarca";
import { PreguntasFrecuentes } from "./Glosario";
import { Aviso, Colapsable, btnPrimario } from "./ui";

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
            detector se selecciona del catálogo o se registra por su serie; las
            lecturas por minuto se promedian en intervalos de 5 min.
          </dd>
        </div>
        <div>
          <dd>Volver a subir el mismo archivo no duplica lecturas.</dd>
        </div>
      </dl>
    </Colapsable>
  );
}

/**
 * Estado vacío: primero la marca del detector, después el botón de adjuntar.
 * La marca decide qué archivos se piden, así que va antes y a la vista.
 */
export function EstadoVacio({
  importando,
  mensaje,
  onElegir,
  onArchivos,
}: {
  importando: boolean;
  mensaje: { tono: "info" | "red"; texto: React.ReactNode } | null;
  onElegir: (marca: OrigenLecturas) => void;
  onArchivos: (f: File[], marca: OrigenLecturas | null) => void;
}) {
  const [arrastrando, setArrastrando] = useState(false);
  const [marca, setMarca] = useState<OrigenLecturas | null>(null);

  // Se pueden soltar los cinco exports a la vez: se abre la ventana de subida
  // con cada uno en su casilla, para ver si falta alguno antes de enviar.
  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setArrastrando(false);
    const archivos = [...(e.dataTransfer.files ?? [])];
    if (archivos.length > 0 && !importando) onArchivos(archivos, marca);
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
        className={`flex flex-col items-center gap-3 rounded-2xl border border-dashed px-4 py-10 text-center sm:px-6 transition-colors ${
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
            <b className="text-[var(--lg-on-surface)]">1.</b> Elige la marca del
            detector. <b className="text-[var(--lg-on-surface)]">2.</b> Adjunta
            sus archivos: la ventana te dice cuáles son obligatorios.
          </p>
        </div>
        <div className="mt-1 w-full max-w-3xl">
          <SelectorMarca
            valor={marca}
            onElegir={setMarca}
            deshabilitado={importando}
            enFila
          />
        </div>
        <button
          type="button"
          onClick={() => marca && onElegir(marca)}
          disabled={importando || marca === null}
          className={`${btnPrimario} mt-2`}
        >
          <IconUpload size={16} />
          {importando
            ? "Importando…"
            : marca
              ? `Adjuntar archivos de ${ORIGEN[marca].nombre}`
              : "Adjuntar archivos"}
        </button>
        {marca === null && (
          <p className="text-[12px] text-[var(--lg-on-surface-variant)]">
            Elige primero la marca del detector.
          </p>
        )}
      </div>
      {mensaje && <Aviso tono={mensaje.tono}>{mensaje.texto}</Aviso>}
      <FormatosAceptados />
      <PreguntasFrecuentes />
    </div>
  );
}
