"use client";

import {
  IconAlertOctagon,
  IconBulb,
  IconListCheck,
  IconRefresh,
  IconShieldCheck,
} from "@tabler/icons-react";
import type {
  AnalisisAsistente,
  NivelRiesgo,
  PrioridadRecomendacion,
} from "@/modules/monitoreo/analisis-datos.api";
import { fmtHora } from "./formato";
import { Aviso, Chip, TituloSeccion, btnEnlace } from "./ui";

/**
 * El resumen con recomendaciones, como un mensaje más del hilo del
 * asistente: riesgo, hallazgos, qué comunicar y la decisión sugerida.
 */

const RIESGO: Record<
  NivelRiesgo,
  { texto: string; tono: "rojo" | "ambar" | "gris" | "verde" }
> = {
  critico: { texto: "Riesgo crítico", tono: "rojo" },
  alto: { texto: "Riesgo alto", tono: "rojo" },
  moderado: { texto: "Riesgo moderado", tono: "ambar" },
  bajo: { texto: "Riesgo bajo", tono: "verde" },
};

const PRIORIDAD: Record<
  PrioridadRecomendacion,
  { texto: string; tono: "rojo" | "ambar" | "gris" }
> = {
  alta: { texto: "Alta", tono: "rojo" },
  media: { texto: "Media", tono: "ambar" },
  baja: { texto: "Baja", tono: "gris" },
};

/** Lo que el hilo le manda al chat como contexto de este mensaje. */
export function textoDeAnalisis(a: AnalisisAsistente): string {
  return [
    a.resumen,
    ...a.hallazgos.map((h) => `- ${h}`),
    ...a.recomendaciones.map(
      (r) => `- Recomendación (${r.prioridad}): ${r.titulo}. ${r.detalle}`,
    ),
    `Decisión sugerida: ${a.decision}`,
  ].join("\n");
}

export function MensajeAnalisis({
  analisis,
  rehaciendo,
  onRehacer,
}: {
  analisis: AnalisisAsistente;
  rehaciendo: boolean;
  /** Descarta lo guardado y lo vuelve a pedir a la IA. */
  onRehacer: () => void;
}) {
  const riesgo = RIESGO[analisis.riesgo];
  const grave = analisis.riesgo === "critico" || analisis.riesgo === "alto";

  return (
    <div className="flex flex-col gap-4">
      {analisis.aviso && (
        <Aviso tono={analisis.motor === "ia" ? "info" : "amber"}>
          {analisis.motor === "ia"
            ? analisis.aviso
            : "La IA no está disponible. Se muestra el resumen automático de esta jornada."}
        </Aviso>
      )}

      <div className="flex flex-col items-start gap-2">
        <Chip tono={riesgo.tono}>{riesgo.texto}</Chip>
        <p className="max-w-3xl text-[13px] leading-relaxed text-[var(--lg-on-surface)]">
          {analisis.resumen}
        </p>
      </div>

      <div className="grid gap-5 md:grid-cols-2">
        <div className="flex flex-col gap-2">
          <TituloSeccion>
            <span className="inline-flex items-center gap-1.5">
              <IconListCheck size={13} />
              Qué se encontró
            </span>
          </TituloSeccion>
          <ul className="flex flex-col gap-1.5 text-[13px] text-[var(--lg-on-surface)]">
            {analisis.hallazgos.map((h) => (
              <li key={h} className="flex gap-2">
                <span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--lg-on-surface-variant)]" />
                <span>{h}</span>
              </li>
            ))}
          </ul>
        </div>
        <div className="flex flex-col gap-2">
          <TituloSeccion>
            <span className="inline-flex items-center gap-1.5">
              <IconBulb size={13} />
              Qué hacer
            </span>
          </TituloSeccion>
          <ol className="flex flex-col gap-2.5">
            {analisis.recomendaciones.map((r, i) => {
              const p = PRIORIDAD[r.prioridad];
              return (
                <li
                  key={`${i}-${r.titulo}`}
                  className="flex flex-col gap-0.5 text-[13px]"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <Chip tono={p.tono} title={`Prioridad ${p.texto}`}>
                      {p.texto}
                    </Chip>
                    <span className="font-semibold text-[var(--lg-on-surface)]">
                      {r.titulo}
                    </span>
                  </div>
                  <p className="text-[var(--lg-on-surface-variant)]">
                    {r.detalle}
                  </p>
                </li>
              );
            })}
          </ol>
        </div>
      </div>

      <div
        className={`flex items-start gap-3 rounded-xl border-l-2 bg-[var(--lg-overlay-soft)] px-4 py-3 ${
          grave ? "border-red-500" : "border-emerald-500"
        }`}
      >
        {grave ? (
          <IconAlertOctagon
            size={18}
            className="mt-0.5 shrink-0 text-red-600 dark:text-red-300"
          />
        ) : (
          <IconShieldCheck
            size={18}
            className="mt-0.5 shrink-0 text-emerald-700 dark:text-emerald-300"
          />
        )}
        <div className="flex flex-col gap-0.5">
          <span className="text-[11px] font-medium uppercase tracking-wide text-[var(--lg-on-surface-variant)]">
            Decisión sugerida
          </span>
          <p className="text-[14px] font-semibold text-[var(--lg-on-surface)]">
            {analisis.decision}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <Chip
          tono="gris"
          title={analisis.modelo ? `Modelo: ${analisis.modelo}` : undefined}
        >
          {analisis.motor !== "ia"
            ? "Reglas locales"
            : analisis.letra
              ? `Modelo ${analisis.letra}`
              : "IA"}
        </Chip>
        {analisis.cacheado && (
          // Venía guardado: no se llamó a la IA. Se dice para que nadie
          // crea que está leyendo un resumen recién redactado.
          <Chip
            tono="gris"
            title="Guardado de un resumen anterior de esta misma serie."
          >
            {analisis.generadoEn
              ? `Guardado · ${fmtHora(analisis.generadoEn)}`
              : "Guardado"}
          </Chip>
        )}
        <button
          type="button"
          onClick={onRehacer}
          disabled={rehaciendo}
          className={btnEnlace}
          title="Actualiza el análisis de esta serie con IA o reglas locales."
        >
          <IconRefresh size={14} className={rehaciendo ? "animate-spin" : ""} />
          Volver a analizar
        </button>
      </div>
    </div>
  );
}
