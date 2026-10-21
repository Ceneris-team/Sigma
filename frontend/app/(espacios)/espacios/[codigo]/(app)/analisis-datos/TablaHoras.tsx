"use client";

import {
  IconAlertTriangle,
  IconArrowDownRight,
  IconArrowUpRight,
  IconCircleCheck,
  IconFileSpreadsheet,
  IconMessage2,
  IconMessagePlus,
} from "@tabler/icons-react";
import type {
  HoraAgregada,
  Serie,
} from "@/modules/monitoreo/analisis-datos.api";
import { CvVacio } from "@/components/cerro-verde/CvPanelUi";
import { AlarmasPorRango } from "./AlarmasPorRango";
import { descargarHorasExcel } from "./exportar-horas";
import { usePuedeConfigurarGases } from "./usePuedeConfigurarGases";
import { fmtCambio, fmtHora, fmtValor } from "./formato";
import { Ayuda, terminosTabla } from "./Glosario";
import {
  Chip,
  Tarjeta,
  btnEnlace,
  btnPrimario,
  btnSecundario,
  inputCls,
} from "./ui";

export type FilaTabla =
  | { tipo: "hora"; h: HoraAgregada }
  | { tipo: "hueco"; horas: number; clave: string };

export type EdicionJust = { hora: string; texto: string } | null;

const th = "pb-2 pr-4 text-[11px] font-semibold uppercase tracking-wide";
const tdNum = "py-2 pr-4 text-right tabular-nums";

/**
 * El límite que acepta el equipo, bajo la cabecera de Mín o Máx: sin él la
 * columna se lee sin saber contra qué se está pintando el rojo.
 */
function Limite({
  valor,
  unidad,
  bajo,
}: {
  valor: number | null;
  unidad: string;
  bajo?: boolean;
}) {
  if (valor === null) return null;
  return (
    <span
      className="block text-[10px] font-normal normal-case tracking-normal text-[var(--lg-on-surface-variant)]"
      title={`Se pinta en rojo la hora que llega a ${fmtValor(valor)} ${unidad} o ${bajo ? "baja de ahí" : "lo pasa"}`}
    >
      {bajo ? "acepta > " : "acepta < "}
      {fmtValor(valor)}
    </span>
  );
}

