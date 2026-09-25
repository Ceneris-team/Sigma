"use client";

import { useCallback, useEffect, useState } from "react";
import { IconShieldCheck } from "@tabler/icons-react";
import { getErrorMessage } from "@/lib/api";
import {
  guardarRegistroSeguridad,
  obtenerSeguridad,
  type CruceAlarma,
  type JornadaSeguridad,
  type RegistroSeguridad,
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
  inputCls,
  labelCls,
} from "./ui";

/**
 * "Registro de la jornada": lo que el estándar SSOst0026 pide dejar por
 * escrito del monitoreo y el export del detector no puede traer, porque no es
 * dato del sensor sino de la persona que monitoreó.
 *
 * - Hora de inicio y de fin (§6.1.4.C.e). El archivo da la primera y la última
 *   lectura, que no son lo mismo: el detector se enciende antes de empezar y
 *   se apaga después de terminar. Por eso las dos cosas se muestran juntas.
 * - Quién llevó el detector y, si lo hubo, quién acompañó (§6.1.4.D). Son dos
 *   campos y no uno: en Cerro Verde el equipo lo lleva el propio trabajador
 *   durante su jornada y normalmente nadie lo acompaña, así que con un solo
 *   "acompañante" no había dónde anotar a la persona que sí estuvo y la
 *   jornada no se podía dar por completa. El monitorista es el obligatorio.
 * - Si se cruzó la alarma alta (§6.1.5.A, el nivel de evacuación): si se
 *   evacuó, a qué hora y a quién se comunicó.
 *
 * Una fila por día con lecturas del equipo elegido arriba. Los cruces de
 * alarma los calcula el backend sobre todos los gases del detector, no solo el
 * que se está graficando, así que la sección avisa de un cruce aunque la
 * pantalla esté mirando otro gas.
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

function aBorrador(r: RegistroSeguridad | null): Borrador {
  if (!r) return BORRADOR_VACIO;
  return {
    horaInicio: r.horaInicio ?? "",
    horaFin: r.horaFin ?? "",
    monitorista: r.monitorista ?? "",
    acompanante: r.acompanante ?? "",
    evacuacion: r.evacuacion,
    evacuacionHora: r.evacuacionHora ?? "",
    comunicadoA: r.comunicadoA ?? "",
    comunicacionHora: r.comunicacionHora ?? "",
    observaciones: r.observaciones ?? "",
  };
}

const oNull = (t: string) => (t.trim() ? t.trim() : null);

/** Qué le falta a la jornada para estar declarada. Vacío = completa. */
function pendientes(j: JornadaSeguridad): string[] {
  const falta: string[] = [];
  const r = j.registro;
  if (!r?.horaInicio || !r?.horaFin) falta.push("hora de inicio y fin");
  // El acompañante no entra aquí: en Cerro Verde el detector lo lleva el
  // propio trabajador y casi nunca hay quien acompañe, así que exigirlo dejaba
  // todas las jornadas en "sin completar" para siempre.
  if (!r?.monitorista) falta.push("monitorista");
  if (j.cruces.some((c) => c.nivel === "alta") && !r?.evacuacion)
    falta.push("evacuación");
  return falta;
}

function textoCruce(c: CruceAlarma): string {
  const verbo = c.sentido === "bajo" ? "bajó a" : "llegó a";
  const nivel = c.nivel === "alta" ? "alarma alta" : "alarma baja";
  const cuantas = `${fmtEntero(c.lecturas)} ${c.lecturas === 1 ? "lectura" : "lecturas"}`;
  return `${gasLabel(c.gas)} ${verbo} ${fmtValor(c.valor)} ${c.unidad} a las ${c.hora} · ${nivel} en ${fmtValor(c.umbral)} ${c.unidad} · ${cuantas}`;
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
  }

  const abrir = (j: JornadaSeguridad) => {
    setErrorGuardar(null);
    if (abierta === j.fecha) {
      setAbierta(null);
      return;
    }
    setAbierta(j.fecha);
    setBorrador(aBorrador(j.registro));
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
        del monitoreo (§6.1.4.C.e), de quién lo hizo y quién acompañó (§6.1.4.D)
        y, si se cruzó la alarma alta, de la evacuación y a quién se comunicó.
        Nada de eso está en el export: el detector graba su número de serie, no
        el nombre de quien lo lleva, y solo sabe de su primera y su última
        lectura, que no son la jornada. Se declara aquí, un día a la vez.
      </p>

      {error && <CvError>{error}</CvError>}
      {cargando && !jornadas && <CvEsqueleto filas={2} alto="h-12" />}
      {jornadas && jornadas.length === 0 && !error && (
        <CvVacio>No hay días con lecturas de este equipo en el rango.</CvVacio>
      )}

      <div className="flex flex-col divide-y divide-[var(--lg-overlay-border)]">
        {(jornadas ?? []).map((j) => {
          const falta = pendientes(j);
          const alta = j.cruces.filter((c) => c.nivel === "alta");
          const baja = j.cruces.filter((c) => c.nivel === "baja");
          const evacuacionPendiente =
            alta.length > 0 && !j.registro?.evacuacion;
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
                      <Chip tono="rojo" title={alta.map(textoCruce).join("\n")}>
                        Alarma alta
                      </Chip>
                    )}
                    {alta.length === 0 && baja.length > 0 && (
                      <Chip
                        tono="ambar"
                        title={baja.map(textoCruce).join("\n")}
                      >
                        Alarma baja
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
                  {alta.length > 0 && (
                    <Aviso tono="red">
                      Se cruzó la alarma alta, el nivel al que se evacúa a quien
                      no lleva EPP para permanecer en el área:
                      <ul className="mt-1 list-disc pl-4">
                        {alta.map((c) => (
                          <li key={`${c.gas}-${c.sentido}`}>{textoCruce(c)}</li>
                        ))}
                      </ul>
                    </Aviso>
                  )}
                  {baja.length > 0 && (
                    <Aviso tono="amber">
                      Punto de ajuste superado (alarma baja): hay que actuar
                      sobre la causa.
                      <ul className="mt-1 list-disc pl-4">
                        {baja.map((c) => (
                          <li key={`${c.gas}-${c.sentido}`}>{textoCruce(c)}</li>
                        ))}
                      </ul>
                    </Aviso>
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
                        que acompaña. En Cerro Verde solo existe la primera. */}
                    <div>
                      <label className={labelCls} htmlFor={`moni-${j.fecha}`}>
                        Monitorista
                      </label>
                      <input
                        id={`moni-${j.fecha}`}
                        type="text"
                        maxLength={200}
                        placeholder="Quién llevó puesto el detector"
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
                        placeholder="Solo si alguien acompañó"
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
                    El detector registró de {j.primeraLectura} a{" "}
                    {j.ultimaLectura} ({fmtEntero(j.lecturas)} lecturas): es el
                    tiempo que estuvo encendido, no la jornada declarada.{" "}
                    {/* Las horas se declaran a mano a propósito, pero casi
                        siempre se parecen a lo medido: esto las copia como
                        punto de partida y se corrigen encima. */}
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
                      Copiar estas horas
                    </button>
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
