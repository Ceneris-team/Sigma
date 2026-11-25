"use client";

import { useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  IconFileSpreadsheet,
  IconFileTypePdf,
  IconLoader2,
} from "@tabler/icons-react";
import { getErrorMessage } from "@/lib/api";
import { rutaEspacio } from "@/lib/rutas-espacio";
import { descargarReporteTecnico } from "@/modules/monitoreo/analisis-datos.api";
import {
  PlantillaEsqueleto,
  PlantillaError,
  PlantillaVacio,
} from "@/components/fichas-plantilla/PlantillaPanelUi";
import { DescargarOriginal } from "../DescargarOriginal";
import { Tarjeta, btnPrimario, btnSecundario } from "../ui";
import { gasLabel } from "../formato";
import { useModuloGases } from "../ModuloGases";

/**
 * "Análisis de gases" · Reportes (HU-06): lo que se entrega, con los filtros
 * de arriba (equipo y rango).
 *
 * - Informe PDF: el reporte técnico de alarmas que antes se lanzaba desde la
 *   cabecera de la página única.
 * - Excel hora a hora: sale del mismo rango y bloque que muestra la tabla
 *   (HU-09), así que se exporta desde Jornadas; aquí se explica y se enlaza.
 * - Archivos originales: los exports tal como se subieron, para auditoría.
 */
export default function ReportesGasesPage() {
  const { codigo } = useParams<{ codigo: string }>();
  const m = useModuloGases();
  const [generando, setGenerando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (m.cargandoResumen && !m.resumen) return <PlantillaEsqueleto filas={2} alto="h-10" />;
  if (!m.resumen || m.resumen.importaciones.length === 0) {
    return (
      <PlantillaVacio>
        No hay lecturas importadas: los reportes se generan a partir de lo que
        se importa.
      </PlantillaVacio>
    );
  }

  const rango =
    m.desde || m.hasta
      ? `${m.desde || "inicio"} → ${m.hasta || "fin"}`
      : "toda la importación";

  const descargarPdf = async () => {
    setGenerando(true);
    setError(null);
    try {
      await descargarReporteTecnico({
        equipo: m.equipo || undefined,
        desde: m.desde || undefined,
        hasta: m.hasta || undefined,
      });
    } catch (e) {
      setError(getErrorMessage(e, "No se pudo generar el reporte."));
    } finally {
      setGenerando(false);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <p className="text-[13px] text-[var(--lg-on-surface-variant)]">
        Usan los filtros de arriba:{" "}
        <b className="text-[var(--lg-on-surface)]">
          {m.equipo || "todos los equipos"}
          {m.gas ? ` · ${gasLabel(m.gas)}` : ""} · {rango}
        </b>
        .
      </p>

      {error && <PlantillaError>{error}</PlantillaError>}

      <div className="grid gap-4 md:grid-cols-2">
        <Tarjeta titulo="Informe PDF de la jornada">
          <p className="mb-3 text-[13px] leading-relaxed text-[var(--lg-on-surface-variant)]">
            Reporte técnico de alarmas del equipo y el rango elegidos, con el
            formato que hoy se entrega a mano. Se evalúa con los límites
            vigentes del programa.
          </p>
          {m.simulando && (
            <p className="mb-3 text-[13px] leading-relaxed text-[var(--lg-on-surface-variant)]">
              Hay una simulación abierta en el Panel. Sal de ella para generar
              el PDF, o exporta el escenario simulado desde la tabla de
              Jornadas.
            </p>
          )}
          <button
            type="button"
            onClick={() => void descargarPdf()}
            // HU-18: el PDF se arma con los límites vigentes de todos los
            // gases; en simulación diría lo que la pantalla no muestra.
            disabled={generando || m.simulando || m.resumen.series.length === 0}
            title={
              m.simulando
                ? "El reporte técnico usa los límites vigentes. Sal de la simulación para generarlo, o exporta el escenario simulado desde la tabla de Jornadas."
                : undefined
            }
            className={btnPrimario}
          >
            {generando ? (
              <IconLoader2 size={16} className="animate-spin" />
            ) : (
              <IconFileTypePdf size={16} />
            )}
            {generando ? "Generando…" : "Generar PDF"}
          </button>
        </Tarjeta>

        <Tarjeta titulo="Excel hora a hora">
          <p className="mb-3 text-[13px] leading-relaxed text-[var(--lg-on-surface-variant)]">
            Una hoja con cada bloque (cobertura, estado y justificación) y otra
            con las alarmas. Sale del rango y del tamaño de bloque que elijas en
            la tabla de Jornadas, así que se exporta desde allí: lo que se
            descarga es exactamente lo que se ve.
          </p>
          <Link
            className={btnSecundario}
            href={`${rutaEspacio(codigo, "/analisis-datos/jornadas")}${m.querySeleccion ? `?${m.querySeleccion}` : ""}`}
          >
            <IconFileSpreadsheet size={16} />
            Ir a Jornadas para exportar
          </Link>
        </Tarjeta>
      </div>

      <Tarjeta titulo="Archivos originales">
        <p className="mb-3 text-[13px] leading-relaxed text-[var(--lg-on-surface-variant)]">
          Los exports de las consolas tal como se subieron, para auditoría.
        </p>
        <ul className="flex flex-col divide-y divide-[var(--lg-overlay-border)] text-[13px]">
          {m.resumen.importaciones.map((i) => (
            <li
              key={i.id}
              className="flex flex-wrap items-center justify-between gap-2 py-2"
            >
              <span className="min-w-0 flex-1 truncate text-[var(--lg-on-surface)]">
                {i.nombreArchivo}
              </span>
              <DescargarOriginal
                id={i.id}
                nombreArchivo={i.nombreArchivo}
                disponible={i.originalDisponible}
                sha256={i.originalSha256}
              />
            </li>
          ))}
        </ul>
      </Tarjeta>
    </div>
  );
}