/** Detalle hora a hora: mín / prom / máx, estado y justificación por fila. */
export function TablaHoras({
  serie,
  filas,
  alarmasPorHora,
  primeraAlarmaDetector,
  edicion,
  guardando,
  error,
  onEditar,
  onGuardar,
}: {
  serie: Serie;
  filas: FilaTabla[];
  /** Alarmas del gas por hora (`YYYY-MM-DDTHH`): cuántas hay y cuántas faltan por justificar. */
  alarmasPorHora: Map<string, { total: number; sinJustificar: number }>;
  /** Inicio de la primera alarma del detector, de cualquier gas; `null` si no hay. */
  primeraAlarmaDetector: string | null;
  edicion: EdicionJust;
  guardando: boolean;
  error: string | null;
  onEditar: (e: EdicionJust) => void;
  onGuardar: (hora: string, texto: string) => void;
}) {
  const u = serie.umbral;
  const terminos = terminosTabla(serie);
  // El rango de alarmas empieza en la hora de la primera alarma del detector,
  // del gas que sea; si no hay ninguna, en la primera hora con lecturas.
  const primeraAlarma = primeraAlarmaDetector?.slice(0, 13);
  const primeraHora = filas.find((f) => f.tipo === "hora")?.h.hora.slice(0, 13);
  const inicioSugerido = (primeraAlarma ?? primeraHora)
    ? `${primeraAlarma ?? primeraHora}:00:00`
    : null;
  const cab = (texto: string, clave: string) => {
    const t = terminos.find((x) => x.clave === clave);
    return (
      <span className="inline-flex items-center gap-1">
        {texto}
        {t && <Ayuda termino={t} />}
      </span>
    );
  };
  return (
    <Tarjeta
      titulo="Detalle hora a hora"
      extra={
        <span className="flex flex-wrap items-center gap-3">
          <span className="text-[12px] text-[var(--lg-on-surface-variant)]">
            Mín / prom / máx de los {serie.puntosPorHora} intervalos de{" "}
            {serie.cadenciaMin} min de cada hora
          </span>
          {filas.length > 0 && (
            <button
              type="button"
              onClick={() => descargarHorasExcel(serie)}
              className={btnSecundario}
            >
              <IconFileSpreadsheet size={15} />
              Exportar a Excel
            </button>
          )}
        </span>
      }
    >
      <p className="-mt-2 mb-3 text-[12px] leading-relaxed text-[var(--lg-on-surface-variant)]">
        Análisis técnico: cada hora se evalúa contra los límites del SSOst0026
        para identificar exactamente cuándo y por cuánto se excedió el umbral.
        El registro de la jornada (al final de esta página) es el sustento
        operativo; esta tabla es el respaldo técnico que lo fundamenta.
      </p>
      {inicioSugerido && (
        // La clave reinicia el rango cuando cambia el equipo o las fechas de
        // la página: el rango anterior ya no tendría lecturas.
        <AlarmasPorRango
          key={`${serie.equipo}|${inicioSugerido}`}
          equipo={serie.equipo}
          inicioSugerido={inicioSugerido}
        />
      )}
      {filas.length === 0 ? (
        <CvVacio>Sin lecturas en el rango elegido.</CvVacio>
      ) : (
        <div className="max-h-[520px] overflow-auto">
          <table className="w-full text-[13px]">
            <thead className="sticky top-0 bg-[var(--lg-surface-container)]">
              <tr className="text-left text-[var(--lg-on-surface-variant)]">
                <th className={th}>{cab("Hora", "hora")}</th>
                <th className={`${th} text-right`}>
                  {cab("Lect.", "lecturas")}
                </th>
                <th className={`${th} text-right`}>
                  {cab("Interv.", "intervalos")}
                </th>
                <th className={`${th} text-right`}>
                  {cab("Mín", "minPromMax")}
                  <Limite valor={u.limiteInferior} unidad={serie.unidad} bajo />
                </th>
                <th className={`${th} text-right`}>Prom</th>
                <th className={`${th} text-right`}>
                  Máx
                  <Limite valor={u.limiteSuperior} unidad={serie.unidad} />
                </th>
                <th className={`${th} text-right`}>{cab("Δ", "delta")}</th>
                <th className={th}>{cab("Estado", "estado")}</th>
                <th className={`${th} pr-0`}>
                  {cab("Justificación", "justificacion")}
                </th>
              </tr>
            </thead>
            <tbody>
              {filas.map((f) =>
                f.tipo === "hueco" ? (
                  <tr
                    key={f.clave}
                    className="border-t border-dashed border-[var(--lg-overlay-border-strong)]"
                  >
                    <td
                      colSpan={9}
                      className="py-1.5 text-center text-[11px] uppercase tracking-wide text-[var(--lg-on-surface-variant)]"
                    >
                      Sin medición · {f.horas} h
                    </td>
                  </tr>
                ) : (
                  <Fila
                    key={f.h.hora}
                    h={f.h}
                    serie={serie}
                    alarmas={alarmasPorHora.get(f.h.hora.slice(0, 13)) ?? null}
                    edicion={edicion}
                    guardando={guardando}
                    error={error}
                    onEditar={onEditar}
                    onGuardar={onGuardar}
                    bajoMin={
                      u.limiteInferior !== null &&
                      f.h.minimo !== null &&
                      f.h.minimo <= u.limiteInferior
                    }
                    sobreMax={
                      u.limiteSuperior !== null &&
                      f.h.maximo !== null &&
                      f.h.maximo >= u.limiteSuperior
                    }
                  />
                ),
              )}
            </tbody>
          </table>
        </div>
      )}
    </Tarjeta>
  );
}

