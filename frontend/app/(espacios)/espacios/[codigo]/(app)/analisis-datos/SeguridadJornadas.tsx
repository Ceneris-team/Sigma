"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  IconAlertTriangle,
  IconBellRinging,
  IconCircleCheck,
  IconClockHour4,
  IconMessage2,
  IconMessagePlus,
  IconShieldCheck,
} from "@tabler/icons-react";
import { getErrorMessage } from "@/lib/api";
import { usePuedeConfigurarGases } from "./usePuedeConfigurarGases";
import { useGasesSoloLectura } from "@/modules/monitoreo/AccesoAnalisisDatos";
import {
  guardarJustificacionAlarma,
  guardarRegistroSeguridad,
  obtenerSeguridad,
  type EpisodioAlarma,
  type JornadaSeguridad,
} from "@/modules/monitoreo/analisis-datos.api";
import {
  PlantillaError,
  PlantillaEsqueleto,
  PlantillaVacio,
} from "@/components/fichas-plantilla/PlantillaPanelUi";
import { fmtDia, fmtDuracion, fmtEntero, fmtValor, gasLabel } from "./formato";
import { nombreSigla } from "./siglas";
import {
  Aviso,
  Chip,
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
 * está graficando; aquí se listan las del gas elegido arriba, porque mezclar
 * una alarma de O₂ dentro de la pantalla de H₂S se leía como si el H₂S
 * hubiera saltado. Lo de los demás gases no se pierde: la campana de la
 * cabecera los nombra y lleva hasta ellos de un clic, y el estado de la
 * jornada («Completa», «Falta justificar…») se sigue midiendo sobre el día
 * entero —el registro es uno por día y el informe los exige todos—, no sobre
 * el gas que se esté mirando.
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

/**
 * Con qué llega el formulario al abrirse. Las horas se proponen desde lo que
 * midió el detector: aquí lo lleva puesto el propio trabajador durante todo el
 * turno, así que el encendido y el apagado son su entrada y su salida, y
 * volver a teclearlas solo añade errores. Sigue siendo un borrador —nada queda
 * cerrado hasta pulsar «Cerrar jornada»— y se corrigen encima si el turno
 * empezó antes de encender el equipo o siguió después de apagarlo.
 */
function aBorrador(j: JornadaSeguridad): Borrador {
  const r = j.registro;
  return {
    horaInicio: r ? (r.horaInicio ?? "") : j.primeraLectura,
    horaFin: r ? (r.horaFin ?? "") : j.ultimaLectura,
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

/**
 * Datos obligatorios para el cierre; no impiden guardar avances.
 */
function faltaParaCerrar(b: Borrador, j: JornadaSeguridad): string | null {
  if (!b.horaInicio || !b.horaFin) return "Indica la hora de inicio y fin.";
  if (!b.monitorista.trim())
    return "Indica el trabajador que llevó el detector.";
  // `type="time"` entrega `HH:MM`, así que se comparan como texto.
  if (b.horaInicio && b.horaFin && b.horaInicio > b.horaFin)
    return "La hora de inicio no puede ser posterior a la hora de fin.";
  if (b.evacuacion && !b.comunicadoA.trim())
    return "Indica a quién se comunicó la evacuación.";
  if (b.evacuacion && (!b.evacuacionHora || !b.comunicacionHora))
    return "Indica la hora de evacuación y la hora de la comunicación.";
  return desordenEvacuacion(
    {
      horaInicio: b.horaInicio || null,
      horaFin: b.horaFin || null,
      evacuacion: b.evacuacion,
      evacuacionHora: b.evacuacionHora || null,
      comunicacionHora: b.comunicacionHora || null,
    },
    j.alarmas,
  );
}

/**
 * Las horas de una evacuación tienen que poder sostener el aviso: dentro de la
 * jornada, no antes de la primera alarma alta del día, y la comunicación no
 * antes de la evacuación (SIG:OBS-05). Es la misma regla que aplica la API
 * (`desordenEvacuacion` en analisis-datos.service.ts). Null = en orden.
 */
function desordenEvacuacion(
  v: {
    horaInicio: string | null;
    horaFin: string | null;
    evacuacion: boolean;
    evacuacionHora: string | null;
    comunicacionHora: string | null;
  },
  alarmas: EpisodioAlarma[],
): string | null {
  if (!v.evacuacion || !v.evacuacionHora || !v.comunicacionHora) return null;
  const dentro = (h: string) =>
    (!v.horaInicio || h >= v.horaInicio) && (!v.horaFin || h <= v.horaFin);
  if (!dentro(v.evacuacionHora) || !dentro(v.comunicacionHora))
    return "La hora de evacuación y la de la comunicación deben estar dentro de la jornada.";
  const primeraAlta = alarmas
    .filter((a) => a.nivel === "alta")
    .map((a) => a.inicio.slice(11, 16))
    .sort()[0];
  if (primeraAlta && v.evacuacionHora < primeraAlta)
    return `La evacuación no puede ser anterior a la alarma alta de las ${primeraAlta}.`;
  if (v.comunicacionHora < v.evacuacionHora)
    return "La comunicación no puede ser anterior a la evacuación.";
  return null;
}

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
  if (!r?.monitorista?.trim()) falta.push("trabajador");
  if (j.alarmas.some((a) => a.nivel === "alta") && !r?.evacuacion)
    falta.push("evacuación");
  // Una evacuación sin destinatario no sostiene el aviso (CP-025). La API la
  // guarda como borrador pero no deja cerrarla; esto la mantiene "sin cerrar"
  // y cubre también los registros guardados antes de exigirlo.
  if (r?.evacuacion && !r.comunicadoA) falta.push("a quién se comunicó");
  if (r?.evacuacion && (!r.evacuacionHora || !r.comunicacionHora))
    falta.push("hora de evacuación y de comunicación");
  // Registros guardados antes de exigir el orden: no pueden figurar completos.
  else if (r && desordenEvacuacion(r, j.alarmas))
    falta.push("revisar el orden de las horas de evacuación");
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
  const puedeConfigurar = usePuedeConfigurarGases();
  const soloLectura = useGasesSoloLectura();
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
              ? "Nivel de evacuación: se retira del área a quien no lleve equipo de protección personal (EPP) para permanecer en ella."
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
        {!puedeConfigurar || soloLectura ? (
          <span className="whitespace-pre-wrap text-[12px]">
            {a.justificacion || "Sin justificación"}
          </span>
        ) : editando ? (
          <div className="flex flex-col gap-1.5">
            <label className={labelCls} htmlFor={`just-${clave}`}>
              Por qué se dio esta alarma
            </label>
            <textarea
              id={`just-${clave}`}
              className={`${inputCls} mt-0 min-h-[64px]`}
              value={edicion.texto}
              disabled={guardando}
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

/** Un gas del detector con alarmas en el rango, para la campana. */
interface ProblemaGas {
  gas: string;
  altas: number;
  bajas: number;
  sinJustificar: number;
}

/**
 * Qué gases del detector saltaron en todo el rango, de peor a mejor. Se
 * calcula sobre las mismas alarmas que ya se están listando: así la campana no
 * puede decir algo distinto de lo que se ve al cambiar de gas.
 */
function problemasPorGas(
  jornadas: JornadaSeguridad[],
  gases: string[],
): ProblemaGas[] {
  const m = new Map<string, ProblemaGas>();
  for (const j of jornadas) {
    for (const a of j.alarmas) {
      // Un gas que el selector de arriba no ofrece no se puede elegir, así
      // que anunciarlo solo daría un aviso al que no se puede ir.
      if (gases.length > 0 && !gases.includes(a.gas)) continue;
      const p = m.get(a.gas) ?? {
        gas: a.gas,
        altas: 0,
        bajas: 0,
        sinJustificar: 0,
      };
      if (a.nivel === "alta") p.altas += 1;
      else p.bajas += 1;
      if (!a.justificacion) p.sinJustificar += 1;
      m.set(a.gas, p);
    }
  }
  return [...m.values()].sort(
    (a, b) =>
      b.altas - a.altas || b.bajas - a.bajas || a.gas.localeCompare(b.gas),
  );
}

/** «1 alta · 2 bajas» — lo justo para decidir a cuál ir primero. */
function resumenProblema(p: ProblemaGas): string {
  const partes: string[] = [];
  if (p.altas > 0)
    partes.push(`${p.altas} ${p.altas === 1 ? "alta" : "altas"}`);
  if (p.bajas > 0)
    partes.push(`${p.bajas} ${p.bajas === 1 ? "baja" : "bajas"}`);
  return partes.join(" · ");
}

/**
 * La campana de la cabecera: los demás gases de este detector que sí saltaron
 * en el rango. Es la contrapartida de filtrar las alarmas por el gas elegido
 * arriba —sin ella, mirar H₂S escondería la alarma de O₂, que es justo lo que
 * no puede pasar—, y un clic cambia el gas de toda la pantalla para ir a
 * justificarla.
 */
function CampanaGases({
  problemas,
  onGas,
}: {
  problemas: ProblemaGas[];
  onGas: (gas: string) => void;
}) {
  const [abierta, setAbierta] = useState(false);

  useEffect(() => {
    if (!abierta) return;
    const alSoltarTecla = (e: KeyboardEvent) => {
      if (e.key === "Escape") setAbierta(false);
    };
    window.addEventListener("keydown", alSoltarTecla);
    return () => window.removeEventListener("keydown", alSoltarTecla);
  }, [abierta]);

  if (problemas.length === 0) return null;
  const total = problemas.reduce((n, p) => n + p.altas + p.bajas, 0);
  const nombres = problemas.map((p) => gasLabel(p.gas)).join(", ");

  return (
    <div className="relative">
      <button
        type="button"
        aria-expanded={abierta}
        aria-haspopup="menu"
        title={`Otros gases de este detector con alarmas en el rango: ${nombres}. Ábrelo para ir a justificarlas.`}
        onClick={() => setAbierta((v) => !v)}
        className="inline-flex items-center gap-1.5 rounded-full border border-red-500/50 bg-red-500/10 px-2.5 py-1 text-[11px] font-semibold text-red-700 transition-colors hover:bg-red-500/20 dark:text-red-300"
      >
        <IconBellRinging size={14} className="motion-safe:animate-pulse" />
        {problemas.length === 1
          ? `${gasLabel(problemas[0].gas)} también saltó`
          : `${fmtEntero(problemas.length)} gases más saltaron`}
        <span className="inline-flex min-w-[17px] justify-center rounded-full bg-red-600 px-1 py-px text-[10px] font-bold text-white">
          {fmtEntero(total)}
        </span>
      </button>

      {abierta && (
        <>
          {/* Cerrar al pulsar fuera, sin capturar el teclado de la página. */}
          <button
            type="button"
            tabIndex={-1}
            aria-hidden="true"
            className="fixed inset-0 z-40 cursor-default"
            onClick={() => setAbierta(false)}
          />
          <div
            role="menu"
            className="absolute right-0 z-50 mt-1.5 w-72 rounded-xl border border-[var(--lg-overlay-border)] bg-[var(--lg-surface-container-high)] p-1.5 shadow-lg"
          >
            <p className="px-2 pb-1 pt-0.5 text-[11px] leading-snug text-[var(--lg-on-surface-variant)]">
              Este detector midió más gases y estos saltaron en el rango. Elige
              uno para ver sus alarmas aquí y justificarlas.
            </p>
            {problemas.map((p) => (
              <button
                key={p.gas}
                type="button"
                role="menuitem"
                onClick={() => {
                  onGas(p.gas);
                  setAbierta(false);
                }}
                className="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-[12px] text-[var(--lg-on-surface)] transition-colors hover:bg-[var(--lg-overlay-medium)]"
              >
                <span className="flex items-center gap-1.5">
                  <IconAlertTriangle
                    size={13}
                    className={
                      p.altas > 0
                        ? "text-red-600 dark:text-red-300"
                        : "text-amber-700 dark:text-amber-300"
                    }
                  />
                  <b className="font-semibold">{gasLabel(p.gas)}</b>
                </span>
                <span className="text-right text-[11px] text-[var(--lg-on-surface-variant)]">
                  {resumenProblema(p)}
                  {p.sinJustificar > 0 && (
                    <span className="block text-amber-700 dark:text-amber-300">
                      {p.sinJustificar === 1
                        ? "1 sin justificar"
                        : `${fmtEntero(p.sinJustificar)} sin justificar`}
                    </span>
                  )}
                </span>
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

export function SeguridadJornadas({
  equipo,
  gas,
  gases,
  desde,
  hasta,
  onGas,
  onAlarmas,
}: {
  equipo: string;
  /** Gas elegido arriba: el que filtra las alarmas que se listan. */
  gas: string;
  /** Todas las alarmas cargadas, para que la tabla hora a hora sepa cuáles ya están justificadas. */
  onAlarmas?: (alarmas: EpisodioAlarma[]) => void;
  /** Gases del equipo que el selector de arriba ofrece. */
  gases: string[];
  desde: string;
  hasta: string;
  onGas: (gas: string) => void;
}) {
  const soloLectura = useGasesSoloLectura();
  const [jornadas, setJornadas] = useState<JornadaSeguridad[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  /**
   * Lo escrito y aún no guardado, por día. Es un mapa y no un solo borrador
   * porque ya no hay una jornada "abierta": todas están a la vista a la vez y
   * cada una tiene que conservar lo suyo.
   */
  const [borradores, setBorradores] = useState<Record<string, Borrador>>({});
  /** Día que se está guardando ahora; null = ninguno. */
  const [guardando, setGuardando] = useState<string | null>(null);
  const [errorGuardar, setErrorGuardar] = useState<{
    fecha: string;
    texto: string;
  } | null>(null);
  const [edicionAlarma, setEdicionAlarma] = useState<EdicionAlarma>(null);
  const [guardandoAlarma, setGuardandoAlarma] = useState(false);
  const [errorAlarma, setErrorAlarma] = useState<string | null>(null);

  const claveFiltros = [equipo, desde, hasta].join("|");
  /** Filtros de la última carga: si difieren de los actuales, está cargando. */
  const [claveCargada, setClaveCargada] = useState("");
  const cargando = equipo !== "" && claveFiltros !== claveCargada;

  const generacion = useRef(0);
  const cargar = useCallback(() => {
    const solicitud = ++generacion.current;
    return obtenerSeguridad({
      equipo,
      desde: desde || undefined,
      hasta: hasta || undefined,
    })
      .then((j) => {
        if (solicitud !== generacion.current) return;
        setJornadas(j);
        setError(null);
      })
      .catch((e) => {
        if (solicitud !== generacion.current) return;
        setError(
          getErrorMessage(e, "No se pudo cargar el registro de la jornada."),
        );
      })
      .finally(() => {
        if (solicitud === generacion.current) setClaveCargada(claveFiltros);
      });
  }, [equipo, desde, hasta, claveFiltros]);

  useEffect(() => {
    if (equipo) void cargar();
    return () => {
      generacion.current += 1;
    };
  }, [equipo, cargar]);

  useEffect(() => {
    onAlarmas?.((jornadas ?? []).flatMap((j) => j.alarmas));
  }, [jornadas, onAlarmas]);

  // Otro equipo o rango: lo tecleado era de otras jornadas (ajuste de estado
  // durante el render, sin efecto).
  const [claveAbierta, setClaveAbierta] = useState(claveFiltros);
  if (claveAbierta !== claveFiltros) {
    setClaveAbierta(claveFiltros);
    setBorradores({});
    setGuardando(null);
    setGuardandoAlarma(false);
    setErrorGuardar(null);
    setEdicionAlarma(null);
    setErrorAlarma(null);
  }

  // Otro gas: la alarma que se estaba explicando ya no está en pantalla, y
  // dejar el cuadro abierto guardaría el texto en una alarma que no se ve. Lo
  // tecleado en las jornadas sí se conserva: el registro no es del gas.
  const [gasAbierto, setGasAbierto] = useState(gas);
  if (gasAbierto !== gas) {
    setGasAbierto(gas);
    setEdicionAlarma(null);
    setErrorAlarma(null);
  }

  /** Lo tecleado en un día, o lo que propone el detector si aún no se tocó. */
  const borradorDe = (j: JornadaSeguridad) =>
    borradores[j.fecha] ?? aBorrador(j);

  const editar = (j: JornadaSeguridad, cambio: Partial<Borrador>) =>
    setBorradores((prev) => ({
      ...prev,
      [j.fecha]: { ...(prev[j.fecha] ?? aBorrador(j)), ...cambio },
    }));

  const guardar = (j: JornadaSeguridad, estado: "borrador" | "cerrada") => {
    const b = borradorDe(j);
    const solicitud = generacion.current;
    setGuardando(j.fecha);
    setErrorGuardar(null);
    guardarRegistroSeguridad({
      equipo,
      fecha: j.fecha,
      estado,
      version: j.registro?.version ?? null,
      horaInicio: oNull(b.horaInicio),
      horaFin: oNull(b.horaFin),
      monitorista: oNull(b.monitorista),
      acompanante: oNull(b.acompanante),
      evacuacion: b.evacuacion,
      evacuacionHora: oNull(b.evacuacionHora),
      comunicadoA: oNull(b.comunicadoA),
      comunicacionHora: oNull(b.comunicacionHora),
      observaciones: oNull(b.observaciones),
    })
      .then((r) => {
        if (solicitud !== generacion.current) return;
        setJornadas((prev) =>
          prev
            ? prev.map((x) => (x.fecha === j.fecha ? { ...x, registro: r } : x))
            : prev,
        );
        // Guardado: el borrador ya no aporta nada y el formulario vuelve a
        // leerse de lo que quedó registrado.
        setBorradores((prev) =>
          Object.fromEntries(
            Object.entries(prev).filter(([fecha]) => fecha !== j.fecha),
          ),
        );
      })
      .catch((e) => {
        if (solicitud !== generacion.current) return;
        setErrorGuardar({
          fecha: j.fecha,
          texto: getErrorMessage(e, "No se pudo guardar el registro."),
        });
      })
      .finally(() => {
        if (solicitud === generacion.current) setGuardando(null);
      });
  };

  const guardarAlarma = (a: EpisodioAlarma, texto: string) => {
    const solicitud = generacion.current;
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
        if (solicitud !== generacion.current) return;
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
        const recarga = cargar();
        const refresco = generacion.current;
        return recarga.finally(() => {
          if (refresco === generacion.current) setGuardandoAlarma(false);
        });
      })
      .catch((e) => {
        if (solicitud !== generacion.current) return;
        setErrorAlarma(
          getErrorMessage(e, "No se pudo guardar la justificación."),
        );
      })
      .finally(() => {
        if (solicitud === generacion.current) setGuardandoAlarma(false);
      });
  };

  const sinCompletar = (jornadas ?? []).filter(
    (j) => j.registro?.estado !== "cerrada",
  ).length;
  // Los demás gases del detector que saltaron en el rango: es lo que la
  // campana ofrece, y filtrar por gas los dejaría fuera de la vista.
  const otrosGases = problemasPorGas(jornadas ?? [], gases).filter(
    (p) => p.gas !== gas,
  );

  return (
    <Tarjeta
      titulo={
        <span className="flex items-center gap-1.5">
          <IconShieldCheck size={14} />
          Registro de la jornada · {equipo}
          {gas && (
            <span className="font-normal normal-case tracking-normal opacity-80">
              · alarmas de {gasLabel(gas)}
            </span>
          )}
        </span>
      }
      extra={
        jornadas && jornadas.length > 0 ? (
          <span className="flex flex-wrap items-center gap-2">
            <span className="text-[12px] text-[var(--lg-on-surface-variant)]">
              {sinCompletar === 0
                ? `${fmtEntero(jornadas.length)} ${jornadas.length === 1 ? "jornada cerrada" : "jornadas cerradas"}`
                : `${fmtEntero(sinCompletar)} de ${fmtEntero(jornadas.length)} sin cerrar`}
            </span>
            <CampanaGases problemas={otrosGases} onGas={onGas} />
          </span>
        ) : null
      }
    >
      <p className="mb-3 text-[13px] leading-relaxed text-[var(--lg-on-surface-variant)]">
        El registro de jornada deja constancia de la hora de inicio y fin del
        monitoreo, de quién llevó el detector y de quién lo acompañó, si alguien
        lo hizo; si se cruzó la alarma alta, registra la evacuación y a quién se
        comunicó. Nada de eso está en el export: el detector graba su número de
        serie, no el nombre de quien lo lleva. Sus horas de encendido y apagado
        sí vienen propuestas como jornada —lo lleva puesto el trabajador todo el
        turno—, pero hay que revisarlas y confirmarlas. Se declara aquí, un día
        a la vez. Cada día trae además las alarmas que saltaron, con la hora
        exacta en que empezó y terminó cada una, para escribir al lado por qué
        se dieron: eso es lo que va al informe.
      </p>
      {gas && (
        <p className="mb-3 text-[12px] leading-relaxed text-[var(--lg-on-surface-variant)]">
          Las alarmas que se listan son las de <b>{gasLabel(gas)}</b>, el gas
          elegido arriba. Si el día que saltó fue otro gas, su jornada se
          declara desde ese gas: el registro es uno por día y el informe los
          exige todos, así que el contador de aquí arriba sí los cuenta todos.
          {otrosGases.length > 0 &&
            " Los que saltaron y no se están viendo están en la campana roja de aquí arriba."}
        </p>
      )}

      {error && <PlantillaError>{error}</PlantillaError>}
      {cargando && !jornadas && <PlantillaEsqueleto filas={2} alto="h-12" />}
      {jornadas && jornadas.length === 0 && !error && (
        <PlantillaVacio>No hay días con lecturas de este equipo en el rango.</PlantillaVacio>
      )}

      <div className="flex flex-col divide-y divide-[var(--lg-overlay-border)]">
        {(jornadas ?? []).map((j) => {
          const falta = pendientes(j);
          // Lo que se lista es del gas elegido arriba; lo que obliga a evacuar
          // y lo que deja el día sin completar sigue siendo del día entero.
          const delGas = j.alarmas.filter((a) => a.gas === gas);
          const alta = delGas.filter((a) => a.nivel === "alta");
          const baja = delGas.filter((a) => a.nivel === "baja");
          const altaDelDia = j.alarmas.filter((a) => a.nivel === "alta");
          const medidoEsteDia = j.gases.includes(gas);
          const evacuacionPendiente =
            altaDelDia.length > 0 && !j.registro?.evacuacion;
          // Lo que falta y se arregla en este formulario: justificar una
          // alarma se hace en su propia caja, no aquí.
          const faltaForm = falta.filter((f) => !f.startsWith("justificar"));
          /**
           * El formulario de la jornada solo sale donde se va a usar: con la
           * alarma del gas delante, para justificar y declarar de una vez, o
           * en un día en que no saltó nada y este es el único sitio desde el
           * que declararlo. Si lo que saltó fue otro gas, se declara desde
           * ese gas (la campana lleva) y aquí solo estorbaba, repetido tantas
           * veces como gases tenga el detector.
           */
          const mostrarForm = delGas.length > 0 || j.alarmas.length === 0;
          const borrador = borradorDe(j);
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
              {/* Cada día a la vista, sin plegar: la jornada era un clic de
                  más para leer si hubo alarma, que es a lo que se entra. El
                  día es un rótulo, no un botón; las horas medidas y los gases
                  del detector están debajo, junto a los campos que se corrigen
                  con ellos. */}
              <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                <span className="text-[13px] font-medium text-[var(--lg-on-surface)]">
                  {fmtDia(j.fecha)}
                </span>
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
                  {/* Este día está en orden para el gas que se ve, y decirlo
                        evita leer la ausencia de chips como "no se midió". */}
                  {delGas.length === 0 && medidoEsteDia && (
                    <Chip
                      tono="verde"
                      title={`Ninguna lectura de ${gasLabel(gas)} llegó a su límite de alarma este día.`}
                    >
                      {gasLabel(gas)} sin alarmas
                    </Chip>
                  )}
                  {/* Lo que falta de la jornada solo se rotula donde se puede
                      arreglar. Si la alarma del día es de otro gas, el
                      formulario está en ese gas: aquí "Falta hora de inicio y
                      fin" señalaba a algo que esta pantalla ya no muestra, y
                      el día quedaba en rojo sin nada que hacer. Que otro gas
                      saltó lo dicen la campana y el selector de arriba. */}
                  {mostrarForm &&
                    (falta.length === 0 ? (
                      <Chip tono="verde">
                        {j.registro?.estado === "cerrada"
                          ? "Cerrada"
                          : "Borrador listo para cerrar"}
                      </Chip>
                    ) : (
                      <Chip tono="ambar" title={`Falta ${falta.join(", ")}.`}>
                        Falta {falta[0]}
                        {falta.length > 1 ? ` +${falta.length - 1}` : ""}
                      </Chip>
                    ))}
                </span>
              </div>
              <div className="flex flex-col gap-3">
                {j.calidadPorGas
                  ?.find((c) => c.gas === gas)
                  ?.calidad.motivos.map((motivo) => (
                    <Aviso key={motivo} tono="amber">
                      {motivo}
                    </Aviso>
                  ))}
                {delGas.length > 0 ? (
                  <div className="flex flex-col gap-2">
                    {/* Cuándo dos cruces son una sola alarma (los 10 minutos
                          de corte) va en preguntas frecuentes: aquí se leía
                          como lo que duró la alarma. */}
                    <p className="text-[13px] text-[var(--lg-on-surface-variant)]">
                      {delGas.length === 1
                        ? `Este día saltó una alarma de ${gasLabel(gas)}; justificarla es lo que sustenta el informe.`
                        : `Este día saltaron ${fmtEntero(delGas.length)} alarmas de ${gasLabel(gas)}; justificar cada una es lo que sustenta el informe.`}
                      {alta.length > 0 &&
                        " Las de alarma alta obligan además a evacuar el área y comunicarlo."}
                    </p>
                    {delGas.map((a) => (
                      <Alarma
                        key={claveAlarma(a)}
                        a={a}
                        edicion={edicionAlarma}
                        guardando={guardandoAlarma || guardando !== null}
                        error={errorAlarma}
                        onEditar={setEdicionAlarma}
                        onGuardar={guardarAlarma}
                      />
                    ))}
                  </div>
                ) : (
                  /* Que el gas elegido no saliera es un resultado, no un
                       hueco: sin decirlo, la jornada parecía no haberlo
                       medido. */
                  <p className="flex items-start gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/[0.06] p-3 text-[13px] text-emerald-700 dark:text-emerald-300">
                    <IconCircleCheck size={15} className="mt-0.5 shrink-0" />
                    <span>
                      {medidoEsteDia ? (
                        <>
                          <b className="font-semibold">
                            {gasLabel(gas)}: todo en orden este día.
                          </b>{" "}
                          <span className="text-[var(--lg-on-surface-variant)]">
                            El detector midió de {j.primeraLectura} a{" "}
                            {j.ultimaLectura} y ninguna lectura de{" "}
                            {gasLabel(gas)} llegó a su límite de alarma.
                            {mostrarForm &&
                              faltaForm.length > 0 &&
                              " No hay nada que justificar; solo queda declarar la jornada aquí abajo."}
                          </span>
                        </>
                      ) : (
                        <>
                          <b className="font-semibold">
                            Este día el detector no midió {gasLabel(gas)}.
                          </b>{" "}
                          <span className="text-[var(--lg-on-surface-variant)]">
                            Midió {j.gases.map(gasLabel).join(", ")}.
                            {mostrarForm &&
                              faltaForm.length > 0 &&
                              " La jornada se declara igual, aquí abajo."}
                          </span>
                        </>
                      )}
                    </span>
                  </p>
                )}

                {/* Las alarmas de los demás gases no se anuncian aquí: lo
                    hacen el chip gris de la fila y la campana de la cabecera,
                    que además lleva hasta ellas. Repetirlo día por día
                    empujaba hacia abajo lo único que se venía a leer. */}

                {mostrarForm && (
                  <>
                    <fieldset
                      disabled={
                        soloLectura ||
                        guardando !== null ||
                        guardandoAlarma ||
                        j.registro?.estado === "cerrada"
                      }
                      className="contents"
                    >
                      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                        <div>
                          <label
                            className={labelCls}
                            htmlFor={`ini-${j.fecha}`}
                          >
                            Hora de inicio
                          </label>
                          <input
                            id={`ini-${j.fecha}`}
                            type="time"
                            value={borrador.horaInicio}
                            onChange={(e) =>
                              editar(j, { horaInicio: e.target.value })
                            }
                            className={inputCls}
                          />
                        </div>
                        <div>
                          <label
                            className={labelCls}
                            htmlFor={`fin-${j.fecha}`}
                          >
                            Hora de fin
                          </label>
                          <input
                            id={`fin-${j.fecha}`}
                            type="time"
                            value={borrador.horaFin}
                            onChange={(e) =>
                              editar(j, { horaFin: e.target.value })
                            }
                            className={inputCls}
                          />
                        </div>
                        {/* Dos personas distintas: la que lleva el detector y la
                        que acompaña. En Cerro Verde solo existe la primera:
                        el propio trabajador, no un monitorista aparte. */}
                        <div>
                          <label
                            className={labelCls}
                            htmlFor={`moni-${j.fecha}`}
                          >
                            Trabajador{" "}
                            <span className="font-normal normal-case tracking-normal opacity-70">
                              · portador del detector · obligatorio para cerrar
                            </span>
                          </label>
                          <input
                            id={`moni-${j.fecha}`}
                            type="text"
                            maxLength={200}
                            placeholder="Nombre de quien lo llevó puesto"
                            value={borrador.monitorista}
                            onChange={(e) =>
                              editar(j, { monitorista: e.target.value })
                            }
                            className={inputCls}
                          />
                        </div>
                        <div>
                          <label
                            className={labelCls}
                            htmlFor={`acomp-${j.fecha}`}
                          >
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
                              editar(j, { acompanante: e.target.value })
                            }
                            className={inputCls}
                          />
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                        {/* Un botón con borde y no un enlace dentro del texto
                        (HU-19, criterio 5): como enlace gris se leía como
                        parte de la frase y no se encontraba. Sirve para
                        empezar desde lo medido y para desandar una
                        corrección sin cerrar la jornada. */}
                        <button
                          type="button"
                          title={`Poner ${j.primeraLectura} como inicio y ${j.ultimaLectura} como fin.`}
                          onClick={() =>
                            editar(j, {
                              horaInicio: j.primeraLectura,
                              horaFin: j.ultimaLectura,
                            })
                          }
                          className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--lg-overlay-border)] px-2.5 py-1 text-[12px] text-[var(--lg-on-surface)] transition-colors hover:bg-[var(--lg-overlay-medium)]"
                        >
                          <IconClockHour4 size={14} />
                          Copiar estas horas · {j.primeraLectura}–
                          {j.ultimaLectura}
                        </button>
                        <p className="min-w-0 flex-1 text-[12px] text-[var(--lg-on-surface-variant)]">
                          {horasSinTocar
                            ? `Son las horas del detector: se encendió a las ${j.primeraLectura} y se apagó a las ${j.ultimaLectura} (${fmtEntero(j.lecturas)} lecturas). Corrígelas si el turno empezó antes de encenderlo o siguió después de apagarlo. Cambiarlas no quita ni agrega lecturas: los gráficos, el ${nombreSigla("STEL", { enFrase: true })} y el ${nombreSigla("TWA", { enFrase: true })} usan siempre todo lo que grabó el detector.`
                            : `Horas escritas a mano. El detector estuvo encendido de ${j.primeraLectura} a ${j.ultimaLectura} (${fmtEntero(j.lecturas)} lecturas); los cálculos siguen usando todas.`}
                        </p>
                      </div>

                      <div className="rounded-xl border border-[var(--lg-overlay-border)] p-3">
                        <label className="flex items-start gap-2 text-[13px] text-[var(--lg-on-surface)]">
                          <input
                            type="checkbox"
                            checked={borrador.evacuacion}
                            onChange={(e) =>
                              editar(j, { evacuacion: e.target.checked })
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
                                Hora de evacuación{" "}
                                <span className="font-normal normal-case tracking-normal opacity-70">
                                  · obligatorio
                                </span>
                              </label>
                              <input
                                id={`evh-${j.fecha}`}
                                type="time"
                                value={borrador.evacuacionHora}
                                onChange={(e) =>
                                  editar(j, { evacuacionHora: e.target.value })
                                }
                                className={inputCls}
                              />
                            </div>
                            <div>
                              <label
                                className={labelCls}
                                htmlFor={`com-${j.fecha}`}
                              >
                                Comunicado a{" "}
                                <span className="font-normal normal-case tracking-normal opacity-70">
                                  · obligatorio
                                </span>
                              </label>
                              <input
                                id={`com-${j.fecha}`}
                                type="text"
                                maxLength={200}
                                placeholder="Supervisor, sala de control…"
                                value={borrador.comunicadoA}
                                onChange={(e) =>
                                  editar(j, { comunicadoA: e.target.value })
                                }
                                className={inputCls}
                              />
                            </div>
                            <div>
                              <label
                                className={labelCls}
                                htmlFor={`comh-${j.fecha}`}
                              >
                                Hora de la comunicación{" "}
                                <span className="font-normal normal-case tracking-normal opacity-70">
                                  · obligatorio
                                </span>
                              </label>
                              <input
                                id={`comh-${j.fecha}`}
                                type="time"
                                value={borrador.comunicacionHora}
                                onChange={(e) =>
                                  editar(j, {
                                    comunicacionHora: e.target.value,
                                  })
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
                            editar(j, { observaciones: e.target.value })
                          }
                          className={inputCls}
                        />
                      </div>

                      {errorGuardar?.fecha === j.fecha && (
                        <Aviso tono="red">{errorGuardar.texto}</Aviso>
                      )}

                      <div className="flex flex-wrap items-center gap-3">
                        <button
                          type="button"
                          onClick={() => guardar(j, "borrador")}
                          disabled={guardando !== null}
                          title="Guarda el avance aunque falten datos para cerrar"
                          className={btnPrimario}
                        >
                          {guardando === j.fecha
                            ? "Guardando…"
                            : "Guardar borrador"}
                        </button>
                        <button
                          type="button"
                          onClick={() => guardar(j, "cerrada")}
                          disabled={
                            guardando !== null ||
                            guardandoAlarma ||
                            faltaParaCerrar(borrador, j) !== null ||
                            j.alarmas.some((a) => !a.justificacion?.trim()) ||
                            (j.alarmas.some((a) => a.nivel === "alta") &&
                              !borrador.evacuacion)
                          }
                          title="Requiere trabajador, horas, respuesta de evacuacion si aplica y todas las alarmas justificadas"
                          className={btnPrimario}
                        >
                          {j.registro?.estado === "cerrada"
                            ? "Jornada cerrada"
                            : "Cerrar jornada"}
                        </button>
                        {faltaParaCerrar(borrador, j) && (
                          <span className="text-[12px] text-amber-700 dark:text-amber-300">
                            {faltaParaCerrar(borrador, j)}
                          </span>
                        )}
                        {j.registro && (
                          <span className="text-[12px] text-[var(--lg-on-surface-variant)]">
                            Última edición: {fmtDia(j.registro.actualizadoEn)}
                          </span>
                        )}
                      </div>
                    </fieldset>
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </Tarjeta>
  );
}
