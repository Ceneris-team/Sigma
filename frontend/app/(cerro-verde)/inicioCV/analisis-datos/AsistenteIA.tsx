"use client";

import { useState } from "react";
import {
  IconAlertOctagon,
  IconBulb,
  IconListCheck,
  IconRefresh,
  IconSend,
  IconShieldCheck,
  IconSparkles,
} from "@tabler/icons-react";
import { getErrorMessage } from "@/lib/api";
import {
  analizarConAsistente,
  preguntarAlAsistente,
  type AnalisisAsistente,
  type NivelRiesgo,
  type ParamsSerie,
  type PrioridadRecomendacion,
  type TurnoAsistente,
} from "@/modules/monitoreo/analisis-datos.api";
import { gasLabel } from "./formato";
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
 * preguntas de seguimiento sobre la misma serie (chat). Todo sale del
 * endpoint `asistente` del backend, que manda a la IA solo los hechos ya
 * calculados. Se pide bajo demanda (no en cada cambio de serie) y se
 * descarta al cambiar de equipo, gas o rango.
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

const inputChatCls =
  "min-w-0 flex-1 rounded-xl border border-[var(--lg-overlay-border)] bg-[var(--lg-surface-container-high)] px-3 py-2 text-sm text-[var(--lg-on-surface)] placeholder:text-[var(--lg-on-surface-variant)] focus:outline-none focus:ring-2 focus:ring-[rgba(255,225,108,0.45)] disabled:opacity-60";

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
  const [turnos, setTurnos] = useState<TurnoAsistente[]>([]);
  const [pregunta, setPregunta] = useState("");
  const [respondiendo, setRespondiendo] = useState(false);
  const [errorChat, setErrorChat] = useState<string | null>(null);

  // Otra serie: el análisis y el chat anteriores no hablan de ella (ajuste
  // de estado durante el render, sin efecto).
  const [claveAnalizada, setClaveAnalizada] = useState(claveSerie);
  if (claveAnalizada !== claveSerie) {
    setClaveAnalizada(claveSerie);
    setAnalisis(null);
    setErrorAnalisis(null);
    setTurnos([]);
    setPregunta("");
    setErrorChat(null);
  }

  const analizar = () => {
    setAnalizando(true);
    setErrorAnalisis(null);
    setTurnos([]);
    setErrorChat(null);
    analizarConAsistente(params)
      .then(setAnalisis)
      .catch((e) =>
        setErrorAnalisis(getErrorMessage(e, "No se pudo generar el análisis.")),
      )
      .finally(() => setAnalizando(false));
  };

  const preguntar = (texto: string) => {
    const t = texto.trim();
    if (!t || respondiendo) return;
    const historial = turnos;
    setTurnos([...historial, { rol: "usuario", texto: t }]);
    setPregunta("");
    setRespondiendo(true);
    setErrorChat(null);
    preguntarAlAsistente(params, t, historial)
      .then((r) =>
        setTurnos((prev) => [...prev, { rol: "asistente", texto: r.texto }]),
      )
      .catch((e) =>
        setErrorChat(getErrorMessage(e, "El asistente no respondió.")),
      )
      .finally(() => setRespondiendo(false));
  };

  const chatDisponible = analisis?.motor === "ia";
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
            <button
              type="button"
              onClick={analizar}
              disabled={analizando}
              className={btnEnlace}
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
            propone qué hacer con esa información: controles, calibración,
            monitoreo adicional o cierre del periodo.
          </p>
          <button
            type="button"
            onClick={analizar}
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
          {analisis.aviso && <Aviso tono="info">{analisis.aviso}</Aviso>}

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

          {/* Chat de seguimiento */}
          <div className="flex flex-col gap-3 border-t border-[var(--lg-overlay-border)] pt-4">
            <TituloSeccion>Pregúntale sobre esta serie</TituloSeccion>
            {!chatDisponible && (
              <Aviso tono="info">
                Las preguntas de seguimiento requieren la IA configurada en el
                servidor (ANTHROPIC_API_KEY).
              </Aviso>
            )}
            {turnos.length > 0 && (
              <ul className="flex flex-col gap-2">
                {turnos.map((t, i) => (
                  <li
                    key={`${i}-${t.rol}`}
                    className={`flex ${t.rol === "usuario" ? "justify-end" : "justify-start"}`}
                  >
                    <div
                      className={`max-w-[85%] whitespace-pre-wrap rounded-2xl px-3.5 py-2 text-[13px] leading-relaxed ${
                        t.rol === "usuario"
                          ? "rounded-br-md bg-[var(--lg-surface-container-highest)] text-[var(--lg-on-surface)]"
                          : "rounded-bl-md border border-[var(--lg-overlay-border)] text-[var(--lg-on-surface)]"
                      }`}
                    >
                      {t.rol === "asistente" && (
                        <span className="mb-1 flex items-center gap-1 text-[11px] text-[var(--lg-on-surface-variant)]">
                          <IconSparkles size={12} />
                          Asistente
                        </span>
                      )}
                      {t.texto}
                    </div>
                  </li>
                ))}
                {respondiendo && (
                  <li className="flex justify-start">
                    <div className="rounded-2xl rounded-bl-md border border-[var(--lg-overlay-border)] px-3.5 py-2 text-[13px] text-[var(--lg-on-surface-variant)]">
                      Pensando…
                    </div>
                  </li>
                )}
              </ul>
            )}
            {errorChat && <Aviso tono="red">{errorChat}</Aviso>}
            {chatDisponible &&
              turnos.length === 0 &&
              analisis.sugerencias.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {analisis.sugerencias.map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => preguntar(s)}
                      disabled={respondiendo}
                      className="rounded-full border border-[var(--lg-overlay-border)] px-3 py-1 text-[12px] text-[var(--lg-on-surface-variant)] transition-colors hover:bg-[var(--lg-overlay-medium)] hover:text-[var(--lg-on-surface)] disabled:opacity-50"
                    >
                      {s}
                    </button>
                  ))}
                </div>
              )}
            <form
              className="flex items-center gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                preguntar(pregunta);
              }}
            >
              <input
                type="text"
                value={pregunta}
                onChange={(e) => setPregunta(e.target.value)}
                placeholder={
                  chatDisponible
                    ? "Ej.: ¿qué hora debería investigar primero?"
                    : "Asistente IA no disponible"
                }
                disabled={!chatDisponible || respondiendo}
                maxLength={1000}
                className={inputChatCls}
              />
              <button
                type="submit"
                disabled={
                  !chatDisponible || respondiendo || pregunta.trim() === ""
                }
                className={btnPrimario}
                aria-label="Enviar pregunta"
              >
                <IconSend size={16} />
              </button>
            </form>
            <p className="text-[11px] text-[var(--lg-on-surface-variant)]">
              Orientativo: se basa solo en los hechos de esta serie. La decisión
              final es del responsable del área.
            </p>
          </div>
        </div>
      )}
    </Tarjeta>
  );
}
