"use client";

import { useCallback, useEffect, useState } from "react";
import {
  IconAlertTriangle,
  IconMessage2,
  IconMessagePlus,
  IconShieldCheck,
} from "@tabler/icons-react";
import { getErrorMessage } from "@/lib/api";
import {
  guardarJustificacionAlarma,
  guardarRegistroSeguridad,
  obtenerSeguridad,
  type EpisodioAlarma,
  type JornadaSeguridad,
} from "@/modules/monitoreo/analisis-datos.api";
import {
  CvError,
  CvEsqueleto,
  CvVacio,
} from "@/components/cerro-verde/CvPanelUi";
import { fmtDia, fmtEntero, fmtValor, gasLabel } from "./formato";
import {
  Aviso,
  Chip,
  Colapsable,
  Tarjeta,
  btnEnlace,
  btnPrimario,
  btnSecundario,
  inputCls,
  labelCls,
} from "./ui";

/**
 * "Registro de la jornada": lo que el estándar SSOst0026 pide dejar por
 * escrito del monitoreo y el export del detector no puede traer, porque no es
 * dato del sensor sino de la persona que monitoreó.
 *
 * - Hora de inicio y de fin (§6.1.4.C.e). Vienen puestas con la primera y la
 *   última lectura del archivo: el detector lo lleva encima el trabajador
 *   durante todo el turno, así que encenderlo y apagarlo es entrar y salir.
 *   Son una propuesta, no el registro: se corrigen si el turno no coincidió
 *   con el equipo, y la jornada sigue sin completar hasta que se guarda.
 * - Quién llevó el detector y, si lo hubo, quién acompañó (§6.1.4.D). Son dos
 *   campos y no uno: en Cerro Verde el equipo lo lleva el propio trabajador
 *   durante su jornada y normalmente nadie lo acompaña, así que con un solo
 *   "acompañante" no había dónde anotar a la persona que sí estuvo y la
 *   jornada no se podía dar por completa. El trabajador es el obligatorio.
 *   En pantalla se llama "Trabajador (portador del detector)" y no
 *   "monitorista": en la reunión con Sigma (24-09-2026) la palabra hizo pensar
 *   en un monitorista externo que en mina no existe. El campo sigue siendo
 *   `monitorista` en la API.
 * - Si se cruzó la alarma alta (§6.1.5.A, el nivel de evacuación): si se
 *   evacuó, a qué hora y a quién se comunicó.
 * - Por qué saltó cada alarma. Es lo que el informe tiene que sustentar, y
 *   por eso cada alarma se lista con sus dos horas exactas y su propia caja
 *   de texto: no es la hora entera la que hay que explicar —una alarma puede
 *   durar trece segundos dentro de una hora que sale normal— sino el tramo.
 *
 * Una fila por día con lecturas del equipo elegido arriba. Las alarmas las
 * calcula el backend sobre todos los gases del detector, no solo el que se
 * está graficando, así que la sección avisa aunque la pantalla esté mirando
 * otro gas.
 */

interface Borrador {
  horaInicio: string;
  horaFin: string;
  monitorista: string;
  acompanante: string;
  evacuacion: boolean;
  evacuacionHora: string;
  comunicadoA: string;
  comunicacionHora: string;
  observaciones: string;
}

const BORRADOR_VACIO: Borrador = {
  horaInicio: "",
  horaFin: "",
  monitorista: "",
  acompanante: "",
  evacuacion: false,
  evacuacionHora: "",
  comunicadoA: "",
  comunicacionHora: "",
  observaciones: "",
};

/**
 * Con qué llega el formulario al abrirse. Las horas se proponen desde lo que
 * midió el detector: aquí lo lleva puesto el propio trabajador durante todo el
 * turno, así que el encendido y el apagado son su entrada y su salida, y
 * volver a teclearlas solo añade errores. Sigue siendo un borrador —nada queda
 * declarado hasta pulsar «Guardar jornada»— y se corrigen encima si el turno
 * empezó antes de encender el equipo o siguió después de apagarlo.
 */
function aBorrador(j: JornadaSeguridad): Borrador {
  const r = j.registro;
  return {
    horaInicio: r?.horaInicio ?? j.primeraLectura,
    horaFin: r?.horaFin ?? j.ultimaLectura,
    monitorista: r?.monitorista ?? "",
    acompanante: r?.acompanante ?? "",
    evacuacion: r?.evacuacion ?? false,
    evacuacionHora: r?.evacuacionHora ?? "",
    comunicadoA: r?.comunicadoA ?? "",
    comunicacionHora: r?.comunicacionHora ?? "",
    observaciones: r?.observaciones ?? "",
  };
}

