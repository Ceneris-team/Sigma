"use client";

/**
 * HU-06: marco común de las pantallas del módulo de gases.
 *
 * - Pestañas con ruta propia (CA1): Panel, Importar, Jornadas, Reportes y
 *   Configuración. Detectores y Flota se abren desde Configuración (punto 2 del
 *   boceto validado), así que su pestaña activa es Configuración.
 * - Filtros compartidos (equipo, gas, rango) arriba de las pantallas que
 *   muestran datos; viven en la URL y las pestañas los llevan en el enlace.
 * - Botón «Ayuda y glosario» en todas las pantallas (CA3).
 * - El asistente IA (panel lateral de HU-56) se monta aquí, una sola vez, y
 *   solo se muestra en el Panel: así su conversación sobrevive a ir a Jornadas
 *   y volver. Recibe la selección como contexto; en simulación (HU-18) no está
 *   disponible porque hablaría de otros límites que los de la pantalla.
 */

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { useParams, usePathname } from "next/navigation";
import {
  IconChartHistogram,
  IconHelpCircle,
  IconRefresh,
} from "@tabler/icons-react";
import { rutaEspacio } from "@/lib/rutas-espacio";
import { usePuedeImportarGases, useSoloConsultaGases } from "@/modules/monitoreo/AccesoAnalisisDatos";
import { PlantillaError } from "@/components/fichas-plantilla/PlantillaPanelUi";
import { useModuloGases } from "./ModuloGases";
import { BarraFiltros } from "./BarraFiltros";
import { PanelAyuda } from "./PanelAyuda";
import { AsistenteLateral } from "./AsistenteLateral";
import { hayCruces } from "./grafico-exposicion";
import { btnSecundario } from "./ui";

export type PantallaGases =
  | "panel"
  | "importar"
  | "jornadas"
  | "reportes"
  | "configuracion";

export const PANTALLAS_GASES: Array<{
  id: PantallaGases;
  etiqueta: string;
  ruta: string;
}> = [
  { id: "panel", etiqueta: "Panel", ruta: "" },
  { id: "importar", etiqueta: "Importar", ruta: "/importar" },
  { id: "jornadas", etiqueta: "Jornadas", ruta: "/jornadas" },
  { id: "reportes", etiqueta: "Reportes", ruta: "/reportes" },
  { id: "configuracion", etiqueta: "Configuración", ruta: "/configuracion" },
];

/** Pantalla activa según la ruta. Detectores y Flota cuelgan de Configuración. */
export function pantallaDeRuta(pathname: string): PantallaGases {
  const resto = pathname.split("/analisis-datos")[1] ?? "";
  const primero = resto.split("/")[1] ?? "";
  if (primero === "importar") return "importar";
  if (primero === "jornadas") return "jornadas";
  if (primero === "reportes") return "reportes";
  if (["configuracion", "detectores", "flota"].includes(primero))
    return "configuracion";
  return "panel";
}

/** Pantallas que muestran datos de una serie: llevan la barra de filtros. */
const CON_FILTROS: PantallaGases[] = ["panel", "jornadas", "reportes"];

