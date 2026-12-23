"use client";

import { useEffect, useMemo, useState } from "react";
import {
  IconAlertTriangle,
  IconFileImport,
  IconZoomReset,
} from "@tabler/icons-react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { rutaEspacio } from "@/lib/rutas-espacio";
import { AvisoDetector } from "@/modules/monitoreo/AvisoDetector";
import type { VeredictoJornada } from "@/modules/monitoreo/analisis-datos.api";
import {
  PlantillaEsqueleto,
  PlantillaError,
  PlantillaVacio,
} from "@/components/fichas-plantilla/PlantillaPanelUi";
import { EChart, type RangoZoom } from "@/components/fichas-plantilla/EChart";
import { useTheme } from "@/modules/theme/ThemeContext";
import { GraficoExposicion, LecturaInstantanea } from "./GraficoExposicion";
import { eventosMarcados, idGraficoTrazo } from "./grafico-exposicion";
import { AvisoHuecos } from "./AvisoHuecos";
import { fmtHora, fmtMinutos, fmtValor, gasLabel } from "./formato";
import { Sigla } from "./Sigla";
import { AvisosAgrupados } from "./AvisosAgrupados";
import type { AvisoCalidad } from "./avisos-calidad";
import { mostrarAvisoMuestreo } from "./avisos-calidad";
import { coberturaDeJornadas } from "./cobertura-jornadas";
import { Colapsable, Tarjeta, btnEnlace, btnPrimario } from "./ui";
import {
  BannerPeligro,
  BannerSinPeligro,
  FraseAlarma,
  type Medicion,
} from "./BannerPeligro";
import { KpiGrid } from "./KpiGrid";
import { ClaveGrafico, textoVista } from "./ClaveGrafico";
import { ResumenGases } from "./ResumenGases";
import { ListaJornadas } from "./ListaJornadas";
import { BotonSimular, ModoSimulacion } from "./ModoSimulacion";
import {
  construirOpcion,
  elementosGrafico,
  construirPosiciones,
  MIN_POR_POSICION,
  sumarMinutos,
  ventanaCentradaEn,
  type Posicion,
  type PosDato,
  type Ventana,
} from "./grafico";
import { useModuloGases } from "./ModuloGases";
import { usePuedeImportarGases, useSoloConsultaGases } from "@/modules/monitoreo/AccesoAnalisisDatos";

/**
 * "Análisis de gases" · Panel (HU-06): cómo salió cada jornada (HU-08) y el
 * resumen de la elegida —avisos, indicadores, gráficos y estado de los gases
 * del equipo—, con el modo simulación (HU-18). El asistente IA va en el panel
 * lateral, montado en `MarcoGases` para que su conversación sobreviva al
 * cambiar de pestaña.
 *
 * Lo que antes vivía también aquí tiene ahora su pantalla: la importación en
 * /importar, la tabla hora a hora y el registro de la jornada en /jornadas, el
 * reporte PDF en /reportes y la ayuda en el panel lateral.
 *
 * El backend lleva las lecturas a una malla de 5 min y agrega hora a hora en
 * SQL; aquí solo se dibuja. La opción de ECharts se arma en `grafico.ts`.
 */

/**
 * «Lectura instantánea»: cada lectura tal como llegó, sobre tiempo real.
 * «Por hora»: promedio y banda mín–máx de cada hora.
 */
type Vista = "instantanea" | "horas";

/** Pestañas internas de la página única anterior que ahora son de Jornadas. */
const PESTANAS_DE_JORNADAS = ["alarmas", "registro"];

const segmentoCls = (activo: boolean) =>
  `rounded-md px-2.5 py-1 transition-colors ${
    activo
      ? "bg-[var(--lg-surface-container-highest)] font-semibold text-[var(--lg-on-surface)] shadow-sm"
      : "text-[var(--lg-on-surface-variant)] hover:text-[var(--lg-on-surface)]"
  }`;

