"use client";

import type {
  EleccionDetector,
  RevisionDetectores,
} from "@/modules/monitoreo/analisis-datos.api";

export function IdentificarDetectores({
  revision,
  elecciones,
  onCambiar,
  deshabilitado,
}: {
  revision: RevisionDetectores;
  elecciones: Record<string, EleccionDetector>;
  onCambiar: (eleccion: EleccionDetector) => void;
  deshabilitado: boolean;
}) {
  return (
    <div className="mt-4 min-h-0 overflow-y-auto text-[13px]">
      <p className="text-[var(--lg-on-surface-variant)]">
        Asocia cada archivo a su detector. La serie permite reunir sus lecturas
        aunque cambie el nombre del archivo. Los equipos nuevos se registrarán
        al confirmar la importación.
      </p>
      <div className="mt-3 grid gap-3">
        {revision.pendientes.map((p) => {
          const e = elecciones[p.clave];
          const opciones = revision.catalogo.filter(
            (d) =>
              d.activo &&
              (!d.marca?.trim() || d.marca.toLowerCase().includes(p.origen)) &&
              d.numeroSerie.length <= 60,
          );
          const conflicto =
            p.numeroSerie &&
            revision.catalogo.find(
              (d) =>
                d.numeroSerie.trim().toLowerCase() ===
                p.numeroSerie!.trim().toLowerCase(),
            );
          return (
            <fieldset
              key={p.clave}
              disabled={deshabilitado}
              className="grid gap-2 rounded-xl border border-[var(--lg-overlay-border)] p-3"
            >
              <legend className="px-1 font-semibold text-[var(--lg-on-surface)]">
                {p.origen === "crowcon"
                  ? "Crowcon: identifica el detector"
                  : `Blackline · ${p.numeroSerie}`}
              </legend>
              <p className="break-words text-[12px] text-[var(--lg-on-surface-variant)]">
                {p.archivos.join(", ")}
              </p>
              {p.motivo === "ambiguo" ? (
                <p role="alert" className="text-red-600 dark:text-red-400">
                  Hay varios detectores activos con la serie {p.numeroSerie}.
                  No se puede elegir uno automáticamente. Solicita corregir las
                  series duplicadas en el catálogo y vuelve a revisar los archivos.
                </p>
              ) : p.origen === "crowcon" ? (
                <>
                  <label className="grid gap-1">
                    Detector del catálogo
                    <select
                      aria-label={`Detector de ${p.archivos.join(", ")}`}
                      className="rounded-lg border border-[var(--lg-overlay-border)] bg-[var(--lg-surface-container)] p-2"
                      value={e?.equipoId ?? (e?.registrar ? "nuevo" : "")}
                      onChange={(event) =>
                        onCambiar(
                          event.target.value === "nuevo"
                            ? {
                                clave: p.clave,
                                registrar: true,
                                numeroSerie: "",
                              }
                            : {
                                clave: p.clave,
                                equipoId: event.target.value || undefined,
                              },
                        )
                      }
                    >
                      <option value="">Selecciona un detector</option>
                      {opciones.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.numeroSerie}
                          {d.nombreModelo ? ` · ${d.nombreModelo}` : ""}
                        </option>
                      ))}
                      <option value="nuevo">
                        Registrar detector por su serie…
                      </option>
                    </select>
                  </label>
                  {e?.registrar && (
                    <label className="grid gap-1">
                      Número de serie del detector Crowcon
                      <input
                        type="text"
                        required
                        maxLength={60}
                        autoComplete="off"
                        value={e.numeroSerie ?? ""}
                        className="rounded-lg border border-[var(--lg-overlay-border)] bg-[var(--lg-surface-container)] p-2"
                        onChange={(event) =>
                          onCambiar({ ...e, numeroSerie: event.target.value })
                        }
                      />
                    </label>
                  )}
                </>
              ) : conflicto ? (
                <p role="alert" className="text-red-600 dark:text-red-400">
                  Esta serie ya existe, pero el equipo está inactivo o tiene
                  otra marca. Corrige el detector en el catálogo antes de
                  importar.
                </p>
              ) : (
                <label className="flex items-start gap-2">
                  <input
                    type="checkbox"
                    className="mt-0.5"
                    checked={e?.registrar ?? false}
                    onChange={(event) =>
                      onCambiar({
                        clave: p.clave,
                        registrar: event.target.checked,
                      })
                    }
                  />
                  <span>
                    Registrar el detector Blackline <b>{p.numeroSerie}</b> en el
                    catálogo e importar sus lecturas.
                  </span>
                </label>
              )}
            </fieldset>
          );
        })}
      </div>
    </div>
  );
}