function Fila({
  h,
  serie,
  alarmas,
  edicion,
  guardando,
  error,
  bajoMin,
  sobreMax,
  onEditar,
  onGuardar,
}: {
  h: HoraAgregada;
  serie: Serie;
  alarmas: { total: number; sinJustificar: number } | null;
  edicion: EdicionJust;
  guardando: boolean;
  error: string | null;
  bajoMin: boolean;
  sobreMax: boolean;
  onEditar: (e: EdicionJust) => void;
  onGuardar: (hora: string, texto: string) => void;
}) {
  const u = serie.umbral;
  const rojo = "font-semibold text-red-600 dark:text-red-300";
  const bajaCobertura = h.coberturaMin < 15;
  const puedeConfigurar = usePuedeConfigurarGases();
  const horaParcial = h.intervalos < serie.puntosPorHora;
  // Rango real medido dentro de la hora: explica por sí solo un 3/12 u 8/12.
  const rango =
    h.primeraLectura && h.ultimaLectura
      ? `${h.primeraLectura}–${h.ultimaLectura}`
      : null;
  return (
    <tr
      className={`border-t border-[var(--lg-overlay-border)] text-[var(--lg-on-surface)] ${h.fueraLimite ? "bg-red-500/[0.04]" : ""}`}
    >
      <td className="py-2 pr-4 whitespace-nowrap tabular-nums">
        {fmtHora(h.hora)}
        {horaParcial && rango && (
          <span
            className="block text-[11px] text-[var(--lg-on-surface-variant)]"
            title="Primera y última lectura del equipo dentro de esta hora"
          >
            medido {rango}
          </span>
        )}
      </td>
      <td
        className={`${tdNum} text-[var(--lg-on-surface-variant)]`}
        title={
          rango ? `${h.lecturas} lecturas del equipo entre ${rango}` : undefined
        }
      >
        {h.lecturas}
      </td>
      <td
        className={`${tdNum} ${bajaCobertura ? "text-amber-800 dark:text-amber-300" : "text-[var(--lg-on-surface-variant)]"}`}
        title={`${h.intervalos} de ${serie.puntosPorHora} bloques de ${serie.cadenciaMin} min con lectura (${h.coberturaMin} min)${rango ? ` · medido ${rango}` : ""}`}
      >
        {h.intervalos}/{serie.puntosPorHora}
      </td>
      <td className={`${tdNum} ${bajoMin ? rojo : ""}`}>
        {fmtValor(h.minimo)}
      </td>
      <td className={`${tdNum} font-medium`}>{fmtValor(h.promedio)}</td>
      <td className={`${tdNum} ${sobreMax ? rojo : ""}`}>
        {fmtValor(h.maximo)}
      </td>
      <td
        className={`${tdNum} ${h.inflexion ? "font-medium" : "text-[var(--lg-on-surface-variant)]"}`}
      >
        {h.cambio === null ? (
          <span
            className="text-[11px] uppercase tracking-wide"
            title="Primera hora del rango: no hay hora previa con la que comparar"
          >
            Inicio
          </span>
        ) : (
          <span
            className="inline-flex items-center justify-end gap-0.5"
            title={`Promedio ${fmtCambio(h.cambio)} ${serie.unidad} vs. hora previa`}
          >
            {h.cambio > 0 && <IconArrowUpRight size={13} />}
            {h.cambio < 0 && <IconArrowDownRight size={13} />}
            {fmtCambio(h.cambio)}
          </span>
        )}
      </td>
      <td className="py-2 pr-4">
        <span className="inline-flex flex-wrap gap-1">
          {h.fueraLimite && (
            <Chip
              tono="rojo"
              title={
                bajoMin
                  ? `Mínimo ${fmtValor(h.minimo)} ${h.minimo === u.limiteInferior ? "en" : "bajo"} el límite inferior ${fmtValor(u.limiteInferior)} ${serie.unidad}`
                  : sobreMax
                    ? `Máximo ${fmtValor(h.maximo)} ${h.maximo === u.limiteSuperior ? "en" : "sobre"} el límite superior ${fmtValor(u.limiteSuperior)} ${serie.unidad}`
                    : undefined
              }
            >
              {bajoMin
                ? "Bajo mínimo"
                : sobreMax
                  ? "Sobre máximo"
                  : "Fuera de límite"}
            </Chip>
          )}
          {h.inflexion && (
            <Chip
              tono="gris"
              title={`Δ ≥ ${fmtValor(serie.umbral.umbralCambio)} ${serie.unidad} vs. hora previa`}
            >
              Inflexión
            </Chip>
          )}
          {bajaCobertura && <Chip tono="ambar">Baja cobertura</Chip>}
          {!h.fueraLimite && !h.inflexion && !bajaCobertura && (
            <Chip
              tono="verde"
              title={`Dentro de límites, sin inflexión (Δ < ${fmtValor(u.umbralCambio)} ${serie.unidad}) y cobertura completa`}
            >
              Normal
            </Chip>
          )}
        </span>
      </td>
      <td className="min-w-[200px] max-w-[360px] py-2 align-top">
        {!puedeConfigurar ? (
          <span className="whitespace-pre-wrap text-[12px]">
            {h.justificacion ||
              (alarmas
                ? alarmas.sinJustificar === 0
                  ? "Alarmas justificadas"
                  : `${alarmas.sinJustificar} alarmas pendientes de justificar en el registro de la jornada`
                : "Sin justificación")}
          </span>
        ) : edicion?.hora === h.hora ? (
          <div className="flex flex-col gap-1.5">
            <textarea
              className={`${inputCls} mt-0 min-h-[64px]`}
              value={edicion.texto}
              autoFocus
              maxLength={2000}
              placeholder="¿Por qué se dio este pico / caída? (p. ej. apertura de válvula, ingreso a espacio confinado, calibración)"
              onChange={(e) =>
                onEditar({ hora: h.hora, texto: e.target.value })
              }
            />
            <div className="flex items-center gap-2">
              <button
                type="button"
                className={btnPrimario}
                disabled={guardando}
                onClick={() => onGuardar(h.hora, edicion.texto)}
              >
                {guardando ? "Guardando…" : "Guardar"}
              </button>
              <button
                type="button"
                className={btnSecundario}
                disabled={guardando}
                onClick={() => onEditar(null)}
              >
                Cancelar
              </button>
              {h.justificacion && (
                <button
                  type="button"
                  className={btnEnlace}
                  disabled={guardando}
                  onClick={() => onGuardar(h.hora, "")}
                >
                  Borrar
                </button>
              )}
            </div>
            {error && (
              <span className="text-[11px] text-red-600 dark:text-red-300">
                {error}
              </span>
            )}
          </div>
        ) : h.justificacion ? (
          <button
            type="button"
            className="group flex w-full items-start gap-1.5 text-left text-[12px] text-[var(--lg-on-surface)]"
            title="Editar justificación"
            onClick={() =>
              onEditar({ hora: h.hora, texto: h.justificacion ?? "" })
            }
          >
            <IconMessage2
              size={14}
              className="mt-0.5 shrink-0 text-[var(--lg-on-surface-variant)]"
            />
            <span className="whitespace-pre-wrap">{h.justificacion}</span>
          </button>
        ) : alarmas ? (
          // Una sola justificación por alarma: la hora no pide la suya, solo
          // dice si la alarma que contiene ya está justificada (más abajo, en
          // el registro de la jornada).
          alarmas.sinJustificar === 0 ? (
            <span className="inline-flex items-center gap-1.5 text-[12px] text-emerald-700 dark:text-emerald-300">
              <IconCircleCheck size={14} />
              {alarmas.total === 1
                ? "Alarma justificada"
                : `${alarmas.total} alarmas justificadas`}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-[12px] text-amber-800 dark:text-amber-300">
              <IconAlertTriangle size={14} />
              {alarmas.sinJustificar === 1
                ? "Falta justificar la alarma"
                : `Faltan ${alarmas.sinJustificar} alarmas`}{" "}
              en el registro de la jornada
            </span>
          )
        ) : (
          <button
            type="button"
            className={`${btnEnlace} -ml-1.5`}
            onClick={() => onEditar({ hora: h.hora, texto: "" })}
          >
            <IconMessagePlus size={14} />
            Justificar
          </button>
        )}
      </td>
    </tr>
  );
}
