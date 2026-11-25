"use client";

import { useGasesSoloLectura } from "@/modules/monitoreo/AccesoAnalisisDatos";

import { useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { IconCheck } from "@tabler/icons-react";
import { getErrorMessage } from "@/lib/api";
import { rutaEspacio } from "@/lib/rutas-espacio";
import {
  eliminarImportacion,
  importarLote,
  limpiarImportaciones,
  type AlertaImportacion,
  type EleccionDetector,
} from "@/modules/monitoreo/analisis-datos.api";
import { PlantillaEsqueleto } from "@/components/fichas-plantilla/PlantillaPanelUi";
import { FormularioImportacion } from "../FormularioImportacion";
import { ResumenLote } from "../ResumenLote";
import { CoberturaExports } from "../CoberturaExports";
import { ListaImportaciones } from "../ListaImportaciones";
import { HistorialImportaciones } from "../HistorialImportaciones";
import { ConfirmarEliminacion } from "../ConfirmarEliminacion";
import { ModalAlertaImportacion } from "../ModalAlertaImportacion";
import { FormatosAceptados } from "../EstadoVacio";
import { Aviso, Tarjeta } from "../ui";
import { useModuloGases } from "../ModuloGases";

/**
 * "Análisis de gases" · Importar (HU-06, CA2): la importación pasa de ventana
 * emergente a pantalla propia, en cuatro pasos:
 *   1 · marca del detector y 2 · archivos (`FormularioImportacion`),
 *   3 · resultado del lote y 4 · cobertura de exports.
 * Debajo, lo ya importado (con su eliminación) y el historial.
 *
 * Blackline exporta varios archivos de la misma jornada, así que el lote se
 * cuenta por archivo pero las excedencias llegan ya fusionadas: un solo aviso.
 */

type Mensaje = { tono: "info" | "red"; texto: React.ReactNode };

export default function ImportarGasesPage() {
  const { codigo } = useParams<{ codigo: string }>();
  const router = useRouter();
  const m = useModuloGases();
  const soloLectura = useGasesSoloLectura();

  const [importando, setImportando] = useState(false);
  const [resultado, setResultado] = useState<Mensaje | null>(null);
  /** Cambia tras importar bien: el formulario vuelve a empezar vacío. */
  const [lote, setLote] = useState(0);
  // Ventana tras importar: series del lote fuera de límite.
  const [alerta, setAlerta] = useState<{
    subtitulo: string;
    alertas: AlertaImportacion[];
  } | null>(null);

  const [eliminacion, setEliminacion] = useState<
    { id: string; nombre: string } | { todas: true } | null
  >(null);
  const [eliminando, setEliminando] = useState(false);
  const [errorEliminacion, setErrorEliminacion] = useState<string | null>(null);

  const importar = async (
    archivos: File[],
    confirmarCadencia = false,
    detectores: EleccionDetector[] = [],
  ) => {
    if (archivos.length === 0) return;
    setImportando(true);
    setResultado(null);
    try {
      const r = await importarLote(archivos, confirmarCadencia, detectores);
      m.setCobertura(r.cobertura);
      setResultado({
        tono: r.archivos.some((a) => a.error) ? "red" : "info",
        texto: <ResumenLote archivos={r.archivos} />,
      });
      setLote((n) => n + 1);
      await m.cargarResumen();
      await m.cargarSerie();
      if (r.alertas.length > 0) {
        const ok = r.archivos.filter((a) => a.importacion).length;
        setAlerta({
          subtitulo:
            ok === 1
              ? (r.archivos.find((a) => a.importacion)?.nombreArchivo ?? "")
              : `${ok} archivos importados`,
          alertas: r.alertas,
        });
      }
    } catch (e) {
      setResultado({
        tono: "red",
        texto: getErrorMessage(e, "No se pudo importar."),
      });
    } finally {
      setImportando(false);
    }
  };

  /**
   * Quitar una importación o vaciar el módulo. Al vaciarlo hay que soltar la
   * selección y la serie en memoria: el resumen que vuelve ya no tiene ese
   * equipo ni ese gas.
   */
  const confirmarEliminacion = async () => {
    if (!eliminacion || eliminando) return;
    setEliminando(true);
    setErrorEliminacion(null);
    try {
      if ("id" in eliminacion) {
        await eliminarImportacion(eliminacion.id);
        await m.cargarResumen();
        await m.cargarSerie();
      } else {
        await limpiarImportaciones();
        m.reiniciarSeleccion();
        setResultado(null);
        setAlerta(null);
        await m.cargarResumen();
      }
      setEliminacion(null);
    } catch (e) {
      setErrorEliminacion(
        getErrorMessage(
          e,
          "No se pudo eliminar la importación. Inténtalo de nuevo.",
        ),
      );
    } finally {
      setEliminando(false);
    }
  };

  if (m.cargandoResumen && !m.resumen) return <PlantillaEsqueleto filas={2} alto="h-10" />;

  const importaciones = m.resumen?.importaciones ?? [];
  const pasos: Array<[string, boolean]> = [
    ["Marca", true],
    ["Archivos", true],
    ["Resultado del lote", !!resultado],
    ["Cobertura", !!m.cobertura],
  ];

  return (
    <div className="flex flex-col gap-6">
      {!soloLectura && eliminacion && (
        <ConfirmarEliminacion
          nombreArchivo={"id" in eliminacion ? eliminacion.nombre : undefined}
          cantidad={"id" in eliminacion ? 1 : importaciones.length}
          eliminando={eliminando}
          error={errorEliminacion}
          onCerrar={() => {
            if (!eliminando) setEliminacion(null);
          }}
          onConfirmar={() => void confirmarEliminacion()}
        />
      )}
      {alerta && (
        <ModalAlertaImportacion
          subtitulo={alerta.subtitulo}
          alertas={alerta.alertas}
          onCerrar={() => setAlerta(null)}
          onVerSerie={(a) => {
            setAlerta(null);
            router.push(
              `${rutaEspacio(codigo, "/analisis-datos")}?${new URLSearchParams({ equipo: a.equipo, gas: a.gas })}`,
            );
          }}
        />
      )}

      <div>
        <h2 className="text-[15px] font-semibold text-[var(--lg-on-surface)]">
          Importar archivos de detectores
        </h2>
        <ol className="mt-2 flex flex-wrap gap-2 text-[12px]">
          {pasos.map(([nombre, hecho], i) => (
            <li
              key={nombre}
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 ${
                hecho
                  ? "border-emerald-500/40 text-[var(--lg-on-surface)]"
                  : "border-[var(--lg-overlay-border)] text-[var(--lg-on-surface-variant)]"
              }`}
            >
              {hecho && i >= 2 ? (
                <IconCheck size={13} className="text-emerald-600 dark:text-emerald-400" />
              ) : (
                <span className="font-semibold">{i + 1}</span>
              )}
              {nombre}
            </li>
          ))}
        </ol>
      </div>

      {!soloLectura && (
        <FormularioImportacion
          key={lote}
          importando={importando}
          error={resultado?.tono === "red" ? resultado.texto : undefined}
          onImportar={(archivos, confirmarCadencia, detectores) =>
            void importar(archivos, confirmarCadencia, detectores)
          }
        />
      )}

      <Tarjeta titulo="3 · Resultado del lote">
        {resultado ? (
          <Aviso tono={resultado.tono === "red" ? "red" : "info"}>
            {resultado.texto}
          </Aviso>
        ) : (
          <p className="text-[13px] text-[var(--lg-on-surface-variant)]">
            Aquí aparece, archivo por archivo, qué se importó y con qué avisos
            en cuanto envíes un lote.
          </p>
        )}
      </Tarjeta>

      <Tarjeta titulo="4 · Cobertura de exports">
        <p className="mb-3 text-[13px] text-[var(--lg-on-surface-variant)]">
          Qué equipos tienen todos sus archivos. Uno incompleto deja huecos en
          el gráfico.
        </p>
        {m.cobertura ? (
          <CoberturaExports cobertura={m.cobertura} />
        ) : (
          <p className="text-[13px] text-[var(--lg-on-surface-variant)]">
            Sin importaciones todavía.
          </p>
        )}
      </Tarjeta>

      {importaciones.length > 0 ? (
        <Tarjeta titulo="Archivos importados">
          <ListaImportaciones
            soloLectura={soloLectura}
            importaciones={importaciones}
            importando={importando || eliminando}
            mensaje={null}
            cobertura={null}
            onLimpiar={(id, nombre) => {
              setErrorEliminacion(null);
              setEliminacion({ id, nombre });
            }}
            onLimpiarTodo={() => {
              setErrorEliminacion(null);
              setEliminacion({ todas: true });
            }}
          />
        </Tarjeta>
      ) : (
        <FormatosAceptados />
      )}

      {m.resumen && (
        <HistorialImportaciones
          revision={importaciones.map((i) => i.id).join("|")}
        />
      )}
    </div>
  );
}
