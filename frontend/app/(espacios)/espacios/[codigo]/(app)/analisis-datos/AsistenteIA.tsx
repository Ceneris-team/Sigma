"use client";

import { useEffect, useRef, useState } from "react";
import { IconRefresh, IconSend, IconSparkles } from "@tabler/icons-react";
import { getErrorMessage } from "@/lib/api";
import {
  analizarConAsistente,
  analisisGuardadoAsistente,
  conversarConAsistente,
  estadoAsistente,
  type AnalisisAsistente,
  type EstadoIA,
  type MensajeChat,
  type ParamsSerie,
  type RespuestaChat,
} from "@/modules/monitoreo/analisis-datos.api";
import { gasLabel } from "./formato";
import { MensajeAnalisis, textoDeAnalisis } from "./MensajeAnalisis";
import { CargaAsistente, RutaModelos } from "./ModelosIA";
import {
  Aviso,
  Chip,
  btnEnlace,
  btnPrimario,
  btnSecundario,
  inputCls,
} from "./ui";

/**
 * Asistente de la serie: una sola conversación. Se le puede pedir el resumen
 * con recomendaciones de qué comunicar (endpoint `asistente`, guardado en BD)
 * o hacerle preguntas libres (endpoint `asistente/chat`, con herramientas de
 * solo lectura sobre lo que muestra la pantalla). Los dos caen en el mismo hilo, y
 * las preguntas que siguen a un resumen lo tienen como contexto.
 *
 * El código calcula y la IA interpreta: a la IA solo le llegan cifras ya
 * calculadas, con seudónimos. El hilo vive solo aquí: viaja entero en cada
 * pregunta y se descarta al cambiar de equipo, gas o rango.
 */

/** Lo que cabe en una petición; el backend rechaza más de 12 mensajes. */
const MAX_HISTORIAL = 11;

const NOMBRE_HERRAMIENTA: Record<string, string> = {
  inventario: "resultado por gas",
  resumen_exposicion: "exposición",
};

type Entrada =
  | { tipo: "pregunta"; texto: string }
  | ({ tipo: "respuesta" } & RespuestaChat)
  | { tipo: "analisis"; analisis: AnalisisAsistente };

/** El hilo, como lo entiende el chat del backend: preguntas y respuestas en texto. */
function historial(hilo: Entrada[]): MensajeChat[] {
  const mensajes = hilo.map(
    (e): MensajeChat =>
      e.tipo === "pregunta"
        ? { rol: "usuario", texto: e.texto }
        : {
            rol: "asistente",
            texto:
              e.tipo === "analisis" ? textoDeAnalisis(e.analisis) : e.texto,
          },
  );
  const recortado = mensajes.slice(-MAX_HISTORIAL);
  // Al reabrir puede empezar por el análisis guardado. Se conserva como
  // contexto y se respeta el máximo de 12 mensajes del backend.
  if (recortado[0]?.rol === "asistente")
    recortado.unshift({
      rol: "usuario",
      texto:
        "Considera este análisis previo de la serie para responder mi siguiente pregunta.",
    });
  return recortado;
}

