"use client";

import {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  IconAlertTriangle,
  IconChartHistogram,
  IconFileSpreadsheet,
  IconFileTypePdf,
  IconRefresh,
  IconZoomReset,
} from "@tabler/icons-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { rutaEspacio } from "@/lib/rutas-espacio";
import { getErrorMessage } from "@/lib/api";
import { errorRangoAnalisis } from "@/modules/monitoreo/rango-analisis";
import { AvisoDetector } from "@/modules/monitoreo/AvisoDetector";
import { AccesoAnalisisDatos } from "@/modules/monitoreo/AccesoAnalisisDatos";
import {
  eliminarImportacion,
  limpiarImportaciones,
  guardarJustificacion,
  importarLote,
  obtenerCobertura,
  obtenerResumen,
  descargarReporteTecnico,
  obtenerSerie,
  type AlertaImportacion,
  type Cobertura,
  type EpisodioAlarma,
  type OrigenLecturas,
  type Resumen,
  type Serie,
  type SerieDisponible,
  type Umbral,
  type EleccionDetector,
} from "@/modules/monitoreo/analisis-datos.api";
import { useTheme } from "@/modules/theme/ThemeContext";
import {
  CvEsqueleto,
  CvError,
  CvPanelHero,
  CvVacio,
} from "@/components/cerro-verde/CvPanelUi";
import { EChart, type RangoZoom } from "@/components/cerro-verde/EChart";
import { GraficoExposicion, LecturaInstantanea } from "./GraficoExposicion";
import {
  eventosMarcados,
  hayCruces,
  idGraficoTrazo,
} from "./grafico-exposicion";
import { AvisoHuecos } from "./AvisoHuecos";
import { fmtHora, fmtMinutos, fmtValor, gasLabel } from "./formato";
import {
  Aviso,
  Colapsable,
  Tarjeta,
  btnEnlace,
  btnSecundario,
  type EleccionEje,
} from "./ui";
import { EstadoVacio } from "./EstadoVacio";
import { ListaImportaciones } from "./ListaImportaciones";
import { HistorialImportaciones } from "./HistorialImportaciones";
import { ConfirmarEliminacion } from "./ConfirmarEliminacion";
import { GlosarioOrigenes, PreguntasFrecuentes } from "./Glosario";
import { BarraFiltros } from "./BarraFiltros";
import {
  BannerPeligro,
  BannerSinPeligro,
  FraseAlarma,
  type Medicion,
} from "./BannerPeligro";
import { KpiGrid } from "./KpiGrid";
import { TablaHoras, claveAlarmaTabla, type EdicionJust } from "./TablaHoras";
import { ModalAlertaImportacion } from "./ModalAlertaImportacion";
import { ModalSubirArchivos } from "./ModalSubirArchivos";
import { ResumenLote } from "./ResumenLote";
import { ClaveGrafico, textoVista } from "./ClaveGrafico";
import { ComparacionOrigenes } from "./ComparacionOrigenes";
import { SeguridadJornadas } from "./SeguridadJornadas";
import { PestanasJornada } from "./PestanasJornada";
import { useDetalleJornada } from "./useDetalleJornada";
import { ResumenGases, useEstadoGases } from "./ResumenGases";
import { AsistenteLateral } from "./AsistenteLateral";
import {
  construirOpcion,
  elementosGrafico,
  construirPosiciones,
  escalaAutomatica,
  MIN_POR_POSICION,
  sumarMinutos,
  ventanaCentradaEn,
  type Posicion,
  type PosDato,
  type Ventana,
} from "./grafico";
import {
  minimoDelEstandar,
  serieConLimites,
  type OrigenLimites,
} from "./limites";

/**
 * "Análisis de datos" (proyecto Minsur): seguimiento en el tiempo de las lecturas
 * de detectores de gases importadas del export de Blackline o Crowcon. El
 * backend lleva las lecturas a una malla de 5 min (12 puntos por hora) y
 * agrega hora a hora en SQL; aquí solo se elige la serie, se dibuja y se
 * editan los límites. La presentación vive en los archivos vecinos
 * (EstadoVacio, BarraFiltros, KpiGrid, BannerPeligro, TablaHoras,
 * AsistenteIA, ui) y la opción de ECharts se arma en `grafico.ts`.
 */

/**
 * «Lectura instantánea»: cada lectura tal como llegó, sobre tiempo real.
 * «Por hora»: promedio y banda mín–máx de cada hora. La malla de bloques de
 * 5 min se quitó de aquí: repetía la instantánea y aplanaba las ráfagas.
 */
type Vista = "instantanea" | "horas";

const segmentoCls = (activo: boolean) =>
  `rounded-md px-2.5 py-1 transition-colors ${
    activo
      ? "bg-[var(--lg-surface-container-highest)] font-semibold text-[var(--lg-on-surface)] shadow-sm"
      : "text-[var(--lg-on-surface-variant)] hover:text-[var(--lg-on-surface)]"
  }`;

// ── Página ───────────────────────────────────────────────────────────────────

