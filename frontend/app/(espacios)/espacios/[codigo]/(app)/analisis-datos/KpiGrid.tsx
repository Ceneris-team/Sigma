"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { IconPencil, IconSettings } from "@tabler/icons-react";
import { getErrorMessage } from "@/lib/api";
import { rutaEspacio } from "@/lib/rutas-espacio";
import {
  guardarUmbral,
  historialUmbral,
  type CambioUmbral,
  type CampoUmbral,
  type Exposicion,
  type GuardarUmbralInput,
  type Serie,
  type Umbral,
  type UmbralEquipo,
} from "@/modules/monitoreo/analisis-datos.api";
import { PlantillaError } from "@/components/fichas-plantilla/PlantillaPanelUi";
import { TwaPorJornada } from "./TwaPorJornada";
import { usePuedeConfigurarGases } from "./usePuedeConfigurarGases";
import { fmtDia, fmtHora, fmtMinutos, fmtValor, gasLabel } from "./formato";
import { Ayuda, terminosKpi } from "./Glosario";
import { Sigla, nombreSigla } from "./Sigla";
import type { OrigenLimites } from "./limites";
import {
  Chip,
  Kpi,
  btnEnlace,
  btnPrimario,
  btnSecundario,
  inputCls,
  labelCls,
} from "./ui";

/** Métricas de la serie + límites del gas en una sola rejilla plana. */

