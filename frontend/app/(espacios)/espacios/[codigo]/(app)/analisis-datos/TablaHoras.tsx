"use client";

import { Fragment, useState } from "react";
import {
  IconAlertTriangle,
  IconArrowDownRight,
  IconArrowUpRight,
  IconChevronRight,
  IconCircleCheck,
  IconFileSpreadsheet,
  IconMessage2,
  IconMessagePlus,
} from "@tabler/icons-react";
import type {
  EpisodioAlarma,
  HoraAgregada,
  Serie,
} from "@/modules/monitoreo/analisis-datos.api";
import { CvVacio } from "@/components/cerro-verde/CvPanelUi";
import {
  ContadorAlarmas,
  ControlesRangoAlarmas,
  ResumenRango,
  horaBloque,
  horaConSegundos,
  useRangoAlarmas,
} from "./AlarmasPorRango";
import {
  coberturaParcial,
  desgloseBloque,
  evaluarBloque,
  medidoEntre,
  rangoInicial,
  sumarMinutosHora,
  type FilaBloque,
  type FuentesCobertura,
  type IntervaloDesglose,
} from "./bloques-alarmas";
import { AvisoSinMedicion } from "./AvisoSinMedicion";
import { explicarIntervalo } from "./explicar-intervalo";
import { descargarHorasExcel } from "./exportar-horas";
import { usePuedeConfigurarGases } from "./usePuedeConfigurarGases";
import {
  fmtCambio,
  fmtDia,
  fmtMinutos,
  fmtValor,
  gasLabel,
} from "./formato";
import { Ayuda, terminosTabla } from "./Glosario";
import {
  Chip,
  Tarjeta,
  btnEnlace,
  btnPrimario,
  btnSecundario,
  inputCls,
} from "./ui";

export type EdicionJust = { hora: string; texto: string } | null;

type ResumenAlarmasHora = {
  total: number;
  sinJustificar: number;
  /** Cada alarma de la fila con lo que se escribió para ella; `null` = sin justificar. */
  detalle: Array<{ alarma: EpisodioAlarma; texto: string | null }>;
};

/** Identidad de una alarma para casarla con su justificación del registro de la jornada. */
export const claveAlarmaTabla = (a: EpisodioAlarma) =>
  [a.gas, a.nivel, a.sentido, a.inicio].join("|");

/**
 * Cuántas alarmas de la fila hay y cuántas faltan por justificar. Se lee del
 * registro de la jornada, que es donde se justifican y el que se recarga al
 * guardar; si aún no lo cargó, vale lo que trajo la consulta del rango.
 */
function resumenJustificacion(
  alarmas: EpisodioAlarma[],
  justificacionPorAlarma: Map<string, string | null>,
): ResumenAlarmasHora | null {
  if (alarmas.length === 0) return null;
  const detalle = alarmas.map((a) => {
    const clave = claveAlarmaTabla(a);
    const texto = justificacionPorAlarma.has(clave)
      ? justificacionPorAlarma.get(clave)
      : a.justificacion;
    return { alarma: a, texto: texto?.trim() || null };
  });
  return {
    total: alarmas.length,
    sinJustificar: detalle.filter((x) => !x.texto).length,
    detalle,
  };
}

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
      title={`Se pinta en rojo el bloque que llega a ${fmtValor(valor)} ${unidad} o ${bajo ? "baja de ahí" : "lo pasa"}`}
    >
      {bajo ? "acepta > " : "acepta < "}
      {fmtValor(valor)}
    </span>
  );
}

interface PropsTabla {
  serie: Serie;
  /** Las fechas de la barra de filtros de la página; van en el export. */
  fechas: { desde: string; hasta: string };
  /** Justificación de cada alarma (`claveAlarmaTabla`) según el registro de la jornada. */
  justificacionPorAlarma: Map<string, string | null>;
  edicion: EdicionJust;
  guardando: boolean;
  error: string | null;
  onEditar: (e: EdicionJust) => void;
  onGuardar: (hora: string, texto: string) => void;
}

