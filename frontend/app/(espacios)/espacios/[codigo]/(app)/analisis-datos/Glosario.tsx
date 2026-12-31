"use client";

import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { posicionAyuda } from "@/lib/posicion-ayuda";
import { createPortal } from "react-dom";
import { IconChartLine, IconHelpCircle } from "@tabler/icons-react";
import type { Serie } from "@/modules/monitoreo/analisis-datos.api";
import { ORIGEN, fmtMinutos, fmtValor, gasLabel } from "./formato";
import { irAGrafico } from "./destacar";
import { ID_GRAFICO_COMBINADO, idGraficoTrazo } from "./grafico-exposicion";
import { Aviso, Chip, Colapsable } from "./ui";
import { nombreSigla } from "./siglas";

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
  const twa = serie.exposicion.twa;
  return [
    {
      clave: "pico",
      titulo: "Pico",
      que: "La lectura más alta del periodo, con su fecha y hora. Dato crudo, sin promediar.",
      como:
        serie.umbral.limiteSuperior === null
          ? "Sin límite superior definido no puede marcarse en rojo (Configurar límites)."
          : `Se pinta en rojo si llega al límite superior (${fmtValor(serie.umbral.limiteSuperior)} ${u}) o lo pasa.`,
      para: "El peor momento del periodo: el primer dato a justificar.",
    },
    {
      clave: "minimo",
      titulo: "Mínimo",
      que: "La lectura más baja del periodo, con su hora. También cruda.",
      como:
        serie.umbral.limiteInferior === null
          ? "Sin límite inferior definido no puede marcarse en rojo (Configurar límites)."
          : `Se pinta en rojo si baja hasta el límite inferior (${fmtValor(serie.umbral.limiteInferior)} ${u}) o por debajo.`,
      para:
        serie.gas === "O2"
          ? "En O₂ el riesgo es la falta: bajo 19,5 %vol el aire deja de ser respirable. Aquí manda el mínimo, no el pico."
          : "Un mínimo negativo suele ser deriva de cero del sensor, no una condición real.",
    },
    {
      clave: "stel",
      titulo: nombreSigla("STEL"),
      que: (
        <>
          El indicador muestra el promedio medido; se compara con el límite
          STEL. {b("Short-Term Exposure Limit")}: máximo promedio admisible en{" "}
          {b("15 minutos")} seguidos. Protege de efectos agudos (irritación,
          mareo) y no debe superarse en todo el turno.
        </>
      ),
      como: inst
        ? `No aplica a ${gas}: se evalúa por mínimo y máximo instantáneo. Un promedio de 15 min taparía el minuto inseguro.`
        : `Se toman los 15 min seguidos de mayor promedio, pesando cada lectura por el tiempo que estuvo vigente (así una ráfaga de lecturas cada 10 s no pesa más que una de 5 min). Confiable con al menos 10 de los 15 min medidos; si no, se avisa «cobertura insuficiente».`,
      para: "Si supera el STEL del gas (Configurar límites), hay riesgo agudo: intervenir la fuente o el acceso.",
    },
    {
      clave: "twa",
      titulo: nombreSigla("TWA"),
      que: (
        <>
          {b("Time-Weighted Average")}: el promedio de la jornada, la «dosis»
          del turno. El límite de referencia (D.S. 015-2005-SA, ACGIH) está
          escrito sobre {b("8 horas")}; si el turno duró más, el límite baja en
          proporción (factor de Brief &amp; Scala): son más horas respirando y
          menos horas para eliminarlo.
        </>
      ),
      como: inst ? (
        `No aplica a ${gas}, por lo mismo que el STEL.`
      ) : (
        <>
          Se toma el día de mayor dosis y se reparte entre las horas que ese día
          tuvo lecturas, no entre la primera y la última: un corte no es
          jornada.
          {twa && serie.jornadaMin - twa.coberturaMin >= 1 && (
            <>
              {" "}
              Aquí: {b(fmtMinutos(twa.coberturaMin))} con lecturas, de las{" "}
              {fmtMinutos(serie.jornadaMin)} entre la primera y la última.
            </>
          )}{" "}
          Con menos de 8 h se reparte igual sobre 8 h. Confiable con al menos 6
          h medidas; con menos, solo orientativo.
        </>
      ),
      para: "Delata exposición acumulada del turno aunque ningún pico haya sido alto.",
    },
    {
      clave: "cobertura",
      titulo: "Cobertura",
      que: "Qué parte de las jornadas consultadas tiene tiempo medido. No incluye el descanso entre días; sí incluye las interrupciones dentro de cada jornada.",
      como: "100 % significa que el registro está cubierto, no que su duración baste para confiar en el TWA. Para ese promedio se requieren al menos 360 min medidos por jornada y una cadencia adecuada. Bajo 50 % se avisa de la falta de lecturas.",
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
      que:
        // Con mínimo y máximo (O₂) las rayas se llaman así, no «Acción».
        serie.umbral.limiteInferior !== null ? (
          <>
            En {u}. {b("Mínimo")} y {b("Máximo")}: entre los dos la atmósfera es
            segura para {gas}; al tocar uno suena el detector y hay que actuar.
            Son los de la norma y las únicas rayas del gráfico principal.
          </>
        ) : (
          <>
            Dos niveles de la norma, en {u}. {b("Acción")}: alarma baja; dentro
            de sus cotas la atmósfera es segura para {gas} y al cruzarla hay que
            actuar. {b("Evacuación")}: alarma alta; se retira a quien no lleve
            el EPP del área. Son las únicas rayas del gráfico principal.
          </>
        ),
      como: (
        <>
          Salen de los límites vigentes de este programa
          {serie.umbral.fuenteNorma ? ` (${serie.umbral.fuenteNorma})` : ""}. El
          nivel de acción define el rojo de toda la pantalla. Se editan en
          Configuración, para todo el espacio con «Configurar límites», junto
          con el STEL, el TWA y el umbral de cambio. Los límites que trae
          grabados el equipo en el export los consultan los usuarios autorizados
          para configurar en Configuración, en «Límites del equipo». Si no
          tienes acceso, solicita esta información al responsable del espacio.
          {serie.umbral.fuenteNorma === null &&
            " La fuente de estos valores está pendiente de registrar."}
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
      como: `3/${n} = solo tres bloques con dato. Cada bloque vale el promedio de sus lecturas. Bajo 15 min medidos, la fila se marca «Baja cobertura».`,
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
export function Ayuda({
  termino,
  children,
}: {
  termino: Termino;
  /**
   * Disparador propio en lugar del ⓘ: el texto mismo, subrayado con puntos
   * (así se leen las siglas). Sin él se pinta el ⓘ de siempre.
   */
  children?: React.ReactNode;
}) {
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

  // Medir el contenido real antes de pintar: una ayuda larga puede necesitar
  // abrirse por arriba y desplazarse por dentro, sin salirse de la pantalla.
  useLayoutEffect(() => {
    if (!pos || !panel.current || !boton.current) return;
    const elemento = panel.current;
    const colocar = () => {
      if (!boton.current) return;
      const vv = window.visualViewport;
      const vista = {
        width: vv?.width ?? window.innerWidth,
        height: vv?.height ?? window.innerHeight,
        left: vv?.offsetLeft ?? 0,
        top: vv?.offsetTop ?? 0,
      };
      elemento.style.width = `${Math.max(1, Math.min(ANCHO, vista.width - 16))}px`;
      const calculada = posicionAyuda(
        boton.current.getBoundingClientRect(),
        {
          width: elemento.getBoundingClientRect().width,
          height: elemento.scrollHeight + 2,
        },
        vista,
      );
      Object.assign(elemento.style, {
        top: `${calculada.top}px`,
        left: `${calculada.left}px`,
        width: `${calculada.width}px`,
        maxHeight: `${calculada.maxHeight}px`,
      });
      elemento.dataset.lado = calculada.lado;
    };
    colocar();
    const observador = new ResizeObserver(colocar);
    observador.observe(elemento);
    window.addEventListener("resize", colocar);
    window.visualViewport?.addEventListener("resize", colocar);
    window.visualViewport?.addEventListener("scroll", colocar);
    return () => {
      observador.disconnect();
      window.removeEventListener("resize", colocar);
      window.visualViewport?.removeEventListener("resize", colocar);
      window.visualViewport?.removeEventListener("scroll", colocar);
    };
  }, [pos]);

  useEffect(() => {
    if (!abierto) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && cerrar();
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!boton.current?.contains(t) && !panel.current?.contains(t)) cerrar();
    };
    const onScroll = (e: Event) => {
      // Desplazar una explicación larga no debe cerrar la propia ayuda.
      if (e.target instanceof Node && panel.current?.contains(e.target)) return;
      cerrar();
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("mousedown", onDown);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [abierto, cerrar]);

  return (
    <span
      className={children ? "relative inline" : "relative inline-flex"}
      onMouseEnter={() => (abierto ? cancelarCierre() : abrir())}
      onMouseLeave={programarCierre}
    >
      <button
        ref={boton}
        type="button"
        aria-label={children ? undefined : `Qué significa ${termino.titulo}`}
        aria-expanded={abierto}
        aria-controls={id}
        aria-describedby={abierto ? id : undefined}
        onClick={() => {
          if (fijado) cerrar();
          else {
            abrir();
            setFijado(true);
          }
        }}
        onFocus={() => !abierto && abrir()}
        onBlur={() => !fijado && cerrar()}
        className={
          children
            ? "inline cursor-help text-left [font:inherit] [letter-spacing:inherit] [text-transform:inherit] underline decoration-dotted decoration-1 underline-offset-[3px] focus:outline-none focus-visible:rounded-sm focus-visible:ring-1 focus-visible:ring-current"
            : "inline-flex rounded-full text-[var(--lg-on-surface-variant)] opacity-60 transition-opacity hover:opacity-100 focus:opacity-100 focus:outline-none"
        }
      >
        {children ?? <IconHelpCircle size={13} />}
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
            style={{
              top: pos.top,
              left: pos.left,
              width: ANCHO,
              maxWidth: "calc(100vw - 16px)",
              overflowY: "auto",
              overflowWrap: "anywhere",
              overscrollBehavior: "contain",
            }}
            tabIndex={0}
            className={`${pos.tema} fixed z-[200] rounded-xl border border-[var(--lg-overlay-border-strong)] bg-[var(--lg-surface-container-high)] p-3 shadow-xl normal-case tracking-normal`}
          >
            <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--lg-on-surface-variant)]">
              {termino.titulo}
            </p>
            <CuerpoTermino t={termino} />
          </div>,
          document.getElementById('operacion-portales') ?? document.body,
        )}
    </span>
  );
}