export function KpiGrid({
  serie,
  expo,
  unidad,
  cobertura,
  horasConDatos,
  horasFuera,
  horasInflexion,
}: {
  serie: Serie;
  expo: Exposicion;
  unidad: string;
  cobertura: number | null;
  horasConDatos: number;
  horasFuera: number;
  horasInflexion: number;
}) {
  const u = serie.umbral;
  // El TWA se compara con el límite de SU jornada, ajustado al largo del
  // turno (Brief & Scala), como hacen la tabla «TWA por jornada» y el
  // veredicto (HU-08). Contra `u.twa` a secas, 12 h a 6 ppm con un TWA de
  // 10 salían normales cuando el límite real del turno es 5.
  const limiteTwa =
    serie.jornadas?.find((j) => j.fecha === expo.twa?.fecha)?.limiteTwa ??
    u.twa;
  const { codigo } = useParams<{ codigo: string }>();
  // HU-12: los límites se configuran en su propia pantalla, con su propio
  // permiso (CP-035); aquí solo el acceso. Los permisos viven en localStorage:
  // el render del servidor no los tiene y responde «no», y el cliente lee el
  // de verdad al hidratar.
  const puedeConfigurar = usePuedeConfigurarGases();
  // O₂ y LEL se evalúan por instantáneo: una media de 15 min u 8 h taparía el
  // minuto en que la atmósfera dejó de ser segura.
  const sinDosis = `No aplica: ${gasLabel(serie.gas)} se mide por instantáneo`;
  const terminos = terminosKpi(serie);
  const ayuda = (clave: string) => {
    const t = terminos.find((x) => x.clave === clave);
    return t ? <Ayuda termino={t} /> : null;
  };
  return (
    <div className="flex flex-col gap-4">
      {/* Los motivos de calidad (serie.calidad.motivos) se avisan arriba,
          agrupados con el resto (HU-11, SIG-615). */}
      <div className="grid grid-cols-2 gap-x-6 gap-y-4 border-y border-[var(--lg-overlay-border)] py-4 md:grid-cols-4 xl:grid-cols-7">
        <Kpi
          etiqueta="Pico"
          ayuda={ayuda("pico")}
          valor={fmtValor(expo.pico?.valor ?? null)}
          unidad={unidad}
          detalle={expo.pico ? fmtHora(expo.pico.hora) : undefined}
          tono={
            expo.pico &&
            u.limiteSuperior !== null &&
            expo.pico.valor >= u.limiteSuperior
              ? "peligro"
              : "normal"
          }
        />
        <Kpi
          etiqueta="Mínimo"
          ayuda={ayuda("minimo")}
          valor={fmtValor(expo.minimo?.valor ?? null)}
          unidad={unidad}
          detalle={
            expo.minimo
              ? // Un ppm negativo sin explicar parece un error de la pantalla.
                // Se muestra tal cual, pero en STEL, TWA y promedios cuenta como 0.
                `${fmtHora(expo.minimo.hora)}${expo.minimo.valor < 0 ? " · deriva del cero, no gas" : ""}`
              : undefined
          }
          tono={
            expo.minimo &&
            u.limiteInferior !== null &&
            expo.minimo.valor <= u.limiteInferior
              ? "peligro"
              : "normal"
          }
        />
        <Kpi
          etiqueta={<Sigla s="STEL" />}
          ayuda={ayuda("stel")}
          valor={
            expo.aplicaExposicion ? fmtValor(expo.stel?.valor ?? null) : "n/a"
          }
          unidad={unidad}
          detalle={
            expo.aplicaExposicion && expo.stel
              ? `${fmtHora(expo.stel.inicio)} · ${fmtValor(expo.stel.coberturaMin, 0)}/15 min${expo.stel.confiable ? "" : " · No confiable: mínimo 10 min medidos y cadencia adecuada"}`
              : expo.aplicaExposicion
                ? (serie.calidad?.motivos[0] ?? "Sin datos suficientes")
                : sinDosis
          }
          tono={
            !expo.aplicaExposicion
              ? "apagado"
              : expo.stel && u.stel !== null && expo.stel.valor > u.stel
                ? "peligro"
                : expo.stel && !expo.stel.confiable
                  ? "alerta"
                  : "normal"
          }
        />
        <Kpi
          etiqueta={
            <span>
              <Sigla s="TWA" />
              {(serie.jornadas?.length ?? 0) > 1
                ? " · de referencia"
                : ` · ${fmtMinutos(serie.jornadaHoras * 60)}`}
            </span>
          }
          ayuda={ayuda("twa")}
          valor={
            expo.aplicaExposicion ? fmtValor(expo.twa?.valor ?? null) : "n/a"
          }
          unidad={unidad}
          detalle={
            expo.aplicaExposicion && expo.twa
              ? `${fmtDia(expo.twa.fecha)} · ${fmtMinutos(expo.twa.coberturaMin)} de ${fmtMinutos(serie.jornadaHoras * 60)}${serie.horasReparto > serie.jornadaHoras ? ` · sobre ${fmtMinutos(serie.horasReparto * 60)}` : ""}${expo.twa.confiable ? "" : " · No confiable: mínimo 6 h medidas y cadencia adecuada"}`
              : expo.aplicaExposicion
                ? (serie.calidad?.motivos[0] ?? "Sin datos suficientes")
                : sinDosis
          }
          tono={
            !expo.aplicaExposicion
              ? "apagado"
              : expo.twa && limiteTwa !== null && expo.twa.valor > limiteTwa
                ? "peligro"
                : expo.twa && !expo.twa.confiable
                  ? "alerta"
                  : "normal"
          }
        />
        <Kpi
          etiqueta="Cobertura"
          ayuda={ayuda("cobertura")}
          valor={cobertura === null ? "—" : `${cobertura}%`}
          detalle={`${fmtMinutos(expo.coberturaMin)} medidos · ${horasConDatos} h con datos`}
          tono={cobertura !== null && cobertura < 50 ? "alerta" : "normal"}
        />
        <Kpi
          etiqueta="Horas marcadas"
          ayuda={ayuda("horasMarcadas")}
          valor={`${horasFuera} / ${horasInflexion}`}
          detalle={`${horasFuera} fuera de límite · ${horasInflexion} inflexión`}
          tono={horasFuera > 0 ? "peligro" : "normal"}
        />
        <div className="min-w-0 py-1">
          <p className="flex items-center gap-1 text-[11px] font-medium uppercase tracking-wide text-[var(--lg-on-surface-variant)]">
            Límites · {u.unidad}
            {ayuda("limites")}
          </p>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-[var(--lg-on-surface)]">
            {u.limiteInferior !== null || u.limiteSuperior !== null ? (
              <>
                {fmtValor(u.limiteInferior)}
                <span className="mx-1 text-sm font-normal text-[var(--lg-on-surface-variant)]">
                  –
                </span>
                {fmtValor(u.limiteSuperior)}
              </>
            ) : (
              <span className="text-[var(--lg-on-surface-variant)]">
                sin límites
              </span>
            )}
          </p>
          {u.evacuacion !== null && (
            <p className="text-[11px] text-[var(--lg-on-surface-variant)]">
              Evacuación a {fmtValor(u.evacuacion)} {u.unidad}
            </p>
          )}
          {puedeConfigurar && (
            <Link
              href={rutaEspacio(codigo, "/analisis-datos/configuracion")}
              className={`${btnEnlace} -ml-1.5 mt-0.5`}
            >
              <IconSettings size={13} />
              Configurar límites
            </Link>
          )}
        </div>
      </div>
      <TwaPorJornada jornadas={serie.jornadas ?? []} unidad={unidad} />
      {/* La vista del cliente solo lee los vigentes (HU-12). */}
      <PanelLimites umbral={u} twaConfigurado={serie.twaNorma} />
    </div>
  );
}