export function AsistenteIA({
  params,
  visible = true,
  habilitado = true,
}: {
  params: ParamsSerie;
  visible?: boolean;
  habilitado?: boolean;
}) {
  const [hilo, setHilo] = useState<Entrada[]>([]);
  const [pregunta, setPregunta] = useState("");
  const [ocupado, setOcupado] = useState<"resumen" | "chat" | null>(null);
  const [rehaciendo, setRehaciendo] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** Quién atiende y cuánto le queda; cada respuesta del chat lo trae al día. */
  const [estadoIA, setEstadoIA] = useState<EstadoIA | null>(null);
  const conversacion = useRef<HTMLDivElement>(null);
  const seguirFinal = useRef(true);
  const enCurso = ocupado !== null || rehaciendo !== null || !habilitado;
  useEffect(() => {
    if (visible && seguirFinal.current && conversacion.current) {
      // Solo se desplaza el hilo; la posición de la página de análisis se conserva.
      conversacion.current.scrollTo({
        top: conversacion.current.scrollHeight,
        behavior: "instant",
      });
    }
  }, [hilo, ocupado, error, visible]);
  const refrescarEstado = () =>
    estadoAsistente()
      .then(setEstadoIA)
      .catch(() => {});
  useEffect(() => {
    refrescarEstado();
  }, []);

  const { equipo, gas: gasCodigo, desde, hasta } = params;
  useEffect(() => {
    let vigente = true;
    analisisGuardadoAsistente({ equipo, gas: gasCodigo, desde, hasta })
      .then((analisis) => {
        if (vigente && analisis)
          setHilo((h) =>
            h.length === 0 ? [{ tipo: "analisis", analisis }] : h,
          );
      })
      .catch(() => {});
    return () => {
      vigente = false;
    };
  }, [equipo, gasCodigo, desde, hasta]);

  const gas = gasLabel(params.gas);
  // Preguntas que se responden con lo que está en la pantalla: el asistente
  // ya no tiene perfil horario, anomalías ni correlaciones.
  const sugerencias = [
    `¿Cuál fue el pico del ${gas} y a qué hora?`,
    `¿Cuántas alarmas tuvo el ${gas} y cuánto duraron?`,
    `¿El ${gas} pasó el promedio de la jornada (TWA) o el de 15 minutos (STEL)?`,
    "¿Qué gases salieron de su límite?",
  ];
  const yaResumido = hilo.some((e) => e.tipo === "analisis");
  const ultima = hilo[hilo.length - 1];
  /**
   * Respuestas rápidas para seguir el hilo: tras una respuesta, las que
   * propuso la IA; tras el resumen, las preguntas que suele dejar abiertas.
   * Siempre se puede escribir otra cosa.
   */
  const respuestasRapidas =
    ultima?.tipo === "respuesta"
      ? ultima.sugerencias
      : ultima?.tipo === "analisis"
        ? [
            `¿Por qué el riesgo sale ${ultima.analisis.riesgo === "critico" ? "crítico" : ultima.analisis.riesgo}?`,
            "Redacta el mensaje para comunicarlo",
            "¿Qué pasó en la hora del pico?",
          ]
        : [];
  const privacidad =
    [...hilo]
      .reverse()
      .map((e) =>
        e.tipo === "analisis"
          ? e.analisis.privacidad
          : e.tipo === "respuesta"
            ? e.privacidad
            : null,
      )
      .find((p) => p) ?? null;

  /** "Modelo A · Gemini" para la respuesta, con el nombre del estado actual. */
  const etiquetaModelo = (letra: string | null) => {
    const m = estadoIA?.modelos.find((x) => x.letra === letra);
    return letra ? `Modelo ${letra}${m ? ` · ${m.nombre}` : ""}` : "IA";
  };

  /**
   * Aviso en el hilo cuando responde otro modelo que el de la respuesta
   * anterior: la persona ve que pasó de A a B (o que volvió a A).
   */
  const cambioDeModelo = (i: number): string | null => {
    const e = hilo[i];
    if (e.tipo !== "respuesta" || !e.letra) return null;
    const previa = hilo
      .slice(0, i)
      .reverse()
      .find((x) => x.tipo === "respuesta" && x.letra);
    const antes = previa?.tipo === "respuesta" ? previa.letra : null;
    if (!antes || antes === e.letra) return null;
    return e.letra > antes
      ? `El Modelo ${antes} no estaba disponible; ahora responde el ${etiquetaModelo(e.letra)}.`
      : `Vuelve a responder el ${etiquetaModelo(e.letra)}.`;
  };

  /**
   * Sin `refrescar`, el backend devuelve el resumen que ya tenía guardado para
   * esta serie: pedirlo otra vez no cuesta una llamada a la IA.
   */
  const resumir = () => {
    if (enCurso) return;
    setHilo((h) => [
      ...h,
      {
        tipo: "pregunta",
        texto: `Resume la serie de ${gas} y recomienda qué comunicar.`,
      },
    ]);
    setOcupado("resumen");
    setError(null);
    analizarConAsistente(params)
      .then((analisis) =>
        setHilo((h) => [...h, { tipo: "analisis", analisis }]),
      )
      .catch((e) =>
        setError(getErrorMessage(e, "No se pudo generar el resumen.")),
      )
      .finally(() => {
        setOcupado(null);
        refrescarEstado();
      });
  };

  /** "Volver a redactar": descarta lo guardado y reemplaza ese mensaje. */
  const rehacer = (i: number) => {
    if (enCurso) return;
    setRehaciendo(i);
    setError(null);
    analizarConAsistente(params, true)
      .then((analisis) =>
        setHilo((h) =>
          h.map((e, j) => (j === i ? { tipo: "analisis", analisis } : e)),
        ),
      )
      .catch((e) =>
        setError(getErrorMessage(e, "No se pudo volver a redactar.")),
      )
      .finally(() => {
        setRehaciendo(null);
        refrescarEstado();
      });
  };

  const preguntar = (texto: string) => {
    const limpio = texto.trim();
    if (!limpio || enCurso) return;
    enviar([...hilo, { tipo: "pregunta", texto: limpio }]);
    setPregunta("");
  };

  /** Quita la respuesta fallida y vuelve a mandar la misma pregunta. */
  const reintentar = () => {
    if (enCurso || hilo[hilo.length - 1]?.tipo !== "respuesta") return;
    enviar(hilo.slice(0, -1));
  };

  /** Manda el hilo, que ya termina en la pregunta de la persona. */
  const enviar = (conPregunta: Entrada[]) => {
    setHilo(conPregunta);
    setOcupado("chat");
    setError(null);
    conversarConAsistente(
      {
        equipo: params.equipo,
        gas: params.gas,
        desde: params.desde,
        hasta: params.hasta,
      },
      historial(conPregunta),
    )
      .then((r) => {
        setHilo((h) => [...h, { tipo: "respuesta", ...r }]);
        setEstadoIA(r.ia);
      })
      .catch((e) =>
        setError(getErrorMessage(e, "No se pudo consultar al asistente.")),
      )
      .finally(() => setOcupado(null));
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="shrink-0 border-b border-[var(--lg-overlay-border)] px-4 py-2">
        <RutaModelos estado={estadoIA} />
      </div>
      <div
        ref={conversacion}
        role="log"
        aria-label="Conversación sobre la jornada"
        aria-live="polite"
        aria-relevant="additions"
        aria-busy={enCurso}
        onScroll={() => {
          const el = conversacion.current;
          if (el)
            seguirFinal.current =
              el.scrollHeight - el.scrollTop - el.clientHeight < 80;
        }}
        className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain p-4 [overflow-wrap:anywhere]"
      >
        {hilo.length === 0 && (
          <p className="max-w-2xl text-[13px] text-[var(--lg-on-surface-variant)]">
            Consulta las lecturas de {gas} o genera un resumen de la jornada.
          </p>
        )}

        {privacidad && <Aviso tono="info">{privacidad}</Aviso>}

        {hilo.length > 0 && (
          <ol className="flex flex-col gap-4">
            {hilo.map((e, i) =>
              e.tipo === "pregunta" ? (
                <li
                  key={i}
                  className="max-w-[85%] self-end rounded-xl bg-[var(--lg-overlay-medium)] px-3 py-2 text-[13px] text-[var(--lg-on-surface)]"
                >
                  {e.texto}
                </li>
              ) : e.tipo === "analisis" ? (
                <li key={i}>
                  <MensajeAnalisis
                    analisis={e.analisis}
                    rehaciendo={rehaciendo === i}
                    onRehacer={() => rehacer(i)}
                  />
                </li>
              ) : (
                <li key={i} className="flex max-w-[92%] flex-col gap-1.5">
                  {cambioDeModelo(i) && (
                    <p className="text-[11px] text-[var(--lg-on-surface-variant)]">
                      {cambioDeModelo(i)}
                    </p>
                  )}
                  {e.aviso && (
                    <Aviso tono="amber">
                      {e.motor === "ia"
                        ? e.aviso
                        : "La IA no está disponible. Se muestra el resumen automático de esta jornada."}
                    </Aviso>
                  )}
                  <p className="whitespace-pre-line text-[13px] leading-relaxed text-[var(--lg-on-surface)]">
                    {e.texto}
                  </p>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Chip
                      tono="gris"
                      title={e.modelo ? `Modelo: ${e.modelo}` : undefined}
                    >
                      {e.motor === "ia"
                        ? etiquetaModelo(e.letra)
                        : "Reglas locales"}
                    </Chip>
                    {[...new Set(e.herramientas)].map((h) => (
                      <Chip
                        key={h}
                        tono="gris"
                        title="Dato de la pantalla que consultó el asistente"
                      >
                        {NOMBRE_HERRAMIENTA[h] ?? h}
                      </Chip>
                    ))}
                  </div>
                </li>
              ),
            )}
            {ocupado && (
              <li>
                <CargaAsistente tarea={ocupado} estado={estadoIA} />
              </li>
            )}
          </ol>
        )}

        {error && <Aviso tono="red">{error}</Aviso>}

        {!ocupado &&
          (respuestasRapidas.length > 0 ||
            (ultima?.tipo === "respuesta" && ultima.reintentable)) && (
            <div
              className="flex flex-wrap items-center gap-2"
              aria-label="Respuestas rápidas"
            >
              {ultima?.tipo === "respuesta" && ultima.reintentable && (
                <button
                  type="button"
                  className={btnSecundario}
                  onClick={reintentar}
                >
                  <IconRefresh size={15} />
                  Reintentar con la IA
                </button>
              )}
              {respuestasRapidas.map((s) => (
                <button
                  key={s}
                  type="button"
                  className={`${btnEnlace} border border-[var(--lg-overlay-border)]`}
                  onClick={() => preguntar(s)}
                >
                  {s}
                </button>
              ))}
            </div>
          )}

        {/* Atajos: el resumen hasta que esté en el hilo; las preguntas de
            ejemplo solo con el hilo vacío. */}
        {(!yaResumido || hilo.length === 0) && (
          <div className="flex flex-wrap items-center gap-2">
            {!yaResumido && (
              <button
                type="button"
                onClick={resumir}
                disabled={enCurso}
                className={hilo.length === 0 ? btnPrimario : btnSecundario}
              >
                <IconSparkles
                  size={16}
                  className={ocupado === "resumen" ? "animate-pulse" : ""}
                />
                {estadoIA && !estadoIA.activo
                  ? "Resumir jornada"
                  : "Analizar con IA"}
              </button>
            )}
            {hilo.length === 0 &&
              sugerencias.map((s) => (
                <button
                  key={s}
                  type="button"
                  className={`${btnEnlace} border border-[var(--lg-overlay-border)]`}
                  onClick={() => preguntar(s)}
                  disabled={enCurso}
                >
                  {s}
                </button>
              ))}
          </div>
        )}
      </div>
      <div className="shrink-0 border-t border-[var(--lg-overlay-border)] p-4">
        <form
          className="flex items-end gap-2"
          onSubmit={(ev) => {
            ev.preventDefault();
            preguntar(pregunta);
          }}
        >
          <label className="sr-only" htmlFor="pregunta-asistente">
            Pregunta
          </label>
          <textarea
            id="pregunta-asistente"
            className={`${inputCls} mt-0 min-w-0 resize-none`}
            rows={2}
            placeholder={
              hilo.length
                ? "Responde o pregunta otra cosa…"
                : `Pregunta sobre el equipo ${params.equipo}…`
            }
            value={pregunta}
            maxLength={2000}
            onChange={(ev) => setPregunta(ev.target.value)}
            disabled={enCurso}
            onKeyDown={(event) => {
              if (
                event.key === "Enter" &&
                !event.shiftKey &&
                !event.nativeEvent.isComposing
              ) {
                event.preventDefault();
                preguntar(pregunta);
              }
            }}
          />
          <button
            type="submit"
            className={btnPrimario}
            disabled={enCurso || !pregunta.trim()}
            aria-label="Enviar pregunta"
          >
            <IconSend size={15} />
          </button>
        </form>

        <p className="mt-2 text-[11px] text-[var(--lg-on-surface-variant)]">
          Usa los datos de esta jornada. La decisión final es del responsable
          del área.
        </p>
      </div>
    </div>
  );
}
