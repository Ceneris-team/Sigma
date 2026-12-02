import { Injectable } from '@nestjs/common';
import {
  cadenciaHabitual,
  evaluarCalidad,
  STEL_COBERTURA_MIN,
  stelConfiable,
} from '../calidad-medicion';
import { CADENCIA_MIN } from '../analisis-datos-valores';
import { cruzaInferior, cruzaSuperior } from '../umbrales/analisis-datos-cruce';
import {
  factorJornada,
  horasReparto,
  JORNADA_NORMA_H,
  mapJornadaExposicion,
  type FilaJornadaExposicion,
} from './analisis-datos-jornada-twa';
import type {
  CalidadMedicion,
  Exposicion,
  JornadaExposicion,
  Umbral,
} from '../analisis-datos.contrato';

/** Ventana del STEL: 15 min móviles, como la define la norma. */
export const STEL_MIN = 15;

/** Tope de lecturas crudas que se devuelven para el gráfico. */
export const MAX_PUNTOS = 5000;

/** Gases que se evalúan por mínimo/máximo instantáneo, no por media de exposición. */
export const GASES_SIN_EXPOSICION = new Set(['O2', 'LEL']);

const SEG_CADENCIA = CADENCIA_MIN * 60;
const SEG_STEL = STEL_MIN * 60;

/**
 * Una lectura cruda de la serie, tal como sale de `gas_lecturas`: `t` es la
 * hora local (`YYYY-MM-DDTHH:mm:ss`), `s` la misma hora en segundos (para
 * restar instantes sin pasar por zonas horarias) y `v` el valor.
 */
export interface LecturaExposicion {
  t: string;
  s: number;
  v: number;
}

export interface OpcionesExposicion {
  gas: string;
  /** El umbral vigente, o el del escenario simulado (HU-18). */
  umbral: Umbral;
  /** HU-18: jornada simulada que sustituye a la medida. */
  horasSimuladas?: number | null;
}

/** Todo lo que la serie necesita del cálculo de exposición. */
export interface ResultadoExposicion {
  exposicion: Exposicion;
  jornadas: JornadaExposicion[];
  calidad: CalidadMedicion;
  /** El umbral con el límite de TWA ya ajustado al turno. */
  umbral: Umbral;
  /** El límite de TWA configurado, sin ajustar. */
  twaNorma: number | null;
  jornadaMin: number;
  jornadaHoras: number;
  horasReparto: number;
  factorJornada: number;
  puntos: Array<[string, number]>;
  media15: Array<[string, number]>;
  acumulado: Array<[string, number]>;
  tipoAcumulado: 'twa' | 'minimo' | 'maximo';
}

/** Una lectura con lo que se deriva de ella: el tiempo vigente y las medias. */
interface Paso {
  t: string;
  s: number;
  dia: string;
  v: number;
  /** El valor que entra en dosis y medias: los negativos son deriva, no gas. */
  vc: number;
  /** Segundos que estuvo vigente: hasta la siguiente del día, topado en la cadencia. */
  dt: number;
  media15: number | null;
  cob15: number;
}

/** Hora local `s` segundos → `YYYY-MM-DDTHH:mm:ss`, sin zona. */
function horaLocal(s: number): string {
  return new Date(s * 1000).toISOString().slice(0, 19);
}

const redondear = (v: number | null, d = 1) =>
  v === null ? 0 : Math.round(v * 10 ** d) / 10 ** d;

/** El primero de la lista según `antes`; a igualdad, el que ya iba primero. */
function primero<T>(lista: T[], antes: (a: T, b: T) => boolean): T | null {
  let mejor: T | null = null;
  for (const x of lista) if (mejor === null || antes(x, mejor)) mejor = x;
  return mejor;
}

/** Agrupa por día local conservando el orden. */
function porDia<T extends { dia: string }>(pasos: T[]): T[][] {
  const grupos: T[][] = [];
  for (const p of pasos) {
    const ultimo = grupos[grupos.length - 1];
    if (ultimo && ultimo[0].dia === p.dia) ultimo.push(p);
    else grupos.push([p]);
  }
  return grupos;
}