// ── Origen de los datos: qué trae cada archivo del export ───────────────────

/**
 * Un archivo del export (o un concepto que lo rodea) explicado para quien usa
 * la pantalla. Antes iba a dos columnas —lo dicho en la reunión con la mina
 * frente a lo comprobado en el archivo— y se leía como notas del desarrollo:
 * obligaba a alguien a explicar qué era cada columna. Ahora dice solo qué
 * trae y, si hace falta, qué tener en cuenta.
 */
export interface TerminoOrigen {
  clave: string;
  titulo: string;
  /** Archivo o columna tal cual se llama en el export. */
  fuente?: string;
  /** Qué trae y para qué lo usa la pantalla. */
  trae: React.ReactNode;
  /** Lo que conviene saber para no malinterpretarlo. */
  ojo?: React.ReactNode;
}

/** Los 5 exports de Blackline y el vocabulario que los rodea. */
export function terminosOrigenDatos(): TerminoOrigen[] {
  return [
    {
      clave: "stel",
      titulo: "STEL",
      fuente: "STEL.xlsx",
      trae: (
        <>
          Pese al nombre, es el archivo {b("más completo")} y el que alimenta
          los gráficos: una fila por lectura con {b("Sensor Reading")} (la
          lectura del sensor), {b("Peak Reading")} (el pico que marcó el
          equipo), {b("STEL Reading")} y {b("TWA Reading")} (la exposición que
          calculó el propio detector).
        </>
      ),
    },
    {
      clave: "deviceLog",
      titulo: "Device Log",
      fuente: "DeviceLog.xlsx",
      trae: (
        <>
          Un instante por fila, con todos los sensores del equipo en columnas.
          Trae el {b("Event Type")}: cuándo empezó y terminó cada alarma y por
          qué el detector empezó a grabar más seguido.
        </>
      ),
      ojo: "No trae la exposición acumulada (STEL y TWA): esa está en STEL.xlsx. Por eso al importar es obligatorio junto con el STEL y el Device Report: la plataforma los combina y cada uno aporta lo que a los otros les falta, sin duplicar lecturas.",
    },
    {
      clave: "deviceReport",
      titulo: "Device Report",
      fuente: "DATA <id>.xlsx",
      trae: (
        <>
          Parecido al Device Log. Es el único que trae las filas {b("Gas bump")}
          : la prueba en que se sopla gas patrón al sensor para comprobar que
          responde.
        </>
      ),
      ojo: "Un Gas bump parece una exposición altísima y no lo es. La plataforma lo marca como «bump test» y lo deja fuera de los picos, del STEL, del TWA y de las alarmas.",
    },
    {
      clave: "promedio",
      titulo: "PROMEDIO",
      fuente: "PROMEDIO.xlsx",
      trae: (
        <>
          Las lecturas {b("promediadas por minuto")} y los límites que tiene
          configurados el equipo.
        </>
      ),
      ojo: "Al promediar por minuto se suavizan los picos cortos (un O₂ de 19,5 %vol puede aparecer como 19,55). Por eso los gráficos no salen de este archivo sino de la lectura real.",
    },
    {
      clave: "twa",
      titulo: "TWA",
      fuente: "TWA.xlsx",
      trae: (
        <>
          La exposición acumulada que calculó el equipo y su {b("TWA Limit")}.
          No trae la lectura del sensor, así que por sí solo no alcanza para
          dibujar un gráfico.
        </>
      ),
    },
    {
      clave: "limitesEquipo",
      titulo: "Low / High Limit del export",
      trae: (
        <>
          Los límites que trae grabados el detector. No son los niveles de
          alarma: el {b("High Limit")} coincide con el límite TWA, y por eso el
          «Low» de O₂ sale 25 %vol, que es imposible.
        </>
      ),
      ojo: "La plataforma no los usa para decidir si hubo peligro. Los muestra al lado de los límites vigentes, con un botón para adoptarlos si alguna vez vienen bien configurados.",
    },
    {
      clave: "limitesNorma",
      titulo: "Los límites que usa la plataforma",
      trae: (
        <>
          Se configuran por programa, con dos niveles: {b("alarma baja")} (donde
          se actúa) y {b("alarma alta")} (evacuación). La fuente y los valores
          de cada gas aparecen junto al gráfico y pueden ser editados por quien
          tenga permiso.
        </>
      ),
    },
  ];
}

