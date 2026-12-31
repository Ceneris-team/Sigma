"use client";
import {
  NO,
  SI,
  type CampoFormulario,
  type FormularioEsquema,
  type ValoresFicha,
} from "@/modules/campo/ficha-dinamica";

/**
 * HT-43 (SIG-342): renderizador ÚNICO de fichas a partir de la definición del
 * agente. Lo usan la ficha de campo (/campo/ficha) y la vista previa del
 * editor de agentes (HU-28), así que lo que el diseñador ve es exactamente lo
 * que llena el monitorista.
 *
 * Es controlado: no guarda estado propio. Los valores van como texto y los
 * errores llegan por `clave` (los del cliente o los que devuelve el servidor).
 */
export type EstiloRenderizador = "campo" | "panel";

const ESTILOS: Record<
  EstiloRenderizador,
  { control: string; seccion: string; leyenda: string; ayuda: string; etiqueta: string }
> = {
  campo: {
    control:
      "mt-1 w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-project-input text-gray-900 dark:text-gray-100 disabled:opacity-70",
    seccion:
      "rounded-xl border border-black/[0.07] dark:border-white/[0.08] bg-white dark:bg-project-panel p-4",
    leyenda: "px-1 text-[13px] font-semibold text-gray-800 dark:text-project-label",
    ayuda: "mt-1 text-[11px] text-gray-500 dark:text-gray-400",
    etiqueta: "text-[12px] font-medium text-gray-700 dark:text-gray-300",
  },
  panel: {
    control:
      "mt-1 w-full rounded-lg border border-[var(--lg-overlay-border)] bg-[var(--lg-surface-container)] px-3 py-2 text-sm text-[var(--lg-on-surface)]",
    seccion: "rounded-xl border border-[var(--lg-overlay-border)] p-4",
    leyenda: "px-1 text-sm font-semibold",
    ayuda: "mt-1 text-xs text-[var(--lg-on-surface-variant)]",
    etiqueta: "text-sm",
  },
};

interface ControlProps {
  campo: CampoFormulario;
  id: string;
  valor: string;
  error?: string;
  soloLectura: boolean;
  clase: string;
  onCambiar: (valor: string) => void;
}

function Control({ campo, id, valor, error, soloLectura, clase, onCambiar }: ControlProps) {
  const describedBy =
    [campo.ayuda ? `${id}-ayuda` : "", error ? `${id}-error` : ""]
      .filter(Boolean)
      .join(" ") || undefined;
  const comun = {
    id,
    disabled: soloLectura,
    "aria-required": campo.obligatorio,
    "aria-invalid": error ? true : undefined,
    "aria-describedby": describedBy,
    className: `${clase}${error ? " border-red-500 dark:border-red-500" : ""}`,
  };
  switch (campo.tipo) {
    case "texto_largo":
      return (
        <textarea
          rows={3}
          maxLength={campo.maxLongitud}
          value={valor}
          onChange={(e) => onCambiar(e.target.value)}
          {...comun}
        />
      );
    case "numero":
      return (
        <div className="flex items-center gap-2">
          <input
            type="text"
            inputMode="decimal"
            value={valor}
            onChange={(e) => onCambiar(e.target.value)}
            placeholder={
              campo.min !== undefined || campo.max !== undefined
                ? `${campo.min ?? "…"} – ${campo.max ?? "…"}`
                : undefined
            }
            {...comun}
          />
          {campo.unidad && (
            <span className="mt-1 shrink-0 text-xs text-gray-500 dark:text-gray-400">
              {campo.unidad}
            </span>
          )}
        </div>
      );
    case "fecha":
      return (
        <input type="date" value={valor} onChange={(e) => onCambiar(e.target.value)} {...comun} />
      );
    case "hora":
      return (
        <input type="time" value={valor} onChange={(e) => onCambiar(e.target.value)} {...comun} />
      );
    case "lista":
      return (
        <select value={valor} onChange={(e) => onCambiar(e.target.value)} {...comun}>
          <option value="">Selecciona…</option>
          {(campo.opciones ?? []).map((o, i) => (
            <option key={`${o}-${i}`} value={o}>
              {o}
            </option>
          ))}
        </select>
      );
    case "si_no":
      return (
        <div
          role="radiogroup"
          aria-labelledby={`${id}-etiqueta`}
          aria-required={campo.obligatorio}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className="mt-1 flex gap-4 text-sm"
        >
          {[
            { v: SI, t: "Sí" },
            { v: NO, t: "No" },
          ].map((o) => (
            <label key={o.v} className="flex items-center gap-1">
              <input
                type="radio"
                name={`${id}-sn`}
                value={o.v}
                checked={valor === o.v}
                disabled={soloLectura}
                onChange={() => onCambiar(o.v)}
              />
              {o.t}
            </label>
          ))}
          {!soloLectura && valor && !campo.obligatorio && (
            <button
              type="button"
              onClick={() => onCambiar("")}
              className="text-[11px] text-gray-400 underline hover:text-gray-600"
            >
              Limpiar
            </button>
          )}
        </div>
      );
    default:
      return (
        <input
          type="text"
          maxLength={campo.maxLongitud}
          value={valor}
          onChange={(e) => onCambiar(e.target.value)}
          {...comun}
        />
      );
  }
}

