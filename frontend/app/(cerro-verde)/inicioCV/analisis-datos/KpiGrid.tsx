"use client";

import { useState } from "react";
import { IconPencil } from "@tabler/icons-react";
import { getErrorMessage } from "@/lib/api";
import {
  guardarUmbral,
  type Exposicion,
  type GuardarUmbralInput,
  type Serie,
  type Umbral,
  type UmbralEquipo,
} from "@/modules/monitoreo/analisis-datos.api";
import { CvError } from "@/components/cerro-verde/CvPanelUi";
import { fmtDia, fmtHora, fmtMinutos, fmtValor, gasLabel } from "./formato";
import { Ayuda, terminosKpi } from "./Glosario";
import {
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
  onUmbralGuardado,
}: {
  serie: Serie;
  expo: Exposicion;
  unidad: string;
  cobertura: number | null;
  horasConDatos: number;
  horasFuera: number;
  horasInflexion: number;
  onUmbralGuardado: (u: Umbral) => void;
}) {
  const u = serie.umbral;
  const [editando, setEditando] = useState(false);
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
          detalle={expo.minimo ? fmtHora(expo.minimo.hora) : undefined}
          tono={
            expo.minimo &&
            u.limiteInferior !== null &&
            expo.minimo.valor <= u.limiteInferior
              ? "peligro"
              : "normal"
          }
        />
        <Kpi
          etiqueta="STEL · 15 min"
          ayuda={ayuda("stel")}
          valor={
            expo.aplicaExposicion ? fmtValor(expo.stel?.valor ?? null) : "n/a"
          }
          unidad={unidad}
          detalle={
            expo.aplicaExposicion && expo.stel
              ? `${fmtHora(expo.stel.inicio)} · ${fmtValor(expo.stel.coberturaMin, 0)}/15 min${expo.stel.confiable ? "" : " · cobertura insuficiente"}`
              : expo.aplicaExposicion
                ? "Sin datos suficientes"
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
          etiqueta={`TWA · ${fmtMinutos(serie.jornadaHoras * 60)}`}
          ayuda={ayuda("twa")}
          valor={
            expo.aplicaExposicion ? fmtValor(expo.twa?.valor ?? null) : "n/a"
          }
          unidad={unidad}
          detalle={
            expo.aplicaExposicion && expo.twa
              ? `${fmtDia(expo.twa.fecha)} · ${fmtMinutos(expo.twa.coberturaMin)} de ${fmtMinutos(serie.jornadaHoras * 60)}${expo.twa.confiable ? "" : " · cobertura insuficiente"}`
              : expo.aplicaExposicion
                ? "Sin datos suficientes"
                : sinDosis
          }
          tono={
            !expo.aplicaExposicion
              ? "apagado"
              : expo.twa && u.twa !== null && expo.twa.valor > u.twa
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
          detalle={`${expo.coberturaMin / serie.cadenciaMin} intervalos · ${horasConDatos} h con datos`}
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
          <button
            type="button"
            onClick={() => setEditando((e) => !e)}
            aria-expanded={editando}
            className={`${btnEnlace} -ml-1.5 mt-0.5`}
          >
            <IconPencil size={13} />
            {editando ? "Cerrar" : "Configurar límites"}
          </button>
          {!editando && u.equipo && (
            <p className="text-[11px] text-[var(--lg-on-surface-variant)]">
              El export trae otros
            </p>
          )}
        </div>
      </div>
      {editando && (
        <EditorUmbral
          umbral={u}
          onGuardado={(nuevo) => {
            onUmbralGuardado(nuevo);
            setEditando(false);
          }}
          onCancelar={() => setEditando(false)}
        />
      )}
    </div>
  );
}

// ── Lo que declara el equipo ─────────────────────────────────────────────────

/**
 * Los límites que vienen dentro del export, al lado de los vigentes. Se
 * enseñan pero no se aplican solos: en el archivo del 2026-08-24, O₂ llega con
 * "Low Limit" 25 %vol y "High Limit" 22.5 —el mínimo por encima del máximo, y
 * un 25 %vol de oxígeno es imposible—, y el "High Limit" de H2S y SO2 resulta
 * ser exactamente su "TWA Limit". Son límites de exposición mal etiquetados,
 * no los setpoints con los que suena la alarma del detector.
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
          <>
            Ojo: el archivo declara un mínimo ({fmtValor(equipo.limiteInferior)}
            ) mayor que el máximo ({fmtValor(equipo.limiteSuperior)}), así que
            no pueden ser los setpoints de alarma del detector; son límites de
            exposición con el nombre cambiado. Cópialos solo si sabes lo que
            significan.
          </>
        ) : (
          <>
            No se aplican solos: en estos exports el «High Limit» coincide con
            el «TWA Limit», así que son límites de exposición, no los setpoints
            con los que suena el equipo. Usa «usar» campo por campo si son los
            que quieres.
          </>
        )}
      </p>
    </div>
  );
}

// ── Editor de umbrales ───────────────────────────────────────────────────────

function EditorUmbral({
  umbral,
  onGuardado,
  onCancelar,
}: {
  umbral: Umbral;
  onGuardado: (u: Umbral) => void;
  onCancelar: () => void;
}) {
  const [valores, setValores] = useState<
    Record<keyof GuardarUmbralInput, string>
  >({
    limiteInferior: "",
    limiteSuperior: "",
    evacuacion: "",
    holgura: "",
    stel: "",
    twa: "",
    umbralCambio: "1",
  });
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
      twa: umbral.twa?.toString() ?? "",
      umbralCambio: umbral.umbralCambio.toString(),
    });
    setError(null);
  }

  const eq = umbral.equipo;
  /** Lo que ese mismo campo trae en el export, si el archivo lo declaraba. */
  const delEquipo = (clave: keyof GuardarUmbralInput): number | null => {
    if (!eq) return null;
    // El export no trae equivalente de la alarma alta ni del margen de aviso.
    if (
      clave === "umbralCambio" ||
      clave === "evacuacion" ||
      clave === "holgura"
    )
      return null;
    return eq[clave];
  };

  const campo = (
    clave: keyof GuardarUmbralInput,
    etiqueta: string,
    ayuda: string,
  ) => {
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

  const guardar = async () => {
    const num = (s: string): number | null =>
      s.trim() === "" ? null : Number(s);
    const input: GuardarUmbralInput = {
      limiteInferior: num(valores.limiteInferior),
      limiteSuperior: num(valores.limiteSuperior),
      evacuacion: num(valores.evacuacion),
      holgura: num(valores.holgura),
      stel: num(valores.stel),
      twa: num(valores.twa),
      umbralCambio: num(valores.umbralCambio) ?? 0,
    };
    if (Object.values(input).some((v) => v !== null && !Number.isFinite(v))) {
      setError("Revisa los valores: deben ser números.");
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
          . Si cambias alguno, la pantalla deja de citarlos como tales.
        </p>
      )}
      {eq && <AvisoLimitesEquipo umbral={umbral} equipo={eq} />}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {campo(
          "limiteInferior",
          "Alarma baja (mín.)",
          `Punto de ajuste por deficiencia: marca en rojo por debajo (${umbral.unidad}).`,
        )}
        {campo(
          "limiteSuperior",
          "Alarma baja (máx.)",
          `Punto de ajuste: marca en rojo por encima (${umbral.unidad}).`,
        )}
        {campo(
          "evacuacion",
          "Alarma alta · evacuación",
          "Nivel al que se retira a quien no lleva EPP para permanecer.",
        )}
        {campo(
          "holgura",
          "Margen de aviso",
          "Línea tenue antes del punto de ajuste, para verlo venir.",
        )}
        {campo("stel", "STEL", "Media de 15 min de referencia.")}
        {campo("twa", "TWA", "Media de la jornada de referencia.")}
        {campo(
          "umbralCambio",
          "Umbral de cambio",
          "Δ del promedio entre horas que marca una inflexión.",
        )}
      </div>
      {error && <CvError>{error}</CvError>}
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