/**
 * Exposición a gases (HT-09): lo que se calcula sobre las lecturas crudas de
 * una serie —pico, mínimo, STEL, TWA de cada jornada, coberturas, el ajuste
 * del límite al turno y las curvas del gráfico— sin tocar la base de datos.
 * Las lecturas las trae `ExposicionRepositorio`.
 *
 * Es la misma regla que `cteIntervalos` + `sqlExposicion` +
 * `sqlTwaAcumulado` (que siguen en `analisis-datos-serie.ts` y
 * `analisis-datos-jornada-twa.ts` para el veredicto de jornadas y para las
 * pruebas de QA); `exposicion.paridad.spec.ts` comprueba que den lo mismo.
 */
@Injectable()
export class ExposicionGasesService {
  /**
   * Cuánto estuvo vigente cada lectura y la media de 15 min que la termina.
   *
   * - `dt`: hasta la siguiente lectura del mismo día, topado en la cadencia
   *   nominal (26 min apagado no son exposición sostenida); la última del día
   *   vale 0, o el TWA de un día cambiaría al consultar también el siguiente.
   * - `media15`: media de los últimos 15 min ponderada por tiempo, no por
   *   número de lecturas (en una ráfaga de 10 s pesarían 30 veces más), con
   *   la ventana cerrada en los dos extremos e incluyendo las lecturas del
   *   mismo instante. Su cobertura, `cob15`, es lo medido en esa ventana.
   */
  pasos(lecturas: LecturaExposicion[]): Paso[] {
    const orden = [...lecturas].sort((a, b) => a.s - b.s);
    const pasos: Paso[] = orden.map((l, i) => {
      const dia = l.t.slice(0, 10);
      const sig = orden[i + 1];
      return {
        t: l.t,
        s: l.s,
        dia,
        v: l.v,
        vc: Math.max(l.v, 0),
        dt:
          sig && sig.t.slice(0, 10) === dia
            ? Math.min(sig.s - l.s, SEG_CADENCIA)
            : 0,
        media15: null,
        cob15: 0,
      };
    });
    let desde = 0;
    for (let i = 0; i < pasos.length; i++) {
      const s = pasos[i].s;
      while (pasos[desde].s < s - SEG_STEL) desde++;
      let hasta = i;
      while (hasta + 1 < pasos.length && pasos[hasta + 1].s === s) hasta++;
      let dosis = 0;
      let medido = 0;
      for (let j = desde; j <= hasta; j++) {
        dosis += pasos[j].vc * pasos[j].dt;
        medido += pasos[j].dt;
      }
      pasos[i].media15 = medido === 0 ? null : dosis / medido;
      pasos[i].cob15 = Math.min(medido / 60, STEL_MIN);
    }
    return pasos;
  }

  /**
   * Una fila por día local: su dosis (lectura × tiempo vigente), lo medido,
   * de la primera a la última lectura y la cadencia habitual del detector.
   */
  jornadasMedidas(pasos: Paso[]): FilaJornadaExposicion[] {
    return porDia(pasos).map((dia) => {
      let dosis = 0;
      let medido = 0;
      for (const p of dia) {
        dosis += p.vc * p.dt;
        medido += p.dt;
      }
      const minutos = dia.slice(0, -1).map((p, i) => (dia[i + 1].s - p.s) / 60);
      return {
        fecha: dia[0].dia,
        inicio: dia[0].t,
        fin: dia[dia.length - 1].t,
        lecturas: dia.length,
        dosis,
        jornada_min: (dia[dia.length - 1].s - dia[0].s) / 60,
        cobertura_min: medido / 60,
        cadencia_min: cadenciaHabitual(minutos),
      };
    });
  }

