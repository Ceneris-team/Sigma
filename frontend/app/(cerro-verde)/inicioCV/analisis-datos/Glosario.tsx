"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { IconHelpCircle } from "@tabler/icons-react";
import type { Serie } from "@/modules/monitoreo/analisis-datos.api";
import { ORIGEN, fmtValor, gasLabel } from "./formato";
import { Aviso, Chip, Colapsable } from "./ui";

/**
 * Glosario del módulo: qué significa cada indicador, cómo se calcula aquí y
 * para qué sirve. Alimenta el ⓘ junto a cada etiqueta y la lista plegable
 * "¿Qué significa cada indicador?" de cada sección. Los textos toman la
 * unidad, el umbral de cambio y la cadencia de la serie para que el número
 * que ve el usuario coincida con la explicación.
 */

export interface Termino {
  clave: string;
  titulo: string;
  /** Concepto: qué es. */
  que: React.ReactNode;
  /** Cómo se obtiene en esta pantalla. */
  como?: React.ReactNode;
  /** Para qué sirve al tomar una decisión. */
  para?: React.ReactNode;
}

const b = (t: React.ReactNode) => <b className="font-semibold">{t}</b>;

/** Indicadores de la rejilla de KPIs, en su mismo orden. */
export function terminosKpi(serie: Serie): Termino[] {
  const u = serie.unidad;
  const gas = gasLabel(serie.gas);
  const inst = !serie.exposicion.aplicaExposicion;
  return [
    {
      clave: "pico",
      titulo: "Pico",
      que: "La lectura más alta del periodo, con su fecha y hora. Dato crudo, sin promediar.",
      como:
        serie.umbral.limiteSuperior === null
          ? "Sin límite superior definido no puede marcarse en rojo (Editar límites)."
          : `Se pinta en rojo si supera el límite superior (${fmtValor(serie.umbral.limiteSuperior)} ${u}).`,
      para: "El peor momento del periodo: el primer dato a justificar.",
    },
    {
      clave: "minimo",
      titulo: "Mínimo",
      que: "La lectura más baja del periodo, con su hora. También cruda.",
      como:
        serie.umbral.limiteInferior === null
          ? "Sin límite inferior definido no puede marcarse en rojo (Editar límites)."
          : `Se pinta en rojo si cae por debajo del límite inferior (${fmtValor(serie.umbral.limiteInferior)} ${u}).`,
      para:
        serie.gas === "O2"
          ? "En O₂ el riesgo es la falta: bajo 19,5 %vol el aire deja de ser respirable. Aquí manda el mínimo, no el pico."
          : "Un mínimo negativo suele ser deriva de cero del sensor, no una condición real.",
    },
    {
      clave: "stel",
      titulo: "STEL · 15 min",
      que: (
        <>
          {b("Short-Term Exposure Limit")}: máximo promedio admisible en{" "}
          {b("15 minutos")} seguidos. Protege de efectos agudos (irritación,
          mareo) y no debe superarse en todo el turno.
        </>
      ),
      como: inst
        ? `No aplica a ${gas}: se evalúa por mínimo y máximo instantáneo. Un promedio de 15 min taparía el minuto inseguro.`
        : `Se toma el cuarto de hora de mayor promedio. Confiable con al menos 10 de los 15 min medidos; si no, se avisa «cobertura insuficiente».`,
      para: "Si supera el STEL del gas (Editar límites), hay riesgo agudo: intervenir la fuente o el acceso.",
    },
    {
      clave: "twa",
      titulo: "TWA · 8 h",
      que: (
        <>
          {b("Time-Weighted Average")}: promedio de una jornada de{" "}
          {b("8 horas")}, la «dosis» del turno. Es el límite ocupacional de
          referencia (D.S. 015-2005-SA, ACGIH).
        </>
      ),
      como: inst
        ? `No aplica a ${gas}, por lo mismo que el STEL.`
        : "Se toma el día de mayor promedio. Confiable con al menos 6 h medidas; con menos, solo orientativo.",
      para: "Delata exposición acumulada del turno aunque ningún pico haya sido alto.",
    },
    {
      clave: "cobertura",
      titulo: "Cobertura",
      que: `Qué parte del periodo tiene dato: intervalos de ${serie.cadenciaMin} min con al menos una lectura.`,
      como: "100 % = midió sin cortes. Bajo 50 % se avisa «muestreo irregular».",
      para: "Mide la confianza en el resto: con poca cobertura, una excedencia pudo quedar sin registrar.",
    },
    {
      clave: "horasMarcadas",
      titulo: "Horas marcadas",
      que: (
        <>
          Dos contadores: horas {b("fuera de límite")} / horas con{" "}
          {b("inflexión")}.
        </>
      ),
      como: `Fuera de límite: alguna lectura cruzó el mínimo o el máximo. Inflexión: el promedio cambió ${fmtValor(serie.umbral.umbralCambio)} ${u} o más respecto a la hora anterior (umbral editable).`,
      para: "Las primeras hay que justificarlas; las segundas, explicarlas (válvula, ingreso, calibración).",
    },
    {
      clave: "limites",
      titulo: "Límites",
      que: (
        <>
          Tres niveles, en {u}. {b("Acción")}: alarma baja; dentro de sus cotas
          la atmósfera es segura para {gas} y al cruzarla hay que actuar.{" "}
          {b("Evacuación")}: alarma alta; se retira a quien no lleve el EPP del
          área. {b("Aviso")}: margen propio, antes de la acción, para verlo
          venir.
        </>
      ),
      como: (
        <>
          Salen del estándar de la mina ({b("SSOst0026 §6.1.5.A")}). El nivel de
          acción define el rojo de toda la pantalla. Se editan aquí, para todo
          el espacio, junto con el STEL, el TWA y el umbral de cambio.
          {serie.umbral.fuenteNorma === null &&
            " Ya se editaron a mano: no son los del estándar."}
        </>
      ),
      para: "Sin límites, la pantalla no puede marcar excedencias.",
    },
  ];
}

