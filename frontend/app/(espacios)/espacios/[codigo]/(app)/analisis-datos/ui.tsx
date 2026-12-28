"use client";

import { useState } from "react";
import {
  IconAlertTriangle,
  IconArrowBackUp,
  IconChevronDown,
  IconInfoCircle,
  IconX,
} from "@tabler/icons-react";
import { quitarDestacado, useDestacado } from "./destacar";

/**
 * Piezas de presentación del módulo Análisis de datos. Reglas de color:
 * rojo solo para "fuera de límite", ámbar solo para advertencias reales
 * (baja cobertura, pendiente de justificar); todo lo demás en neutros.
 */

export const inputCls =
  "mt-1 w-full rounded-lg border border-[var(--lg-overlay-border)] bg-[var(--lg-surface-container-high)] px-3 py-2 text-sm text-[var(--lg-on-surface)] focus:outline-none focus:ring-2 focus:ring-[rgba(255,225,108,0.45)]";
export const labelCls =
  "block text-[11px] font-medium uppercase tracking-wide text-[var(--lg-on-surface-variant)]";
export const btnSecundario =
  "inline-flex items-center gap-2 rounded-xl border border-[var(--lg-overlay-border)] px-3 py-2 text-sm text-[var(--lg-on-surface-variant)] transition-colors hover:bg-[var(--lg-overlay-medium)] hover:text-[var(--lg-on-surface)] disabled:opacity-50";
export const btnPrimario =
  "inline-flex items-center gap-2 rounded-xl bg-[var(--lg-on-surface)] px-3 py-2 text-sm font-semibold text-[var(--lg-surface)] transition-opacity hover:opacity-90 disabled:opacity-50";
/** Acción discreta en línea (ícono + texto), sin borde. */
export const btnEnlace =
  "inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[12px] text-[var(--lg-on-surface-variant)] transition-colors hover:bg-[var(--lg-overlay-medium)] hover:text-[var(--lg-on-surface)] disabled:opacity-50";

/** Título de sección: único nivel tipográfico por encima del cuerpo (13px). */
export function TituloSeccion({ children }: { children: React.ReactNode }) {
  return (
    <h3 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--lg-on-surface-variant)]">
      {children}
    </h3>
  );
}

/** Contenedor de primer nivel (gráfico, tabla). No anidar tarjetas dentro. */
export function Tarjeta({
  id,
  titulo,
  extra,
  children,
}: {
  /** Ancla para llegar a la tarjeta desde otro sitio (p. ej. las preguntas frecuentes). */
  id?: string;
  titulo: React.ReactNode;
  extra?: React.ReactNode;
  children: React.ReactNode;
}) {
  const destacado = useDestacado(id);
  const marco = !destacado
    ? "border-[var(--lg-overlay-border)] bg-[var(--lg-surface-container)]"
    : destacado.fase === "fuerte"
      ? "border-emerald-500 bg-emerald-500/15 shadow-[0_0_0_4px_rgba(16,185,129,0.35)]"
      : "border-emerald-500/60 bg-emerald-500/[0.06] shadow-[0_0_0_2px_rgba(16,185,129,0.15)]";
  return (
    <section
      id={id}
      className={`scroll-mt-4 rounded-2xl border p-5 transition-[background-color,border-color,box-shadow] duration-700 ${marco}`}
    >
      {/* Llegó aquí desde una pregunta frecuente: qué mirar y cómo volver. */}
      {destacado && (
        <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-[12px] text-[var(--lg-on-surface)]">
          <span className="min-w-0 flex-1">
            <b className="text-emerald-700 dark:text-emerald-300">
              Qué mirar aquí:
            </b>{" "}
            {destacado.queVer}
          </span>
          <button
            type="button"
            onClick={() => quitarDestacado(true)}
            className={btnEnlace}
          >
            <IconArrowBackUp size={14} />
            Volver a la pregunta
          </button>
          <button
            type="button"
            onClick={() => quitarDestacado()}
            className={btnEnlace}
            aria-label="Quitar resaltado"
            title="Quitar resaltado"
          >
            <IconX size={14} />
          </button>
        </div>
      )}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <TituloSeccion>{titulo}</TituloSeccion>
        {extra}
      </div>
      {children}
    </section>
  );
}

/** Escala del eje Y del gráfico: con límites, solo dato, o variación ampliada. */
export type EscalaEje = "limites" | "datos" | "variacion";

/**
 * Lo que elige el usuario: una escala fija o "auto", que decide por gas
 * (`escalaAutomatica`) entre límites y datos.
 */
export type EleccionEje = "auto" | EscalaEje;

export type TonoKpi = "normal" | "alerta" | "peligro" | "apagado";

