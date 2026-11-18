"use client";
import type {
  CampoFormulario,
  FormularioEsquema,
} from "@/modules/espacios/editor-agentes";

const control =
  "mt-1 w-full rounded-lg border border-[var(--lg-overlay-border)] bg-[var(--lg-surface-container)] px-3 py-2 text-sm text-[var(--lg-on-surface)]";

function Control({ campo, id }: { campo: CampoFormulario; id: string }) {
  const comun = {
    id,
    "aria-required": campo.obligatorio,
    "aria-describedby": campo.ayuda ? `${id}-ayuda` : undefined,
    className: control,
  };
  switch (campo.tipo) {
    case "texto_largo":
      return <textarea rows={3} maxLength={campo.maxLongitud} {...comun} />;
    case "numero":
      return (
        <div className="flex items-center gap-2">
          <input
            type="number"
            min={campo.min}
            max={campo.max}
            step={campo.decimales ? 1 / 10 ** campo.decimales : 1}
            {...comun}
          />
          {campo.unidad && (
            <span className="mt-1 shrink-0 text-xs text-[var(--lg-on-surface-variant)]">
              {campo.unidad}
            </span>
          )}
        </div>
      );
    case "fecha":
      return <input type="date" {...comun} />;
    case "hora":
      return <input type="time" {...comun} />;
    case "lista":
      return (
        <select defaultValue="" {...comun}>
          <option value="">Selecciona…</option>
          {(campo.opciones ?? []).map((o, i) => (
            <option key={`${o}-${i}`}>{o}</option>
          ))}
        </select>
      );
    case "si_no":
      return (
        <div role="radiogroup" className="mt-1 flex gap-4 text-sm">
          {["Sí", "No"].map((o) => (
            <label key={o} className="flex items-center gap-1">
              <input type="radio" name={`${id}-sn`} value={o} /> {o}
            </label>
          ))}
        </div>
      );
    default:
      return <input type="text" maxLength={campo.maxLongitud} {...comun} />;
  }
}

/**
 * HU-28: vista previa del formulario tal como lo vería quien llena la ficha.
 * Se puede escribir para probarlo; no guarda nada.
 */
export function VistaPreviaFormulario({
  formulario,
  nombre,
}: {
  formulario: FormularioEsquema;
  nombre: string;
}) {
  // No es un <form>: vive dentro del formulario del editor. Sus controles no
  // llevan `required` ni `name` (no deben bloquear ni enviar la publicación) y
  // Enter no envía nada.
  return (
    <div
      role="form"
      aria-label={`Vista previa de ${nombre}`}
      className="@container space-y-4"
      onKeyDown={(e) => {
        if (e.key === "Enter" && (e.target as HTMLElement).tagName === "INPUT")
          e.preventDefault();
      }}
    >
      <p className="text-xs text-[var(--lg-on-surface-variant)]">
        Así se verá la ficha. Puedes escribir para probarla; no se guarda.
      </p>
      {formulario.secciones.map((s) => (
        <fieldset
          key={s.id}
          className="rounded-xl border border-[var(--lg-overlay-border)] p-4"
        >
          <legend className="px-1 text-sm font-semibold">
            {s.titulo || "Sección sin título"}
          </legend>
          {s.campos.length === 0 && (
            <p className="text-xs italic text-[var(--lg-on-surface-variant)]">
              Sin campos todavía.
            </p>
          )}
          <div className="grid gap-3 @md:grid-cols-2">
            {s.campos.map((c) => {
              const id = `vp-${s.id}-${c.id}`;
              const ancho = c.tipo === "texto_largo" ? "@md:col-span-2" : "";
              return (
                <div key={c.id} className={ancho}>
                  {c.tipo === "si_no" ? (
                    <span className="text-sm">
                      {c.etiqueta || c.clave}
                      {c.obligatorio && <span aria-hidden> *</span>}
                    </span>
                  ) : (
                    <label htmlFor={id} className="text-sm">
                      {c.etiqueta || c.clave}
                      {c.obligatorio && <span aria-hidden> *</span>}
                    </label>
                  )}
                  <Control campo={c} id={id} />
                  {c.ayuda && (
                    <p
                      id={`${id}-ayuda`}
                      className="mt-1 text-xs text-[var(--lg-on-surface-variant)]"
                    >
                      {c.ayuda}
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