/** Columnas y estados de la tabla hora a hora. */
export function terminosTabla(serie: Serie): Termino[] {
  const u = serie.unidad;
  const n = serie.puntosPorHora;
  return [
    {
      clave: "hora",
      titulo: "Hora",
      que: "Cada fila agrupa las lecturas de una hora de reloj: la de 14:00 va de 14:00:00 a 14:59:59. Nada se filtra.",
      como: "«medido hh:mm–hh:mm» = primera y última lectura reales de una hora parcial. «Sin medición · N h» = horas seguidas sin dato.",
    },
    {
      clave: "lecturas",
      titulo: "Lect.",
      que: "Cuántas veces grabó el equipo en esa hora. Es un conteo, no una selección.",
      como: `El ${ORIGEN[serie.origen].nombre} graba cada ${ORIGEN[serie.origen].cadenciaMin} min: una hora completa trae ${60 / ORIGEN[serie.origen].cadenciaMin}. Menos = empezó, terminó o se apagó dentro de la hora; más = ráfaga, grabó más seguido durante un evento.`,
    },
    {
      clave: "intervalos",
      titulo: "Interv.",
      que: `La hora se parte en ${n} bloques de ${serie.cadenciaMin} min; cuenta cuántos recibieron lectura.`,
      como: `3/${n} = solo tres bloques con dato. Cada bloque vale el promedio de sus lecturas y es un punto del gráfico «Cada 5 min». Bajo 15 min medidos, la fila se marca «Baja cobertura».`,
      para: "Es la cobertura de la hora: con pocos bloques, mín/prom/máx describen solo esos minutos.",
    },
    {
      clave: "minPromMax",
      titulo: "Mín · Prom · Máx",
      que: `Menor, promedio y mayor de la hora en ${u}, sobre las lecturas que hubo (las que cuenta Lect.).`,
      como: "Mín y Máx son lecturas reales; Prom promedia los bloques de 5 min, por eso puede diferir en centésimas de un punto del gráfico. Rojo si cruzan su límite.",
      para: "Un rango mín–máx amplio delata un evento puntual aunque el promedio se vea normal.",
    },
    {
      clave: "delta",
      titulo: "Δ",
      que: "Cuánto cambió el promedio respecto a la hora anterior (↗ sube, ↘ baja).",
      como: `«Inicio» en la primera hora, que no tiene con qué compararse. Con |Δ| ≥ ${fmtValor(serie.umbral.umbralCambio)} ${u} la hora se marca Inflexión.`,
    },
    {
      clave: "estado",
      titulo: "Estado",
      que: (
        <span className="flex flex-col gap-1.5">
          <span className="flex flex-wrap items-center gap-1.5">
            <Chip tono="verde">Normal</Chip>
            <span>
              dentro de límites, sin inflexión y con la hora completa.
            </span>
          </span>
          <span className="flex flex-wrap items-center gap-1.5">
            <Chip tono="rojo">Bajo mínimo</Chip>
            <Chip tono="rojo">Sobre máximo</Chip>
            <span>
              alguna lectura cruzó el límite inferior / superior. Excedencia:
              requiere justificación.
            </span>
          </span>
          <span className="flex flex-wrap items-center gap-1.5">
            <Chip tono="gris">Inflexión</Chip>
            <span>cambio brusco del promedio respecto a la hora previa.</span>
          </span>
          <span className="flex flex-wrap items-center gap-1.5">
            <Chip tono="ambar">Baja cobertura</Chip>
            <span>
              menos de 15 min medidos: la fila es parcial, no concluyente.
            </span>
          </span>
        </span>
      ),
    },
    {
      clave: "justificacion",
      titulo: "Justificación",
      que: "Nota libre con la causa del pico, la caída o el corte (válvula, ingreso a espacio confinado, calibración, equipo apagado…).",
      como: "Una hora fuera de límite queda «Justificar · pendiente» hasta que alguien la escribe. Se guarda por equipo, gas y hora, visible para todos.",
      para: "Convierte un número rojo en un evento con causa: es lo que pide una auditoría.",
    },
  ];
}

