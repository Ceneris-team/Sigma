"use client";

import { useEffect, useId, useState } from "react";
import { IconChevronRight } from "@tabler/icons-react";
import type { EstadoIA, ModeloIA } from "@/modules/monitoreo/analisis-datos.api";

/**
 * Quién responde en el asistente y cuánto le queda. Los modelos se nombran
 * por su lugar en la cadena: Modelo A (el principal), Modelo B (el
 * respaldo)… y al final el resumen automático, que no usa IA ni gasta cuota.
 *
 * Las cifras salen del backend tal cual: Groq informa cuántas peticiones le
 * quedan; de Gemini se cuentan las usadas y solo se dice cuántas quedan si
 * el servidor conoce su límite diario. Nada se estima en el navegador.
 */

/**
 * Color de cada proveedor, en "r,g,b" para poder variar la opacidad: así se
 * reconoce de un vistazo quién está pensando. Gemini va en el dorado de la
 * plataforma; Groq en el naranja rojizo de su marca; Claude en terracota.
 * Sin IA, un gris neutro: no es un modelo.
 */
const COLOR: Record<ModeloIA["proveedor"] | "reglas", string> = {
  gemini: "255,205,60",
  groq: "245,80,54",
  anthropic: "217,119,87",
  reglas: "148,163,184",
};

const rgb = (c: string, a = 1) => `rgba(${c},${a})`;

const hora = (iso: string) =>
  new Date(iso).toLocaleTimeString("es-PE", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });

/** Lo que cabe en la píldora: preguntas que quedan, o lo usado si no se sabe. */
function resumenCuota(m: ModeloIA): string {
  const c = m.cuota;
  if (!c) return "";
  if (c.agotadoHasta) return `agotado hasta ${hora(c.agotadoHasta)}`;
  if (c.fuente === "pendiente") return "sin usar hoy";
  if (m.preguntasRestantes !== null)
    return `~${m.preguntasRestantes.toLocaleString("es-PE")} ${m.preguntasRestantes === 1 ? "pregunta" : "preguntas"}`;
  return `${c.usadasHoy} ${c.usadasHoy === 1 ? "consulta usada" : "consultas usadas"} hoy`;
}

/** El detalle completo, para el título emergente. */
function detalleCuota(m: ModeloIA, llamadas: number): string {
  const c = m.cuota;
  const lineas = [`Modelo ${m.letra}: ${m.nombre} (${m.modelo}).`];
  if (c) {
    if (c.agotadoHasta)
      lineas.push(
        `Agotó sus consultas de hoy; vuelve a las ${hora(c.agotadoHasta)}.`,
      );
    if (c.restantes !== null && c.limiteDiario !== null)
      lineas.push(
        `Quedan ${c.restantes} de ${c.limiteDiario} consultas hoy (${c.fuente === "api" ? `dato de ${m.nombre}` : "contadas por el servidor"}).`,
      );
    else if (c.fuente === "pendiente")
      lineas.push(
        `${m.nombre} informa cuántas consultas quedan con cada respuesta; la cifra aparece después de la primera.`,
      );
    else
      lineas.push(
        `${c.usadasHoy} consultas usadas hoy. ${m.nombre} no informa su límite diario, así que solo se puede decir cuántas se usaron.`,
      );
    lineas.push(
      `Cada pregunta usa ~${llamadas} consultas (más si pide varias cifras). La cuota la comparte toda la plataforma.`,
    );
  }
  return lineas.join("\n");
}

/** Píldora de un eslabón: su color siempre en el punto; entera si atiende ahora. */
function estiloPildora(color: string, activo: boolean) {
  return activo
    ? { borderColor: rgb(color, 0.75), backgroundColor: rgb(color, 0.12) }
    : undefined;
}