  /**
   * El cuarto de hora de mayor media móvil, prefiriendo los que llegan a
   * `STEL_COBERTURA_MIN` medidos: con menos, un pico corto domina la media.
   */
  stel(pasos: Paso[]) {
    const mejor = primero(
      pasos.filter((p) => p.media15 !== null),
      (a, b) => {
        const ca = a.cob15 >= STEL_COBERTURA_MIN;
        const cb = b.cob15 >= STEL_COBERTURA_MIN;
        if (ca !== cb) return ca;
        return a.media15! > b.media15!;
      },
    );
    return mejor
      ? {
          valor: mejor.media15!,
          inicio: horaLocal(mejor.s - SEG_STEL),
          coberturaMin: mejor.cob15,
        }
      : null;
  }

  /**
   * Las métricas de la serie. Cada jornada usa su propia dosis, duración y
   * límite; el escalar `twa` es la jornada con mayor proporción de su límite
   * (o, sin TWA, la mejor cubierta) y de ella salen la jornada, el factor del
   * turno que se muestran. Los avisos incluyen todas las jornadas del rango.
   */
  calcular(
    lecturas: LecturaExposicion[],
    opciones: OpcionesExposicion,
  ): ResultadoExposicion {
    const { gas } = opciones;
    const horasSimuladas = opciones.horasSimuladas ?? null;
    const umbral: Umbral = { ...opciones.umbral };
    const aplicaExposicion = !GASES_SIN_EXPOSICION.has(gas);
    const pasos = this.pasos(lecturas);

    const jornadas = this.jornadasMedidas(pasos).map((d) =>
      mapJornadaExposicion(d, umbral.twa, aplicaExposicion, horasSimuladas),
    );
    // El escalar se conserva para clientes anteriores, como referencia explícita
    // a la jornada con mayor proporción de su propio límite, no a la suma del rango.
    const referencia =
      [...jornadas]
        .filter((d) => d.twa !== null)
        .sort(
          (a, b) =>
            (b.porcentajeDelLimite ?? b.twa ?? 0) -
            (a.porcentajeDelLimite ?? a.twa ?? 0),
        )[0] ??
      [...jornadas].sort((a, b) => b.coberturaMin - a.coberturaMin)[0];
    const jornadaMin = referencia?.jornadaMin ?? 0;
    const jornadaHoras = referencia?.jornadaHoras ?? 0;
    const calidadReferencia = referencia?.calidad ?? evaluarCalidad(0, 0, null);
    const calidad: CalidadMedicion = {
      ...calidadReferencia,
      // SS-19 / DEF-46: los escalares siguen siendo de la jornada de referencia;
      // los motivos no pueden ocultar los problemas de los demás días.
      motivos:
        jornadas.length > 1
          ? jornadas.flatMap((j) =>
              j.calidad.motivos.map((m) => `${j.fecha}: ${m}`),
            )
          : calidadReferencia.motivos,
    };

    const pico = primero(pasos, (a, b) => a.v > b.v);
    const minimo = primero(pasos, (a, b) => a.v < b.v);
    const stel = this.stel(pasos);
    const medido = pasos.reduce((suma, p) => suma + p.dt, 0);
    const exposicion: Exposicion = {
      pico: pico ? { valor: pico.v, hora: pico.t } : null,
      minimo: minimo ? { valor: minimo.v, hora: minimo.t } : null,
      stel:
        !calidad.indicadoresDisponibles || stel === null
          ? null
          : {
              valor: stel.valor,
              inicio: stel.inicio,
              coberturaMin: redondear(stel.coberturaMin),
              confiable:
                stelConfiable(stel.coberturaMin) && calidad.cadenciaAdecuada,
            },
      twa:
        !referencia || referencia.twa === null
          ? null
          : {
              valor: referencia.twa,
              fecha: referencia.fecha,
              coberturaMin: referencia.coberturaMin,
              confiable: referencia.confiable,
            },
      aplicaExposicion,
      lecturas: pasos.length,
      negativas: pasos.filter((p) => p.v < 0).length,
      coberturaMin: redondear(pasos.length ? medido / 60 : null),
      periodoMin: redondear(
        pasos.length ? (pasos[pasos.length - 1].s - pasos[0].s) / 60 : null,
      ),
    };

    // El límite de TWA viaja ya ajustado al turno, así que la pantalla compara
    // dos cosas que hablan de la misma jornada; `twaNorma` conserva el valor
    // configurado sin ajustar para mostrarlo y editarlo.
    const factor = aplicaExposicion ? factorJornada(jornadaHoras) : 1;
    const twaNorma = umbral.twa;
    if (factor !== 1 && umbral.twa !== null)
      umbral.twa = Math.round(umbral.twa * factor * 1000) / 1000;

    const tipoAcumulado = aplicaExposicion
      ? 'twa'
      : gas === 'LEL'
        ? 'maximo'
        : 'minimo';
    const trazos = this.trazos(pasos, {
      umbral,
      twaNorma,
      aplicaExposicion,
      tipoAcumulado,
      horasSimuladas,
    });
    const sinIndicadores = !calidad.indicadoresDisponibles && aplicaExposicion;
    return {
      exposicion,
      jornadas,
      calidad,
      umbral,
      twaNorma,
      jornadaMin,
      jornadaHoras,
      horasReparto: referencia?.horasReparto ?? horasReparto(0),
      factorJornada: factor,
      puntos: trazos.map((p): [string, number] => [p.t, p.v]),
      media15: sinIndicadores
        ? []
        : trazos
            .filter((p) => p.media15 !== null)
            .map((p): [string, number] => [p.t, p.media15!]),
      acumulado: sinIndicadores
        ? []
        : trazos
            .filter((p) => p.acum !== null)
            .map((p): [string, number] => [p.t, p.acum]),
      tipoAcumulado,
    };
  }