// ── ⓘ con explicación emergente ─────────────────────────────────────────────

function CuerpoTermino({ t }: { t: Termino }) {
  return (
    <div className="flex flex-col gap-1.5 text-[12px] leading-snug text-[var(--lg-on-surface)]">
      <div>{t.que}</div>
      {t.como && (
        <div className="text-[var(--lg-on-surface-variant)]">
          <span className="font-semibold uppercase tracking-wide text-[10px]">
            Aquí ·{" "}
          </span>
          {t.como}
        </div>
      )}
      {t.para && (
        <div className="text-[var(--lg-on-surface-variant)]">
          <span className="font-semibold uppercase tracking-wide text-[10px]">
            Para decidir ·{" "}
          </span>
          {t.para}
        </div>
      )}
    </div>
  );
}

const ANCHO = 320;

/**
 * Panel de ayuda abierto ahora mismo, si hay alguno. Abrir uno cierra el
 * anterior: si no, el panel queda tapado por el de al lado (los ⓘ de la
 * rejilla de KPIs están a pocos píxeles y el panel es más ancho que su celda).
 */
let idActivo: string | null = null;
let cerrarActivo: (() => void) | null = null;

/**
 * Ícono ⓘ junto a una etiqueta. Al pasar el cursor o hacer clic abre la
 * definición en un panel `fixed` (no lo recorta el scroll de la tabla ni el
 * borde de la rejilla; va en un portal para no anidarse en el <p> de la
 * etiqueta). Se cierra con Esc, clic fuera o al hacer scroll.
 */
