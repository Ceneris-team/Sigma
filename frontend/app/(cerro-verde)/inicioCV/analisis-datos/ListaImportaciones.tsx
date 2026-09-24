"use client";

import {
  IconFileSpreadsheet,
  IconTrash,
  IconUpload,
} from "@tabler/icons-react";
import type { Cobertura, Resumen } from "@/modules/monitoreo/analisis-datos.api";
import { CoberturaExports } from "./CoberturaExports";
import { ORIGEN, TIPO_EXPORT, fmtDia, fmtEntero } from "./formato";
import { Aviso, Colapsable, btnEnlace, btnSecundario } from "./ui";

type Importacion = Resumen["importaciones"][number];

/** Archivos importados: una fila por archivo, plegable, con subir como acción secundaria. */
export function ListaImportaciones({
  importaciones,
  importando,
  mensaje,
  cobertura,
  onElegir,
  onLimpiar,
}: {
  importaciones: Importacion[];
  importando: boolean;
  mensaje: { tono: "info" | "red"; texto: React.ReactNode } | null;
  cobertura: Cobertura | null;
  onElegir: () => void;
  onLimpiar: (id: string, nombre: string) => void;
}) {
  const lecturas = importaciones.reduce((s, i) => s + i.filasImportadas, 0);
  const n = importaciones.length;
  return (
    <div className="flex flex-col gap-3">
      <Colapsable
        abiertoInicial={n <= 3}
        titulo={
          <>
            <span className="font-medium text-[var(--lg-on-surface)]">
              {n === 1 ? "1 archivo" : `${n} archivos`}
            </span>
            <span>· {fmtEntero(lecturas)} lecturas</span>
          </>
        }
        extra={
          <button
            type="button"
            onClick={onElegir}
            disabled={importando}
            className={btnSecundario}
            title="Blackline (.xlsx) o Crowcon (.csv). Se pueden subir varios a la vez; volver a subir el mismo archivo no duplica lecturas."
          >
            <IconUpload size={16} />
            {importando ? "Importando…" : "Subir archivos"}
          </button>
        }
      >
        <ul className="divide-y divide-[var(--lg-overlay-border)] border-t border-[var(--lg-overlay-border)]">
          {importaciones.map((i) => (
            <li
              key={i.id}
              className="flex items-center gap-3 py-2 text-[13px] text-[var(--lg-on-surface-variant)]"
            >
              <IconFileSpreadsheet size={16} className="shrink-0" />
              <span className="min-w-0 flex-1 truncate">
                <span className="font-medium text-[var(--lg-on-surface)]">
                  {i.nombreArchivo}
                </span>
                <span className="ml-2">
                  {ORIGEN[i.origen].nombre}
                  {i.tipoExport !== "desconocido" &&
                    i.tipoExport !== "crowcon" &&
                    ` · ${TIPO_EXPORT[i.tipoExport].nombre}`}
                </span>
              </span>
              <span className="hidden whitespace-nowrap tabular-nums sm:inline">
                {i.desde && i.hasta
                  ? `${fmtDia(i.desde)} → ${fmtDia(i.hasta)}`
                  : "—"}
              </span>
              <span className="whitespace-nowrap tabular-nums">
                {fmtEntero(i.filasImportadas)} lect.
              </span>
              <button
                type="button"
                onClick={() => onLimpiar(i.id, i.nombreArchivo)}
                className={`${btnEnlace} hover:text-red-600 dark:hover:text-red-300`}
              >
                <IconTrash size={14} /> Limpiar
              </button>
            </li>
          ))}
        </ul>
      </Colapsable>
      {mensaje && <Aviso tono={mensaje.tono}>{mensaje.texto}</Aviso>}
      {cobertura && <CoberturaExports cobertura={cobertura} />}
    </div>
  );
}
