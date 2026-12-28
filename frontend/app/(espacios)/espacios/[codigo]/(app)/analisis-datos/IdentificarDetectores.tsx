"use client";
import { useId } from "react";
import { DetectoresDuplicados } from "./DetectoresDuplicados";
import { ORIGEN } from "./formato";

import type {
  EleccionDetector,
  RevisionDetectores,
} from "@/modules/monitoreo/analisis-datos.api";

const claveDeSerie = (serie: string) => {
  const normalizada = serie.trim().toLowerCase();
  return normalizada.replace(/[\s-]+/g, "") || normalizada;
};

export function IdentificarDetectores({
  revision,
  elecciones,
  onCambiar,
  deshabilitado,
  puedeEditarDuplicados = false,
  onDesactivarDuplicado,
  onRevisarDuplicados,
}: {
  revision: RevisionDetectores;
  elecciones: Record<string, EleccionDetector>;
  onCambiar: (eleccion: EleccionDetector) => void;
  deshabilitado: boolean;
  puedeEditarDuplicados?: boolean;
  onDesactivarDuplicado?: (id: string) => void;
  onRevisarDuplicados?: () => void;
}) {
  const idLote = useId();
  return (
    <div className="mt-4 min-h-0 overflow-y-auto text-[13px]">
      <p className="text-[var(--lg-on-surface-variant)]">
        Asocia cada archivo a su detector. La serie permite reunir sus lecturas
        aunque cambie el nombre del archivo. Los equipos nuevos se registrarán
        al confirmar la importación.
      </p>
      <div className="mt-3 grid gap-3">
        {revision.pendientes.map((p, indice) => {
          const idDetector = `${idLote}-detector-${indice}`;
          const idArchivos = `${idDetector}-archivos`;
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
                claveDeSerie(d.numeroSerie) ===
                claveDeSerie(p.numeroSerie!),
            );
          const serie = p.numeroSerie ?? revision.catalogo.find(d => d.id === e?.equipoId)?.numeroSerie;
          const duplicados = serie ? revision.catalogo.filter(d =>
            claveDeSerie(d.numeroSerie) === claveDeSerie(serie) &&
            (!d.marca?.trim() || d.marca.toLowerCase().includes(p.origen))) : [];
          const ambiguo = p.motivo === "ambiguo" || duplicados.filter(d => d.activo).length > 1;
          return (
            <fieldset
              key={p.clave}
              disabled={deshabilitado}
              className="grid gap-2 rounded-xl border border-[var(--lg-overlay-border)] p-3"
            >
              <legend className="px-1 font-semibold text-[var(--lg-on-surface)]">
                {p.numeroSerie === null
                  ? `${ORIGEN[p.origen].nombre}: identifica el detector`
                  : `${ORIGEN[p.origen].nombre} · ${p.numeroSerie}`}
              </legend>
              <p id={idArchivos} className="break-words text-[12px] text-[var(--lg-on-surface-variant)]">
                {p.archivos.join(", ")}
              </p>
              {ambiguo ? (
                <DetectoresDuplicados detectores={duplicados} puedeEditar={puedeEditarDuplicados && !!onDesactivarDuplicado}
                  deshabilitado={deshabilitado} onDesactivar={id => onDesactivarDuplicado?.(id)}
                  onRevisar={() => onRevisarDuplicados?.()} />
              ) : p.numeroSerie === null ? (
                <>
                  <div className="grid gap-1">
                    <label htmlFor={idDetector}>Detector del catálogo</label>
                    <select
                      id={idDetector}
                      aria-describedby={idArchivos}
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
                  </div>
                  {e?.registrar && (
                    <label className="grid gap-1">
                      Número de serie del detector {ORIGEN[p.origen].nombre}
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
                    Registrar el detector {ORIGEN[p.origen].nombre} <b>{p.numeroSerie}</b> en el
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