/**
 * Detalle hora a hora (HU-02): una fila por bloque del rango que elige la
 * persona —por defecto la jornada entera en bloques de 1 h, que es la tabla
 * de siempre—, con mín / prom / máx del gas, el estado, el contador de
 * alarmas del detector y la justificación de la hora.
 */
export function TablaHoras(props: PropsTabla) {
  const { serie } = props;
  const inicial = rangoInicial(
    serie.horas.filter((h) => h.lecturas > 0).map((h) => h.hora),
  );
  return (
    <Tarjeta titulo="Detalle hora a hora">
      <p className="-mt-2 mb-3 text-[12px] leading-relaxed text-[var(--lg-on-surface-variant)]">
        Análisis técnico: cada bloque se evalúa contra los límites del SSOst0026
        para identificar exactamente cuándo y por cuánto se excedió el umbral.
        El registro de la jornada (al final de esta página) es el sustento
        operativo; esta tabla es el respaldo técnico que lo fundamenta.
      </p>
      {!inicial ? (
        <CvVacio>Sin lecturas en el rango elegido.</CvVacio>
      ) : (
        // La clave reinicia el rango cuando cambia el equipo o las fechas de
        // la página: el rango anterior ya no tendría lecturas.
        <TablaPorBloques
          key={`${serie.equipo}|${inicial.desde}|${inicial.hasta}`}
          {...props}
          inicial={inicial}
        />
      )}
    </Tarjeta>
  );
}