/** KPI plano: valor grande, etiqueta pequeña. Solo se colorea si hay motivo. */
export function Kpi({
  etiqueta,
  valor,
  unidad,
  detalle,
  tono = "normal",
  ayuda,
}: {
  etiqueta: React.ReactNode;
  valor: string;
  unidad?: string;
  detalle?: React.ReactNode;
  tono?: TonoKpi;
  /** ⓘ con la definición del indicador, a la derecha de la etiqueta. */
  ayuda?: React.ReactNode;
}) {
  const color =
    tono === "peligro"
      ? "text-red-600 dark:text-red-300"
      : tono === "alerta"
        ? "text-amber-700 dark:text-amber-300"
        : tono === "apagado"
          ? "text-[var(--lg-on-surface-variant)]"
          : "text-[var(--lg-on-surface)]";
  return (
    <div className="min-w-0 py-1">
      <p className="flex items-center gap-1 text-[11px] font-medium uppercase tracking-wide text-[var(--lg-on-surface-variant)]">
        {etiqueta}
        {ayuda}
      </p>
      <p className={`mt-1 text-2xl font-semibold tabular-nums ${color}`}>
        {valor}
        {unidad && valor !== "—" && valor !== "n/a" && (
          <span className="ml-1 text-sm font-normal text-[var(--lg-on-surface-variant)]">
            {unidad}
          </span>
        )}
      </p>
      {detalle && (
        <p
          className="mt-0.5 line-clamp-2 text-[12px] leading-snug text-[var(--lg-on-surface-variant)]"
          title={typeof detalle === "string" ? detalle : undefined}
        >
          {detalle}
        </p>
      )}
    </div>
  );
}

/** Avisos con fondos sólidos y colores que distinguen su gravedad. */
export function Aviso({
  tono,
  children,
}: {
  tono: "amber" | "red" | "alarma" | "info";
  children: React.ReactNode;
}) {
  if (tono === "info")
    return (
      <p className="flex items-start gap-2 rounded-xl border border-blue-200 bg-blue-50 p-3 text-[13px] text-blue-900 dark:border-blue-800 dark:bg-blue-950 dark:text-blue-100">
        <IconInfoCircle size={16} className="mt-0.5 shrink-0" />
        <span className="min-w-0 wrap-anywhere">{children}</span>
      </p>
    );
  // La alarma que disparó el detector compite con el gráfico que tiene al
  // lado: necesita caja y contorno, no un filete al margen.
  if (tono === "alarma")
    return (
      <div
        role="alert"
        className="flex items-start gap-2.5 rounded-lg border border-red-400 bg-red-50 px-3 py-2.5 text-[13px] font-medium text-red-900 shadow-[0_0_0_3px_rgba(239,68,68,0.12)] dark:border-red-700 dark:bg-red-950 dark:text-red-100"
      >
        <IconAlertTriangle size={17} className="mt-px shrink-0" />
        <div className="min-w-0 wrap-anywhere">{children}</div>
      </div>
    );
  const cls =
    tono === "red"
      ? "border-red-300 bg-red-50 text-red-900 dark:border-red-700 dark:bg-red-950 dark:text-red-100"
      : "border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100";
  return (
    <div
      className={`flex items-start gap-2 rounded-xl border p-3 text-[13px] ${cls}`}
    >
      <IconAlertTriangle size={16} className="mt-0.5 shrink-0" />
      <div className="min-w-0 wrap-anywhere">{children}</div>
    </div>
  );
}

export function Chip({
  tono,
  children,
  title,
}: {
  tono: "rojo" | "ambar" | "gris" | "verde";
  children: React.ReactNode;
  title?: string;
}) {
  const cls = {
    rojo: "bg-red-500/15 font-semibold text-red-700 dark:text-red-300",
    ambar: "bg-amber-500/15 text-amber-800 dark:text-amber-300",
    gris: "bg-[var(--lg-overlay-medium)] text-[var(--lg-on-surface-variant)]",
    verde:
      "bg-emerald-500/20 font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-500/40 dark:text-emerald-300",
  }[tono];
  return (
    <span
      title={title}
      className={`inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] ${cls}`}
    >
      {children}
    </span>
  );
}

/** Bloque plegable con cabecera de texto pequeño. Controlado o no. */
export function Colapsable({
  titulo,
  abierto,
  onToggle,
  abiertoInicial = false,
  extra,
  children,
}: {
  titulo: React.ReactNode;
  abierto?: boolean;
  onToggle?: (abierto: boolean) => void;
  abiertoInicial?: boolean;
  /** Contenido a la derecha de la cabecera (no dispara el toggle). */
  extra?: React.ReactNode;
  children: React.ReactNode;
}) {
  const [interno, setInterno] = useState(abiertoInicial);
  const estaAbierto = abierto ?? interno;
  const toggle = () => {
    const nuevo = !estaAbierto;
    if (onToggle) onToggle(nuevo);
    if (abierto === undefined) setInterno(nuevo);
  };
  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={toggle}
          aria-expanded={estaAbierto}
          className="inline-flex items-center gap-1.5 text-[12px] text-[var(--lg-on-surface-variant)] transition-colors hover:text-[var(--lg-on-surface)]"
        >
          <IconChevronDown
            size={14}
            className={`transition-transform ${estaAbierto ? "" : "-rotate-90"}`}
          />
          {titulo}
        </button>
        {extra}
      </div>
      {estaAbierto && <div className="mt-3">{children}</div>}
    </div>
  );
}