export function MarcoGases({ children }: { children: ReactNode }) {
  const { codigo } = useParams<{ codigo: string }>();
  const pathname = usePathname();
  const activa = pantallaDeRuta(pathname);
  const m = useModuloGases();
  const soloConsulta = useSoloConsultaGases();
  const puedeImportar = usePuedeImportarGases();
  const [ayudaAbierta, setAyudaAbierta] = useState(false);
  const [asistenteAbierto, setAsistenteAbierto] = useState(false);

  const base = rutaEspacio(codigo, "/analisis-datos");
  const hrefDe = (ruta: string) =>
    `${base}${ruta}${m.querySeleccion ? `?${m.querySeleccion}` : ""}`;

  const hayDatos = !!m.resumen && m.resumen.series.length > 0;
  const serieVigente =
    m.serie && m.serie.equipo === m.equipo && m.serie.gas === m.gas
      ? m.serie
      : null;
  const conLecturas =
    !!serieVigente && serieVigente.horas.some((h) => h.lecturas > 0);
  const expo = m.serie?.exposicion ?? null;
  // El panel lateral del asistente ocupa la derecha en pantallas anchas: el
  // contenido le deja sitio solo cuando está abierto y se ve (en el Panel).
  const asistenteVisible = !soloConsulta && hayDatos && activa === "panel";
  const pantallas = soloConsulta
    ? PANTALLAS_GASES.filter((p) => p.id === "panel" || p.id === "jornadas" || (puedeImportar && p.id === "importar"))
    : PANTALLAS_GASES;

  return (
    <div
      className={`flex min-w-0 flex-col gap-5 ${asistenteVisible && asistenteAbierto ? "xl:pr-[410px]" : ""}`}
    >
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--lg-overlay-soft)] text-[var(--lg-on-surface)]">
            <IconChartHistogram size={24} />
          </span>
          <div className="min-w-0">
            <h1 className="text-xl font-semibold tracking-tight text-[var(--lg-on-surface)]">
              Análisis de gases
            </h1>
            <p className="text-[13px] text-[var(--lg-on-surface-variant)]">
              Lecturas de detectores Blackline, Crowcon y Hanwei, hora a hora.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void m.cargarResumen().then(m.cargarSerie)}
            disabled={m.cargandoResumen || m.cargandoSerie}
            className={btnSecundario}
          >
            <IconRefresh
              size={16}
              className={
                m.cargandoResumen || m.cargandoSerie ? "animate-spin" : ""
              }
            />
            Actualizar
          </button>
          <button
            type="button"
            onClick={() => setAyudaAbierta(true)}
            aria-haspopup="dialog"
            className={btnSecundario}
          >
            <IconHelpCircle size={16} />
            Ayuda y glosario
          </button>
        </div>
      </header>

      <nav aria-label="Pantallas del módulo de gases">
        <ul className="flex flex-wrap gap-1 border-b border-[var(--lg-overlay-border)] pb-2">
          {pantallas.map((p) => (
            <li key={p.id}>
              <Link
                href={hrefDe(p.ruta)}
                aria-current={activa === p.id ? "page" : undefined}
                className={`inline-flex rounded-lg px-4 py-2 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 ${
                  activa === p.id
                    ? "bg-[var(--lg-surface-container-highest)] font-semibold text-[var(--lg-on-surface)] shadow-sm"
                    : "text-[var(--lg-on-surface-variant)] hover:bg-[var(--lg-overlay-soft)] hover:text-[var(--lg-on-surface)]"
                }`}
              >
                {p.etiqueta}
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      {m.errorResumen && <PlantillaError>{m.errorResumen}</PlantillaError>}

      {hayDatos && CON_FILTROS.includes(activa) && (
        <BarraFiltros
          equipos={m.equipos}
          gases={m.gasesDelEquipo}
          estadosGas={m.estadosGas}
          equipo={m.equipo}
          gas={m.gas}
          desde={m.desde}
          hasta={m.hasta}
          serieActual={m.serieActual}
          escala={m.eleccionEje}
          escalaResuelta={m.escalaAuto}
          onEquipo={m.setEquipo}
          onGas={m.setGas}
          onDesde={m.setDesde}
          onHasta={m.setHasta}
          onEscala={m.setEleccionEje}
        />
      )}

      {children}

      {/* Punto 3 del boceto: el asistente se queda en el Panel. Montado aquí
          para no perder la conversación al cambiar de pestaña. */}
      {hayDatos && !soloConsulta && (
        <div hidden={!asistenteVisible}>
          <AsistenteLateral
            key={codigo}
            contexto={JSON.stringify([codigo, m.equipo, m.gas, m.desde, m.hasta])}
            params={{
              equipo: m.equipo,
              gas: m.gas,
              desde: m.desde || undefined,
              hasta: m.hasta || undefined,
            }}
            // HU-18: en simulación la serie no es la vigente; el asistente
            // hablaría de otros límites que los de la pantalla.
            disponible={
              !m.simulando &&
              !!m.serie &&
              !!expo &&
              !m.cargandoSerie &&
              !m.errorSerie &&
              m.serie.equipo === m.equipo &&
              m.serie.gas === m.gas
            }
            onCambiar={setAsistenteAbierto}
            error={m.cargandoSerie ? null : m.errorSerie}
          />
        </div>
      )}

      <PanelAyuda
        abierto={ayudaAbierta}
        onCerrar={() => setAyudaAbierta(false)}
        serie={serieVigente}
        conGraficos={activa === "panel" && conLecturas}
        sinPuntosRojos={
          !!m.serieGrafico && !hayCruces(m.serieGrafico, "lectura")
        }
      />
    </div>
  );
}