export function Ayuda({ termino }: { termino: Termino }) {
  const [pos, setPos] = useState<{
    top: number;
    left: number;
    /** Clase del tema del que cuelga el ⓘ: el portal sale de su alcance. */
    tema: string;
  } | null>(null);
  // Con clic queda fijado (táctil / teclado); con solo hover se cierra al salir.
  const [fijado, setFijado] = useState(false);
  const boton = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const cierre = useRef<number | null>(null);
  const id = useId();
  const abierto = pos !== null;

  const cancelarCierre = () => {
    if (cierre.current !== null) {
      window.clearTimeout(cierre.current);
      cierre.current = null;
    }
  };
  const abrir = () => {
    cancelarCierre();
    // Un solo panel abierto a la vez: el de al lado se cierra al abrir este.
    if (idActivo !== null && idActivo !== id) cerrarActivo?.();
    const r = boton.current?.getBoundingClientRect();
    if (!r) return;
    const left = Math.max(
      8,
      Math.min(r.left - 8, window.innerWidth - ANCHO - 8),
    );
    idActivo = id;
    cerrarActivo = cerrar;
    // Los tokens --lg-* viven en .lumina-glass / .lumina-light; como el panel
    // se porta a <body> hay que llevarle la clase o queda sin fondo.
    const tema = boton.current?.closest(".lumina-light")
      ? "lumina-light"
      : "lumina-glass";
    setPos({ top: r.bottom + 6, left, tema });
  };
  const cerrar = useCallback(() => {
    cancelarCierre();
    if (idActivo === id) {
      idActivo = null;
      cerrarActivo = null;
    }
    setPos(null);
    setFijado(false);
  }, [id]);
  /** Cierre diferido: da tiempo a llevar el cursor del ⓘ al panel y volver. */
  const programarCierre = () => {
    if (fijado) return;
    cancelarCierre();
    cierre.current = window.setTimeout(cerrar, 140);
  };

  useEffect(() => cancelarCierre, []);

  useEffect(() => {
    if (!abierto) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && cerrar();
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!boton.current?.contains(t) && !panel.current?.contains(t)) cerrar();
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("mousedown", onDown);
    window.addEventListener("scroll", cerrar, true);
    window.addEventListener("resize", cerrar);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("scroll", cerrar, true);
      window.removeEventListener("resize", cerrar);
    };
  }, [abierto, cerrar]);

  return (
    <span
      className="relative inline-flex"
      onMouseEnter={() => (abierto ? cancelarCierre() : abrir())}
      onMouseLeave={programarCierre}
    >
      <button
        ref={boton}
        type="button"
        aria-label={`Qué significa ${termino.titulo}`}
        aria-expanded={abierto}
        aria-controls={id}
        onClick={() => {
          if (fijado) cerrar();
          else {
            abrir();
            setFijado(true);
          }
        }}
        onFocus={() => !abierto && abrir()}
        onBlur={() => !fijado && cerrar()}
        className="inline-flex rounded-full text-[var(--lg-on-surface-variant)] opacity-60 transition-opacity hover:opacity-100 focus:opacity-100 focus:outline-none"
      >
        <IconHelpCircle size={13} />
      </button>
      {abierto &&
        pos &&
        createPortal(
          <div
            ref={panel}
            id={id}
            onMouseEnter={cancelarCierre}
            onMouseLeave={programarCierre}
            role="tooltip"
            style={{ top: pos.top, left: pos.left, width: ANCHO }}
            className={`${pos.tema} fixed z-50 rounded-xl border border-[var(--lg-overlay-border-strong)] bg-[var(--lg-surface-container-high)] p-3 shadow-xl normal-case tracking-normal`}
          >
            <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--lg-on-surface-variant)]">
              {termino.titulo}
            </p>
            <CuerpoTermino t={termino} />
          </div>,
          document.body,
        )}
    </span>
  );
}

// ── Lista plegable completa ─────────────────────────────────────────────────

