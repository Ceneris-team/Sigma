"use client";

import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { IconHelpCircle } from "@tabler/icons-react";
import type { Serie } from "@/modules/monitoreo/analisis-datos.api";
import { ORIGEN, fmtValor, gasLabel } from "./formato";
import { Chip, Colapsable } from "./ui";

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
      que: `Lectura más alta de todo el periodo, tal cual la registró el equipo (dato crudo, sin promediar), con la fecha y hora en que ocurrió.`,
      como:
        serie.umbral.limiteSuperior === null
          ? "Sin límite superior definido no puede marcarse en rojo (Editar límites)."
          : `Se pinta en rojo si supera el límite superior (${fmtValor(serie.umbral.limiteSuperior)} ${u}).`,
      para: "Responde «¿cuál fue el peor momento y cuándo?». Es el primer dato a justificar cuando hay una excedencia.",
    },
    {
      clave: "minimo",
      titulo: "Mínimo",
      que: "Lectura más baja del periodo, también cruda, con su hora.",
      como:
        serie.umbral.limiteInferior === null
          ? "Sin límite inferior definido no puede marcarse en rojo (Editar límites)."
          : `Se pinta en rojo si cae por debajo del límite inferior (${fmtValor(serie.umbral.limiteInferior)} ${u}).`,
      para:
        serie.gas === "O2"
          ? "En O₂ el peligro es la deficiencia: bajo 19,5 %vol la atmósfera ya no es respirable, por eso aquí importa más el mínimo que el pico."
          : "Un mínimo negativo o muy por debajo de lo normal suele indicar deriva de cero del sensor (necesita calibración), no una condición real.",
    },
    {
      clave: "stel",
      titulo: "STEL · 15 min",
      que: (
        <>
          {b("Short-Term Exposure Limit")}: concentración promedio a la que un
          trabajador puede exponerse durante {b("15 minutos")} sin efectos
          agudos (irritación, mareo). No debe superarse en ningún momento del
          turno.
        </>
      ),
      como: inst
        ? `No aplica a ${gas}: se evalúa por mínimo y máximo instantáneo, porque un promedio de 15 min taparía el minuto en que la atmósfera dejó de ser segura.`
        : `Se toma el cuarto de hora (3 intervalos de ${serie.cadenciaMin} min) con mayor promedio del periodo. Es confiable si tuvo al menos 10 de los 15 min con lectura; si no, se avisa «cobertura insuficiente».`,
      para: "Compara contra el STEL del gas (Editar límites). Si lo supera hay riesgo de efecto agudo y corresponde intervenir la fuente o el acceso.",
    },
    {
      clave: "twa",
      titulo: "TWA · 8 h",
      que: (
        <>
          {b("Time-Weighted Average")}: promedio ponderado en el tiempo para una
          jornada de {b("8 horas")}. Es la «dosis» del turno: lo que en promedio
          respira el trabajador. Es el límite de exposición ocupacional de
          referencia (D.S. 015-2005-SA en Perú, ACGIH).
        </>
      ),
      como: inst
        ? `No aplica a ${gas} por la misma razón que el STEL.`
        : "Se toma el día con mayor promedio del periodo. Es confiable con al menos 6 h medidas ese día; con menos, es solo orientativo.",
      para: "Si se acerca o supera el TWA del gas, la exposición acumulada del turno es el problema, aunque ningún pico aislado haya sido alto.",
    },
    {
      clave: "cobertura",
      titulo: "Cobertura",
      que: `Porcentaje de los intervalos de ${serie.cadenciaMin} min del periodo que tienen al menos una lectura.`,
      como: "100 % = el equipo midió sin cortes entre la primera y la última lectura. Debajo de 50 % se avisa «muestreo irregular».",
      para: "Dice cuánto se puede confiar en el resto de números: con baja cobertura el STEL y el TWA se calculan solo sobre lo medido y una excedencia pudo quedar sin registrar.",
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
      como: `Fuera de límite: alguna lectura de la hora quedó bajo el mínimo o sobre el máximo. Inflexión: el promedio de la hora cambió ${fmtValor(serie.umbral.umbralCambio)} ${u} o más respecto a la hora anterior (umbral de cambio, editable).`,
      para: "Las primeras son excedencias y deben justificarse; las segundas son cambios bruscos que conviene explicar (apertura de válvula, ingreso a un espacio, calibración).",
    },
    {
      clave: "limites",
      titulo: "Límites",
      que: `Cotas inferior y superior del gas en ${u}: entre ellas la atmósfera se considera segura para ${gas}.`,
      como: "Definen el rojo en toda la pantalla (KPIs, gráfico, tabla y alerta). Se editan aquí y aplican a todo el espacio; junto con ellos se guardan el STEL, el TWA y el umbral de cambio.",
      para: "Deben coincidir con el estándar interno o la norma que use el área; si están vacíos, la pantalla no puede marcar excedencias.",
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
      que: "Cada fila es una hora de reloj del detector: la fila 14:00 reúne todas las lecturas registradas entre 14:00:00 y 14:59:59. No se eligen ni se filtran lecturas; se agrupan por la hora en que ocurrieron.",
      como: "Si la fila es parcial, debajo de la hora se indica «medido hh:mm–hh:mm»: la primera y la última lectura reales de esa hora. Una fila «Sin medición · N h» marca cuántas horas seguidas no hubo dato.",
    },
    {
      clave: "lecturas",
      titulo: "Lect.",
      que: "Cuántas lecturas registró el equipo dentro de esa hora. Es un conteo, no una selección: si hay 15 es porque el equipo grabó 15 veces en esa hora.",
      como: `El ${ORIGEN[serie.origen].nombre} graba cada ${ORIGEN[serie.origen].cadenciaMin} min, así que una hora completa trae ${60 / ORIGEN[serie.origen].cadenciaMin} lecturas. Menos que eso significa que empezó o terminó de medir dentro de esa hora, o que se apagó un rato (p. ej. 15 lecturas = midió solo de 14:45 a 14:59).`,
    },
    {
      clave: "intervalos",
      titulo: "Interv.",
      que: `La hora se divide en ${n} bloques fijos de ${serie.cadenciaMin} min (hh:00, hh:05, … hh:55). Interv. dice cuántos de esos ${n} bloques recibieron al menos una lectura.`,
      como: `3/12 = solo hubo lecturas en 3 bloques (p. ej. 14:45, 14:50 y 14:55, porque el equipo empezó a las 14:45); 8/12 = midió hasta el bloque de las 15:35 y luego se cortó. Cada bloque vale el promedio de sus lecturas y es el punto que se ve en el gráfico «Cada 5 min». Con menos de 15 min medidos la fila se marca «Baja cobertura».`,
      para: "Es la cobertura de esa hora: con pocos bloques, mín/prom/máx describen solo esos minutos, no la hora entera.",
    },
    {
      clave: "minPromMax",
      titulo: "Mín · Prom · Máx",
      que: `Menor, promedio y mayor concentración de la hora en ${u}, calculados sobre las lecturas que realmente hubo en esa hora (las que cuenta Lect.).`,
      como: "Mín y Máx son lecturas reales del equipo (la más baja y la más alta de la hora), con su valor tal cual se registró. Prom es el promedio de los bloques de 5 min con dato. Por eso el valor de un bloque en el gráfico (p. ej. 21.07) puede diferir un poco del Prom de la hora (21.06). Mín se pinta en rojo si queda bajo el límite inferior; Máx, si supera el superior.",
      para: "El rango mín–máx dice qué tan estable fue la hora: si es amplio, hubo un evento puntual aunque el promedio se vea normal.",
    },
    {
      clave: "delta",
      titulo: "Δ",
      que: "Diferencia del promedio de la hora respecto al promedio de la hora anterior (↗ sube, ↘ baja).",
      como: `«Inicio» en la primera hora del rango, que no tiene con qué compararse. Si |Δ| ≥ ${fmtValor(serie.umbral.umbralCambio)} ${u} la hora se marca como Inflexión.`,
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
              alguna lectura de la hora cruzó el límite inferior / superior.
              Excedencia: requiere justificación.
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
      que: "Nota libre sobre lo que pasó en esa hora: la causa del pico, de la caída o del corte de datos (apertura de válvula, ingreso a espacio confinado, calibración, falla del sensor, equipo apagado…).",
      como: "Las horas fuera de límite aparecen como «Justificar · pendiente» hasta que alguien registra la nota. Se guarda por equipo, gas y hora, y queda visible para todos.",
      para: "Es la trazabilidad de la excedencia: convierte un número rojo en un evento con causa conocida, que es lo que pide una auditoría o una investigación de incidente.",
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
 * Ícono ⓘ junto a una etiqueta. Al pasar el cursor o hacer clic abre la
 * definición en un panel `fixed` (no lo recorta el scroll de la tabla ni el
 * borde de la rejilla; va en un portal para no anidarse en el <p> de la
 * etiqueta). Se cierra con Esc, clic fuera o al hacer scroll.
 */
export function Ayuda({ termino }: { termino: Termino }) {
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  // Con clic queda fijado (táctil / teclado); con solo hover se cierra al salir.
  const [fijado, setFijado] = useState(false);
  const boton = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const id = useId();
  const abierto = pos !== null;

  const abrir = () => {
    const r = boton.current?.getBoundingClientRect();
    if (!r) return;
    const left = Math.max(
      8,
      Math.min(r.left - 8, window.innerWidth - ANCHO - 8),
    );
    setPos({ top: r.bottom + 6, left });
  };
  const cerrar = () => {
    setPos(null);
    setFijado(false);
  };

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
  }, [abierto]);

  return (
    <span
      className="relative inline-flex"
      onMouseEnter={() => !abierto && abrir()}
      onMouseLeave={() => !fijado && cerrar()}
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
            onMouseEnter={() => setFijado(true)}
            role="tooltip"
            style={{ top: pos.top, left: pos.left, width: ANCHO }}
            className="fixed z-50 rounded-xl border border-[var(--lg-overlay-border-strong)] bg-[var(--lg-surface-container-high)] p-3 shadow-xl normal-case tracking-normal"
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