/** HU-12: nombre del parámetro de deriva de cero en el editor y el historial. */
export const ETIQUETA_TOLERANCIA_DERIVA = "Tolerancia de deriva de cero";

// ── Límites: estándar de la mina / los del equipo ────────────────────────────

const segmentoCls = (activo: boolean) =>
  `rounded-md px-2.5 py-1 transition-colors ${
    activo
      ? "bg-[var(--lg-surface-container-highest)] font-semibold text-[var(--lg-on-surface)] shadow-sm"
      : "text-[var(--lg-on-surface-variant)] hover:text-[var(--lg-on-surface)]"
  }`;

/** Una fila de valores `etiqueta: valor unidad`; los nulos no se pintan. */
function Valores({
  campos,
  unidad,
}: {
  campos: Array<[string, number | null]>;
  unidad: string;
}) {
  const traidos = campos.filter(([, v]) => v !== null);
  if (traidos.length === 0)
    return (
      <p className="text-[13px] text-[var(--lg-on-surface-variant)]">
        Sin valores para este gas.
      </p>
    );
  return (
    <p className="flex flex-wrap gap-x-5 gap-y-1 text-[13px] text-[var(--lg-on-surface)]">
      {traidos.map(([etiqueta, valor]) => (
        <span key={etiqueta}>
          <span className="text-[var(--lg-on-surface-variant)]">
            {etiqueta}:
          </span>{" "}
          <b className="tabular-nums">{fmtValor(valor)}</b> {unidad}
        </span>
      ))}
    </p>
  );
}

/**
 * Los dos juegos de límites de un gas, uno a la vista cada vez: los del
 * estándar de la mina —los que se aplican— y los que trae grabados el equipo
 * en el export, con el archivo del que salieron. La pestaña del equipo solo
 * los enseña: el rojo de la pantalla sigue saliendo de los vigentes.
 *
 * HU-12: la vista del cliente lo usa sin `onOrigen` ni `edicion` (solo los
 * vigentes, sin editar); la pantalla de Configuración, con los dos.
 */
