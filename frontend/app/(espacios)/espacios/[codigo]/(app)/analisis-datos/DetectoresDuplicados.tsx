"use client";

import type { DetectorCatalogo } from "@/modules/monitoreo/analisis-datos.api";

/** La resolución usa el inventario que causó el conflicto, dentro de Gases. */
export function DetectoresDuplicados({ detectores, puedeEditar, deshabilitado, onDesactivar, onRevisar }: {
  detectores: DetectorCatalogo[];
  puedeEditar: boolean;
  deshabilitado: boolean;
  onDesactivar: (id: string) => void;
  onRevisar: () => void;
}) {
  return <div className="grid gap-3">
    <p role="alert" className="text-red-600 dark:text-red-400">
      Hay varios detectores activos con la misma serie. Revisa cuál corresponde y desactiva el duplicado.
      La importación permanece bloqueada hasta que quede uno solo activo compatible.
    </p>
    <p>Desactivar conserva el equipo, sus lecturas y su historial. No cambia el identificador del archivo.</p>
    <ul className="grid gap-2" aria-label="Detectores duplicados del espacio">
      {detectores.map(d => <li key={d.id} className="rounded-lg border border-[var(--lg-overlay-border)] p-3 break-words">
        <p><b>Serie: {d.numeroSerie}</b> · {d.marca || "Sin marca"} · {d.nombreModelo || "Sin modelo"} · {d.activo ? "Activo" : "Inactivo"}</p>
        <p className="text-xs text-[var(--lg-on-surface-variant)]">Identificador: {d.id}</p>
        {puedeEditar && d.activo && <button type="button" disabled={deshabilitado}
          className="mt-2 underline disabled:opacity-50" aria-label={`Desactivar duplicado ${d.numeroSerie} (${d.id})`}
          onClick={() => {
            if (window.confirm(`¿Desactivar el detector ${d.numeroSerie} (${d.nombreModelo || d.id})? Se conservarán sus lecturas y se reiniciará la selección del lote.`)) {
              onDesactivar(d.id);
            }
          }}>Desactivar este duplicado</button>}
      </li>)}
    </ul>
    {!puedeEditar && <p>Necesitas el permiso para editar equipos. Solicita a un usuario autorizado que resuelva estos duplicados desde esta misma pantalla.</p>}
    <button type="button" disabled={deshabilitado} className="justify-self-start underline disabled:opacity-50" onClick={onRevisar}>Volver a revisar</button>
  </div>;
}