function TablaPorBloques({
  serie,
  fechas,
  justificacionPorAlarma,
  edicion,
  guardando,
  error,
  onEditar,
  onGuardar,
  inicial,
}: PropsTabla & { inicial: { desde: string; hasta: string } }) {
  const u = serie.umbral;
  const terminos = terminosTabla(serie);
  const rango = useRangoAlarmas({
    equipo: serie.equipo,
    inicial,
    malla: serie.intervalos,
    cadenciaMin: serie.cadenciaMin,
  });
  const { filas, bloqueMin } = rango;
  const puntos = Math.round(bloqueMin / serie.cadenciaMin);
  const horaPorClave = new Map(serie.horas.map((h) => [h.hora.slice(0, 13), h]));
  const fuentes: FuentesCobertura = {
    malla: serie.intervalos,
    puntos: serie.puntos,
    eventos: serie.eventos,
    huecos: serie.huecos,
    cadenciaMin: serie.cadenciaMin,
  };
  // Bloques desplegados, por su inicio: al cambiar el bloque o el rango los
  // inicios cambian y se cierran solos.
  const [abiertos, setAbiertos] = useState<Set<string>>(() => new Set());
  const alternar = (inicio: string) =>
    setAbiertos((prev) => {
      const s = new Set(prev);
      if (s.has(inicio)) s.delete(inicio);
      else s.add(inicio);
      return s;
    });

  /**
   * La justificación se guarda por hora: va en la fila donde empieza cada
   * hora. Con bloques de más de 1 h una fila tendría varias, así que ahí no
   * se ofrece.
   */
  const horaDeLaFila = (f: FilaBloque): HoraAgregada | null => {
    if (bloqueMin > 60) return null;
    const enPunto = f.inicio.slice(14) === "00:00";
    const inicioHora = enPunto
      ? f.inicio
      : sumarMinutosHora(`${f.inicio.slice(0, 13)}:00:00`, 60);
    if (inicioHora >= f.fin) return null;
    return horaPorClave.get(inicioHora.slice(0, 13)) ?? null;
  };

  // Bloques seguidos sin ninguna lectura del gas ni alarma: una sola línea
  // "Sin medición", como los huecos de la tabla por hora.
  const grupos: Array<
    | { tipo: "fila"; f: FilaBloque }
    | { tipo: "hueco"; desde: string; hasta: string; n: number }
  > = [];
  for (const f of filas) {
    const vacia =
      f.intervalos === 0 && f.alarmas.length === 0 && f.enCurso.length === 0;
    const ultimo = grupos[grupos.length - 1];
    if (vacia && ultimo?.tipo === "hueco") {
      ultimo.n += 1;
      ultimo.hasta = f.fin;
    } else if (vacia)
      grupos.push({ tipo: "hueco", desde: f.inicio, hasta: f.fin, n: 1 });
    else grupos.push({ tipo: "fila", f });
  }

  const cab = (texto: string, clave: string) => {
    const t = terminos.find((x) => x.clave === clave);
    return (
      <span className="inline-flex items-center gap-1">
        {texto}
        {t && <Ayuda termino={t} />}
      </span>
    );
  };
  /**
   * El export sale del mismo rango, bloque y filas que se ven (HU-09): sin
   * rango válido o mientras carga no hay nada que exportar.
   */
  const exportar = () => {
    if (!rango.rango) return;
    // Las mismas alarmas que cuentan los bloques: las que empezaron en el
    // rango, cada una una vez, con lo escrito en el registro de la jornada.
    const alarmas = filas.flatMap((f) =>
      (resumenJustificacion(f.alarmas, justificacionPorAlarma)?.detalle ?? []).map(
        (x) => ({ a: x.alarma, justificacion: x.texto }),
      ),
    );
    descargarHorasExcel(
      {
        filas: filas.map((f) => ({
          f,
          parcial: coberturaParcial(f, fuentes),
          justificacion: horaDeLaFila(f)?.justificacion ?? null,
        })),
        alarmas,
        truncado: rango.truncado,
      },
      serie,
      {
        equipo: serie.equipo,
        gas: serie.gas,
        unidad: serie.unidad,
        fechas,
        rango: rango.rango,
        bloqueMin,
      },
    );
  };

  let diaAnterior = "";
  return (
    <>
      <div className="mb-4 flex flex-col gap-3 rounded-xl border border-[var(--lg-overlay-border)] p-4">
        <ControlesRangoAlarmas c={rango.controles} />
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <ResumenRango
              filas={filas}
              aviso={rango.aviso}
              cargando={rango.cargando}
              truncado={rango.truncado}
            />
          </div>
          <button
            type="button"
            onClick={exportar}
            disabled={filas.length === 0 || rango.cargando}
            className={btnSecundario}
            title="Exporta el rango y el bloque elegidos, con el equipo, el gas y las fechas de la página"
          >
            <IconFileSpreadsheet size={15} />
            Exportar a Excel
          </button>
        </div>
        {filas.length > 0 && (
          <p className="text-[11px] text-[var(--lg-on-surface-variant)]">
            Mín / prom / máx de los {puntos} intervalos de {serie.cadenciaMin}{" "}
            min de cada bloque de {fmtMinutos(bloqueMin)}. Los valores son del
            gas elegido arriba; las alarmas, de todos los gases del detector.
          </p>
        )}
      </div>
      {filas.length > 0 && (
        <div className="max-h-[520px] overflow-auto">
          <table className="w-full text-[13px]">
            <thead className="sticky top-0 bg-[var(--lg-surface-container)]">
              <tr className="text-left text-[var(--lg-on-surface-variant)]">
                <th className={th}>{cab("Bloque", "hora")}</th>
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
                <th className={th}>Alarmas</th>
                <th className={`${th} pr-0`}>
                  {cab("Justificación", "justificacion")}
                </th>
              </tr>
            </thead>
            <tbody>
              {grupos.map((g) => {
                const inicio = g.tipo === "fila" ? g.f.inicio : g.desde;
                const dia = inicio.slice(0, 10);
                const cambiaDia = dia !== diaAnterior;
                diaAnterior = dia;
                return (
                  <Fragment key={inicio}>
                    {cambiaDia && (
                      <tr>
                        <td
                          colSpan={10}
                          className="pt-3 pb-1 text-[11px] font-semibold uppercase tracking-wide text-[var(--lg-on-surface-variant)]"
                        >
                          {fmtDia(dia)}
                        </td>
                      </tr>
                    )}
                    {g.tipo === "hueco" ? (
                      <tr className="border-t border-dashed border-[var(--lg-overlay-border-strong)]">
                        <td
                          colSpan={10}
                          className="py-1.5 text-center text-[11px] uppercase tracking-wide text-[var(--lg-on-surface-variant)]"
                        >
                          {/* Con sus horas y cuántos bloques junta: "30 min"
                              a secas, con bloques de 15, se leía como si se
                              hubiera quedado el bloque anterior. Y no dice
                              "Sin alarmas": sin lecturas no se sabe, y un
                              detector apagado no es aire seguro. */}
                          {horaBloque(g.desde)} –{" "}
                          {horaBloque(g.hasta)} · Sin medición
                          {g.n > 1
                            ? ` (${g.n} bloques de ${fmtMinutos(bloqueMin)})`
                            : ""}{" "}
                          · no se sabe si hubo alarmas
                        </td>
                      </tr>
                    ) : (
                      <>
                        <Fila
                          f={g.f}
                          serie={serie}
                          puntos={puntos}
                          bloqueMin={bloqueMin}
                          hora={horaDeLaFila(g.f)}
                          alarmasFila={resumenJustificacion(
                            g.f.alarmas,
                            justificacionPorAlarma,
                          )}
                          parcial={coberturaParcial(g.f, fuentes)}
                          medido={medidoEntre(
                            serie.puntos,
                            g.f.inicio,
                            g.f.fin,
                          )}
                          abierto={abiertos.has(g.f.inicio)}
                          onAlternar={() => alternar(g.f.inicio)}
                          edicion={edicion}
                          guardando={guardando}
                          error={error}
                          onEditar={onEditar}
                          onGuardar={onGuardar}
                        />
                        {abiertos.has(g.f.inicio) &&
                          desgloseBloque(g.f, fuentes).map((d) => (
                            <FilaDesglose key={d.inicio} d={d} />
                          ))}
                      </>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {filas.length > 0 && rango.rango && (
        <AvisoSinMedicion
          serie={serie}
          desde={rango.rango.desde}
          hasta={rango.rango.hasta}
        />
      )}
    </>
  );
}

function Fila({
  f,
  serie,
  puntos,
  bloqueMin,
  hora,
  alarmasFila,
  parcial,
  medido,
  abierto,
  onAlternar,
  edicion,
  guardando,
  error,
  onEditar,
  onGuardar,
}: {
  f: FilaBloque;
  serie: Serie;
  /** Intervalos de la malla que caben en un bloque entero. */
  puntos: number;
  bloqueMin: number;
  /** La hora cuya justificación va en esta fila; `null` si no va ninguna. */
  hora: HoraAgregada | null;
  /** Las alarmas que empiezan en esta fila y cuántas faltan por justificar. */
  alarmasFila: ResumenAlarmasHora | null;
  /** Hay intervalos sin lecturas o un tramo sin medición dentro del bloque. */
  parcial: boolean;
  /** Primera y última lectura real del bloque. */
  medido: { desde: string; hasta: string } | null;
  abierto: boolean;
  onAlternar: () => void;
  edicion: EdicionJust;
  guardando: boolean;
  error: string | null;
  onEditar: (e: EdicionJust) => void;
  onGuardar: (hora: string, texto: string) => void;
}) {
  const u = serie.umbral;
  const rojo = "font-semibold text-red-600 dark:text-red-300";
  const coberturaMin = f.intervalos * serie.cadenciaMin;
  const { bajoMin, sobreMax, fueraLimite, inflexion, bajaCobertura } =
    evaluarBloque(f, u, bloqueMin, serie.cadenciaMin);
  return (
    <tr
      className={`border-t border-[var(--lg-overlay-border)] text-[var(--lg-on-surface)] ${fueraLimite || f.alarmas.length > 0 ? "bg-red-500/[0.04]" : ""}`}
    >
      <td className="py-2 pr-4 whitespace-nowrap tabular-nums">
        <button
          type="button"
          onClick={onAlternar}
          aria-expanded={abierto}
          title={
            abierto
              ? "Ocultar los intervalos de este bloque"
              : `Ver los intervalos de ${serie.cadenciaMin} min de este bloque`
          }
          className="inline-flex items-center gap-1 text-left hover:text-[var(--lg-on-surface)]"
        >
          <IconChevronRight
            size={14}
            className={`shrink-0 text-[var(--lg-on-surface-variant)] transition-transform ${abierto ? "rotate-90" : ""}`}
          />
          {horaBloque(f.inicio)} – {horaBloque(f.fin)}
        </button>
        {/* Qué parte del bloque se midió de verdad: el 3/3 de las 6:30 no
            dice que el detector volvió a las 06:34. */}
        {parcial && medido && (
          <span
            className="block pl-5 text-[11px] text-[var(--lg-on-surface-variant)]"
            title="Primera y última lectura del equipo dentro de este bloque"
          >
            medido {horaConSegundos(medido.desde)}–
            {horaConSegundos(medido.hasta)}
          </span>
        )}
      </td>
      <td className={`${tdNum} text-[var(--lg-on-surface-variant)]`}>
        {f.lecturas}
      </td>
      <td
        className={`${tdNum} ${bajaCobertura ? "text-amber-800 dark:text-amber-300" : "text-[var(--lg-on-surface-variant)]"}`}
        title={`${f.intervalos} de ${puntos} intervalos de ${serie.cadenciaMin} min con lectura (${coberturaMin} min)`}
      >
        {f.intervalos}/{puntos}
      </td>
      <td className={`${tdNum} ${bajoMin ? rojo : ""}`}>
        {fmtValor(f.minimo)}
      </td>
      <td className={`${tdNum} font-medium`}>{fmtValor(f.promedio)}</td>
      <td className={`${tdNum} ${sobreMax ? rojo : ""}`}>
        {fmtValor(f.maximo)}
      </td>
      <td
        className={`${tdNum} ${inflexion ? "font-medium" : "text-[var(--lg-on-surface-variant)]"}`}
      >
        {f.cambio === null ? (
          <span
            className="text-[11px] uppercase tracking-wide"
            title="Primer bloque con lecturas del rango: no hay bloque previo con el que comparar"
          >
            Inicio
          </span>
        ) : (
          <span
            className="inline-flex items-center justify-end gap-0.5"
            title={`Promedio ${fmtCambio(f.cambio)} ${serie.unidad} vs. bloque previo`}
          >
            {f.cambio > 0 && <IconArrowUpRight size={13} />}
            {f.cambio < 0 && <IconArrowDownRight size={13} />}
            {fmtCambio(f.cambio)}
          </span>
        )}
      </td>
      <td className="py-2 pr-4">
        <span className="inline-flex flex-wrap gap-1">
          {f.intervalos === 0 && (
            <Chip
              tono="gris"
              title={`Sin lecturas de ${serie.gas} en este bloque`}
            >
              Sin medición
            </Chip>
          )}
          {fueraLimite && (
            <Chip
              tono="rojo"
              title={
                bajoMin
                  ? `Mínimo ${fmtValor(f.minimo)} ${f.minimo === u.limiteInferior ? "en" : "bajo"} el límite inferior ${fmtValor(u.limiteInferior)} ${serie.unidad}`
                  : `Máximo ${fmtValor(f.maximo)} ${f.maximo === u.limiteSuperior ? "en" : "sobre"} el límite superior ${fmtValor(u.limiteSuperior)} ${serie.unidad}`
              }
            >
              {bajoMin ? "Bajo mínimo" : "Sobre máximo"}
            </Chip>
          )}
          {inflexion && (
            <Chip
              tono="gris"
              title={`Δ ≥ ${fmtValor(u.umbralCambio)} ${serie.unidad} vs. bloque previo`}
            >
              Inflexión
            </Chip>
          )}
          {f.intervalos > 0 && bajaCobertura && (
            <Chip tono="ambar">Baja cobertura</Chip>
          )}
          {parcial && !bajaCobertura && (
            <Chip
              tono="ambar"
              title="Parte del bloque no se midió: los valores son solo de lo medido. Despliega el bloque para ver qué intervalos faltan."
            >
              Cobertura parcial
            </Chip>
          )}
          {f.intervalos > 0 &&
            !fueraLimite &&
            !inflexion &&
            !bajaCobertura &&
            !parcial && (
            <Chip
              tono="verde"
              title={`Dentro de límites, sin inflexión (Δ < ${fmtValor(u.umbralCambio)} ${serie.unidad}) y cobertura completa`}
            >
              Normal
            </Chip>
          )}
        </span>
      </td>
      <td className="py-2 pr-4">
        <ContadorAlarmas fila={f} />
      </td>
      <td className="min-w-[200px] max-w-[360px] py-2 align-top">
        {hora ? (
          <Justificacion
            h={hora}
            alarmas={alarmasFila}
            edicion={edicion}
            guardando={guardando}
            error={error}
            onEditar={onEditar}
            onGuardar={onGuardar}
          />
        ) : alarmasFila ? (
          <EstadoJustificacionAlarmas alarmas={alarmasFila} />
        ) : (
          <span
            className="text-[12px] text-[var(--lg-on-surface-variant)]"
            title={
              bloqueMin > 60
                ? "La justificación se escribe por hora: elige bloques de 1 h o menos para verla"
                : "La justificación de la hora va en la fila donde empieza esa hora"
            }
          >
            {bloqueMin > 60 ? "Por hora (bloques ≤ 1 h)" : "—"}
          </span>
        )}
      </td>
    </tr>
  );
}

/**
 * Un intervalo de 5 min dentro de un bloque desplegado: de dónde sale cada
 * número de la fila de arriba y qué parte no se midió, con lo que anotó el
 * detector en ese momento ("Logged off", "High threshold detected").
 */
function FilaDesglose({ d }: { d: IntervaloDesglose }) {
  const sub =
    "py-1.5 pr-4 align-top text-[12px] text-[var(--lg-on-surface-variant)] tabular-nums";
  const frases = explicarIntervalo(d, horaConSegundos);
  return (
    <tr className="bg-[var(--lg-overlay-medium)]/40">
      <td className={`${sub} pl-6 whitespace-nowrap`}>
        {horaBloque(d.inicio)} – {horaBloque(d.fin)}
      </td>
      <td className={`${sub} text-right`}>{d.lecturas}</td>
      <td className={sub} />
      <td className={`${sub} text-right`}>{fmtValor(d.minimo)}</td>
      <td className={`${sub} text-right`}>{fmtValor(d.promedio)}</td>
      <td className={`${sub} text-right`}>{fmtValor(d.maximo)}</td>
      <td className={sub} />
      {/* Qué pasó en estos 5 minutos, en frases: ocupa Estado, Alarmas y
          Justificación para que se lea de corrido. */}
      <td colSpan={3} className={`${sub} pr-0`}>
        <ul className="flex flex-col gap-0.5">
          {frases.map((f) => (
            <li
              key={f}
              className={
                f.startsWith("Alarma de")
                  ? "font-medium text-red-700 dark:text-red-300"
                  : f.startsWith("No hay lecturas")
                    ? "text-[var(--lg-on-surface)]"
                    : ""
              }
            >
              {f}
            </li>
          ))}
        </ul>
      </td>
    </tr>
  );
}

/**
 * Lo que se escribió para cada alarma de la fila, tal cual, y no solo un
 * "justificada": quien lee la tabla quiere saber por qué saltó. Las que
 * faltan dicen cuál es, para encontrarla en el registro de la jornada.
 */
function EstadoJustificacionAlarmas({
  alarmas,
}: {
  alarmas: ResumenAlarmasHora;
}) {
  const varias = alarmas.total > 1;
  return (
    <ul className="flex flex-col gap-1.5 text-[12px]">
      {alarmas.detalle.map(({ alarma: a, texto }) => {
        const cual = `${gasLabel(a.gas)} de las ${horaConSegundos(a.inicio)}`;
        return texto ? (
          <li
            key={claveAlarmaTabla(a)}
            className="flex items-start gap-1.5 text-[var(--lg-on-surface)]"
          >
            <IconCircleCheck
              size={14}
              className="mt-0.5 shrink-0 text-emerald-600 dark:text-emerald-300"
            />
            <span>
              {varias && (
                <span className="text-[var(--lg-on-surface-variant)]">
                  {cual}:{" "}
                </span>
              )}
              <span className="whitespace-pre-wrap">{texto}</span>
            </span>
          </li>
        ) : (
          <li
            key={claveAlarmaTabla(a)}
            className="flex items-start gap-1.5 text-amber-800 dark:text-amber-300"
          >
            <IconAlertTriangle size={14} className="mt-0.5 shrink-0" />
            <span>
              Falta justificar la alarma de {cual} en el registro de la jornada
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/** La justificación de una hora, en la fila donde empieza esa hora. */
function Justificacion({
  h,
  alarmas,
  edicion,
  guardando,
  error,
  onEditar,
  onGuardar,
}: {
  h: HoraAgregada;
  alarmas: ResumenAlarmasHora | null;
  edicion: EdicionJust;
  guardando: boolean;
  error: string | null;
  onEditar: (e: EdicionJust) => void;
  onGuardar: (hora: string, texto: string) => void;
}) {
  const puedeConfigurar = usePuedeConfigurarGases();
  if (!puedeConfigurar)
    return h.justificacion ? (
      <span className="whitespace-pre-wrap text-[12px]">{h.justificacion}</span>
    ) : alarmas ? (
      <EstadoJustificacionAlarmas alarmas={alarmas} />
    ) : (
      <span className="text-[12px]">Sin justificación</span>
    );
  if (edicion?.hora === h.hora)
    return (
      <div className="flex flex-col gap-1.5">
        <textarea
          className={`${inputCls} mt-0 min-h-[64px]`}
          value={edicion.texto}
          autoFocus
          maxLength={2000}
          placeholder="¿Por qué se dio este pico / caída? (p. ej. apertura de válvula, ingreso a espacio confinado, calibración)"
          onChange={(e) => onEditar({ hora: h.hora, texto: e.target.value })}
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
    );
  if (h.justificacion)
    return (
      <button
        type="button"
        className="group flex w-full items-start gap-1.5 text-left text-[12px] text-[var(--lg-on-surface)]"
        title="Editar justificación"
        onClick={() => onEditar({ hora: h.hora, texto: h.justificacion ?? "" })}
      >
        <IconMessage2
          size={14}
          className="mt-0.5 shrink-0 text-[var(--lg-on-surface-variant)]"
        />
        <span className="whitespace-pre-wrap">{h.justificacion}</span>
      </button>
    );
  // Una sola justificación por alarma: la fila no pide la suya, solo dice si
  // la alarma que contiene ya está justificada (más abajo, en el registro de
  // la jornada).
  if (alarmas) return <EstadoJustificacionAlarmas alarmas={alarmas} />;
  return (
    <button
      type="button"
      className={`${btnEnlace} -ml-1.5`}
      onClick={() => onEditar({ hora: h.hora, texto: "" })}
    >
      <IconMessagePlus size={14} />
      Justificar
    </button>
  );
}