/** La cadena A › B › Sin IA, con el que atiende ahora resaltado en su color. */
export function RutaModelos({ estado }: { estado: EstadoIA | null }) {
  if (!estado) return null;
  const sinIA = estado.activo === null;
  return (
    <ol
      className="flex flex-wrap items-center gap-1 text-[11px]"
      aria-label="Modelos del asistente, en orden de respaldo"
    >
      {estado.modelos.map((m) => {
        const activo = estado.activo === m.letra;
        const agotado = !!m.cuota?.agotadoHasta;
        const color = COLOR[m.proveedor];
        return (
          <li
            key={m.letra}
            className="flex items-center gap-1"
            title={detalleCuota(m, estado.llamadasPorPregunta)}
          >
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 tabular-nums ${
                activo
                  ? "text-[var(--lg-on-surface)]"
                  : "border-[var(--lg-overlay-border)] text-[var(--lg-on-surface-variant)]"
              } ${agotado ? "opacity-60" : ""}`}
              style={estiloPildora(color, activo)}
            >
              <span
                className="h-1.5 w-1.5 rounded-full"
                style={{ backgroundColor: rgb(color, activo ? 1 : 0.55) }}
                aria-hidden
              />
              <b className="font-semibold">Modelo {m.letra}</b>
              <span>{m.nombre}</span>
              <span
                className={
                  agotado
                    ? "text-amber-700 dark:text-amber-300"
                    : "opacity-80"
                }
              >
                · {resumenCuota(m)}
              </span>
              {activo && <span className="sr-only">(responde ahora)</span>}
            </span>
            <IconChevronRight
              size={12}
              className="text-[var(--lg-on-surface-variant)] opacity-50"
              aria-hidden
            />
          </li>
        );
      })}
      <li
        title="Sin IA: el resumen automático del motor estadístico. No entiende preguntas libres, pero no se agota."
        className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 ${
          sinIA
            ? "text-[var(--lg-on-surface)]"
            : "border-dashed border-[var(--lg-overlay-border)] text-[var(--lg-on-surface-variant)]"
        }`}
        style={estiloPildora(COLOR.reglas, sinIA)}
      >
        <b className="font-semibold">Sin IA</b>
        <span className="opacity-80">· resumen automático</span>
        {sinIA && <span className="sr-only">(responde ahora)</span>}
      </li>
    </ol>
  );
}

/** Segundos desde que se montó: el tiempo que lleva esperando la persona. */
function useSegundos() {
  const [s, setS] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setS((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, []);
  return s;
}

/**
 * Espera del asistente: una lectura de detector que se traza sobre su
 * línea de alarma y se desvanece, en bucle, en el color del modelo que está
 * pensando. Debajo, quién es y cuánto lleva; pasado un rato, qué pasará si
 * no responde (la cadena salta al siguiente modelo y, al final, al resumen
 * automático).
 */
export function CargaAsistente({
  tarea,
  estado,
}: {
  tarea: "resumen" | "chat";
  estado: EstadoIA | null;
}) {
  const s = useSegundos();
  const idTrazo = useId();
  const activo = estado?.modelos.find((m) => m.letra === estado.activo);
  const siguiente = estado?.modelos.find(
    (m) => activo && m.letra > activo.letra && !m.cuota?.agotadoHasta,
  );
  const color = COLOR[activo?.proveedor ?? "reglas"];
  const quien = activo
    ? `Modelo ${activo.letra} (${activo.nombre})`
    : "El motor estadístico";
  const accion =
    tarea === "resumen"
      ? activo
        ? "está redactando el resumen"
        : "está armando el resumen"
      : activo
        ? "está consultando las cifras y pensando la respuesta"
        : "está preparando el resumen";

  return (
    <div
      className="flex items-center gap-3 py-1"
      role="status"
      aria-live="polite"
    >
      <svg
        width="120"
        height="28"
        viewBox="0 0 120 28"
        className="shrink-0 overflow-visible"
        aria-hidden
      >
        {/* Línea de alarma, como en el gráfico de la serie. */}
        <line
          x1="0"
          y1="9"
          x2="120"
          y2="9"
          stroke="currentColor"
          strokeDasharray="2 3"
          className="text-[var(--lg-on-surface-variant)] opacity-30"
        />
        <line
          x1="0"
          y1="26"
          x2="120"
          y2="26"
          stroke="currentColor"
          className="text-[var(--lg-overlay-border)]"
        />
        <path
          id={idTrazo}
          d="M0 22 L10 21 L18 23 L26 16 L32 18 L40 11 L46 14 L54 19 L62 17 L70 6 L76 12 L86 20 L96 18 L104 21 L120 20"
          pathLength={100}
          fill="none"
          stroke={rgb(color)}
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="trazo-lectura"
        />
        <g className="sonda-lectura">
          <circle r="5" fill={rgb(color, 0.22)} className="respiro-sonda" />
          <circle r="2.2" fill={rgb(color)} />
          <animateMotion
            dur="2.4s"
            repeatCount="indefinite"
            keyPoints="0;1;1"
            keyTimes="0;0.7;1"
            calcMode="linear"
          >
            <mpath href={`#${idTrazo}`} />
          </animateMotion>
        </g>
      </svg>
      <div className="min-w-0 text-[12px] leading-snug">
        <p className="text-[var(--lg-on-surface)]">
          {quien} {accion}
          <span className="ml-1.5 tabular-nums text-[var(--lg-on-surface-variant)]">
            {s} s
          </span>
        </p>
        {activo && s >= 15 && (
          <p className="text-[var(--lg-on-surface-variant)]">
            {siguiente
              ? `Si no responde a tiempo, pasa al Modelo ${siguiente.letra} (${siguiente.nombre}).`
              : "Si no responde a tiempo, te dejo el resumen automático."}
          </p>
        )}
      </div>
    </div>
  );
}