export default function PanelGasesPage() {
  const { codigo } = useParams<{ codigo: string }>();
  const router = useRouter();
  const parametros = useSearchParams();
  const { theme } = useTheme();
  const m = useModuloGases();
  const soloConsulta = useSoloConsultaGases();
  const puedeImportar = usePuedeImportarGases();
  const { serie, serieGrafico, serieVigente, equipo, gas, desde, hasta, escala } =
    m;

  // Enlaces viejos (?tab=alarmas / ?tab=registro) apuntaban a la página única:
  // ese contenido ahora está en Jornadas.
  const tabVieja = parametros.get("tab");
  useEffect(() => {
    if (!tabVieja || !PESTANAS_DE_JORNADAS.includes(tabVieja)) return;
    const q = new URLSearchParams(parametros.toString());
    q.delete("tab");
    router.replace(
      `${rutaEspacio(codigo, "/analisis-datos/jornadas")}${q.size ? `?${q}` : ""}`,
    );
  }, [tabVieja, parametros, router, codigo]);

  const [vista, setVista] = useState<Vista>("instantanea");
  // Rango visible del zoom de la vista «Por hora», en tiempo.
  const [ventana, setVentana] = useState<Ventana | null>(null);
  // Otra serie: el zoom anterior no significa nada sobre ella (ajuste de
  // estado durante el render, sin efecto).
  const [claveVentana, setClaveVentana] = useState(m.claveSerie);
  if (claveVentana !== m.claveSerie) {
    setClaveVentana(m.claveSerie);
    setVentana(null);
  }

  const unidad = serie?.unidad || m.serieActual?.unidad || "";
  const posiciones = useMemo(
    () => (serieGrafico ? construirPosiciones(serieGrafico) : []),
    [serieGrafico],
  );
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
    : elementosGrafico({ serie: serieGrafico, posiciones, escala, ventana });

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

  // HU-08: la jornada que el detalle está mostrando es la que tiene el rango
  // de un solo día; cualquier otro rango no es una jornada.
  const jornadaElegida =
    equipo && desde && desde.slice(0, 10) === hasta.slice(0, 10)
      ? { equipo, fecha: desde.slice(0, 10) }
      : null;
  /** Abre el detalle de una jornada: su equipo, su gas crítico y su día. */
  const abrirJornada = (j: VeredictoJornada) => {
    m.setEquipo(j.equipo);
    m.setGas(j.gasCritico?.gas ?? j.gases[0] ?? "");
    m.setDesde(`${j.fecha}T00:00:00`);
    m.setHasta(`${j.fecha}T23:59:59`);
    requestAnimationFrame(() =>
      document
        .getElementById("detalle-jornada")
        ?.scrollIntoView({ behavior: "smooth", block: "start" }),
    );
  };

  if (m.cargandoResumen && !m.resumen) return <PlantillaEsqueleto filas={2} alto="h-10" />;
  if (!m.resumen) return null;

  if (m.resumen.importaciones.length === 0) {
    return (
      <PlantillaVacio>
        <span className="flex flex-col items-center gap-3">
          Aún no hay lecturas importadas en este espacio.
          {(!soloConsulta || puedeImportar) && <Link
            className={btnPrimario}
            href={rutaEspacio(codigo, "/analisis-datos/importar")}
          >
            <IconFileImport size={16} />
            Importar archivos de detectores
          </Link>}
        </span>
      </PlantillaVacio>
    );
  }

  if (m.resumen.series.length === 0) {
    return (
      <PlantillaVacio>Los archivos importados no contienen lecturas válidas.</PlantillaVacio>
    );
  }

  const expo = serie?.exposicion ?? null;
  const coberturaMedida = coberturaDeJornadas(serie?.jornadas ?? [], expo);
  const cobertura = coberturaMedida.porcentaje;
  const horasConDatos = serie ? serie.horas.filter((h) => h.lecturas > 0) : [];
  const horasFuera = horasConDatos.filter((h) => h.fueraLimite);
  // Las alarmas que grabó el propio detector van arriba, con el aviso de fuera
  // de límite.
  const alarmas = serie ? eventosMarcados(serie).filter((e) => e.esAlarma) : [];
  // Lo cuenta el backend sobre las lecturas, no el frontend sobre los puntos
  // dibujados: así coincide con la jornada del TWA.
  const medido: Medicion = {
    minutos: serie?.jornadaMin ?? 0,
    lecturas: serie?.puntosTotales ?? 0,
  };
  const horasInflexion = horasConDatos.filter((h) => h.inflexion).length;

  return (
    <div className="flex flex-col gap-6">
      {/* HU-08: lo primero al entrar es cómo salió cada jornada. */}
      <ListaJornadas
        revision={m.resumen.importaciones.map((i) => i.id).join("|")}
        elegida={jornadaElegida}
        onAbrir={abrirJornada}
      />

      {/* Destino de «abrir jornada» desde el veredicto (HU-08). */}
      <div id="detalle-jornada" className="-mb-6 scroll-mt-4" />

      {serie?.equipo === equipo && (
        <AvisoDetector detector={serie.detector} mostrarCatalogo={!soloConsulta} />
      )}

      {m.gasesDelEquipo.length > 1 && <ResumenGases estados={m.estadosGas} />}

      {/* HU-18: «¿qué pasaría si?» sobre la serie elegida. */}
      {serieVigente &&
        m.serieAlDia &&
        (m.simulando ? (
          <ModoSimulacion
            key={m.claveSerie}
            vigente={serieVigente}
            simulada={m.serieSimulada}
            aplicando={m.aplicandoSim}
            error={m.errorSim}
            onAplicar={m.aplicarEscenario}
            onSalir={m.salirSimulacion}
          />
        ) : (
          <div className="-mt-2 flex justify-end">
            <BotonSimular
              deshabilitado={!serieVigente.horas.some((h) => h.lecturas > 0)}
              onActivar={m.activarSimulacion}
            />
          </div>
        ))}

      {m.errorSerie && <PlantillaError>{m.errorSerie}</PlantillaError>}
      {m.cargandoSerie && !serie && <PlantillaEsqueleto filas={3} alto="h-28" />}

      {serie && expo && !m.errorSerie && (
        <>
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

          {/* Avisos sobre la calidad del dato. HU-11 (SIG-615): dos a la
              vista, los más graves; el resto, plegados. */}
          <AvisosAgrupados
            avisos={[
              // Sin horas fuera no hay banner que la lleve.
              horasFuera.length === 0 &&
                alarmas.length > 0 && {
                  clave: "alarma",
                  tono: "alarma",
                  contenido: <FraseAlarma alarmas={alarmas} unidad={unidad} />,
                },
              // Diagnóstico del sensor: es de Configuración (HU-12).
              m.puedeConfigurar &&
                expo.negativas > 0 && {
                  clave: "deriva",
                  tono: "red",
                  contenido: (
                    <>
                      El sensor de {gasLabel(gas)} del equipo {serie.equipo}{" "}
                      reporta <b>{expo.negativas}</b> lecturas negativas
                      {expo.minimo
                        ? ` (mínimo ${fmtValor(expo.minimo.valor)} ${unidad} el ${fmtHora(expo.minimo.hora)})`
                        : ""}
                      : señal de deriva de cero. Conviene calibrarlo antes de
                      usar su dato.{" "}
                      <Link
                        className="underline"
                        href={`${rutaEspacio(codigo, "/analisis-datos/configuracion")}?seccion=deriva`}
                      >
                        Ver la deriva en Configuración
                      </Link>
                    </>
                  ),
                },
              // Por qué la serie no es del todo confiable, según el backend.
              ...(serie.calidad?.motivos ?? []).map(
                (motivo, i): AvisoCalidad<React.ReactNode> => ({
                  clave: `motivo-${i}`,
                  tono: "amber",
                  contenido: motivo,
                }),
              ),
              mostrarAvisoMuestreo(cobertura, serie.calidad?.motivos ?? []) && {
                  clave: "muestreo",
                  tono: "amber",
                  contenido: (
                    <>
                      Faltan lecturas en parte del periodo: solo el <b>{cobertura}%</b> de los
                      intervalos de {serie.cadenciaMin} min del periodo tiene
                      lectura ({fmtMinutos(coberturaMedida.coberturaMin)} de{" "}
                      {fmtMinutos(coberturaMedida.periodoMin)} de las jornadas).
                      {expo.aplicaExposicion && (
                        <>
                          {" "}
                          El <Sigla s="STEL" enFrase /> y el{" "}
                          <Sigla s="TWA" enFrase /> se calculan sobre el tiempo
                          muestreado y solo son orientativos.
                        </>
                      )}
                    </>
                  ),
                },
              !expo.aplicaExposicion && {
                clave: "sin-exposicion",
                tono: "info",
                contenido: (
                  <>
                    {gasLabel(gas)} se evalúa por mínimo y máximo instantáneo,
                    no por el promedio del turno: el <Sigla s="TWA" enFrase /> y
                    el <Sigla s="STEL" enFrase /> no aplican.
                  </>
                ),
              },
            ]}
          />

          <KpiGrid
            serie={serie}
            expo={expo}
            unidad={unidad}
            cobertura={cobertura}
            horasConDatos={horasConDatos.length}
            horasFuera={horasFuera.length}
            horasInflexion={horasInflexion}
          />

          {/* HU-56: la lectura principal y los trazos de la jornada, en un
              carrusel. */}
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
                {horasConDatos.length > 0 && vista === "instantanea" ? (
                  <>
                    <LecturaInstantanea
                      serie={serieGrafico ?? serie}
                      tema={theme}
                      escala={escala}
                    />
                    <AvisoHuecos serie={serie} />
                  </>
                ) : opcion && elementos && horasConDatos.length > 0 ? (
                  <>
                    {/* Qué es el gráfico, a la vista: lo desplegable es el
                        detalle, no la explicación de qué se está mirando. */}
                    <p className="mb-2 text-xs leading-relaxed text-[var(--lg-on-surface-variant)]">
                      {textoVista()}
                    </p>
                    <ChipPeligro posiciones={posiciones} />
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
                  <PlantillaVacio>Sin lecturas en el rango elegido.</PlantillaVacio>
                )}
              </Tarjeta>
            }
          />
        </>
      )}
    </div>
  );
}

/**
 * Encima del gráfico, parpadeando: que el cruce se vea antes de leer nada.
 * Dice cuántos puntos hay fuera y entre qué horas.
 */
function ChipPeligro({ posiciones }: { posiciones: Posicion[] }) {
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
        PELIGRO · {n} {nombre} fuera de límite ·{" "}
        {n === 1 ? desde : `${desde} – ${hasta}`}
      </span>
    </div>
  );
}