export interface RenderizadorFichaProps {
  formulario: FormularioEsquema;
  valores: ValoresFicha;
  onCambiar?: (clave: string, valor: string) => void;
  /** Mensaje por `clave` de campo. */
  errores?: Record<string, string>;
  soloLectura?: boolean;
  /** Prefijo de los `id` HTML, para no chocar si hay dos renderizadores. */
  idPrefijo: string;
  estilo?: EstiloRenderizador;
}

export function RenderizadorFicha({
  formulario,
  valores,
  onCambiar,
  errores = {},
  soloLectura = false,
  idPrefijo,
  estilo = "campo",
}: RenderizadorFichaProps) {
  const e = ESTILOS[estilo];
  return (
    <div className="@container space-y-4">
      {formulario.secciones.map((s) => (
        <fieldset key={s.id} className={e.seccion}>
          <legend className={e.leyenda}>{s.titulo || "Sección sin título"}</legend>
          {s.campos.length === 0 && (
            <p className={`${e.ayuda} italic`}>Sin campos todavía.</p>
          )}
          <div className="grid gap-3 @md:grid-cols-2">
            {s.campos.map((c) => {
              const id = `${idPrefijo}-${s.id}-${c.id}`;
              const error = errores[c.clave];
              const ancho = c.tipo === "texto_largo" ? "@md:col-span-2" : "";
              const etiqueta = (
                <>
                  {c.etiqueta || c.clave}
                  {c.obligatorio && (
                    <span aria-hidden className="text-red-500">
                      {" "}*
                    </span>
                  )}
                </>
              );
              return (
                <div key={c.id} className={ancho} data-clave={c.clave}>
                  {c.tipo === "si_no" ? (
                    <span id={`${id}-etiqueta`} className={e.etiqueta}>
                      {etiqueta}
                    </span>
                  ) : (
                    <label htmlFor={id} className={e.etiqueta}>
                      {etiqueta}
                    </label>
                  )}
                  <Control
                    campo={c}
                    id={id}
                    valor={valores[c.clave] ?? ""}
                    error={error}
                    soloLectura={soloLectura || !onCambiar}
                    clase={e.control}
                    onCambiar={(v) => onCambiar?.(c.clave, v)}
                  />
                  {c.ayuda && (
                    <p id={`${id}-ayuda`} className={e.ayuda}>
                      {c.ayuda}
                    </p>
                  )}
                  {error && (
                    <p id={`${id}-error`} role="alert" className="mt-1 text-[11px] text-red-600">
                      {error}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </fieldset>
      ))}
    </div>
  );
}