/**
 * Glosario de origen de datos. Se pliega bajo la lista de archivos
 * importados: contesta "¿de dónde salió este número?" sin obligar a abrir los
 * .xlsx.
 */
export function GlosarioOrigenes({
  terminos = terminosOrigenDatos(),
  abiertoInicial = false,
}: {
  terminos?: TerminoOrigen[];
  abiertoInicial?: boolean;
}) {
  return (
    <Colapsable
      abiertoInicial={abiertoInicial}
      titulo={
        <span className="inline-flex items-center gap-1.5">
          <IconHelpCircle size={14} />
          ¿Qué trae cada archivo del export?
        </span>
      }
    >
      <dl className="flex flex-col divide-y divide-[var(--lg-overlay-border)] border-t border-[var(--lg-overlay-border)] text-[12px] leading-snug">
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
            </dt>
            <dd className="text-[var(--lg-on-surface)]">{t.trae}</dd>
            {t.ojo && (
              <dd className="mt-2">
                <Aviso tono="info">{t.ojo}</Aviso>
              </dd>
            )}
          </div>
        ))}
      </dl>
    </Colapsable>
  );
}

// ── Preguntas frecuentes ─────────────────────────────────────────────────────

interface Pregunta {
  clave: string;
  pregunta: string;
  respuesta: React.ReactNode;
  /**
   * El gráfico de exposición donde se ve lo que dice la respuesta. La
   * explicación convence más cuando se puede ir a mirarla en los datos.
   */
  graficos?: Array<{ id: string; nombre: string }>;
  /** Qué mirar en esos gráficos, en una frase. */
  queVer?: string;
}