  /**
   * Cómo va la jornada lectura a lectura. En los gases de exposición, la dosis
   * acumulada del día repartida sobre la jornada de ESE día (de su primera a
   * su última lectura, nunca menos de 8 h), así cada curva acaba en el TWA de
   * su día; con una jornada simulada, todos sobre ella. En O₂ y LEL, el peor
   * valor visto hasta ese instante. Las lecturas del mismo instante comparten
   * valor.
   */
  acumulado(
    pasos: Paso[],
    tipo: 'twa' | 'minimo' | 'maximo',
    horasSimuladas: number | null = null,
  ): number[] {
    const acum: number[] = new Array<number>(pasos.length);
    if (tipo === 'twa') {
      let i = 0;
      for (const dia of porDia(pasos)) {
        const divisor =
          horasSimuladas !== null
            ? horasReparto(horasSimuladas * 60) * 3600
            : Math.max(
                dia[dia.length - 1].s - dia[0].s,
                JORNADA_NORMA_H * 3600,
              );
        let dosis = 0;
        for (let k = 0; k < dia.length; ) {
          let fin = k;
          while (fin + 1 < dia.length && dia[fin + 1].s === dia[k].s) fin++;
          for (let j = k; j <= fin; j++) dosis += dia[j].vc * dia[j].dt;
          for (let j = k; j <= fin; j++) acum[i + j] = dosis / divisor;
          k = fin + 1;
        }
        i += dia.length;
      }
      return acum;
    }
    let peor: number | null = null;
    for (let k = 0; k < pasos.length; ) {
      let fin = k;
      while (fin + 1 < pasos.length && pasos[fin + 1].s === pasos[k].s) fin++;
      for (let j = k; j <= fin; j++) {
        const v = pasos[j].v;
        peor =
          peor === null
            ? v
            : tipo === 'maximo'
              ? Math.max(peor, v)
              : Math.min(peor, v);
      }
      for (let j = k; j <= fin; j++) acum[j] = peor!;
      k = fin + 1;
    }
    return acum;
  }