export default function AnalisisDatosPage() {
  return (
    <AccesoAnalisisDatos>
      <Suspense fallback={<CvEsqueleto filas={3} alto="h-28" />}>
        <AnalisisDatosContenido />
      </Suspense>
    </AccesoAnalisisDatos>
  );
}

function AnalisisDatosContenido() {
  const { codigo } = useParams<{ codigo: string }>();
  const { theme } = useTheme();

  const [asistenteAbierto, setAsistenteAbierto] = useState(false);
  const ultimaSolicitudSerie = useRef(0);
  const [resumen, setResumen] = useState<Resumen | null>(null);
  const [revisionUmbrales, setRevisionUmbrales] = useState(0);
  const [cargandoResumen, setCargandoResumen] = useState(true);
  const [errorResumen, setErrorResumen] = useState<string | null>(null);

  const {
    equipo: equipoUrl,
    gas: gasUrl,
    desde,
    hasta,
    setEquipo,
    setGas,
    setDesde,
    setHasta,
    pestana,
    cambiarPestana,
  } = useDetalleJornada();
  // Mantener la selección predeterminada existente sin sobrescribir la URL
  // durante el render. Los enlaces de pestañas incluyen la selección efectiva.
  const seleccion =
    resumen?.series.find((s) => s.equipo === equipoUrl && s.gas === gasUrl) ??
    [...(resumen?.series ?? [])]
      .filter((s) => s.equipo === equipoUrl)
      .sort((a, b) => b.lecturas - a.lecturas)[0] ??
    [...(resumen?.series ?? [])].sort((a, b) => b.lecturas - a.lecturas)[0];
  const equipo = seleccion?.equipo ?? equipoUrl;
  const gas = seleccion?.gas ?? gasUrl;
  const [vista, setVista] = useState<Vista>("instantanea");
  // Arranca en "auto": con "limites" fijo el eje de H₂S llega a 18 ppm por la
  // Evacuación y una jornada de 0.67 ppm se ve como una raya en el suelo; con
  // "datos" fijo el límite no se ve ni cuando el gas se le acerca.
  const [eleccionEje, setEleccionEje] = useState<EleccionEje>("auto");
  /** Límites que dibujan los gráficos: los del estándar o los del equipo. */
  const [origenLimites, setOrigenLimites] = useState<OrigenLimites>("norma");
  // Separar la serie en una curva por archivo importado. Cuesta una consulta
  // más, así que solo se pide cuando está activo.
  const [compararOrigenes, setCompararOrigenes] = useState(false);
  // Rango visible del zoom de la vista «Por hora», en tiempo.
  const [ventana, setVentana] = useState<Ventana | null>(null);

  const [serie, setSerie] = useState<Serie | null>(null);
  // Justificación en edición: hora + texto; null cuando no se edita ninguna.
  const [edicionJust, setEdicionJust] = useState<EdicionJust>(null);
  const [guardandoJust, setGuardandoJust] = useState(false);
  const [errorJust, setErrorJust] = useState<string | null>(null);

  const guardarJust = (hora: string, texto: string) => {
    if (!serie) return;
    setGuardandoJust(true);
    setErrorJust(null);
    guardarJustificacion({ equipo: serie.equipo, gas: serie.gas, hora, texto })
      .then((j) => {
        setSerie((prev) =>
          prev
            ? {
                ...prev,
                horas: prev.horas.map((h) =>
                  h.hora === hora ? { ...h, justificacion: j.texto } : h,
                ),
              }
            : prev,
        );
        setEdicionJust(null);
      })
      .catch((e) =>
        setErrorJust(
          getErrorMessage(e, "No se pudo guardar la justificación."),
        ),
      )
      .finally(() => setGuardandoJust(false));
  };
  /** Clave de parámetros de la última serie cargada; si difiere de la actual, está cargando. */
  const [claveCargada, setClaveCargada] = useState("");
  const [errorSolicitudSerie, setErrorSerie] = useState<string | null>(null);
  const errorRango = errorRangoAnalisis(desde, hasta);
  const errorSerie = errorRango ?? errorSolicitudSerie;

  const [generandoReporte, setGenerandoReporte] = useState(false);
  const [errorReporte, setErrorReporte] = useState<string | null>(null);

  const [importando, setImportando] = useState(false);
  const [eliminacion, setEliminacion] = useState<
    { id: string; nombre: string } | { todas: true } | null
  >(null);
  const [eliminando, setEliminando] = useState(false);
  const [errorEliminacion, setErrorEliminacion] = useState<string | null>(null);
  const [mensajeImport, setMensajeImport] = useState<{
    tono: "info" | "red";
    texto: React.ReactNode;
  } | null>(null);
  const [subirAbierto, setSubirAbierto] = useState(false);
  // Lo soltado en la página vacía: la ventana lo reparte en sus casillas y
  // espera a que estén los obligatorios antes de enviar.
  const [archivosSoltados, setArchivosSoltados] = useState<File[]>();
  const [marcaElegida, setMarcaElegida] = useState<OrigenLecturas>();
  // Qué exports cubre lo importado y qué falta. Informativo, nunca bloquea.
  const [coberturaExports, setCoberturaExports] = useState<Cobertura | null>(
    null,
  );
  // Ventana emergente tras importar: series del lote fuera de límite.
  const [alertaImport, setAlertaImport] = useState<{
    subtitulo: string;
    alertas: AlertaImportacion[];
  } | null>(null);

  // `cargandoResumen` arranca en true, así que la carga inicial no necesita
  // ningún setState síncrono dentro del efecto.
  const traerResumen = useCallback(
    () =>
      obtenerResumen()
        .then((r) => {
          setResumen(r);
          setErrorResumen(null);
          // La cobertura se calcula sobre todo lo importado, así que sigue al
          // resumen: también cambia al limpiar una importación.
          void obtenerCobertura()
            .then(setCoberturaExports)
            .catch(() => setCoberturaExports(null));
        })
        .catch((e) =>
          setErrorResumen(getErrorMessage(e, "No se pudo cargar el resumen.")),
        )
        .finally(() => setCargandoResumen(false)),
    [],
  );

  const cargarResumen = useCallback(() => {
    setCargandoResumen(true);
    return traerResumen();
  }, [traerResumen]);

  useEffect(() => {
    void traerResumen();
  }, [traerResumen]);

  const equipos = useMemo(() => {
    const m = new Map<string, SerieDisponible>();
    for (const s of resumen?.series ?? []) {
      const prev = m.get(s.equipo);
      if (!prev || s.lecturas > prev.lecturas) m.set(s.equipo, s);
    }
    return [...m.values()].sort((a, b) => a.equipo.localeCompare(b.equipo));
  }, [resumen]);

  const gasesDelEquipo = useMemo(
    () =>
      (resumen?.series ?? [])
        .filter((s) => s.equipo === equipo)
        .sort((a, b) => b.lecturas - a.lecturas),
    [resumen, equipo],
  );

  const claveDatos = equipo && gas ? [equipo, gas, desde, hasta].join("|") : "";
  const claveSerie = claveDatos
    ? [claveDatos, compararOrigenes ? "cmp" : ""].join("|")
    : "";
  const cargandoSerie =
    !errorRango && claveSerie !== "" && claveSerie !== claveCargada;

  // Otra serie: el zoom anterior no significa nada sobre ella (ajuste de
  // estado durante el render, sin efecto). Pedir la comparación no mueve el
  // eje de tiempo, así que ahí el zoom se conserva.
  const [claveVentana, setClaveVentana] = useState(claveDatos);
  if (claveVentana !== claveDatos) {
    setClaveVentana(claveDatos);
    setVentana(null);
  }

  const cargarSerie = useCallback(() => {
    if (!claveSerie) return Promise.resolve();
    const solicitud = ++ultimaSolicitudSerie.current;
    if (errorRango) return Promise.resolve();
    return obtenerSerie({
      equipo,
      gas,
      desde: desde || undefined,
      hasta: hasta || undefined,
      comparar: compararOrigenes,
    })
      .then((s) => {
        if (solicitud !== ultimaSolicitudSerie.current) return;
        setSerie(s);
        setErrorSerie(null);
      })
      .catch((e) => {
        if (solicitud === ultimaSolicitudSerie.current)
          setErrorSerie(getErrorMessage(e, "No se pudo cargar la serie."));
      })
      .finally(() => {
        if (solicitud === ultimaSolicitudSerie.current)
          setClaveCargada(claveSerie);
      });
  }, [claveSerie, equipo, gas, desde, hasta, compararOrigenes, errorRango]);

  useEffect(() => {
    void cargarSerie();
  }, [cargarSerie]);

  /**
   * Sube los archivos como un lote. Blackline exporta cinco archivos de la
   * misma jornada, así que el resultado se cuenta por archivo pero las
   * excedencias llegan ya fusionadas: un solo aviso en vez de cinco seguidos
   * repitiendo la misma alarma.
   */
  const importar = async (
    archivos: File[],
    confirmarCadencia = false,
    detectores: EleccionDetector[] = [],
  ) => {
    if (archivos.length === 0) return;
    setImportando(true);
    setMensajeImport(null);
    try {
      const r = await importarLote(archivos, confirmarCadencia, detectores);
      setSubirAbierto(false);
      setArchivosSoltados(undefined);
      setCoberturaExports(r.cobertura);
      setMensajeImport({
        tono: r.archivos.some((a) => a.error) ? "red" : "info",
        texto: <ResumenLote archivos={r.archivos} />,
      });
      await cargarResumen();
      await cargarSerie();
      if (r.alertas.length > 0) {
        const ok = r.archivos.filter((a) => a.importacion).length;
        setAlertaImport({
          subtitulo:
            ok === 1
              ? (r.archivos.find((a) => a.importacion)?.nombreArchivo ?? "")
              : `${ok} archivos importados`,
          alertas: r.alertas,
        });
      }
    } catch (e) {
      setMensajeImport({
        tono: "red",
        texto: getErrorMessage(e, "No se pudo importar."),
      });
    } finally {
      setImportando(false);
    }
  };

  /**
   * Vaciar el módulo entero y volver a la pantalla de subida. Es la salida
   * cuando lo importado es de otra jornada o de otro equipo y estorba: quitar
   * cinco exports de uno en uno no es una salida.
   *
   * Hay que soltar también la selección y la serie en memoria. El resumen que
   * vuelve ya no tiene ese equipo ni ese gas, y dejarlos puestos pediría al
   * backend una serie que ya no existe.
   */
  const confirmarEliminacion = async () => {
    if (!eliminacion || eliminando) return;
    setEliminando(true);
    setErrorEliminacion(null);
    try {
      if ("id" in eliminacion) {
        await eliminarImportacion(eliminacion.id);
        await cargarResumen();
        await cargarSerie();
      } else {
        await limpiarImportaciones();
        setEquipo("");
        setGas("");
        setDesde("");
        setHasta("");
        setSerie(null);
        setClaveCargada("");
        setVentana(null);
        setErrorSerie(null);
        setMensajeImport(null);
        setAlertaImport(null);
        await cargarResumen();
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

  /**
   * Reporte técnico ejecutivo del equipo y el rango que se están viendo. El
   * PDF lo arma el backend; aquí solo se dispara la descarga.
   */
  const descargarReporte = async () => {
    setGenerandoReporte(true);
    setErrorReporte(null);
    try {
      await descargarReporteTecnico({
        equipo: equipo || undefined,
        desde: desde || undefined,
        hasta: hasta || undefined,
      });
    } catch (e) {
      setErrorReporte(getErrorMessage(e, "No se pudo generar el reporte."));
    } finally {
      setGenerandoReporte(false);
    }
  };

  const onUmbralGuardado = async (u: Umbral) => {
    setResumen((r) =>
      r
        ? { ...r, umbrales: r.umbrales.map((x) => (x.gas === u.gas ? u : x)) }
        : r,
    );
    setRevisionUmbrales((revision) => revision + 1);
    await cargarSerie();
  };

  const estadosGas = useEstadoGases(equipo, desde, hasta, revisionUmbrales);
  const serieActual = gasesDelEquipo.find((s) => s.gas === gas) ?? null;
  const unidad = serie?.unidad || serieActual?.unidad || "";

  // Lo que dibujan los gráficos: la serie con el juego de límites elegido. La
  // tabla, los KPI y el informe siguen con la serie tal cual (el estándar).
  const serieGrafico = useMemo(
    () => (serie ? serieConLimites(serie, origenLimites) : null),
    [serie, origenLimites],
  );
  const conLimitesEquipo = origenLimites === "equipo" && !!serie?.umbral.equipo;

  const escalaAuto = serieGrafico ? escalaAutomatica(serieGrafico) : "datos";
  const escala = eleccionEje === "auto" ? escalaAuto : eleccionEje;

  // ── Vista «Por hora» y su zoom ───────────────────────────────────────────
  const posiciones = useMemo(
    () => (serieGrafico ? construirPosiciones(serieGrafico) : []),
    [serieGrafico],
  );

  // Sin useMemo manual: el React Compiler memoiza la llamada por sus dependencias.
  const opcion = !serieGrafico
    ? null
    : construirOpcion({
        serie: serieGrafico,
        posiciones,
        theme,
        unidad,
        escala,
        ventana,
      });
  // Lo que el gráfico acabó dibujando, para que la clave no nombre elementos
  // que no están.
  const elementos = !serieGrafico
    ? null
    : elementosGrafico({
        serie: serieGrafico,
        posiciones,
        escala,
        ventana,
      });

  /** Zoom del usuario (porcentaje del eje) → ventana en tiempo. */
  const onZoom = ({ start, end }: RangoZoom) => {
    const n = posiciones.length;
    if (n < 2 || !serie) return;
    const i0 = Math.max(0, Math.round((start / 100) * (n - 1)));
    const i1 = Math.min(n - 1, Math.round((end / 100) * (n - 1)));
    if (i0 === 0 && i1 === n - 1) {
      setVentana(null);
      return;
    }
    setVentana({
      desde: posiciones[i0].clave,
      hasta: sumarMinutos(posiciones[i1].clave, MIN_POR_POSICION),
    });
  };

  /** Clic en una flecha ◀/▶ de extremo: lleva el zoom hasta ese punto. */
  const onClicGrafico = (data: unknown) => {
    const irA = (data as { irA?: unknown } | null)?.irA;
    if (typeof irA !== "number" || !serie) return;
    setVentana(ventanaCentradaEn(posiciones, ventana, irA, MIN_POR_POSICION));
  };

  // ── Alarmas del gas elegido, por hora ─────────────────────────────────────
  // La justificación se escribe una sola vez, en la alarma: la tabla hora a
  // hora solo muestra si la alarma de esa hora ya la tiene.
  const [alarmasSeg, setAlarmasSeg] = useState<EpisodioAlarma[]>([]);
  // Por alarma y no por hora: con bloques de 15 o 30 min la fila que la
  // muestra no es la de la hora. Sale del registro de la jornada, que es donde
  // se justifica y el que se recarga al guardar.
  const justificacionPorAlarma = useMemo(
    () =>
      new Map(
        alarmasSeg.map((a) => [claveAlarmaTabla(a), a.justificacion] as const),
      ),
    [alarmasSeg],
  );

  const expo = serie?.exposicion ?? null;
  const cobertura =
    expo && expo.periodoMin > 0
      ? Math.min(100, Math.round((expo.coberturaMin / expo.periodoMin) * 100))
      : null;
  const horasConDatos = serie ? serie.horas.filter((h) => h.lecturas > 0) : [];
  const horasFuera = horasConDatos.filter((h) => h.fueraLimite);
  // Las alarmas que grabó el propio detector van arriba, con el aviso de fuera
  // de límite: debajo del gráfico repetían lo mismo.
  const alarmas = serie ? eventosMarcados(serie).filter((e) => e.esAlarma) : [];
  // Lo cuenta el backend sobre las lecturas, no el frontend sobre los puntos
  // dibujados: así coincide con la jornada del TWA.
  const medido: Medicion = {
    minutos: serie?.jornadaMin ?? 0,
    lecturas: serie?.puntosTotales ?? 0,
  };
  const horasInflexion = horasConDatos.filter((h) => h.inflexion).length;
  const sinDatos = !cargandoResumen && !!resumen && resumen.series.length === 0;

  return (
    <div
      className={`flex min-w-0 flex-col gap-5 ${asistenteAbierto && resumen?.series.length ? "xl:pr-[410px]" : ""}`}
    >
      {eliminacion && (
        <ConfirmarEliminacion
          nombreArchivo={"id" in eliminacion ? eliminacion.nombre : undefined}
          cantidad={
            "id" in eliminacion ? 1 : (resumen?.importaciones.length ?? 0)
          }
          eliminando={eliminando}
          error={errorEliminacion}
          onCerrar={() => {
            if (!eliminando) setEliminacion(null);
          }}
          onConfirmar={() => void confirmarEliminacion()}
        />
      )}
      {alertaImport && (
        <ModalAlertaImportacion
          subtitulo={alertaImport.subtitulo}
          alertas={alertaImport.alertas}
          onCerrar={() => setAlertaImport(null)}
          onVerSerie={(a) => {
            setEquipo(a.equipo);
            setGas(a.gas);
            setDesde("");
            setHasta("");
            setAlertaImport(null);
          }}
        />
      )}
      <CvPanelHero
        icon={<IconChartHistogram size={28} />}
        titulo="Análisis de gases"
        descripcion="Lecturas de detectores Blackline y Crowcon, hora a hora."
        acciones={
          <div className="flex flex-wrap items-center gap-2">
            <Link
              className={btnSecundario}
              href={rutaEspacio(codigo, "/analisis-datos/detectores")}
            >
              Catálogo de detectores
            </Link>
            <Link
              className={btnSecundario}
              href={
                rutaEspacio(codigo, "/analisis-datos/flota") +
                "?" +
                new URLSearchParams({
                  ...(desde ? { desde: desde.slice(0, 10) } : {}),
                  ...(hasta ? { hasta: hasta.slice(0, 10) } : {}),
                })
              }
            >
              Vista de flota
            </Link>
            <button
              type="button"
              onClick={() => void cargarResumen().then(cargarSerie)}
              disabled={cargandoResumen || cargandoSerie}
              className={btnSecundario}
            >
              <IconRefresh
                size={16}
                className={
                  cargandoResumen || cargandoSerie ? "animate-spin" : ""
                }
              />
              Actualizar
            </button>
            {resumen && resumen.series.length > 0 && (
              <button
                type="button"
                onClick={() => void descargarReporte()}
                disabled={generandoReporte}
                className={btnSecundario}
                title="PDF con el formato del reporte de alarmas que hoy se entrega a mano"
              >
                <IconFileTypePdf size={16} />
                {generandoReporte ? "Generando…" : "Reporte técnico"}
              </button>
            )}
          </div>
        }
      />

      {serie?.equipo === equipo && <AvisoDetector detector={serie.detector} />}
      {errorResumen && <CvError>{errorResumen}</CvError>}
      {errorReporte && <CvError>{errorReporte}</CvError>}

      {subirAbierto && (
        <ModalSubirArchivos
          importando={importando}
          origenInicial={marcaElegida}
          iniciales={archivosSoltados}
          error={
            mensajeImport?.tono === "red" ? mensajeImport.texto : undefined
          }
          onImportar={(archivos, confirmarCadencia, detectores) =>
            void importar(archivos, confirmarCadencia, detectores)
          }
          onCerrar={() => {
            setSubirAbierto(false);
            setArchivosSoltados(undefined);
            setMarcaElegida(undefined);
            // El rechazo ya se leyó en la ventana: no reaparece al reabrirla.
            if (mensajeImport?.tono === "red") setMensajeImport(null);
          }}
        />
      )}

      {cargandoResumen && !resumen && <CvEsqueleto filas={2} alto="h-10" />}

      {resumen && resumen.importaciones.length === 0 && (
        <EstadoVacio
          importando={importando}
          mensaje={mensajeImport}
          onElegir={(marca) => {
            setMarcaElegida(marca);
            setSubirAbierto(true);
          }}
          onArchivos={(f, marca) => {
            setMarcaElegida(marca ?? undefined);
            setArchivosSoltados(f);
            setSubirAbierto(true);
          }}
        />
      )}

      {resumen && resumen.importaciones.length > 0 && (
        <div className="flex flex-col gap-3">
          <ListaImportaciones
            importaciones={resumen.importaciones}
            importando={importando || eliminando}
            mensaje={mensajeImport}
            cobertura={coberturaExports}
            onElegir={() => setSubirAbierto(true)}
            onLimpiar={(id, nombre) => {
              setErrorEliminacion(null);
              setEliminacion({ id, nombre });
            }}
            onLimpiarTodo={() => {
              setErrorEliminacion(null);
              setEliminacion({ todas: true });
            }}
          />
        </div>
      )}

      {sinDatos && resumen.importaciones.length > 0 && (
        <CvVacio>
          Los archivos importados no contienen lecturas válidas.
        </CvVacio>
      )}

      {resumen && resumen.series.length > 0 && (
        <>
          <BarraFiltros
            equipos={equipos}
            gases={gasesDelEquipo}
            estadosGas={estadosGas}
            equipo={equipo}
            gas={gas}
            desde={desde}
            hasta={hasta}
            serieActual={serieActual}
            escala={eleccionEje}
            escalaResuelta={escalaAuto}
            onEquipo={setEquipo}
            onGas={setGas}
            onDesde={setDesde}
            onHasta={setHasta}
            onEscala={setEleccionEje}
          />

          {gasesDelEquipo.length > 1 && <ResumenGases estados={estadosGas} />}

          <PestanasJornada
            activa={pestana}
            onCambiar={(tab) => cambiarPestana(tab, equipo, gas)}
          />

          {errorSerie && <CvError>{errorSerie}</CvError>}
          {cargandoSerie && !serie && <CvEsqueleto filas={3} alto="h-28" />}

          {serie && expo && !errorSerie && (
            <>
              <div
                id="jornada-panel-resumen"
                role="tabpanel"
                aria-labelledby="jornada-tab-resumen"
                hidden={pestana !== "resumen"}
                tabIndex={0}
              >
                <div className="flex flex-col gap-6">
                  {horasFuera.length > 0 ? (
                    <BannerPeligro
                      gas={gas}
                      unidad={unidad}
                      umbral={serie.umbral}
                      expo={expo}
                      horasFuera={horasFuera}
                      alarmas={alarmas}
                      medido={medido}
                    />
                  ) : (
                    horasConDatos.length > 0 && (
                      <BannerSinPeligro gas={gas} medido={medido} />
                    )
                  )}

                  {/* Avisos sobre la calidad del dato */}
                  {(expo.negativas > 0 ||
                    (cobertura !== null && cobertura < 50) ||
                    !expo.aplicaExposicion ||
                    (horasFuera.length === 0 && alarmas.length > 0)) && (
                    <div className="flex flex-col gap-2">
                      {/* Sin horas fuera no hay banner que la lleve. */}
                      {horasFuera.length === 0 && alarmas.length > 0 && (
                        <Aviso tono="alarma">
                          <FraseAlarma alarmas={alarmas} unidad={unidad} />
                        </Aviso>
                      )}
                      {expo.negativas > 0 && (
                        <Aviso tono="red">
                          El sensor de {gasLabel(gas)} del equipo {serie.equipo}{" "}
                          reporta <b>{expo.negativas}</b> lecturas negativas
                          {expo.minimo
                            ? ` (mínimo ${fmtValor(expo.minimo.valor)} ${unidad} el ${fmtHora(expo.minimo.hora)})`
                            : ""}
                          : señal de deriva de cero. Conviene calibrarlo antes
                          de usar su dato.
                        </Aviso>
                      )}
                      {cobertura !== null && cobertura < 50 && (
                        <Aviso tono="amber">
                          Muestreo irregular: solo el <b>{cobertura}%</b> de los
                          intervalos de {serie.cadenciaMin} min del periodo
                          tiene lectura ({fmtMinutos(expo.coberturaMin)} de{" "}
                          {fmtMinutos(expo.periodoMin)}).
                          {expo.aplicaExposicion
                            ? " STEL y TWA se calculan sobre el tiempo muestreado y solo son orientativos."
                            : ""}
                        </Aviso>
                      )}
                      {!expo.aplicaExposicion && (
                        <Aviso tono="info">
                          {gasLabel(gas)} se evalúa por mínimo y máximo
                          instantáneo, no por media de exposición: TWA y STEL no
                          aplican.
                        </Aviso>
                      )}
                    </div>
                  )}

                  <KpiGrid
                    serie={serie}
                    expo={expo}
                    unidad={unidad}
                    cobertura={cobertura}
                    horasConDatos={horasConDatos.length}
                    horasFuera={horasFuera.length}
                    horasInflexion={horasInflexion}
                    origenLimites={origenLimites}
                    onOrigenLimites={setOrigenLimites}
                    onUmbralGuardado={(u) => void onUmbralGuardado(u)}
                  />
                </div>
              </div>

              {/* Gráfico */}
              <div
                id="jornada-panel-graficos"
                role="tabpanel"
                aria-labelledby="jornada-tab-graficos"
                hidden={pestana !== "graficos"}
                tabIndex={0}
              >
                {pestana === "graficos" && (
                  <div className="flex flex-col gap-6">
                    <GraficoExposicion
                      serie={serieGrafico ?? serie}
                      tema={theme}
                      escala={escala}
                      principal={
                        <Tarjeta
                          id={idGraficoTrazo("lectura")}
                          titulo={`${vista === "instantanea" ? "Lectura instantánea" : "Promedio por hora"} · ${gasLabel(gas)} · ${serie.equipo}`}
                          extra={
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                              <div
                                role="tablist"
                                className="inline-flex rounded-lg bg-[var(--lg-overlay-soft)] p-0.5 text-xs"
                              >
                                {(
                                  [
                                    ["instantanea", "Lectura instantánea"],
                                    ["horas", "Por hora"],
                                  ] as Array<[Vista, string]>
                                ).map(([v, etiqueta]) => (
                                  <button
                                    key={v}
                                    type="button"
                                    role="tab"
                                    aria-selected={vista === v}
                                    onClick={() => setVista(v)}
                                    className={segmentoCls(vista === v)}
                                  >
                                    {etiqueta}
                                  </button>
                                ))}
                              </div>
                              <button
                                type="button"
                                aria-pressed={compararOrigenes}
                                onClick={() => setCompararOrigenes((v) => !v)}
                                className={
                                  compararOrigenes
                                    ? `${btnEnlace} bg-[var(--lg-overlay-medium)] text-[var(--lg-on-surface)]`
                                    : btnEnlace
                                }
                                title="Dibuja una curva por archivo importado para ver qué aporta cada export"
                              >
                                <IconFileSpreadsheet size={14} />
                                {compararOrigenes
                                  ? "Ocultar orígenes"
                                  : "Comparar orígenes"}
                              </button>
                              {ventana && vista === "horas" && (
                                <button
                                  type="button"
                                  onClick={() => setVentana(null)}
                                  className={btnEnlace}
                                >
                                  <IconZoomReset size={14} />
                                  Restablecer zoom
                                </button>
                              )}
                            </div>
                          }
                        >
                          {horasConDatos.length > 0 &&
                          vista === "instantanea" ? (
                            <>
                              {conLimitesEquipo && serieGrafico && (
                                <AvisoLimitesEquipo
                                  umbral={serieGrafico.umbral}
                                />
                              )}
                              <LecturaInstantanea
                                serie={serieGrafico ?? serie}
                                tema={theme}
                                escala={escala}
                              />
                              <AvisoHuecos serie={serie} />
                            </>
                          ) : opcion &&
                            elementos &&
                            horasConDatos.length > 0 ? (
                            <>
                              {/* Qué es el gráfico, a la vista: lo desplegable es el
                        detalle, no la explicación de qué se está mirando. */}
                              <p className="mb-2 text-xs leading-relaxed text-[var(--lg-on-surface-variant)]">
                                {textoVista()}
                              </p>
                              {conLimitesEquipo && serieGrafico && (
                                <AvisoLimitesEquipo
                                  umbral={serieGrafico.umbral}
                                />
                              )}
                              <ChipPeligro
                                posiciones={posiciones}
                                delEquipo={conLimitesEquipo}
                              />
                              <EChart
                                option={opcion}
                                alto={440}
                                onZoom={onZoom}
                                onClic={onClicGrafico}
                              />
                              <AvisoHuecos serie={serie} />
                              <div className="mt-3 border-t border-[var(--lg-overlay-border)] pt-3">
                                <Colapsable titulo="¿Cómo leer este gráfico?">
                                  <ClaveGrafico
                                    theme={theme}
                                    escala={escala}
                                    elementos={elementos}
                                  />
                                </Colapsable>
                              </div>
                            </>
                          ) : (
                            <CvVacio>Sin lecturas en el rango elegido.</CvVacio>
                          )}
                        </Tarjeta>
                      }
                    />

                    {/* Qué aportó cada archivo, cuando se pide contrastarlos. */}
                    {compararOrigenes && (
                      <ComparacionOrigenes serie={serie} tema={theme} />
                    )}
                  </div>
                )}
              </div>

              {/* Se conserva el rango interno y la edición al cambiar de pestaña. */}
              <div
                id="jornada-panel-alarmas"
                role="tabpanel"
                aria-labelledby="jornada-tab-alarmas"
                hidden={pestana !== "alarmas"}
                tabIndex={0}
              >
                <TablaHoras
                  serie={serie}
                  // Vacías son la importación entera, como pinta la barra.
                  fechas={{
                    desde: desde || (serieActual?.desde ?? ""),
                    hasta: hasta || (serieActual?.hasta ?? ""),
                  }}
                  justificacionPorAlarma={justificacionPorAlarma}
                  edicion={edicionJust}
                  guardando={guardandoJust}
                  error={errorJust}
                  onEditar={setEdicionJust}
                  onGuardar={guardarJust}
                />
              </div>
              {/* Lo que pide SSOst0026 y el export no trae: quién monitoreó,
                  de qué hora a qué hora y qué se hizo al saltar la alarma.
                  Lista las alarmas del gas elegido y avisa, con su campana, de
                  los demás gases del detector que también saltaron. */}
              {/* Mantener montado el registro conserva los borradores y actualiza
                  las justificaciones que consume Alarmas por rango. */}
              <div
                id="jornada-panel-registro"
                role="tabpanel"
                aria-labelledby="jornada-tab-registro"
                hidden={pestana !== "registro"}
                tabIndex={0}
              >
                <SeguridadJornadas
                  equipo={serie.equipo}
                  gas={gas}
                  gases={gasesDelEquipo.map((s) => s.gas)}
                  desde={desde}
                  hasta={hasta}
                  onGas={setGas}
                  onAlarmas={setAlarmasSeg}
                />
              </div>
            </>
          )}
        </>
      )}
      {resumen && resumen.series.length > 0 && (
        <AsistenteLateral
          key={codigo}
          contexto={JSON.stringify([codigo, equipo, gas, desde, hasta])}
          params={{
            equipo,
            gas,
            desde: desde || undefined,
            hasta: hasta || undefined,
          }}
          disponible={
            !!serie &&
            !!expo &&
            !cargandoSerie &&
            !errorSerie &&
            serie.equipo === equipo &&
            serie.gas === gas
          }
          onCambiar={setAsistenteAbierto}
          error={cargandoSerie ? null : errorSerie}
        />
      )}
      {resumen && resumen.importaciones.length > 0 && (
        <details className="rounded-2xl border border-[var(--lg-overlay-border)] p-4">
          <summary className="cursor-pointer text-sm font-medium text-[var(--lg-on-surface)]">
            Ayuda y archivos de respaldo
          </summary>
          <div className="mt-4 space-y-4">
            <PreguntasFrecuentes
              conGraficos={!!serie && horasConDatos.length > 0}
              sinPuntosRojos={
                !!serieGrafico && !hayCruces(serieGrafico, "lectura")
              }
            />
            <GlosarioOrigenes />
            <HistorialImportaciones
              revision={resumen.importaciones.map((i) => i.id).join("|")}
            />
          </div>
        </details>
      )}
    </div>
  );
}

/** Recuerda, sobre los gráficos, que las líneas no son las que se aplican. */
function AvisoLimitesEquipo({ umbral }: { umbral: Umbral }) {
  return (
    <Aviso tono="amber">
      Los gráficos muestran los <b>límites que trae el equipo</b> (rotulados
      «Equipo» con su columna del export), solo para comparar. Su «Low Limit»
      viene mayor que su «High Limit»: son dos techos de exposición, no un
      mínimo y un máximo, y así se dibujan.
      {minimoDelEstandar(umbral) && umbral.limiteInferior !== null && (
        <>
          {" "}
          Como el export no trae un mínimo que sirva, el de{" "}
          {gasLabel(umbral.gas)} es el del estándar (
          <b>
            {fmtValor(umbral.limiteInferior)} {umbral.unidad}
          </b>
          , rotulado «Estándar mín.»), para que una caída no pase desapercibida.
        </>
      )}{" "}
      La tabla hora a hora y el informe siguen evaluando con el estándar de la
      mina.
    </Aviso>
  );
}

/**
 * Encima del gráfico, parpadeando: que el cruce se vea antes de leer nada.
 * Dice cuántos puntos hay fuera y entre qué horas; dentro del gráfico solo
 * parpadea el peor, con su etiqueta.
 */
function ChipPeligro({
  posiciones,
  delEquipo,
}: {
  posiciones: Posicion[];
  delEquipo: boolean;
}) {
  const fuera = posiciones.filter(
    (p): p is PosDato => p.tipo === "dato" && p.fueraLimite,
  );
  if (fuera.length === 0) return null;
  const n = fuera.length;
  const nombre = n === 1 ? "hora" : "horas";
  const primero = fuera[0].clave;
  const ultimo = fuera[n - 1].clave;
  const desde = fmtHora(primero);
  // El mismo día no se repite: «24-ago., 05:35 – 18:20».
  const hasta =
    primero.slice(0, 10) === ultimo.slice(0, 10)
      ? ultimo.slice(11, 16)
      : fmtHora(ultimo);
  return (
    <div
      role="status"
      className="mb-2 inline-flex items-center gap-2 rounded-full bg-[#EF4444] px-3 py-1 text-xs font-semibold text-white shadow-[0_0_12px_rgba(239,68,68,0.5)] motion-safe:animate-pulse"
    >
      <IconAlertTriangle size={14} />
      <span>
        PELIGRO · {n} {nombre} fuera{" "}
        {delEquipo ? "de los límites del equipo" : "de límite"} ·{" "}
        {n === 1 ? desde : `${desde} – ${hasta}`}
      </span>
    </div>
  );
}