const oNull = (t: string) => (t.trim() ? t.trim() : null);

/** Alarma que se está explicando ahora mismo; null = ninguna. */
type EdicionAlarma = { clave: string; texto: string } | null;

/** Qué le falta a la jornada para estar declarada. Vacío = completa. */
function pendientes(j: JornadaSeguridad): string[] {
  const falta: string[] = [];
  const r = j.registro;
  if (!r?.horaInicio || !r?.horaFin) falta.push("hora de inicio y fin");
  // El acompañante no entra aquí: en Cerro Verde el detector lo lleva el
  // propio trabajador y casi nunca hay quien acompañe, así que exigirlo dejaba
  // todas las jornadas en "sin completar" para siempre.
  if (!r?.monitorista) falta.push("trabajador");
  if (j.alarmas.some((a) => a.nivel === "alta") && !r?.evacuacion)
    falta.push("evacuación");
  // Sin la explicación de la alarma el informe solo dice que el gas llegó a
  // ese nivel, no por qué: es justo lo que hay que sustentar.
  const sinJustificar = j.alarmas.filter((a) => !a.justificacion).length;
  if (sinJustificar > 0)
    falta.push(
      `justificar ${sinJustificar} ${sinJustificar === 1 ? "alarma" : "alarmas"}`,
    );
  return falta;
}

/** `2026-08-24T06:39:14` → `06:39:14`. */
const soloHora = (instante: string) => instante.slice(11, 19);

/** Identidad de la alarma: la misma con la que el backend guarda su texto. */
const claveAlarma = (a: EpisodioAlarma) =>
  `${a.gas}|${a.nivel}|${a.sentido}|${a.inicio}`;

/**
 * Cuánto duró, en la unidad que se lee sin calcular. Las alarmas reales duran
 * segundos, así que los minutos solo aparecen cuando de verdad los hubo. Un
 * tramo de duración cero no se imprime: el número de lecturas ya lo dice.
 */
function fmtDuracion(segundos: number): string {
  if (segundos <= 0) return "";
  if (segundos < 60) return `${segundos} s`;
  const min = Math.floor(segundos / 60);
  const seg = segundos % 60;
  if (min < 60) return seg ? `${min} min ${seg} s` : `${min} min`;
  return `${Math.floor(min / 60)} h ${min % 60} min`;
}

/**
 * La duración tal como la sostienen las lecturas (ver `cierre`): medida, un
 * máximo si antes de la lectura de vuelta el detector dejó de grabar, o un
 * mínimo si no hubo lectura de vuelta. El porqué va en el `title`.
 */
function duracionAlarma(
  a: EpisodioAlarma,
): { texto: string; title?: string } | null {
  const d = fmtDuracion(a.duracionSeg);
  if (a.cierre === "aproximado")
    return {
      texto: `hasta ${d}`,
      title: `El detector no grabó justo antes de las ${soloHora(a.fin)}: el gas volvió al límite en algún momento de ese hueco.`,
    };
  if (a.cierre === "sin-lectura")
    return {
      texto: d ? `${d} o más` : "sin lectura de vuelta",
      title:
        "Después de la última lectura fuera no hay ninguna dentro del límite en 10 minutos (el detector se apagó o dejó de grabar): no se sabe cuándo volvió.",
    };
  return d ? { texto: d } : null;
}

/** Una frase que se entiende sola, para el título de la alarma. */
function tituloAlarma(a: EpisodioAlarma): string {
  const verbo = a.sentido === "bajo" ? "bajó a" : "llegó a";
  return `${gasLabel(a.gas)} ${verbo} ${fmtValor(a.pico)} ${a.unidad}`;
}

/**
 * Una alarma con todo lo que hace falta para sustentarla: qué gas, hasta
 * dónde llegó, entre qué horas exactas, cuánto duró, qué anotó el propio
 * detector y por qué pasó. La explicación se guarda pegada a esta alarma y no
 * a la hora que la contiene, que es lo que pedía el informe.
 */