  /**
   * Las lecturas que se dibujan, con su media de 15 min y su acumulado. Si
   * pasan de `MAX_PUNTOS` se recortan sin perder picos: se parten en tramos
   * de `paso` lecturas seguidas y de cada uno quedan la más alta y la más
   * baja, y lo mismo de la media de 15 min. Quedan siempre la primera y la
   * última, las de cada día y sus extremos, el instante en que el TWA llega a
   * su límite y —si no son demasiadas— todas las que cruzan un límite, porque
   * de ellas salen los puntos rojos.
   */
  trazos(
    pasos: Paso[],
    o: {
      umbral: Umbral;
      twaNorma: number | null;
      aplicaExposicion: boolean;
      tipoAcumulado: 'twa' | 'minimo' | 'maximo';
      horasSimuladas: number | null;
    },
  ): Array<{ t: string; v: number; media15: number | null; acum: number }> {
    const total = pasos.length;
    if (total === 0) return [];
    const acum = this.acumulado(pasos, o.tipoAcumulado, o.horasSimuladas);
    const paso = total <= MAX_PUNTOS ? 1 : Math.ceil((total * 4) / MAX_PUNTOS);
    const li = o.umbral.limiteInferior;
    const ls = o.umbral.limiteSuperior;
    const stel = o.umbral.stel;
    const cruza = (p: Paso) =>
      cruzaSuperior(p.v, ls) ||
      cruzaInferior(p.v, li) ||
      (o.aplicaExposicion && stel !== null
        ? cruzaSuperior(p.media15, stel)
        : cruzaSuperior(p.media15, ls) || cruzaInferior(p.media15, li));

    const guardar = new Set<number>([0, total - 1]);
    // Por día: primera, última, mínima, máxima y el cruce del límite de TWA.
    let base = 0;
    for (const dia of porDia(pasos)) {
      const indices = dia.map((_, k) => base + k);
      guardar.add(indices[0]).add(indices[indices.length - 1]);
      guardar.add(primero(indices, (a, b) => pasos[a].v < pasos[b].v)!);
      guardar.add(primero(indices, (a, b) => pasos[a].v > pasos[b].v)!);
      if (o.twaNorma !== null) {
        const horas =
          o.horasSimuladas ?? (dia[dia.length - 1].s - dia[0].s) / 3600;
        const limite =
          Math.round(o.twaNorma * factorJornada(horas) * 1000) / 1000;
        indices.forEach((i, k) => {
          const anterior = k === 0 ? null : acum[indices[k - 1]];
          if (acum[i] >= limite && (anterior === null || anterior < limite))
            guardar.add(i);
        });
      }
      base += dia.length;
    }
    // Por tramo: extremos de la lectura y de la media de 15 min.
    for (let inicio = 0; inicio < total; inicio += paso) {
      const indices: number[] = [];
      for (let i = inicio; i < Math.min(inicio + paso, total); i++)
        indices.push(i);
      guardar.add(primero(indices, (a, b) => pasos[a].v < pasos[b].v)!);
      guardar.add(primero(indices, (a, b) => pasos[a].v > pasos[b].v)!);
      const conMedia = indices.filter((i) => pasos[i].media15 !== null);
      if (conMedia.length) {
        guardar.add(
          primero(conMedia, (a, b) => pasos[a].media15! < pasos[b].media15!)!,
        );
        guardar.add(
          primero(conMedia, (a, b) => pasos[a].media15! > pasos[b].media15!)!,
        );
      } else {
        guardar.add(indices[0]);
      }
    }
    // Un sensor pegado fuera de rango semanas enteras no puede llenar el
    // gráfico: con más de MAX_PUNTOS cruces solo quedan los extremos.
    const cruces = pasos.map(cruza);
    if (cruces.filter(Boolean).length <= MAX_PUNTOS)
      cruces.forEach((c, i) => c && guardar.add(i));

    return [...guardar]
      .sort((a, b) => a - b)
      .map((i) => ({
        t: pasos[i].t,
        v: pasos[i].v,
        media15: pasos[i].media15,
        acum: acum[i],
      }));
  }
}