/** "¿Qué significa cada indicador?" plegado bajo una sección. */
export function Glosario({
  terminos,
  titulo = "¿Qué significa cada indicador?",
}: {
  terminos: Termino[];
  titulo?: string;
}) {
  return (
    <Colapsable
      titulo={
        <span className="inline-flex items-center gap-1.5">
          <IconHelpCircle size={14} />
          {titulo}
        </span>
      }
    >
      <dl className="grid gap-x-8 gap-y-4 md:grid-cols-2">
        {terminos.map((t) => (
          <div key={t.clave} className="min-w-0">
            <dt className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-[var(--lg-on-surface)]">
              {t.titulo}
            </dt>
            <dd>
              <CuerpoTermino t={t} />
            </dd>
          </div>
        ))}
      </dl>
    </Colapsable>
  );
}

// ── Contraste: lo explicado en reunión vs. lo que dice el archivo ────────────

/**
 * Término con dos lecturas: la que dio la ing. Jenny Zarate en la reunión del
 * 22-09-2026 y la que se comprobó abriendo el export. Donde no coinciden se
 * declara, en vez de elegir una en silencio: el módulo calcula con lo
 * verificado, pero el vocabulario con que se habla en mina es el de ella y hay
 * que poder traducir entre ambos.
 */
export interface TerminoContrastado {
  clave: string;
  titulo: string;
  /** Archivo o columna tal cual se llama en el export. */
  fuente?: string;
  /** Lo explicado en la reunión; `null` si el punto no se tocó. */
  jenny: React.ReactNode | null;
  /** Lo comprobado en el archivo. */
  archivo: React.ReactNode;
  /** En qué se contradicen y con qué se queda la pantalla. */
  discrepa?: React.ReactNode;
}