export function PanelLimites({
  umbral,
  twaConfigurado,
  origen = "norma",
  onOrigen,
  edicion,
}: {
  umbral: Umbral;
  twaConfigurado: number | null;
  origen?: OrigenLimites;
  /** Sin él no hay pestaña de los del equipo: solo se ven los vigentes. */
  onOrigen?: (o: OrigenLimites) => void;
  /** Sin él el panel se lee: no se edita ni enseña el historial. */
  edicion?: {
    editando: boolean;
    onEditar: (editando: boolean) => void;
    onGuardado: (u: Umbral) => void;
  };
}) {
  const { norma, equipo: eq, unidad } = umbral;
  // Los vigentes ya no son la tabla del estándar: alguien los configuró.
  const editados =
    norma !== null &&
    ((["limiteInferior", "limiteSuperior", "evacuacion", "stel"] as const).some(
      (campo) => umbral[campo] !== norma[campo],
    ) ||
      twaConfigurado !== norma.twa);
  const cotas = nombresCotas(norma ?? umbral);

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-[var(--lg-overlay-border)] p-4">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <span className="text-[11px] font-medium uppercase tracking-wide text-[var(--lg-on-surface-variant)]">
            Límites de {gasLabel(umbral.gas)}
          </span>
          {onOrigen && (
          <div
            role="tablist"
            className="inline-flex rounded-lg bg-[var(--lg-overlay-soft)] p-0.5 text-xs"
          >
            {(
              [
                ["norma", "Límites vigentes del programa"],
                ["equipo", "Los que trae el equipo"],
              ] as Array<[OrigenLimites, string]>
            ).map(([o, etiqueta]) => (
              <button
                key={o}
                type="button"
                role="tab"
                aria-selected={origen === o}
                onClick={() => onOrigen(o)}
                className={segmentoCls(origen === o)}
              >
                {etiqueta}
              </button>
            ))}
          </div>
          )}
        </div>
        {edicion && (
          <button
            type="button"
            onClick={() => edicion.onEditar(!edicion.editando)}
            aria-expanded={edicion.editando}
            className={btnSecundario}
          >
            <IconPencil size={15} />
            {edicion.editando ? "Cerrar edición" : "Editar límites"}
          </button>
        )}
      </div>

      {origen === "norma" ? (
        <div className="flex flex-col gap-2">
          {umbral.limiteInferior == null && umbral.limiteSuperior == null &&
            umbral.evacuacion == null && umbral.stel == null && umbral.twa == null && (
              <p role="status" className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm text-amber-700 dark:text-amber-300">
                Sin umbral configurado para este gas.
              </p>
            )}
          <div className="flex flex-wrap items-center gap-2">
            <Chip tono="verde">Dibujados en los gráficos</Chip>
            <span className="text-[12px] text-[var(--lg-on-surface-variant)]">
              {umbral.fuenteNorma
                ? `Fuente: ${umbral.fuenteNorma}`
                : editados
                  ? "Límites ajustados en este programa; fuente pendiente de registrar"
                  : "Sin fuente registrada: verifica los límites usados para evaluar alarmas"}
            </span>
          </div>
          <Valores
            unidad={unidad}
            campos={[
              [cotas.inferior, umbral.limiteInferior],
              [cotas.superior, umbral.limiteSuperior],
              ["Alarma alta · evacuación", umbral.evacuacion],
              [nombreSigla("STEL"), umbral.stel],
              [`${nombreSigla("TWA")} configurado`, twaConfigurado],
            ]}
          />
          {editados && norma && (
            <div className="flex flex-col gap-1 border-t border-[var(--lg-overlay-border)] pt-2">
              <p className="text-[12px] text-[var(--lg-on-surface-variant)]">
                La referencia original de {norma.fuente} indica (para volver a
                ella: «Configurar límites»):
              </p>
              <Valores
                unidad={unidad}
                campos={[
                  [cotas.inferior, norma.limiteInferior],
                  [cotas.superior, norma.limiteSuperior],
                  ["Alarma alta · evacuación", norma.evacuacion],
                  [nombreSigla("STEL"), norma.stel],
                  [nombreSigla("TWA"), norma.twa],
                ]}
              />
            </div>
          )}
        </div>
      ) : eq ? (
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Chip tono="ambar">
              Dibujados en los gráficos · solo para comparar
            </Chip>
            <span className="text-[12px] text-[var(--lg-on-surface-variant)]">
              {eq.fuente ? (
                <>
                  Archivo:{" "}
                  <b className="font-semibold text-[var(--lg-on-surface)]">
                    {eq.fuente}
                  </b>
                </>
              ) : (
                "Archivo no registrado"
              )}
              {eq.vistoEn && <> · importado el {fmtDia(eq.vistoEn)}</>}
            </span>
          </div>
          <Valores
            unidad={unidad}
            campos={[
              ["Low Limit", eq.limiteInferior],
              ["High Limit", eq.limiteSuperior],
              ["STEL Limit", eq.stel],
              ["TWA Limit", eq.twa],
              ["Over Limit", eq.sobreLimite],
            ]}
          />
          <p className="text-[11px] leading-relaxed text-[var(--lg-on-surface-variant)]">
            {notaEquipo(eq)} La tabla hora a hora, los indicadores y el informe
            siguen evaluando con el estándar de la mina.
          </p>
        </div>
      ) : (
        <p className="text-[13px] text-[var(--lg-on-surface-variant)]">
          Ningún archivo importado trae límites para {gasLabel(umbral.gas)}.
          Solo los exports de Blackline los declaran.
        </p>
      )}

      {edicion?.editando && (
        <EditorUmbral
          umbral={umbral}
          twaConfigurado={twaConfigurado}
          onGuardado={edicion.onGuardado}
          onCancelar={() => edicion.onEditar(false)}
        />
      )}

      {edicion && origen === "norma" && <HistorialLimites umbral={umbral} />}
    </div>
  );
}

// ── Historial de cambios de los vigentes (HU-17) ─────────────────────────────

/**
 * Quién cambió los límites vigentes del gas, cuándo y de cuánto a cuánto. Solo
 * los vigentes: los del equipo salen del archivo y no se pueden editar, así que
 * no tienen historial de cambios. Se pide al abrirlo y otra vez tras guardar
 * (cambia `umbral`).
 */