/**
 * Las dudas que salen al presentar el módulo, en las palabras en que se
 * preguntan. Salen de la reunión con Sigma del 24-09-2026: el cliente no
 * cuestiona el STEL ni el TWA sino el muestreo ("si es cada 5 minutos, ¿qué
 * pasa en el minuto 1?", "¿qué pasa con los 2 minutos que pasan de 15?"). La
 * meta es que la pantalla las conteste sin que nadie tenga que explicarla.
 */
export function preguntasFrecuentes(): Pregunta[] {
  return [
    {
      clave: "entrePuntos",
      pregunta:
        "El detector graba cada 5 minutos. Si hay una fuga en el minuto 1, ¿la veo o espero al minuto 5?",
      respuesta: (
        <>
          La ves. Los 5 minutos son el ritmo con que el detector graba cuando
          todo está normal, no el ritmo con que mide: el sensor mide sin parar.
          Si el gas cruza el nivel de alarma en el minuto 1, el equipo{" "}
          {b("alarma en ese instante")} y graba la alarma como un evento aparte,
          con su hora exacta al segundo y el valor que alcanzó, sin esperar al
          siguiente punto de 5 minutos. Ese evento viene en el export y la
          plataforma lo dibuja como punto rojo. Lo que no queda grabado son las
          variaciones entre dos puntos que no llegaron a alarmar.
        </>
      ),
      graficos: [
        { id: idGraficoTrazo("lectura"), nombre: "Lectura instantánea" },
        { id: ID_GRAFICO_COMBINADO, nombre: "Los tres juntos" },
      ],
      queVer:
        "cada lectura que tocó o cruzó el límite sale como punto rojo en su segundo exacto, sin esperar al siguiente punto de 5 minutos. Pasa el cursor sobre el punto para ver la hora y el valor.",
    },
    {
      clave: "minutosSobrantes",
      pregunta:
        "Si la medición no cierra justo en 5, 10 o 15 minutos (por ejemplo, dura 17), ¿se pierden los minutos que sobran?",
      respuesta: (
        <>
          No. La plataforma no corta la jornada en bloques fijos de 0–15,
          15–30…: usa {b("todas las lecturas")} con su hora real, aunque no
          lleguen exactamente cada 5 minutos. El STEL es una ventana de 15
          minutos que se desliza lectura a lectura, así que los minutos 15 a 17
          entran en las ventanas que los contienen, y el TWA suma todo lo que
          grabó el detector. Si una ventana tiene menos de 10 minutos medidos,
          se avisa «cobertura insuficiente» en vez de dar un número que no se
          sostiene.
        </>
      ),
      graficos: [
        { id: idGraficoTrazo("media15"), nombre: "Media móvil de 15 min" },
        { id: ID_GRAFICO_COMBINADO, nombre: "Los tres juntos" },
      ],
      queVer:
        "la curva de la media móvil de 15 min avanza lectura a lectura, sin escalones cada 15 minutos: ningún tramo medido queda fuera de la cuenta.",
    },
    {
      clave: "huecos",
      pregunta:
        "¿Por qué hay franjas grises con una línea punteada en el gráfico?",
      respuesta: (
        <>
          Son {b("tramos de más de 10 minutos sin ninguna lectura")} en ninguno
          de los archivos subidos. Lo más común es que el detector se haya
          apagado y vuelto a encender en la jornada. En esos minutos no se sabe
          qué concentración hubo: la línea medida se corta y una{" "}
          {b("línea gris punteada")} une los dos extremos solo para dar
          continuidad. No es una medición, no supone que el valor se mantuvo y
          ese tramo no entra en el STEL ni en el TWA. Ojo: un archivo suelto
          puede tener sus propios huecos sin que la jornada los tenga. El Device
          Log, por ejemplo, deja tramos de 10 a 30 minutos sin filas que el
          STEL.xlsx cubre con una lectura cada 5 minutos; como la línea ahí sí
          es medida, no sale franja gris, y {b("«Comparar orígenes»")} dice qué
          archivo tiene cada hueco y cuál lo cubre. Debajo del gráfico sale cada
          tramo sin lecturas con su hora y cuánto duró. Conviene preguntarle al
          trabajador qué hacía en ese horario y anotarlo en la justificación de
          la hora.
        </>
      ),
    },
    {
      clave: "rafagas",
      pregunta: "¿Por qué a veces hay lecturas cada 10 segundos?",
      respuesta: (
        <>
          El detector graba una lectura cada 5 minutos, pero mientras un gas se
          acerca a su límite pasa a {b("una cada 10 segundos")} y vuelve a 5
          minutos cuando se aleja. En la jornada revisada pasó tres veces,
          siempre con el O₂ en 19.9 o menos, y solo una llegó a alarma. No
          depende de moverse: el trabajador recorrió 3 km en vehículo con
          lecturas cada 5 minutos. Un tramo así no es por sí solo peligro: el
          peligro lo marcan los puntos rojos.
        </>
      ),
    },
    {
      clave: "tocarLimite",
      pregunta: "Si la lectura quedó justo en el límite, ¿cuenta como peligro?",
      respuesta:
        "Sí. El detector alarma en ese mismo valor, así que tocar el límite ya se marca en rojo, igual que pasarlo.",
    },
    {
      clave: "deviceLog",
      pregunta:
        "¿Tengo que entrar a la plataforma de Blackline o revisar el Device Log de cada equipo?",
      respuesta: (
        <>
          No. Se descargan los {b("5 archivos del export")} de cada equipo y se
          adjuntan aquí, cada uno en su casilla: STEL, Device Log y Device
          Report son obligatorios; Promedio y TWA, opcionales. Se pueden subir
          varios equipos a la vez. La plataforma los combina, detecta las
          alarmas y calcula el STEL y el TWA sola. Abrir la consola de Blackline
          solo sirve para descargar los archivos.
        </>
      ),
    },
    {
      clave: "alarmas",
      pregunta:
        "En el registro de la jornada, ¿cuándo son dos alarmas y no una?",
      respuesta: (
        <>
          Si el gas vuelve a tocar o cruzar el límite {b("10 minutos o menos")}{" "}
          después de la vez anterior, es la misma alarma: el gas está oscilando
          alrededor del límite. Si pasan {b("más de 10 minutos")}, es otra, con
          su propia hora y su propia justificación. Por ejemplo, si el O₂ baja a
          19.5 a las 06:39 y otra vez a las 06:45, es una sola alarma; si la
          segunda vez es a las 07:00, son dos. Esos 10 minutos no son lo que
          duró la alarma: eso sale en su tarjeta, desde la primera lectura que
          tocó el límite hasta la primera que ya volvió.
        </>
      ),
    },
    {
      clave: "trabajador",
      pregunta:
        "En el registro de la jornada, ¿a quién pongo como «Trabajador»?",
      respuesta:
        "A la persona que llevó puesto el detector durante el turno; no hace falta que sea un monitorista. «Acompañante» es opcional: solo se llena si alguien más estuvo con ella en el área.",
    },
    {
      clave: "horas",
      pregunta:
        "Si corrijo la hora de inicio o de fin de la jornada, ¿cambian los resultados?",
      respuesta:
        "No. Esas horas son lo que se declara en el informe. Los gráficos, las alarmas, el STEL y el TWA se calculan siempre con todo lo que grabó el detector, desde que se encendió hasta que se apagó.",
    },
    {
      clave: "limites",
      pregunta: "¿Por qué no se usan los límites que trae el equipo?",
      respuesta:
        "El archivo puede traer límites del detector que no corresponden a la evaluación del programa. La plataforma evalúa las lecturas con los límites vigentes configurados en este espacio. Los usuarios autorizados para configurar pueden consultar los valores originales del detector en Configuración, en «Límites del equipo». Si no tienes acceso, solicita esta información al responsable del espacio. Los gráficos, la tabla y el informe usan los límites vigentes del programa. Los usuarios con permiso pueden registrar sus valores y su fuente en Configuración; los valores originales del detector se conservan sin cambios.",
    },
  ];
}

