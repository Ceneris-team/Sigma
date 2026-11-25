"use client";

import {
  IconFileSpreadsheet,
  IconTrash,
  IconUpload,
} from "@tabler/icons-react";
import type {
  Cobertura,
  Resumen,
} from "@/modules/monitoreo/analisis-datos.api";
import { CoberturaExports } from "./CoberturaExports";
import { ORIGEN, TIPO_EXPORT, fmtDia, fmtEntero } from "./formato";
import { Aviso, Colapsable, btnEnlace, btnSecundario } from "./ui";
import { DescargarOriginal } from "./DescargarOriginal";

type Importacion = Resumen["importaciones"][number];

/**
 * Archivos importados: una fila por archivo, plegable, con subir y limpiar como
 * acciones secundarias.
 *
 * Las dos acciones viven en la cabecera y no dentro del plegable: con cinco
 * exports la lista arranca cerrada, y un "quitar" que solo aparece al desplegar
 * es un "quitar" que no existe para quien mira la pantalla.
 */
export function ListaImportaciones({
  soloLectura,
  importaciones,
  importando,
  mensaje,
  cobertura,
  onElegir,
  onLimpiar,
  onLimpiarTodo,
}: {
  soloLectura: boolean;
  importaciones: Importacion[];
  importando: boolean;
  mensaje: { tono: "info" | "red"; texto: React.ReactNode } | null;
  cobertura: Cobertura | null;
  /** Sin él no se muestra «Subir archivos» (en la pantalla Importar el formulario está al lado). */
  onElegir?: () => void;
  onLimpiar: (id: string, nombre: string) => void;
  onLimpiarTodo: () => void;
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
        extra={!soloLectura && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onLimpiarTodo}
              disabled={importando}
              className={`${btnSecundario} hover:text-red-600 dark:hover:text-red-300`}
              title="Elimina las importaciones y sus lecturas. Los originales y el historial se conservan, junto con los límites configurados y las notas."
            >
              <IconTrash size={16} />
              Limpiar todo
            </button>
            {onElegir && (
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
            )}
          </div>
        )}
      >
        <ul className="divide-y divide-[var(--lg-overlay-border)] border-t border-[var(--lg-overlay-border)]">
          {importaciones.map((i) => (
            <li
              key={i.id}
              className="flex flex-wrap items-center gap-3 py-2 text-[13px] text-[var(--lg-on-surface-variant)]"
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
              <DescargarOriginal
                id={i.id}
                nombreArchivo={i.nombreArchivo}
                disponible={i.originalDisponible}
                sha256={i.originalSha256}
              />
              {!soloLectura && (
                <button
                  type="button"
                  onClick={() => onLimpiar(i.id, i.nombreArchivo)}
                  disabled={importando}
                  title="Quita solo este archivo. Las lecturas que también traiga otro se quedan."
                  className={`${btnEnlace} hover:text-red-600 dark:hover:text-red-300`}
                >
                  <IconTrash size={14} /> Quitar
                </button>
              )}
            </li>
          ))}
        </ul>
      </Colapsable>
      {mensaje && <Aviso tono={mensaje.tono}>{mensaje.texto}</Aviso>}
      {cobertura && <CoberturaExports cobertura={cobertura} />}
    </div>
  );
}
