"use client";
import {
  TIPOS_CAMPO,
  claveCampo,
  type CampoFormulario,
  type TipoCampo,
} from "@/modules/espacios/editor-agentes";

const input =
  "mt-1 w-full rounded-lg border border-[var(--lg-overlay-border)] bg-[var(--lg-surface-container)] px-3 py-2 text-sm text-[var(--lg-on-surface)]";

const aNumero = (v: string) => (v.trim() === "" ? undefined : Number(v));

/** Panel de propiedades del campo seleccionado en el editor. */
export function PropiedadesCampo({
  campo,
  errores,
  onCambiar,
  onCerrar,
}: {
  campo: CampoFormulario;
  errores: string[];
  onCambiar: (cambios: Partial<CampoFormulario>) => void;
  onCerrar: () => void;
}) {
  const id = (p: string) => `prop-${campo.id}-${p}`;
  return (
    <section
      aria-label={`Propiedades de ${campo.etiqueta || campo.clave}`}
      className="space-y-3 rounded-xl border border-[var(--lg-primary)]/40 bg-[var(--lg-overlay-soft)] p-4"
    >
      <div className="flex items-center justify-between gap-2">
        <h5 className="text-sm font-semibold">Propiedades del campo</h5>
        <button type="button" className="text-xs underline" onClick={onCerrar}>
          Cerrar
        </button>
      </div>
      {errores.length > 0 && (
        <ul
          role="alert"
          className="list-disc rounded-lg bg-red-500/10 p-2 pl-6 text-xs"
        >
          {errores.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      )}
      <label className="block text-sm" htmlFor={id("etiqueta")}>
        Etiqueta
        <input
          id={id("etiqueta")}
          className={input}
          maxLength={120}
          value={campo.etiqueta}
          onChange={(e) => onCambiar({ etiqueta: e.target.value })}
        />
      </label>
      <div className="flex items-end gap-2">
        <label className="block flex-1 text-sm" htmlFor={id("clave")}>
          Clave del dato
          <input
            id={id("clave")}
            className={`${input} font-mono`}
            maxLength={60}
            value={campo.clave}
            onChange={(e) => onCambiar({ clave: e.target.value })}
          />
        </label>
        <button
          type="button"
          className="mb-1 rounded-lg border border-[var(--lg-overlay-border)] px-2 py-2 text-xs"
          onClick={() => onCambiar({ clave: claveCampo(campo.etiqueta) })}
        >
          Desde la etiqueta
        </button>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm" htmlFor={id("tipo")}>
          Tipo
          <select
            id={id("tipo")}
            className={input}
            value={campo.tipo}
            onChange={(e) => onCambiar({ tipo: e.target.value as TipoCampo })}
          >
            {TIPOS_CAMPO.map((t) => (
              <option key={t.tipo} value={t.tipo}>
                {t.etiqueta}
              </option>
            ))}
          </select>
        </label>
        <label className="mt-6 flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={campo.obligatorio}
            onChange={(e) => onCambiar({ obligatorio: e.target.checked })}
          />
          Obligatorio
        </label>
      </div>
      <label className="block text-sm" htmlFor={id("ayuda")}>
        Texto de ayuda (opcional)
        <input
          id={id("ayuda")}
          className={input}
          maxLength={300}
          value={campo.ayuda ?? ""}
          onChange={(e) => onCambiar({ ayuda: e.target.value })}
        />
      </label>
      {campo.tipo === "numero" && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <label className="block text-sm" htmlFor={id("unidad")}>
            Unidad
            <input
              id={id("unidad")}
              className={input}
              maxLength={20}
              value={campo.unidad ?? ""}
              onChange={(e) => onCambiar({ unidad: e.target.value })}
            />
          </label>
          <label className="block text-sm" htmlFor={id("min")}>
            Mínimo
            <input
              id={id("min")}
              type="number"
              className={input}
              value={campo.min ?? ""}
              onChange={(e) => onCambiar({ min: aNumero(e.target.value) })}
            />
          </label>
          <label className="block text-sm" htmlFor={id("max")}>
            Máximo
            <input
              id={id("max")}
              type="number"
              className={input}
              value={campo.max ?? ""}
              onChange={(e) => onCambiar({ max: aNumero(e.target.value) })}
            />
          </label>
          <label className="block text-sm" htmlFor={id("decimales")}>
            Decimales
            <input
              id={id("decimales")}
              type="number"
              min={0}
              max={4}
              className={input}
              value={campo.decimales ?? ""}
              onChange={(e) =>
                onCambiar({ decimales: aNumero(e.target.value) })
              }
            />
          </label>
        </div>
      )}
      {campo.tipo === "lista" && (
        <label className="block text-sm" htmlFor={id("opciones")}>
          Opciones (una por línea)
          <textarea
            id={id("opciones")}
            rows={4}
            className={input}
            value={(campo.opciones ?? []).join("\n")}
            onChange={(e) =>
              onCambiar({ opciones: e.target.value.split("\n") })
            }
          />
        </label>
      )}
      {(campo.tipo === "texto" || campo.tipo === "texto_largo") && (
        <label className="block text-sm" htmlFor={id("maxLongitud")}>
          Longitud máxima (opcional)
          <input
            id={id("maxLongitud")}
            type="number"
            min={1}
            max={4000}
            className={input}
            value={campo.maxLongitud ?? ""}
            onChange={(e) =>
              onCambiar({ maxLongitud: aNumero(e.target.value) })
            }
          />
        </label>
      )}
    </section>
  );
}
