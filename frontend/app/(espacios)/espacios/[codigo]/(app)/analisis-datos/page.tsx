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
import {
  CvEsqueleto,
  CvError,
  CvVacio,
} from "@/components/cerro-verde/CvPanelUi";
import { EChart, type RangoZoom } from "@/components/cerro-verde/EChart";
import { useTheme } from "@/modules/theme/ThemeContext";
import { GraficoExposicion, LecturaInstantanea } from "./GraficoExposicion";
import { eventosMarcados, idGraficoTrazo } from "./grafico-exposicion";
import { AvisoHuecos } from "./AvisoHuecos";
import { fmtHora, fmtMinutos, fmtValor, gasLabel } from "./formato";
import { Aviso, Colapsable, Tarjeta, btnEnlace, btnPrimario } from "./ui";
import {
  BannerPeligro,
  BannerSinPeligro,
  FraseAlarma,
  type Medicion,
} from "./BannerPeligro";
import { KpiGrid } from "./KpiGrid";
import { ClaveGrafico, textoVista } from "./ClaveGrafico";
import { ResumenGases } from "./ResumenGases";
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

/**
 * "Análisis de gases" · Panel (HU-06): resumen de la jornada elegida —avisos,
 * indicadores, gráficos y estado de los gases del equipo—. El asistente IA se
 * muestra debajo, montado en `MarcoGases` para que su conversación sobreviva al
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
  const { serie, serieGrafico, equipo, gas, escala } = m;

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

  if (m.cargandoResumen && !m.resumen) return <CvEsqueleto filas={2} alto="h-10" />;
  if (!m.resumen) return null;

  if (m.resumen.importaciones.length === 0) {
    return (
      <CvVacio>
        <span className="flex flex-col items-center gap-3">
          Aún no hay lecturas importadas en este espacio.
          <Link
            className={btnPrimario}
            href={rutaEspacio(codigo, "/analisis-datos/importar")}
          >
            <IconFileImport size={16} />
            Importar archivos de detectores
          </Link>
        </span>
      </CvVacio>
    );
  }

  if (m.resumen.series.length === 0) {
    return (
      <CvVacio>Los archivos importados no contienen lecturas válidas.</CvVacio>
    );
  }

  const expo = serie?.exposicion ?? null;
  const cobertura =
    expo && expo.periodoMin > 0
      ? Math.min(100, Math.round((expo.coberturaMin / expo.periodoMin) * 100))
      : null;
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
      {serie?.equipo === equipo && <AvisoDetector detector={serie.detector} />}

      {m.gasesDelEquipo.length > 1 && <ResumenGases estados={m.estadosGas} />}

      {m.errorSerie && <CvError>{m.errorSerie}</CvError>}
      {m.cargandoSerie && !serie && <CvEsqueleto filas={3} alto="h-28" />}

      {serie && expo && (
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

          {/* Avisos sobre la calidad del dato */}
          {((m.puedeConfigurar && expo.negativas > 0) ||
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
              {/* Diagnóstico del sensor: es de Configuración (HU-12). */}
              {m.puedeConfigurar && expo.negativas > 0 && (
                <Aviso tono="red">
                  El sensor de {gasLabel(gas)} del equipo {serie.equipo}{" "}
                  reporta <b>{expo.negativas}</b> lecturas negativas
                  {expo.minimo
                    ? ` (mínimo ${fmtValor(expo.minimo.valor)} ${unidad} el ${fmtHora(expo.minimo.hora)})`
                    : ""}
                  : señal de deriva de cero. Conviene calibrarlo antes de usar
                  su dato.{" "}
                  <Link
                    className="underline"
                    href={`${rutaEspacio(codigo, "/analisis-datos/configuracion")}?seccion=deriva`}
                  >
                    Ver la deriva en Configuración
                  </Link>
                </Aviso>
              )}
              {cobertura !== null && cobertura < 50 && (
                <Aviso tono="amber">
                  Muestreo irregular: solo el <b>{cobertura}%</b> de los
                  intervalos de {serie.cadenciaMin} min del periodo tiene
                  lectura ({fmtMinutos(expo.coberturaMin)} de{" "}
                  {fmtMinutos(expo.periodoMin)}).
                  {expo.aplicaExposicion
                    ? " STEL y TWA se calculan sobre el tiempo muestreado y solo son orientativos."
                    : ""}
                </Aviso>
              )}
              {!expo.aplicaExposicion && (
                <Aviso tono="info">
                  {gasLabel(gas)} se evalúa por mínimo y máximo instantáneo, no
                  por media de exposición: TWA y STEL no aplican.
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
          />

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
              <CvVacio>Sin lecturas en el rango elegido.</CvVacio>
            )}
          </Tarjeta>

          {/* Los tres trazos de la jornada: uno por uno y luego juntos. */}
          {horasConDatos.length > 0 && (
            <GraficoExposicion
              serie={serieGrafico ?? serie}
              tema={theme}
              escala={escala}
            />
          )}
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
