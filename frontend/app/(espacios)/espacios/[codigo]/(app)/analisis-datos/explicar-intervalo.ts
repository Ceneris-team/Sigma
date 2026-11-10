import type { IntervaloDesglose } from "./bloques-alarmas";
import { fmtValor, gasLabel } from "./formato";

/**
 * El desglose de un bloque contado en frases cortas, para quien no conoce los
 * nombres que graba el detector: "Logged off" es que se apagó, "High
 * threshold detected" es que dio la alarma. Lo que no se reconoce se muestra
 * tal cual, entre comillas, para no inventar qué significa.
 */

/** Un instante de pared con segundos, en el formato del navegador. */
export type FormatoHora = (t: string) => string;

/**
 * Qué quiere decir cada evento de Blackline, en una frase que sigue a "a las
 * 6:08:26 …". El "High threshold" no dice el sentido: la caída del O₂ también
 * llega así, por eso se habla de "la alarma" y no de "alarma alta".
 */
const EVENTOS: Array<[RegExp, string]> = [
  [/^logged off$/i, "el detector se apagó"],
  [/^logged on$/i, "el detector se encendió"],
  [/^(high|low) threshold detected$/i, "el detector dio la alarma"],
  [/^(high|low) threshold ended$/i, "terminó la alarma"],
  [/^all sensor threshold events ended$/i, "terminaron todas las alarmas"],
  [/^secondary mode peak reading$/i, "anotó un pico en modo secundario (no es alarma)"],
  [/^peak reading$/i, "anotó el valor más extremo de la alarma"],
  [/^changed mode$/i, "cambió de modo de trabajo"],
  // Trabajador solo: el detector le pide cada cierto tiempo que confirme que
  // está bien, y él aprieta el botón.
  [
    /^check-?in$/i,
    "el trabajador confirmó que estaba bien (apretó el botón de «estoy bien»)",
  ],
  [
    /missed check-?in/i,
    "el trabajador no confirmó que estaba bien a tiempo (no apretó «estoy bien»)",
  ],
  [/fall/i, "detectó una posible caída del trabajador"],
  [/no.?motion/i, "detectó que el trabajador no se movía"],
  [/sos|panic/i, "el trabajador pidió ayuda (botón de emergencia)"],
  [/low battery/i, "avisó que le quedaba poca batería"],
  [/bump/i, "hizo la prueba de respuesta con gas patrón"],
  [/calibrat/i, "se calibró"],
];

function traducir(evento: string): string {
  const hit = EVENTOS.find(([re]) => re.test(evento.trim()));
  return hit ? hit[1] : `anotó «${evento}»`;
}

/** "6:39:24 y 6:39:28", "6:39:04, 6:39:14 y 6:39:24". */
function listaHoras(horas: string[]): string {
  if (horas.length <= 1) return horas.join("");
  return `${horas.slice(0, -1).join(", ")} y ${horas[horas.length - 1]}`;
}

const duracion = (seg: number) =>
  seg < 60 ? `${seg} s` : `${Math.floor(seg / 60)} min ${seg % 60} s`;

/** Las frases de un intervalo, en orden: qué se midió, qué pasó y qué anotó el detector. */
export function explicarIntervalo(
  d: IntervaloDesglose,
  hora: FormatoHora,
): string[] {
  const frases: string[] = [];
  const h = d.hueco;

  if (d.lecturas === 0) {
    frases.push(
      h
        ? h.apagado
          ? "No hay lecturas: el detector estaba apagado."
          : "No hay lecturas: el detector estaba encendido pero no grabó."
        : "No hay lecturas en estos 5 minutos.",
    );
  } else if (d.medido) {
    const unaSola = d.medido.desde === d.medido.hasta;
    // El silencio empieza o termina dentro del intervalo: se dice cuál.
    const seApaga = h && h.inicio >= d.inicio && h.inicio < d.fin;
    const vuelve = h && h.fin >= d.inicio && h.fin < d.fin;
    if (vuelve && seApaga)
      frases.push(
        `Midió poco: volvió a las ${hora(h.fin)} y se cortó de nuevo a las ${hora(h.inicio)}.`,
      );
    else if (vuelve)
      frases.push(
        `El detector volvió a medir a las ${hora(h.fin)}; antes no hay lecturas.`,
      );
    else if (seApaga)
      frases.push(
        `Midió hasta las ${hora(h.inicio)}; después no hay lecturas${h.apagado ? " porque el detector se apagó" : ""}.`,
      );
    else
      frases.push(
        unaSola
          ? `Una sola lectura, a las ${hora(d.medido.desde)}.`
          : `Midió de ${hora(d.medido.desde)} a ${hora(d.medido.hasta)}.`,
      );
  }

  for (const a of d.alarmas) {
    const verbo = a.sentido === "bajo" ? "bajó a" : "subió a";
    frases.push(
      `Alarma de ${gasLabel(a.gas)}: ${verbo} ${fmtValor(a.pico)} ${a.unidad} a las ${hora(a.picoEn)} (límite ${fmtValor(a.umbral)} ${a.unidad}) y duró ${duracion(a.duracionSeg)}.`,
    );
  }

  // El mismo evento varias veces seguidas ("Peak reading" a las 6:39:24 y a
  // las 6:39:28) va en una sola frase con sus horas.
  const porEvento = new Map<string, string[]>();
  for (const e of d.eventos) {
    const texto = traducir(e.evento);
    porEvento.set(texto, [...(porEvento.get(texto) ?? []), hora(e.t)]);
  }
  for (const [texto, horas] of porEvento) {
    // El apagado ya lo cuenta la frase de lo medido.
    if (texto === "el detector se apagó" && h?.apagado && d.lecturas > 0)
      continue;
    const t = `A las ${listaHoras(horas)} ${texto}.`;
    frases.push(t.charAt(0).toUpperCase() + t.slice(1));
  }
  // Una frase que acaba en una hora de 12 h ya termina en punto ("a. m."):
  // el punto final no se duplica.
  return frases.map((f) => f.replace(/\.{2,}$/, "."));
}