function HistorialLimites({ umbral }: { umbral: Umbral }) {
  const [abierto, setAbierto] = useState(false);
  const [cambios, setCambios] = useState<CambioUmbral[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const cotas = nombresCotas(umbral.norma ?? umbral);
  const etiqueta: Record<CampoUmbral, string> = {
    limiteInferior: cotas.inferior,
    limiteSuperior: cotas.superior,
    evacuacion: "Alarma alta · evacuación",
    holgura: "Margen de alerta",
    stel: nombreSigla("STEL"),
    twa: nombreSigla("TWA"),
    umbralCambio: "Umbral de cambio",
    toleranciaDeriva: ETIQUETA_TOLERANCIA_DERIVA,
  };

  useEffect(() => {
    if (!abierto) return;
    let vigente = true;
    historialUmbral(umbral.gas)
      .then((c) => {
        if (!vigente) return;
        setError(null);
        setCambios(c);
      })
      .catch(
        (e) =>
          vigente &&
          setError(getErrorMessage(e, "No se pudo cargar el historial.")),
      );
    return () => {
      vigente = false;
    };
  }, [abierto, umbral]);

  const valor = (v: number | null) =>
    v === null ? "sin límite" : `${fmtValor(v)} ${umbral.unidad}`;

  return (
    <div className="flex flex-col gap-2 border-t border-[var(--lg-overlay-border)] pt-2">
      <button
        type="button"
        onClick={() => setAbierto((a) => !a)}
        aria-expanded={abierto}
        className={`${btnEnlace} self-start`}
      >
        {abierto ? "Ocultar historial de cambios" : "Ver historial de cambios"}
      </button>
      {abierto &&
        (error ? (
          <PlantillaError>{error}</PlantillaError>
        ) : cambios === null ? (
          <p className="text-[12px] text-[var(--lg-on-surface-variant)]">
            Cargando…
          </p>
        ) : cambios.length === 0 ? (
          <p className="text-[12px] text-[var(--lg-on-surface-variant)]">
            Nadie ha cambiado los límites de {gasLabel(umbral.gas)} en este
            espacio.
          </p>
        ) : (
          <ol className="flex flex-col gap-2">
            {cambios.map((c, i) => (
              <li key={`${c.fecha}-${i}`} className="text-[12px]">
                <p className="text-[var(--lg-on-surface-variant)]">
                  {new Date(c.fecha).toLocaleString("es-PE", {
                    dateStyle: "medium",
                    timeStyle: "short",
                  })}{" "}
                  ·{" "}
                  <b className="font-semibold text-[var(--lg-on-surface)]">
                    {c.usuario ?? "Usuario no registrado"}
                  </b>
                </p>
                <ul className="ml-3 list-disc">
                  {c.cambios.map((d) => (
                    <li key={d.campo} className="tabular-nums">
                      {etiqueta[d.campo]}: {valor(d.antes)} →{" "}
                      <b>{valor(d.despues)}</b>
                    </li>
                  ))}
                  {c.cambioFuente && (
                    <li>
                      Fuente: {c.cambioFuente.antes ?? "sin registrar"} →{" "}
                      <b>{c.cambioFuente.despues ?? "sin registrar"}</b>
                    </li>
                  )}
                </ul>
              </li>
            ))}
          </ol>
        ))}
    </div>
  );
}

// ── Lo que declara el equipo ─────────────────────────────────────────────────

/**
 * Qué son los límites del export. En los tres gases son valores fijos que la
 * consola repite en todas las filas del reporte; en H2S y SO2 el «High Limit»
 * es además su «TWA Limit», pero el O₂ no tiene TWA (el export lo trae vacío),
 * así que llamarlos "límites de exposición" solo valía para esos dos.
 */
function queSonLosDelEquipo(equipo: UmbralEquipo): string {
  return equipo.twa !== null && equipo.twa === equipo.limiteSuperior
    ? "son valores fijos del reporte de la consola (el «High Limit» es su «TWA Limit»)"
    : "son valores fijos que la consola repite en todas las filas del reporte";
}

/**
 * Cómo se llaman los dos primeros límites, igual que sus rayas en el gráfico
 * (ver `rotulosLimites`). En O₂ son un mínimo y un máximo: «Alarma baja
 * (máx.)» para el 23.5 chocaba con el gráfico, que lo daba por alarma alta.
 * En los tóxicos solo hay techo, y ese techo es la alarma baja.
 */
export function nombresCotas(u: {
  limiteInferior: number | null;
  limiteSuperior: number | null;
}): { inferior: string; superior: string } {
  return {
    inferior: "Mínimo",
    superior: u.limiteInferior !== null ? "Máximo" : "Alarma baja · acción",
  };
}

/** Por qué los límites del export no se aplican, según lo que traen. */
export function notaEquipo(equipo: UmbralEquipo): string {
  const invertidos =
    equipo.limiteInferior !== null &&
    equipo.limiteSuperior !== null &&
    equipo.limiteInferior > equipo.limiteSuperior;
  return invertidos
    ? `El archivo declara un mínimo (${fmtValor(equipo.limiteInferior)}) mayor que el máximo (${fmtValor(equipo.limiteSuperior)}), así que no pueden ser los setpoints de alarma del detector: ${queSonLosDelEquipo(equipo)}.`
    : `No son los setpoints con los que suena el equipo: ${queSonLosDelEquipo(equipo)}.`;
}

/**
 * Los límites que vienen dentro del export, al lado de los vigentes. Se
 * enseñan pero no se aplican solos: en el archivo del 2026-08-24, O₂ llega con
 * "Low Limit" 25 %vol y "High Limit" 22.5 —el mínimo por encima del máximo, y
 * un 25 %vol de oxígeno es imposible—, y el "High Limit" de H2S y SO2 resulta
 * ser exactamente su "TWA Limit". Son valores fijos del reporte, no los
 * setpoints con los que suena la alarma del detector.
 */
function AvisoLimitesEquipo({
  umbral,
  equipo,
}: {
  umbral: Umbral;
  equipo: UmbralEquipo;
}) {
  const campos: Array<[string, number | null]> = [
    ["Low Limit", equipo.limiteInferior],
    ["High Limit", equipo.limiteSuperior],
    ["STEL Limit", equipo.stel],
    ["TWA Limit", equipo.twa],
    ["Over Limit", equipo.sobreLimite],
  ];
  const traidos = campos.filter(([, v]) => v !== null);
  const invertidos =
    equipo.limiteInferior !== null &&
    equipo.limiteSuperior !== null &&
    equipo.limiteInferior > equipo.limiteSuperior;

  return (
    <div className="rounded-lg border border-[var(--lg-overlay-border)] p-3">
      <p className="text-[11px] font-medium uppercase tracking-wide text-[var(--lg-on-surface-variant)]">
        Lo que trae el export
      </p>
      <p className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-[var(--lg-on-surface)]">
        {traidos.map(([etiqueta, valor]) => (
          <span key={etiqueta}>
            <span className="text-[var(--lg-on-surface-variant)]">
              {etiqueta}:
            </span>{" "}
            <b className="tabular-nums">{fmtValor(valor)}</b> {umbral.unidad}
          </span>
        ))}
      </p>
      <p className="mt-2 text-[11px] leading-relaxed text-[var(--lg-on-surface-variant)]">
        {equipo.fuente ? <>De «{equipo.fuente}». </> : null}
        {invertidos ? (
          <>{notaEquipo(equipo)} Cópialos solo si sabes lo que significan.</>
        ) : (
          <>
            No se aplican solos. {notaEquipo(equipo)} Usa «usar» campo por campo
            si son los que quieres.
          </>
        )}
      </p>
    </div>
  );
}

// ── Editor de umbrales ───────────────────────────────────────────────────────

function EditorUmbral({
  umbral,
  twaConfigurado,
  onGuardado,
  onCancelar,
}: {
  umbral: Umbral;
  twaConfigurado: number | null;
  onGuardado: (u: Umbral) => void;
  onCancelar: () => void;
}) {
  const [valores, setValores] = useState<Record<CampoUmbral, string>>({
    limiteInferior: "",
    limiteSuperior: "",
    evacuacion: "",
    holgura: "",
    stel: "",
    twa: "",
    umbralCambio: "1",
    toleranciaDeriva: "0",
  });
  const [fuenteNorma, setFuenteNorma] = useState(umbral.fuenteNorma ?? "");
  const [fuenteEditada, setFuenteEditada] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Al cambiar de gas se resiembra el formulario durante el render (patrón
  // "adjusting state during rendering") para evitar setState en un efecto.
  const [umbralBase, setUmbralBase] = useState<Umbral | null>(null);
  if (umbralBase !== umbral) {
    setUmbralBase(umbral);
    setValores({
      limiteInferior: umbral.limiteInferior?.toString() ?? "",
      limiteSuperior: umbral.limiteSuperior?.toString() ?? "",
      evacuacion: umbral.evacuacion?.toString() ?? "",
      holgura: umbral.holgura?.toString() ?? "",
      stel: umbral.stel?.toString() ?? "",
      // Edita el TWA configurado antes de aplicar el ajuste de la jornada.
      twa: twaConfigurado?.toString() ?? "",
      umbralCambio: umbral.umbralCambio.toString(),
      toleranciaDeriva: umbral.toleranciaDeriva.toString(),
    });
    setFuenteNorma(umbral.fuenteNorma ?? "");
    setFuenteEditada(false);
    setError(null);
  }

  const eq = umbral.equipo;
  /** Lo que ese mismo campo trae en el export, si el archivo lo declaraba. */
  const delEquipo = (clave: CampoUmbral): number | null => {
    if (!eq) return null;
    // El export no trae equivalente de la alarma alta ni del margen de aviso.
    if (
      clave === "umbralCambio" ||
      clave === "evacuacion" ||
      clave === "holgura" ||
      clave === "toleranciaDeriva"
    )
      return null;
    return eq[clave];
  };

  const campo = (clave: CampoUmbral, etiqueta: string, ayuda: string) => {
    const valorEquipo = delEquipo(clave);
    return (
      <label className={labelCls}>
        {etiqueta}
        <input
          type="number"
          step="any"
          inputMode="decimal"
          className={inputCls}
          value={valores[clave]}
          placeholder="sin límite"
          onChange={(e) =>
            setValores((p) => ({ ...p, [clave]: e.target.value }))
          }
        />
        <span className="mt-1 block text-[11px] normal-case tracking-normal text-[var(--lg-on-surface-variant)]">
          {ayuda}
        </span>
        {valorEquipo !== null && (
          <span className="mt-1 flex items-center gap-1 text-[11px] normal-case tracking-normal text-[var(--lg-on-surface-variant)]">
            Equipo: <b className="tabular-nums">{fmtValor(valorEquipo)}</b>
            {valores[clave].trim() !== String(valorEquipo) && (
              <button
                type="button"
                className={btnEnlace}
                onClick={() =>
                  setValores((p) => ({ ...p, [clave]: String(valorEquipo) }))
                }
              >
                usar
              </button>
            )}
          </span>
        )}
      </label>
    );
  };

  const cotas = nombresCotas(umbral.norma ?? umbral);

  /** Copia la tabla del estándar en el formulario; se guarda con el botón. */
  const rellenarNorma = () => {
    const n = umbral.norma;
    if (!n) return;
    const txt = (v: number | null) => v?.toString() ?? "";
    setValores((p) => ({
      ...p,
      limiteInferior: txt(n.limiteInferior),
      limiteSuperior: txt(n.limiteSuperior),
      evacuacion: txt(n.evacuacion),
      stel: txt(n.stel),
      twa: txt(n.twa),
    }));
    setFuenteNorma(n.fuente);
    setFuenteEditada(true);
  };

  const guardar = async () => {
    const num = (s: string): number | null =>
      s.trim() === "" ? null : Number(s);
    const toleranciaDeriva = num(valores.toleranciaDeriva) ?? 0;
    const input: GuardarUmbralInput = {
      unidad: umbral.unidad,
      limiteInferior: num(valores.limiteInferior),
      limiteSuperior: num(valores.limiteSuperior),
      evacuacion: num(valores.evacuacion),
      holgura: num(valores.holgura),
      stel: num(valores.stel),
      twa: num(valores.twa),
      umbralCambio: num(valores.umbralCambio) ?? 0,
      toleranciaDeriva,
      // Sin edición explícita, el backend conserva la fuente si los límites
      // son iguales y la retira si cambian. Evita perderla al editar y revertir.
      fuenteNorma: fuenteEditada ? fuenteNorma.trim() || null : undefined,
    };
    if (
      Object.values(valores).some(
        (v) => v.trim() !== "" && !Number.isFinite(Number(v)),
      )
    ) {
      setError("Revisa los valores: deben ser números.");
      return;
    }
    if (toleranciaDeriva < 0) {
      setError("La tolerancia de deriva no puede ser negativa.");
      return;
    }
    if (
      input.limiteInferior !== null &&
      input.limiteSuperior !== null &&
      input.limiteInferior >= input.limiteSuperior
    ) {
      setError("El límite inferior debe ser menor que el límite superior.");
      return;
    }
    if (
      input.evacuacion !== null &&
      input.limiteSuperior !== null &&
      input.limiteSuperior >= input.evacuacion
    ) {
      setError(
        "La alarma baja (acción) debe ser menor que la alarma alta (evacuación).",
      );
      return;
    }
    setGuardando(true);
    setError(null);
    try {
      onGuardado(await guardarUmbral(umbral.gas, input));
    } catch (e) {
      setError(getErrorMessage(e, "No se pudo guardar el umbral."));
    } finally {
      setGuardando(false);
    }
  };

  return (
    <div className="flex flex-col gap-4 rounded-xl bg-[var(--lg-overlay-soft)] p-4">
      <p className="text-[12px] text-[var(--lg-on-surface-variant)]">
        Límites de {gasLabel(umbral.gas)} ({umbral.unidad}). Son los que manda
        la pantalla: con ellos se pintan las líneas del gráfico y se marcan las
        horas fuera de límite. Se guardan en la base de datos y aplican a todo
        el espacio.
      </p>
      {umbral.fuenteNorma && (
        <p className="text-[12px] text-[var(--lg-on-surface-variant)]">
          Los valores actuales son los de{" "}
          <b className="font-semibold text-[var(--lg-on-surface)]">
            {umbral.fuenteNorma}
          </b>
          . Si cambias alguno, revisa también la fuente.
        </p>
      )}
      {eq && <AvisoLimitesEquipo umbral={umbral} equipo={eq} />}
      {umbral.norma &&
        (
          [
            "limiteInferior",
            "limiteSuperior",
            "evacuacion",
            "stel",
            "twa",
          ] as const
        ).some((campo) => umbral[campo] !== umbral.norma?.[campo]) && (
          <p className="flex flex-wrap items-center gap-2 text-[12px] text-[var(--lg-on-surface-variant)]">
            Los valores actuales ya no son los del estándar.
            <button type="button" className={btnEnlace} onClick={rellenarNorma}>
              Volver a los de {umbral.norma.fuente}
            </button>
          </p>
        )}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {campo(
          "limiteInferior",
          cotas.inferior,
          `Por debajo suena el detector y se marca en rojo (${umbral.unidad}).`,
        )}
        {campo(
          "limiteSuperior",
          cotas.superior,
          `Por encima suena el detector y se marca en rojo (${umbral.unidad}).`,
        )}
        {campo(
          "evacuacion",
          "Alarma alta · evacuación",
          "Nivel al que se retira a quien no lleva equipo de protección personal (EPP) para permanecer.",
        )}
        {campo(
          "holgura",
          "Margen de aviso",
          "Margen propio antes del punto de ajuste. No es de la norma: el gráfico principal no lo dibuja.",
        )}
        {campo("stel", nombreSigla("STEL"), "Límite del promedio más alto en 15 minutos seguidos.")}
        {campo("twa", nombreSigla("TWA"), "Límite del promedio del turno, escrito para 8 horas.")}
        {campo(
          "umbralCambio",
          "Umbral de cambio",
          "Δ del promedio entre horas que marca una inflexión.",
        )}
        {campo(
          "toleranciaDeriva",
          ETIQUETA_TOLERANCIA_DERIVA,
          `Lecturas bajo -este valor (${umbral.unidad}) se marcan como deriva del sensor. 0: cualquier negativa.`,
        )}
      </div>
      <label className={labelCls}>
        Fuente de los límites de este programa
        <input
          type="text"
          maxLength={120}
          className={inputCls}
          value={fuenteNorma}
          placeholder="Norma, procedimiento o aprobación aplicable"
          onChange={(e) => {
            setFuenteNorma(e.target.value);
            setFuenteEditada(true);
          }}
        />
        <span className="mt-1 block text-[11px] normal-case tracking-normal text-[var(--lg-on-surface-variant)]">
          Se mostrará junto a los límites y quedará en el historial de cambios.
        </span>
      </label>
      {error && <PlantillaError>{error}</PlantillaError>}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={guardar}
          disabled={guardando}
          className={btnPrimario}
        >
          {guardando ? "Guardando…" : "Guardar límites"}
        </button>
        <button
          type="button"
          onClick={onCancelar}
          disabled={guardando}
          className={btnSecundario}
        >
          Cancelar
        </button>
      </div>
    </div>
  );
}