function idPregunta(clave: string): string {
  return `pregunta-${clave}`;
}

export function PreguntasFrecuentes({
  abiertoInicial = false,
  conGraficos = false,
  sinPuntosRojos = false,
  alIrAGrafico,
}: {
  abiertoInicial?: boolean;
  /** Si los gráficos de exposición están en pantalla y se puede saltar a ellos. */
  conGraficos?: boolean;
  /**
   * El gas en pantalla no tocó su límite. Se dice al llegar al gráfico: si no,
   * se busca el punto rojo que promete la respuesta y no aparece.
   */
  sinPuntosRojos?: boolean;
  /** HU-06: desde el panel lateral de ayuda, cerrarlo antes de saltar al gráfico. */
  alIrAGrafico?: () => void;
}) {
  const queVerAhora = (p: Pregunta) =>
    p.clave === "entrePuntos" && sinPuntosRojos
      ? `${p.queVer} En este gas y rango ninguna lectura llegó al límite, así que no hay puntos rojos: la curva sin ellos es la confirmación de que no hubo alarma.`
      : p.queVer!;
  return (
    <Colapsable
      abiertoInicial={abiertoInicial}
      titulo={
        <span className="inline-flex items-center gap-1.5">
          <IconHelpCircle size={14} />
          Preguntas frecuentes
        </span>
      }
    >
      <dl className="flex flex-col divide-y divide-[var(--lg-overlay-border)] border-t border-[var(--lg-overlay-border)] text-[12px] leading-snug">
        {preguntasFrecuentes().map((p) => (
          <div
            key={p.clave}
            id={idPregunta(p.clave)}
            className="scroll-mt-4 py-3"
          >
            <dt className="mb-1 font-semibold text-[var(--lg-on-surface)]">
              {p.pregunta}
            </dt>
            <dd className="leading-relaxed text-[var(--lg-on-surface-variant)]">
              {p.respuesta}
              {p.graficos && p.queVer && (
                <span className="mt-1.5 block">
                  Se puede apreciar en{" "}
                  {p.graficos.length === 1 ? "el gráfico" : "los gráficos"}{" "}
                  {p.graficos.map((g, i) => (
                    <span key={g.id}>
                      {i > 0 && (i === p.graficos!.length - 1 ? " y " : ", ")}
                      {b(`«${g.nombre}»`)}
                    </span>
                  ))}
                  : {p.queVer}
                </span>
              )}
              {p.graficos && p.queVer && conGraficos && (
                <span className="mt-1.5 flex flex-wrap gap-2">
                  {p.graficos.map((g) => (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => {
                        alIrAGrafico?.();
                        irAGrafico(g.id, queVerAhora(p), idPregunta(p.clave));
                      }}
                      className="inline-flex items-center gap-1 rounded-md border border-emerald-500/40 px-2 py-0.5 text-[12px] text-emerald-700 transition-colors hover:bg-emerald-500/10 dark:text-emerald-300"
                    >
                      <IconChartLine size={14} />
                      Ver en «{g.nombre}»
                    </button>
                  ))}
                </span>
              )}
            </dd>
          </div>
        ))}
      </dl>
    </Colapsable>
  );
}