/** Los 5 exports de Blackline y el vocabulario que los rodea. */
export function terminosOrigenDatos(): TerminoContrastado[] {
  return [
    {
      clave: "deviceLog",
      titulo: "Device Log",
      fuente: "DeviceLog.xlsx",
      jenny: "«La data total»: todo lo que el equipo registró en la jornada.",
      archivo: (
        <>
          Formato ancho: un instante por fila y los sensores repartidos en
          columnas ({b("Sensor N Type")} / {b("Sensor N Reading")}). Es, junto
          al Device Report, el único que trae {b("Event Type")}, o sea las
          alarmas y el contexto de las ráfagas. Declara hasta 11 sensores aunque
          solo haya 3 conectados.
        </>
      ),
      discrepa:
        "No es el archivo más completo: no trae STEL Reading ni TWA Reading, así que la exposición acumulada no está aquí sino en el formato largo (STEL.xlsx). Por eso la pantalla no elige un archivo: importa los cinco y los fusiona por gas + equipo + instante + valor + unidad, y cada uno aporta lo que a los demás les falta.",
    },
    {
      clave: "promedio",
      titulo: "PROMEDIO",
      fuente: "PROMEDIO.xlsx",
      jenny: "«Los instantáneos»: la lectura puntual del sensor.",
      archivo: (
        <>
          Es una tabla dinámica de {b("Sensor Reading")} agrupada{" "}
          {b("por minuto")}: cada fila es el promedio de lo que ocurrió dentro
          de ese minuto. Aparte de eso solo aporta columnas de límite del
          equipo.
        </>
      ),
      discrepa:
        "Es lo contrario de un instantáneo, y el promedio por minuto aplasta las ráfagas de 10 s: el mínimo real de O₂ de 19.5 %vol aparece aquí como 19.55, es decir, dentro de lo seguro. La serie de la pantalla no sale de este archivo.",
    },
    {
      clave: "stel",
      titulo: "STEL",
      fuente: "STEL.xlsx",
      jenny: null,
      archivo: (
        <>
          Pese al nombre, es el export {b("más completo")} y el que alimenta la
          pantalla. Formato largo (una fila por lectura) con{" "}
          {b("Sensor Reading")}, {b("Peak Reading")}, {b("STEL Reading")},{" "}
          {b("TWA Reading")} y {b("Mode")}. Ojo: la unidad viene en{" "}
          {b("Sensor Units")}, no en «Units».
        </>
      ),
      discrepa:
        "El nombre sugiere que trae solo el STEL y es al revés: es el único con la lectura cruda y la exposición acumulada juntas. De aquí salen la serie, el pico y el STEL/TWA que calculó el propio equipo.",
    },
    {
      clave: "twa",
      titulo: "TWA",
      fuente: "TWA.xlsx",
      jenny: null,
      archivo: (
        <>
          Dinámica de {b("TWA Reading")}. No trae lectura instantánea, así que
          no puede dibujarse como serie: se importa únicamente por el{" "}
          {b("TWA Limit")} que declara el equipo. Si se sube solo, la pantalla
          lo explica en vez de dar error.
        </>
      ),
    },
    {
      clave: "deviceReport",
      titulo: "Device Report",
      fuente: "DATA <id>.xlsx",
      jenny: null,
      archivo: (
        <>
          Formato ancho como el Device Log, pero con otro vocabulario (
          {b("Sensor_N_Gas")} en vez de «Sensor N Type»). Es el único que trae
          la fila {b("Gas bump")}: gas patrón soplado al sensor para calibrarlo.
        </>
      ),
      discrepa:
        "El Gas bump se lee como una exposición altísima (H₂S 5.2 · SO₂ 6.6 el 24-08-2026 a las 05:59) sin serlo. Esas filas se marcan como prueba y quedan fuera de los KPIs, del gráfico y de las horas marcadas.",
    },
    {
      clave: "cadencia",
      titulo: "«Reporta cada 5 minutos»",
      jenny:
        "El detector transmite una lectura cada 5 min; es la cadencia con que se lee la consola.",
      archivo: (
        <>
          Cada ~5 min solo en modo normal. Baja a una lectura cada{" "}
          {b("10 segundos")} cuando hay alarma y también por{" "}
          {b("rastreo GPS con el equipo en movimiento")}: dos de las tres
          ráfagas del 24-08-2026 no tienen ninguna alarma asociada.
        </>
      ),
      discrepa:
        "Una malla fija de 5 min diluye los eventos que duran segundos. Por eso, además de la malla, la pantalla dibuja la lectura cruda tal cual la registró el equipo y cuenta las ráfagas aparte.",
    },
    {
      clave: "limitesEquipo",
      titulo: "Low / High Limit del export",
      jenny:
        "Vienen mal seteados de fábrica («tendrían que haber sido 10 y el otro 20»), nadie en mina los toca y ya pidió que los corrijan. Instrucción suya: no trabajar nunca con ellos, setear los límites aparte en la plataforma y conservar el original a la vista.",
      archivo: (
        <>
          El archivo confirma más que eso: el {b("High Limit")} es idéntico al{" "}
          {b("TWA Limit")} (H₂S 10, SO₂ 2) y el {b("Over Limit")} coincide en
          ambos. No son puntos de ajuste de alarma sino{" "}
          {b("límites de exposición mal etiquetados")}, y por eso el «low» de O₂
          sale 25 %vol, que es imposible.
        </>
      ),
    },
    {
      clave: "limitesNorma",
      titulo: "Los límites que sí usa la pantalla",
      jenny:
        "Salen del estándar de la mina, con dos niveles: alarma baja (punto de ajuste, donde se actúa) y alarma alta (evacuación de quien no lleve el EPP para permanecer en el área).",
      archivo: (
        <>
          Ningún export los trae: se sembraron de {b("SSOst0026 §6.1.5.A")} y
          son editables. El rango de O₂ (19.5–23.5 %vol) sale del Aire tipo D
          del mismo estándar. La excepción es el {b("LEL")} (10 / 20 %LEL), que
          no está en el estándar sino en la configuración de los detectores C1:
          lleva otra procedencia y así se declara en el editor de límites.
        </>
      ),
    },
    {
      clave: "reporteC1",
      titulo: "«Reporte de alarmas de equipos C1»",
      jenny:
        "Lo señaló como «el de alarma» cuando se le preguntó cuál de los dos archivos era el protocolo.",
      archivo: (
        <>
          No es un protocolo: es el reporte que hoy se arma a mano, o sea el{" "}
          {b("formato del entregable")} que la plataforma debe generar. Además
          viene de detectores {b("MSA ALTAIR 4X")}, una tercera familia con su
          propio vocabulario que este importador todavía no lee.
        </>
      ),
      discrepa:
        "El protocolo de actuación real es GCpr004 (planta de molibdeno) y todavía no lo tenemos: sin él, lo que la pantalla puede decir al saltar una alarma se queda en a quién avisar y cuándo, no en qué hacer.",
    },
  ];
}

