/**
 * HT-34-T01: motor en memoria para cuando no hay `REDIS_URL` (desarrollo,
 * pruebas, el servidor actual con pm2 hasta que tenga Redis).
 *
 * Mismas reglas que el de BullMQ —reintentos con backoff exponencial,
 * `ErrorPermanente` sin reintento, cola de fallos, idempotencia por id— pero
 * NO es durable: un reinicio del proceso pierde lo pendiente. Por eso se
 * avisa al arrancar y producción debe configurar Redis.
 */
import { Logger } from '@nestjs/common';
import { ConfigColaTrabajos, esperaReintento } from './cola-trabajos.config';
import {
  ErrorPermanente,
  EstadoTrabajo,
  MotorCola,
  OpcionesEncolado,
  ProcesadorTrabajo,
  SobreTrabajo,
  TrabajoEncolado,
  TrabajoFallido,
} from './cola-trabajos.tipos';

interface Registro {
  estado: EstadoTrabajo;
  sobre: SobreTrabajo;
  opciones: Required<OpcionesEncolado>;
  terminadoEnMs: number | null;
}

export class MotorEnLinea implements MotorCola {
  readonly modo = 'en-linea' as const;
  private readonly logger = new Logger('ColaTrabajos');
  private readonly registros = new Map<string, Registro>();
  private readonly fallidos = new Map<string, TrabajoFallido>();
  private readonly listos: string[] = [];
  private readonly temporizadores = new Set<NodeJS.Timeout>();
  private ejecutar?: ProcesadorTrabajo;
  private activos = 0;
  private cerrado = false;
  /** Promesas en curso, para que `cerrar()` y las pruebas puedan esperarlas. */
  private readonly enCurso = new Set<Promise<void>>();

  constructor(private readonly config: ConfigColaTrabajos) {}

  iniciar(ejecutar: ProcesadorTrabajo): Promise<void> {
    this.ejecutar = ejecutar;
    return Promise.resolve();
  }

  encolar(
    id: string,
    sobre: SobreTrabajo,
    opciones: Required<OpcionesEncolado>,
  ): Promise<TrabajoEncolado> {
    this.purgar();
    if (this.registros.has(id))
      return Promise.resolve({ id, modo: this.modo, nuevo: false });
    this.registros.set(id, {
      sobre,
      opciones,
      terminadoEnMs: null,
      estado: {
        id,
        tipo: sobre.tipo,
        programaId: sobre.programaId,
        usuarioId: sobre.usuarioId,
        estado: 'en_espera',
        avance: 0,
        intentosHechos: 0,
        intentosMaximos: opciones.intentos,
        error: null,
        resultado: null,
        creadoEn: new Date(),
        terminadoEn: null,
      },
    });
    this.programar(id, opciones.retrasoMs);
    return Promise.resolve({ id, modo: this.modo, nuevo: true });
  }

  estado(id: string): Promise<EstadoTrabajo | null> {
    const r = this.registros.get(id);
    return Promise.resolve(r ? { ...r.estado } : null);
  }

  listarFallidos(limite: number): Promise<TrabajoFallido[]> {
    const lista = [...this.fallidos.values()]
      .sort((a, b) => b.fallidoEn.getTime() - a.fallidoEn.getTime())
      .slice(0, limite);
    return Promise.resolve(lista);
  }

  reintentarFallido(id: string): Promise<TrabajoEncolado | null> {
    const fallido = this.fallidos.get(id);
    if (!fallido) return Promise.resolve(null);
    this.fallidos.delete(id);
    const r = this.registros.get(id);
    if (r) {
      Object.assign(r.estado, {
        estado: 'en_espera',
        intentosHechos: 0,
        error: null,
        avance: 0,
        terminadoEn: null,
      });
      r.terminadoEnMs = null;
      this.programar(id, 0);
      return Promise.resolve({ id, modo: this.modo, nuevo: true });
    }
    return this.encolar(id, fallido.sobre, {
      intentos: this.config.intentos,
      esperaBaseMs: this.config.esperaBaseMs,
      retrasoMs: 0,
    });
  }

  async cerrar(): Promise<void> {
    this.cerrado = true;
    for (const t of this.temporizadores) clearTimeout(t);
    this.temporizadores.clear();
    await Promise.allSettled([...this.enCurso]);
  }

  /** Solo pruebas: espera a que no quede nada corriendo ni programado. */
  async esperarInactividad(): Promise<void> {
    while (
      this.enCurso.size ||
      this.temporizadores.size ||
      this.listos.length
    ) {
      await Promise.race([
        ...this.enCurso,
        new Promise((r) => setTimeout(r, 5)),
      ]);
    }
  }

  private programar(id: string, retrasoMs: number): void {
    if (this.cerrado) return;
    const t = setTimeout(() => {
      this.temporizadores.delete(t);
      this.listos.push(id);
      this.despachar();
    }, retrasoMs);
    this.temporizadores.add(t);
  }

  private despachar(): void {
    while (
      !this.cerrado &&
      this.activos < this.config.concurrencia &&
      this.listos.length
    ) {
      const id = this.listos.shift()!;
      this.activos++;
      const p = this.correr(id).finally(() => {
        this.activos--;
        this.enCurso.delete(p);
        this.despachar();
      });
      this.enCurso.add(p);
    }
  }

  private async correr(id: string): Promise<void> {
    const r = this.registros.get(id);
    if (!r || !this.ejecutar) return;
    const e = r.estado;
    e.estado = 'activo';
    try {
      const resultado = await this.ejecutar(r.sobre, {
        id,
        intento: e.intentosHechos + 1,
        intentosMaximos: e.intentosMaximos,
        actualizarAvance: (p) => {
          e.avance = Math.max(0, Math.min(100, Math.round(p)));
          return Promise.resolve();
        },
      });
      e.intentosHechos++;
      Object.assign(e, {
        estado: 'completado',
        avance: 100,
        resultado,
        error: null,
      });
      this.terminar(r);
    } catch (err) {
      e.intentosHechos++;
      const error = err instanceof Error ? err : new Error(String(err));
      e.error = error.message;
      const permanente = error instanceof ErrorPermanente;
      if (!permanente && e.intentosHechos < e.intentosMaximos) {
        e.estado = 'reintentando';
        this.programar(
          id,
          esperaReintento(r.opciones.esperaBaseMs, e.intentosHechos),
        );
        return;
      }
      e.estado = 'fallido';
      this.terminar(r);
      this.fallidos.set(id, {
        id,
        sobre: r.sobre,
        error: error.message,
        intentosHechos: e.intentosHechos,
        permanente,
        fallidoEn: new Date(),
      });
      this.logger.warn(
        `Trabajo ${id} (${r.sobre.tipo}) a la cola de fallos tras ${e.intentosHechos} intento(s): ${error.message}`,
      );
    }
  }

  private terminar(r: Registro): void {
    r.terminadoEnMs = Date.now();
    r.estado.terminadoEn = new Date(r.terminadoEnMs);
  }

  /** Misma retención que en Redis, para que la memoria no crezca sin límite. */
  private purgar(): void {
    const ahora = Date.now();
    for (const [id, r] of this.registros) {
      if (r.terminadoEnMs === null) continue;
      const limite =
        r.estado.estado === 'completado'
          ? this.config.retencionCompletadosSeg
          : this.config.retencionFallidosSeg;
      if (ahora - r.terminadoEnMs > limite * 1000) this.registros.delete(id);
    }
    for (const [id, f] of this.fallidos) {
      if (
        ahora - f.fallidoEn.getTime() >
        this.config.retencionFallidosSeg * 1000
      )
        this.fallidos.delete(id);
    }
  }
}
