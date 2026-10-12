"use client";

import { useState } from "react";
import {
  IconAlertOctagon,
  IconBulb,
  IconListCheck,
  IconRefresh,
  IconShieldCheck,
  IconSparkles,
} from "@tabler/icons-react";
import { getErrorMessage } from "@/lib/api";
import {
  analizarConAsistente,
  type AnalisisAsistente,
  type NivelRiesgo,
  type ParamsSerie,
  type PrioridadRecomendacion,
} from "@/modules/monitoreo/analisis-datos.api";
import { ChatAsistente } from "./ChatAsistente";
import { fmtHora, gasLabel } from "./formato";
import {
  Aviso,
  Chip,
  Tarjeta,
  TituloSeccion,
  btnPrimario,
  btnEnlace,
} from "./ui";

/**
 * Asistente de decisiones: resume la serie cargada, lista hallazgos y
 * recomendaciones priorizadas y propone una decisión; después admite
 * preguntas de seguimiento sobre el equipo (chat, `ChatAsistente`). El
 * análisis sale del endpoint `asistente` y el chat de `asistente/chat`; a
 * la IA solo le llegan cifras ya calculadas, con seudónimos. Se pide bajo
 * demanda (no en cada cambio de serie) y se descarta al cambiar de equipo,
 * gas o rango.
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

export function AsistenteIA({
  params,
  claveSerie,
}: {
  params: ParamsSerie;
  /** Identifica la serie cargada; al cambiar se descarta el análisis. */
  claveSerie: string;
}) {
  const [analisis, setAnalisis] = useState<AnalisisAsistente | null>(null);
  const [analizando, setAnalizando] = useState(false);
  const [errorAnalisis, setErrorAnalisis] = useState<string | null>(null);

  // Otra serie: el análisis anterior no habla de ella (ajuste de estado
  // durante el render, sin efecto).
  const [claveAnalizada, setClaveAnalizada] = useState(claveSerie);
  if (claveAnalizada !== claveSerie) {
    setClaveAnalizada(claveSerie);
    setAnalisis(null);
    setErrorAnalisis(null);
  }

  // Sin `refrescar`, el backend devuelve el análisis que ya tenía guardado para
  // esta serie: abrirla otra vez no cuesta una llamada a la IA. "Volver a
  // analizar" sí la fuerza, que para eso está.
  const analizar = (refrescar = false) => {
    setAnalizando(true);
    setErrorAnalisis(null);
    analizarConAsistente(params, refrescar)
      .then(setAnalisis)
      .catch((e) =>
        setErrorAnalisis(getErrorMessage(e, "No se pudo generar el análisis.")),
      )
      .finally(() => setAnalizando(false));
  };

  const riesgo = analisis ? RIESGO[analisis.riesgo] : null;
  const grave = analisis?.riesgo === "critico" || analisis?.riesgo === "alto";

  return (
    <Tarjeta
      titulo={
        <span className="inline-flex items-center gap-1.5">
          <IconSparkles size={14} />
          Asistente de decisiones
        </span>
      }
      extra={
        analisis && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <Chip
              tono="gris"
              title={analisis.modelo ? `Modelo: ${analisis.modelo}` : undefined}
            >
              {analisis.motor === "ia" ? "Redactado por IA" : "Reglas locales"}
            </Chip>
            {analisis.cacheado && (
              // Venía guardado: no se llamó a la IA. Se dice para que nadie
              // crea que está leyendo un análisis recién redactado.
              <Chip
                tono="gris"
                title="Guardado de un análisis anterior de esta misma serie. Se rehace con «Volver a analizar»."
              >
                {analisis.generadoEn
                  ? `Guardado · ${fmtHora(analisis.generadoEn)}`
                  : "Guardado"}
              </Chip>
            )}
            <button
              type="button"
              onClick={() => analizar(true)}
              disabled={analizando}
              className={btnEnlace}
              title="Descarta lo guardado y se lo vuelve a pedir a la IA."
            >
              <IconRefresh
                size={14}
                className={analizando ? "animate-spin" : ""}
              />
              Volver a analizar
            </button>
          </div>
        )
      }
    >
      {!analisis && (
        <div className="flex flex-col items-start gap-3 md:flex-row md:items-center md:justify-between">
          <p className="max-w-2xl text-[13px] text-[var(--lg-on-surface-variant)]">
            Ya tienes la serie de {gasLabel(params.gas)} del equipo{" "}
            {params.equipo}. El asistente la resume, señala qué encontró y
            propone qué comunicar: a quién avisar, en qué momento y qué dejar
            registrado de cada jornada.
          </p>
          <button
            type="button"
            onClick={() => analizar()}
            disabled={analizando}
            className={btnPrimario}
          >
            <IconSparkles
              size={16}
              className={analizando ? "animate-pulse" : ""}
            />
            {analizando ? "Analizando…" : "Analizar con IA"}
          </button>
        </div>
      )}

      {errorAnalisis && (
        <div className="mt-3">
          <Aviso tono="red">{errorAnalisis}</Aviso>
        </div>
      )}

      {analisis && riesgo && (
        <div className="flex flex-col gap-5">
          {analisis.aviso && (
            <Aviso tono={analisis.motor === "ia" ? "info" : "amber"}>
              {analisis.aviso}
            </Aviso>
          )}
          {analisis.privacidad && (
            <Aviso tono="info">{analisis.privacidad}</Aviso>
          )}

          {/* Resumen */}
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Chip tono={riesgo.tono}>{riesgo.texto}</Chip>
              <span className="text-[11px] text-[var(--lg-on-surface-variant)]">
                {gasLabel(params.gas)} · {params.equipo}
              </span>
            </div>
            <p className="max-w-3xl text-[13px] leading-relaxed text-[var(--lg-on-surface)]">
              {analisis.resumen}
            </p>
          </div>

          {/* Hallazgos y recomendaciones */}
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

          {/* Decisión sugerida */}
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

          <p className="text-[11px] text-[var(--lg-on-surface-variant)]">
            Orientativo: se basa solo en los hechos de esta serie. La decisión
            final es del responsable del área.
          </p>
        </div>
      )}

      <div className="mt-5">
        {/* `key`: otra serie empieza un hilo nuevo. */}
        <ChatAsistente key={claveSerie} params={params} />
      </div>
    </Tarjeta>
  );
}
