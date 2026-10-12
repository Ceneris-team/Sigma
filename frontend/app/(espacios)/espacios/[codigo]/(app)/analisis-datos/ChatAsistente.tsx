"use client";

import { useState } from "react";
import { IconMessageCircle, IconSend } from "@tabler/icons-react";
import { getErrorMessage } from "@/lib/api";
import {
  conversarConAsistente,
  type MensajeChat,
  type ParamsSerie,
  type RespuestaChat,
} from "@/modules/monitoreo/analisis-datos.api";
import { gasLabel } from "./formato";
import { Aviso, Chip, TituloSeccion, btnPrimario, btnEnlace, inputCls } from "./ui";

/**
 * Preguntas libres sobre el equipo y el rango de la pantalla. El backend le
 * da al modelo herramientas de solo lectura sobre el motor estadístico: las
 * cifras las calcula el código y el modelo solo las interpreta. Debajo de
 * cada respuesta se dice de qué herramientas salió, para poder contrastarla
 * con los paneles.
 *
 * El hilo vive solo aquí: viaja entero en cada pregunta y se pierde al
 * cambiar de serie.
 */

/** Lo que cabe en una petición; el backend rechaza más de 12 mensajes. */
const MAX_HISTORIAL = 11;

const NOMBRE_HERRAMIENTA: Record<string, string> = {
  inventario: "inventario",
  resumen_exposicion: "exposición",
  perfil_horario: "perfil por hora",
  anomalias: "anomalías",
  correlacion_gases: "correlación",
  calidad_sensor: "calidad del sensor",
  puntos_calientes: "puntos calientes",
  comparativos: "comparativos",
};

type Entrada =
  | { rol: "usuario"; texto: string }
  | ({ rol: "asistente" } & RespuestaChat);

export function ChatAsistente({ params }: { params: ParamsSerie }) {
  const [hilo, setHilo] = useState<Entrada[]>([]);
  const [pregunta, setPregunta] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const sugerencias = [
    `¿A qué hora del día sube más el ${gasLabel(params.gas)}?`,
    "¿Hubo anomalías fuera de lo habitual de la serie?",
    "¿El sensor muestra deriva o lecturas negativas?",
    "¿Se relacionan los gases entre sí?",
  ];

  const enviar = (texto: string) => {
    const limpio = texto.trim();
    if (!limpio || enviando) return;
    const nuevo: Entrada = { rol: "usuario", texto: limpio };
    const conPregunta = [...hilo, nuevo];
    const mensajes: MensajeChat[] = conPregunta
      .slice(-MAX_HISTORIAL)
      .map((e) => ({ rol: e.rol, texto: e.texto }));
    // El historial recortado tiene que empezar por una pregunta.
    while (mensajes.length > 1 && mensajes[0].rol !== "usuario")
      mensajes.shift();
    setHilo(conPregunta);
    setPregunta("");
    setEnviando(true);
    setError(null);
    conversarConAsistente(
      {
        equipo: params.equipo,
        gas: params.gas,
        desde: params.desde,
        hasta: params.hasta,
      },
      mensajes,
    )
      .then((r) => setHilo((h) => [...h, { rol: "asistente", ...r }]))
      .catch((e) =>
        setError(getErrorMessage(e, "No se pudo consultar al asistente.")),
      )
      .finally(() => setEnviando(false));
  };

  return (
    <div className="flex flex-col gap-3 border-t border-[var(--lg-overlay-border)] pt-4">
      <TituloSeccion>
        <span className="inline-flex items-center gap-1.5">
          <IconMessageCircle size={13} />
          Preguntar sobre los datos
        </span>
      </TituloSeccion>

      {hilo.length === 0 && (
        <div className="flex flex-wrap gap-2">
          {sugerencias.map((s) => (
            <button
              key={s}
              type="button"
              className={`${btnEnlace} border border-[var(--lg-overlay-border)]`}
              onClick={() => enviar(s)}
              disabled={enviando}
            >
              {s}
            </button>
          ))}
        </div>
      )}

      {hilo.length > 0 && (
        <ol className="flex max-h-[420px] flex-col gap-3 overflow-y-auto pr-1">
          {hilo.map((e, i) =>
            e.rol === "usuario" ? (
              <li
                key={i}
                className="self-end max-w-[85%] rounded-xl bg-[var(--lg-overlay-medium)] px-3 py-2 text-[13px] text-[var(--lg-on-surface)]"
              >
                {e.texto}
              </li>
            ) : (
              <li key={i} className="flex max-w-[92%] flex-col gap-1.5">
                {e.aviso && <Aviso tono="amber">{e.aviso}</Aviso>}
                <p className="whitespace-pre-line text-[13px] leading-relaxed text-[var(--lg-on-surface)]">
                  {e.texto}
                </p>
                <div className="flex flex-wrap items-center gap-1.5">
                  <Chip
                    tono="gris"
                    title={e.modelo ? `Modelo: ${e.modelo}` : undefined}
                  >
                    {e.motor === "ia" ? "IA" : "Reglas locales"}
                  </Chip>
                  {[...new Set(e.herramientas)].map((h) => (
                    <Chip
                      key={h}
                      tono="gris"
                      title="Herramienta del motor estadístico que consultó el asistente"
                    >
                      {NOMBRE_HERRAMIENTA[h] ?? h}
                    </Chip>
                  ))}
                </div>
              </li>
            ),
          )}
          {enviando && (
            <li className="text-[12px] text-[var(--lg-on-surface-variant)]">
              Consultando el motor estadístico…
            </li>
          )}
        </ol>
      )}

      {error && <Aviso tono="red">{error}</Aviso>}

      <form
        className="flex items-end gap-2"
        onSubmit={(ev) => {
          ev.preventDefault();
          enviar(pregunta);
        }}
      >
        <label className="sr-only" htmlFor="pregunta-asistente">
          Pregunta
        </label>
        <input
          id="pregunta-asistente"
          className={`${inputCls} mt-0`}
          placeholder={`Pregunta sobre el equipo ${params.equipo}…`}
          value={pregunta}
          maxLength={2000}
          onChange={(ev) => setPregunta(ev.target.value)}
          disabled={enviando}
        />
        <button
          type="submit"
          className={btnPrimario}
          disabled={enviando || !pregunta.trim()}
        >
          <IconSend size={15} />
          Preguntar
        </button>
      </form>
      <p className="text-[11px] text-[var(--lg-on-surface-variant)]">
        Las cifras salen del motor estadístico de la plataforma; la IA las
        interpreta. Es estadística descriptiva, no predicción.
      </p>
    </div>
  );
}