function Alarma({
  a,
  edicion,
  guardando,
  error,
  onEditar,
  onGuardar,
}: {
  a: EpisodioAlarma;
  edicion: EdicionAlarma;
  guardando: boolean;
  error: string | null;
  onEditar: (e: EdicionAlarma) => void;
  onGuardar: (a: EpisodioAlarma, texto: string) => void;
}) {
  const clave = claveAlarma(a);
  const editando = edicion?.clave === clave;
  const alta = a.nivel === "alta";
  // El pico solo se nombra aparte cuando no cayó en la primera lectura: si
  // coinciden, repetir la hora hace dudar de si son dos cosas distintas.
  const picoAparte = a.picoEn !== a.inicio;
  const duracion = duracionAlarma(a);
  return (
    <div
      className={`rounded-xl border p-3 ${
        alta
          ? "border-red-500/40 bg-red-500/[0.04]"
          : "border-amber-500/40 bg-amber-500/[0.04]"
      }`}
    >
      <div className="flex flex-wrap items-center gap-2">
        <IconAlertTriangle
          size={15}
          className={
            alta
              ? "text-red-600 dark:text-red-300"
              : "text-amber-700 dark:text-amber-300"
          }
        />
        <span className="font-medium text-[var(--lg-on-surface)]">
          {tituloAlarma(a)}
        </span>
        <Chip
          tono={alta ? "rojo" : "ambar"}
          title={
            alta
              ? "Nivel de evacuación: se retira del área a quien no lleve EPP para permanecer en ella."
              : "Punto de ajuste: hay que actuar sobre la causa."
          }
        >
          {alta ? "Alarma alta" : "Alarma baja"}
        </Chip>
      </div>

      <p className="mt-1 text-[13px] tabular-nums text-[var(--lg-on-surface)]">
        {/* Una alarma de una sola lectura no tiene "de X a Y": tiene una hora. */}
        {a.inicio === a.fin
          ? `A las ${soloHora(a.inicio)}`
          : `De ${soloHora(a.inicio)} a ${soloHora(a.fin)}`}
        <span className="text-[var(--lg-on-surface-variant)]">
          {duracion && (
            <>
              {" · "}
              <span title={duracion.title}>{duracion.texto}</span>
            </>
          )}
          {" · "}
          {fmtEntero(a.lecturas)}{" "}
          {a.lecturas === 1 ? "lectura fuera" : "lecturas fuera"}
          {picoAparte && ` · peor valor a las ${soloHora(a.picoEn)}`}
        </span>
      </p>
      <p className="text-[12px] text-[var(--lg-on-surface-variant)]">
        {a.sentido === "bajo" ? "Alarma por debajo de" : "Alarma por encima de"}{" "}
        {fmtValor(a.umbral)} {a.unidad}
        {a.eventos.length > 0 && (
          <>
            {" · "}el detector anotó: {a.eventos.join(", ")}
          </>
        )}
      </p>

      <div className="mt-2 border-t border-[var(--lg-overlay-border)] pt-2">
        {editando ? (
          <div className="flex flex-col gap-1.5">
            <label className={labelCls} htmlFor={`just-${clave}`}>
              Por qué se dio esta alarma
            </label>
            <textarea
              id={`just-${clave}`}
              className={`${inputCls} mt-0 min-h-[64px]`}
              value={edicion.texto}
              autoFocus
              maxLength={2000}
              placeholder="Qué estaba pasando en ese momento (p. ej. apertura de válvula, ingreso a espacio confinado, voladura, el detector quedó dentro de la camioneta)."
              onChange={(e) => onEditar({ clave, texto: e.target.value })}
            />
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                className={btnPrimario}
                disabled={guardando}
                onClick={() => onGuardar(a, edicion.texto)}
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
              {a.justificacion && (
                <button
                  type="button"
                  className={btnEnlace}
                  disabled={guardando}
                  onClick={() => onGuardar(a, "")}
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
        ) : a.justificacion ? (
          <button
            type="button"
            className="group flex w-full items-start gap-1.5 text-left text-[12px] text-[var(--lg-on-surface)]"
            title="Editar la justificación de esta alarma"
            onClick={() => onEditar({ clave, texto: a.justificacion ?? "" })}
          >
            <IconMessage2
              size={14}
              className="mt-0.5 shrink-0 text-[var(--lg-on-surface-variant)]"
            />
            <span className="whitespace-pre-wrap">{a.justificacion}</span>
          </button>
        ) : (
          <button
            type="button"
            className={`${btnEnlace} -ml-1.5 text-amber-800 dark:text-amber-300`}
            onClick={() => onEditar({ clave, texto: "" })}
          >
            <IconMessagePlus size={14} />
            Justificar esta alarma · pendiente
          </button>
        )}
      </div>
    </div>
  );
}

export function SeguridadJornadas({
  equipo,
  desde,
  hasta,
}: {
  equipo: string;
  desde: string;
  hasta: string;
}) {
  const [jornadas, setJornadas] = useState<JornadaSeguridad[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** Fecha de la jornada abierta para editar; null = ninguna. */
  const [abierta, setAbierta] = useState<string | null>(null);
  const [borrador, setBorrador] = useState<Borrador>(BORRADOR_VACIO);
  const [guardando, setGuardando] = useState(false);
  const [errorGuardar, setErrorGuardar] = useState<string | null>(null);
  const [edicionAlarma, setEdicionAlarma] = useState<EdicionAlarma>(null);
  const [guardandoAlarma, setGuardandoAlarma] = useState(false);
  const [errorAlarma, setErrorAlarma] = useState<string | null>(null);

  const claveFiltros = [equipo, desde, hasta].join("|");
  /** Filtros de la última carga: si difieren de los actuales, está cargando. */
  const [claveCargada, setClaveCargada] = useState("");
  const cargando = equipo !== "" && claveFiltros !== claveCargada;

  const cargar = useCallback(
    () =>
      obtenerSeguridad({
        equipo,
        desde: desde || undefined,
        hasta: hasta || undefined,
      })
        .then((j) => {
          setJornadas(j);
          setError(null);
        })
        .catch((e) =>
          setError(
            getErrorMessage(e, "No se pudo cargar el registro de la jornada."),
          ),
        )
        .finally(() => setClaveCargada(claveFiltros)),
    [equipo, desde, hasta, claveFiltros],
  );

  useEffect(() => {
    if (equipo) void cargar();
  }, [equipo, cargar]);

  // Otro equipo o rango: la jornada abierta ya no es la misma (ajuste de
  // estado durante el render, sin efecto).
  const [claveAbierta, setClaveAbierta] = useState(claveFiltros);
  if (claveAbierta !== claveFiltros) {
    setClaveAbierta(claveFiltros);
    setAbierta(null);
    setErrorGuardar(null);
    setEdicionAlarma(null);
    setErrorAlarma(null);
  }

  const abrir = (j: JornadaSeguridad) => {
    setErrorGuardar(null);
    if (abierta === j.fecha) {
      setAbierta(null);
      return;
    }
    setAbierta(j.fecha);
    setBorrador(aBorrador(j));
  };

  const guardar = (fecha: string) => {
    setGuardando(true);
    setErrorGuardar(null);
    guardarRegistroSeguridad({
      equipo,
      fecha,
      horaInicio: oNull(borrador.horaInicio),
      horaFin: oNull(borrador.horaFin),
      monitorista: oNull(borrador.monitorista),
      acompanante: oNull(borrador.acompanante),
      evacuacion: borrador.evacuacion,
      evacuacionHora: oNull(borrador.evacuacionHora),
      comunicadoA: oNull(borrador.comunicadoA),
      comunicacionHora: oNull(borrador.comunicacionHora),
      observaciones: oNull(borrador.observaciones),
    })
      .then((r) => {
        setJornadas((prev) =>
          prev
            ? prev.map((j) => (j.fecha === fecha ? { ...j, registro: r } : j))
            : prev,
        );
        setAbierta(null);
      })
      .catch((e) =>
        setErrorGuardar(getErrorMessage(e, "No se pudo guardar el registro.")),
      )
      .finally(() => setGuardando(false));
  };

  const guardarAlarma = (a: EpisodioAlarma, texto: string) => {
    setGuardandoAlarma(true);
    setErrorAlarma(null);
    guardarJustificacionAlarma({
      equipo,
      gas: a.gas,
      nivel: a.nivel,
      sentido: a.sentido,
      inicio: a.inicio,
      texto,
    })
      .then((r) => {
        const clave = claveAlarma(a);
        setJornadas((prev) =>
          prev
            ? prev.map((j) => ({
                ...j,
                alarmas: j.alarmas.map((x) =>
                  claveAlarma(x) === clave
                    ? { ...x, justificacion: r.texto }
                    : x,
                ),
              }))
            : prev,
        );
        setEdicionAlarma(null);
      })
      .catch((e) =>
        setErrorAlarma(
          getErrorMessage(e, "No se pudo guardar la justificación."),
        ),
      )
      .finally(() => setGuardandoAlarma(false));
  };

  const sinCompletar = (jornadas ?? []).filter(
    (j) => pendientes(j).length > 0,
  ).length;

  return (
    <Tarjeta
      titulo={
        <span className="flex items-center gap-1.5">
          <IconShieldCheck size={14} />
          Registro de la jornada · {equipo}
        </span>
      }
      extra={
        jornadas && jornadas.length > 0 ? (
          <span className="text-[12px] text-[var(--lg-on-surface-variant)]">
            {sinCompletar === 0
              ? `${fmtEntero(jornadas.length)} ${jornadas.length === 1 ? "jornada declarada" : "jornadas declaradas"}`
              : `${fmtEntero(sinCompletar)} de ${fmtEntero(jornadas.length)} sin completar`}
          </span>
        ) : null
      }
    >
      <p className="mb-3 text-[13px] leading-relaxed text-[var(--lg-on-surface-variant)]">
        El estándar SSOst0026 pide dejar constancia de la hora de inicio y fin
        del monitoreo (§6.1.4.C.e), de quién llevó el detector y de quién lo
        acompañó, si alguien lo hizo (§6.1.4.D)
        y, si se cruzó la alarma alta, de la evacuación y a quién se comunicó.
        Nada de eso está en el export: el detector graba su número de serie, no
        el nombre de quien lo lleva. Sus horas de encendido y apagado sí vienen
        propuestas como jornada —lo lleva puesto el trabajador todo el turno—,
        pero hay que revisarlas y confirmarlas. Se declara aquí, un día a la
        vez. Cada día trae además las alarmas que saltaron, con la hora exacta
        en que empezó y terminó cada una, para escribir al lado por qué se
        dieron: eso es lo que va al informe.
      </p>

      {error && <CvError>{error}</CvError>}
      {cargando && !jornadas && <CvEsqueleto filas={2} alto="h-12" />}
      {jornadas && jornadas.length === 0 && !error && (
        <CvVacio>No hay días con lecturas de este equipo en el rango.</CvVacio>
      )}

      <div className="flex flex-col divide-y divide-[var(--lg-overlay-border)]">
        {(jornadas ?? []).map((j) => {
          const falta = pendientes(j);
          const alta = j.alarmas.filter((a) => a.nivel === "alta");
          const baja = j.alarmas.filter((a) => a.nivel === "baja");
          const evacuacionPendiente =
            alta.length > 0 && !j.registro?.evacuacion;
          // Si las horas siguen siendo las que trajo el detector no hay nada
          // que deshacer, y el aviso solo tiene que decir de dónde salieron.
          const horasSinTocar =
            borrador.horaInicio === j.primeraLectura &&
            borrador.horaFin === j.ultimaLectura;
          // El resumen del chip lleva las horas: es lo que se viene a buscar,
          // y tener que desplegar la jornada para verlas era el problema.
          const resumen = (lista: EpisodioAlarma[]) =>
            lista
              .map(
                (a) =>
                  `${tituloAlarma(a)} · ${soloHora(a.inicio)}–${soloHora(a.fin)}`,
              )
              .join("\n");
          return (
            <div key={j.fecha} className="py-3">
              <Colapsable
                abierto={abierta === j.fecha}
                onToggle={() => abrir(j)}
                titulo={
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="font-medium text-[var(--lg-on-surface)]">
                      {fmtDia(j.fecha)}
                    </span>
                    <span className="tabular-nums">
                      {j.registro?.horaInicio && j.registro?.horaFin
                        ? `${j.registro.horaInicio}–${j.registro.horaFin}`
                        : `medido ${j.primeraLectura}–${j.ultimaLectura}`}
                    </span>
                    <span>{j.gases.map(gasLabel).join(" · ")}</span>
                  </span>
                }
                extra={
                  <span className="flex flex-wrap items-center gap-1.5">
                    {alta.length > 0 && (
                      <Chip tono="rojo" title={resumen(alta)}>
                        {alta.length === 1
                          ? "1 alarma alta"
                          : `${fmtEntero(alta.length)} alarmas altas`}
                      </Chip>
                    )}
                    {baja.length > 0 && (
                      <Chip tono="ambar" title={resumen(baja)}>
                        {baja.length === 1
                          ? "1 alarma baja"
                          : `${fmtEntero(baja.length)} alarmas bajas`}
                      </Chip>
                    )}
                    {falta.length === 0 ? (
                      <Chip tono="verde">Completa</Chip>
                    ) : (
                      <Chip tono="ambar" title={`Falta ${falta.join(", ")}.`}>
                        Falta {falta[0]}
                        {falta.length > 1 ? ` +${falta.length - 1}` : ""}
                      </Chip>
                    )}
                  </span>
                }
              >
                <div className="flex flex-col gap-3">
                  {j.alarmas.length > 0 && (
                    <div className="flex flex-col gap-2">
                      {/* Cuándo dos cruces son una sola alarma (los 10 minutos
                          de corte) va en preguntas frecuentes: aquí se leía
                          como lo que duró la alarma. */}
                      <p className="text-[13px] text-[var(--lg-on-surface-variant)]">
                        {j.alarmas.length === 1
                          ? "Este día saltó una alarma; justificarla es lo que sustenta el informe."
                          : `Este día saltaron ${fmtEntero(j.alarmas.length)} alarmas; justificar cada una es lo que sustenta el informe.`}
                        {alta.length > 0 &&
                          " Las de alarma alta obligan además a evacuar el área y comunicarlo."}
                      </p>
                      {j.alarmas.map((a) => (
                        <Alarma
                          key={claveAlarma(a)}
                          a={a}
                          edicion={edicionAlarma}
                          guardando={guardandoAlarma}
                          error={errorAlarma}
                          onEditar={setEdicionAlarma}
                          onGuardar={guardarAlarma}
                        />
                      ))}
                    </div>
                  )}

                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <div>
                      <label className={labelCls} htmlFor={`ini-${j.fecha}`}>
                        Hora de inicio
                      </label>
                      <input
                        id={`ini-${j.fecha}`}
                        type="time"
                        value={borrador.horaInicio}
                        onChange={(e) =>
                          setBorrador((b) => ({
                            ...b,
                            horaInicio: e.target.value,
                          }))
                        }
                        className={inputCls}
                      />
                    </div>
                    <div>
                      <label className={labelCls} htmlFor={`fin-${j.fecha}`}>
                        Hora de fin
                      </label>
                      <input
                        id={`fin-${j.fecha}`}
                        type="time"
                        value={borrador.horaFin}
                        onChange={(e) =>
                          setBorrador((b) => ({
                            ...b,
                            horaFin: e.target.value,
                          }))
                        }
                        className={inputCls}
                      />
                    </div>
                    {/* Dos personas distintas: la que lleva el detector y la
                        que acompaña. En Cerro Verde solo existe la primera:
                        el propio trabajador, no un monitorista aparte. */}
                    <div>
                      <label className={labelCls} htmlFor={`moni-${j.fecha}`}>
                        Trabajador{" "}
                        <span className="font-normal normal-case tracking-normal opacity-70">
                          · portador del detector
                        </span>
                      </label>
                      <input
                        id={`moni-${j.fecha}`}
                        type="text"
                        maxLength={200}
                        placeholder="Nombre de quien lo llevó puesto"
                        value={borrador.monitorista}
                        onChange={(e) =>
                          setBorrador((b) => ({
                            ...b,
                            monitorista: e.target.value,
                          }))
                        }
                        className={inputCls}
                      />
                    </div>
                    <div>
                      <label className={labelCls} htmlFor={`acomp-${j.fecha}`}>
                        Acompañante{" "}
                        <span className="font-normal normal-case tracking-normal opacity-70">
                          · opcional
                        </span>
                      </label>
                      <input
                        id={`acomp-${j.fecha}`}
                        type="text"
                        maxLength={200}
                        placeholder="Solo si alguien más estuvo con él"
                        value={borrador.acompanante}
                        onChange={(e) =>
                          setBorrador((b) => ({
                            ...b,
                            acompanante: e.target.value,
                          }))
                        }
                        className={inputCls}
                      />
                    </div>
                  </div>
                  <p className="text-[12px] text-[var(--lg-on-surface-variant)]">
                    {horasSinTocar
                      ? `Estas horas son las del detector: se encendió a las ${j.primeraLectura} y se apagó a las ${j.ultimaLectura} (${fmtEntero(j.lecturas)} lecturas). Corrígelas si el turno empezó antes de encenderlo o siguió después de apagarlo. Cambiarlas no quita ni agrega lecturas: los gráficos, el STEL y el TWA usan siempre todo lo que grabó el detector.`
                      : `Horas escritas a mano. El detector estuvo encendido de ${j.primeraLectura} a ${j.ultimaLectura} (${fmtEntero(j.lecturas)} lecturas); los cálculos siguen usando todas.`}{" "}
                    {/* Quien corrige de más necesita poder desandarlo sin
                        cerrar la jornada y volver a abrirla. */}
                    {!horasSinTocar && (
                      <button
                        type="button"
                        onClick={() =>
                          setBorrador((b) => ({
                            ...b,
                            horaInicio: j.primeraLectura,
                            horaFin: j.ultimaLectura,
                          }))
                        }
                        className={btnEnlace}
                      >
                        Volver a las horas del detector
                      </button>
                    )}
                  </p>

                  <div className="rounded-xl border border-[var(--lg-overlay-border)] p-3">
                    <label className="flex items-start gap-2 text-[13px] text-[var(--lg-on-surface)]">
                      <input
                        type="checkbox"
                        checked={borrador.evacuacion}
                        onChange={(e) =>
                          setBorrador((b) => ({
                            ...b,
                            evacuacion: e.target.checked,
                          }))
                        }
                        className="mt-0.5"
                      />
                      <span>
                        Se evacuó el área y se comunicó
                        {evacuacionPendiente && !borrador.evacuacion && (
                          <span className="ml-1 text-amber-700 dark:text-amber-300">
                            — este día cruzó la alarma alta y aún no está
                            registrado
                          </span>
                        )}
                      </span>
                    </label>
                    {borrador.evacuacion && (
                      <div className="mt-3 grid gap-3 sm:grid-cols-3">
                        <div>
                          <label
                            className={labelCls}
                            htmlFor={`evh-${j.fecha}`}
                          >
                            Hora de evacuación
                          </label>
                          <input
                            id={`evh-${j.fecha}`}
                            type="time"
                            value={borrador.evacuacionHora}
                            onChange={(e) =>
                              setBorrador((b) => ({
                                ...b,
                                evacuacionHora: e.target.value,
                              }))
                            }
                            className={inputCls}
                          />
                        </div>
                        <div>
                          <label
                            className={labelCls}
                            htmlFor={`com-${j.fecha}`}
                          >
                            Comunicado a
                          </label>
                          <input
                            id={`com-${j.fecha}`}
                            type="text"
                            maxLength={200}
                            placeholder="Supervisor, sala de control…"
                            value={borrador.comunicadoA}
                            onChange={(e) =>
                              setBorrador((b) => ({
                                ...b,
                                comunicadoA: e.target.value,
                              }))
                            }
                            className={inputCls}
                          />
                        </div>
                        <div>
                          <label
                            className={labelCls}
                            htmlFor={`comh-${j.fecha}`}
                          >
                            Hora de la comunicación
                          </label>
                          <input
                            id={`comh-${j.fecha}`}
                            type="time"
                            value={borrador.comunicacionHora}
                            onChange={(e) =>
                              setBorrador((b) => ({
                                ...b,
                                comunicacionHora: e.target.value,
                              }))
                            }
                            className={inputCls}
                          />
                        </div>
                      </div>
                    )}
                  </div>

                  <div>
                    <label className={labelCls} htmlFor={`obs-${j.fecha}`}>
                      Observaciones
                    </label>
                    <textarea
                      id={`obs-${j.fecha}`}
                      rows={2}
                      maxLength={2000}
                      placeholder="Qué se hizo, qué se encontró, qué quedó pendiente."
                      value={borrador.observaciones}
                      onChange={(e) =>
                        setBorrador((b) => ({
                          ...b,
                          observaciones: e.target.value,
                        }))
                      }
                      className={inputCls}
                    />
                  </div>

                  {errorGuardar && <Aviso tono="red">{errorGuardar}</Aviso>}

                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={() => guardar(j.fecha)}
                      disabled={guardando}
                      className={btnPrimario}
                    >
                      {guardando ? "Guardando…" : "Guardar jornada"}
                    </button>
                    {j.registro && (
                      <span className="text-[12px] text-[var(--lg-on-surface-variant)]">
                        Última edición: {fmtDia(j.registro.actualizadoEn)}
                      </span>
                    )}
                  </div>
                </div>
              </Colapsable>
            </div>
          );
        })}
      </div>
    </Tarjeta>
  );
}