const COL_JENNY = "Cómo lo explicó la ing. Jenny Zarate";
const COL_ARCHIVO = "Lo que dice el archivo";

const cabeceraCol =
  "text-[10px] font-semibold uppercase tracking-wide text-[var(--lg-on-surface-variant)]";

/**
 * Glosario de origen de datos, a dos columnas. Se pliega bajo la lista de
 * archivos importados: contesta "¿de dónde salió este número?" sin obligar a
 * abrir los .xlsx, y deja escrito dónde lo verificado contradice lo que se
 * explicó en la reunión.
 */
export function GlosarioOrigenes({
  terminos = terminosOrigenDatos(),
  abiertoInicial = false,
}: {
  terminos?: TerminoContrastado[];
  abiertoInicial?: boolean;
}) {
  const discrepancias = terminos.filter((t) => t.discrepa).length;
  return (
    <Colapsable
      abiertoInicial={abiertoInicial}
      titulo={
        <span className="inline-flex flex-wrap items-center gap-1.5">
          <IconHelpCircle size={14} />
          ¿Qué trae cada archivo del export?
          {discrepancias > 0 && (
            <Chip tono="ambar">{discrepancias} discrepancias</Chip>
          )}
        </span>
      }
    >
      <div className="flex flex-col gap-3 text-[12px] leading-snug">
        <p className="text-[var(--lg-on-surface-variant)]">
          Dos lecturas de lo mismo: cómo se explicó en la reunión del 22-09-2026
          y lo que se comprobó abriendo los archivos. La pantalla calcula con lo
          segundo; lo primero es el vocabulario con que se habla en mina.
        </p>
        <div className="hidden gap-8 md:grid md:grid-cols-2">
          <p className={cabeceraCol}>{COL_JENNY}</p>
          <p className={cabeceraCol}>{COL_ARCHIVO}</p>
        </div>
        <dl className="flex flex-col divide-y divide-[var(--lg-overlay-border)] border-t border-[var(--lg-overlay-border)]">
          {terminos.map((t) => (
            <div key={t.clave} className="py-3">
              <dt className="mb-1.5 flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--lg-on-surface)]">
                  {t.titulo}
                </span>
                {t.fuente && (
                  <code className="rounded bg-[var(--lg-overlay-medium)] px-1.5 py-0.5 text-[10px] text-[var(--lg-on-surface-variant)]">
                    {t.fuente}
                  </code>
                )}
                {t.discrepa && <Chip tono="ambar">Discrepa</Chip>}
              </dt>
              <dd className="grid gap-3 md:grid-cols-2 md:gap-8">
                <div className="text-[var(--lg-on-surface-variant)]">
                  <span className={`mr-1 md:hidden ${cabeceraCol}`}>
                    {COL_JENNY} ·
                  </span>
                  {t.jenny ?? (
                    <span className="italic">No se tocó en la reunión.</span>
                  )}
                </div>
                <div className="text-[var(--lg-on-surface)]">
                  <span className={`mr-1 md:hidden ${cabeceraCol}`}>
                    {COL_ARCHIVO} ·
                  </span>
                  {t.archivo}
                </div>
              </dd>
              {t.discrepa && (
                <div className="mt-2">
                  <Aviso tono="amber">{t.discrepa}</Aviso>
                </div>
              )}
            </div>
          ))}
        </dl>
      </div>
    </Colapsable>
  );
}
