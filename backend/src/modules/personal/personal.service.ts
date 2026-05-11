import { Injectable, Inject, NotFoundException } from '@nestjs/common';
import { desc, eq, isNotNull } from 'drizzle-orm';
import { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import * as schema from '../../db/schema';
import { personal } from '../../db/schema/auth';
import { emos, emosSyncLog } from '../../db/schema/emos';
import { DB } from '../../db/tokens';

export type EstadoEmo = 'vigente' | 'por_vencer' | 'vencido' | 'sin_emo';

export interface EmoPersonalItem {
  personalId: string;
  nombres: string;
  apellidos: string;
  dni: string;
  cargo: string | null;
  emoId: string | null;
  fechaEmision: string | null;
  fechaVencimiento: string | null;
  estadoAptitud: 'apto' | 'apto_con_restricciones' | 'no_apto' | null;
  estadoEmo: EstadoEmo;
  diasParaVencer: number | null;
  restricciones: string | null;
  vigente: boolean;
}

export interface EmosResumen {
  totalPersonal: number;
  aptosCampo: number;
  porVencer: number;
  vencidos: number;
  sinEmo: number;
  ultimaSincronizacion: string | null;
}

type PersonalRow = {
  id: string;
  dni: string;
  nombres: string;
  apellidos: string;
  cargo: string | null;
};

type EmoRow = {
  id: string;
  personalId: string;
  fechaEmision: string | null;
  fechaVencimiento: string | null;
  estadoAptitud: 'apto' | 'apto_con_restricciones' | 'no_apto';
  restricciones: string | null;
  vigente: boolean;
};

@Injectable()
export class PersonalService {
  constructor(
    @Inject(DB)
    private readonly db: PostgresJsDatabase<typeof schema>,
  ) {}

  calcularEstadoEmo(fechaVencimiento: string | null): EstadoEmo {
    if (!fechaVencimiento) return 'sin_emo';

    const hoy = new Date();
    hoy.setHours(0, 0, 0, 0);
    const vencimiento = new Date(fechaVencimiento + 'T00:00:00');
    const diffMs = vencimiento.getTime() - hoy.getTime();
    const diffDias = Math.ceil(diffMs / (1000 * 60 * 60 * 24));

    if (diffDias < 0) return 'vencido';
    if (diffDias <= 30) return 'por_vencer';
    return 'vigente';
  }

  private calcularDiasParaVencer(fechaVencimiento: string | null): number | null {
    if (!fechaVencimiento) return null;

    const hoy = new Date();
    hoy.setHours(0, 0, 0, 0);
    const vencimiento = new Date(fechaVencimiento + 'T00:00:00');
    const diffMs = vencimiento.getTime() - hoy.getTime();
    return Math.ceil(diffMs / (1000 * 60 * 60 * 24));
  }

  protected async fetchPersonalActivo(): Promise<PersonalRow[]> {
    return this.db
      .select({
        id: personal.id,
        dni: personal.dni,
        nombres: personal.nombres,
        apellidos: personal.apellidos,
        cargo: personal.cargo,
      })
      .from(personal)
      .where(eq(personal.activo, true))
      .orderBy(personal.apellidos, personal.nombres);
  }

  protected async fetchUltimosEmos(): Promise<EmoRow[]> {
    return this.db
      .select({
        id: emos.id,
        personalId: emos.personalId,
        fechaEmision: emos.fechaEmision,
        fechaVencimiento: emos.fechaVencimiento,
        estadoAptitud: emos.estadoAptitud,
        restricciones: emos.restricciones,
        vigente: emos.vigente,
      })
      .from(emos)
      .orderBy(emos.personalId, desc(emos.fechaVencimiento));
  }

  protected async fetchUltimaSincronizacion(): Promise<string | null> {
    const [ultimo] = await this.db
      .select({ finalizadoEn: emosSyncLog.finalizadoEn })
      .from(emosSyncLog)
      .where(isNotNull(emosSyncLog.finalizadoEn))
      .orderBy(desc(emosSyncLog.finalizadoEn))
      .limit(1);

    return ultimo?.finalizadoEn ?? null;
  }

  private buildLatestEmoMap(emosList: EmoRow[]): Map<string, EmoRow> {
    const map = new Map<string, EmoRow>();
    for (const emo of emosList) {
      if (!map.has(emo.personalId)) {
        map.set(emo.personalId, emo);
      }
    }
    return map;
  }

  private buildItem(p: PersonalRow, emo?: EmoRow | null): EmoPersonalItem {
    const fechaVencimiento = emo?.fechaVencimiento ?? null;
    const estadoEmo = this.calcularEstadoEmo(fechaVencimiento);

    return {
      personalId: p.id,
      nombres: p.nombres,
      apellidos: p.apellidos,
      dni: p.dni,
      cargo: p.cargo,
      emoId: emo?.id ?? null,
      fechaEmision: emo?.fechaEmision ?? null,
      fechaVencimiento,
      estadoAptitud: emo?.estadoAptitud ?? null,
      estadoEmo,
      diasParaVencer: this.calcularDiasParaVencer(fechaVencimiento),
      restricciones: emo?.restricciones ?? null,
      vigente: emo?.vigente ?? false,
    };
  }

  async getEmosPersonal(): Promise<EmoPersonalItem[]> {
    console.log('[SIGMA:Personal] Consultando EMOs del personal activo');

    const [personalList, emosList] = await Promise.all([
      this.fetchPersonalActivo(),
      this.fetchUltimosEmos(),
    ]);

    const latestEmoMap = this.buildLatestEmoMap(emosList);
    return personalList.map((p) => this.buildItem(p, latestEmoMap.get(p.id)));
  }

  async getEmoPersonal(id: string): Promise<EmoPersonalItem> {
    console.log(`[SIGMA:Personal] Consultando EMO del trabajador ${id}`);

    const [persona] = await this.db
      .select({
        id: personal.id,
        dni: personal.dni,
        nombres: personal.nombres,
        apellidos: personal.apellidos,
        cargo: personal.cargo,
      })
      .from(personal)
      .where(eq(personal.id, id))
      .limit(1);

    if (!persona) {
      throw new NotFoundException(`Trabajador con ID ${id} no encontrado.`);
    }

    const [ultimoEmo] = await this.db
      .select({
        id: emos.id,
        personalId: emos.personalId,
        fechaEmision: emos.fechaEmision,
        fechaVencimiento: emos.fechaVencimiento,
        estadoAptitud: emos.estadoAptitud,
        restricciones: emos.restricciones,
        vigente: emos.vigente,
      })
      .from(emos)
      .where(eq(emos.personalId, id))
      .orderBy(desc(emos.fechaVencimiento))
      .limit(1);

    return this.buildItem(persona, ultimoEmo ?? null);
  }

  async getEmosResumen(): Promise<EmosResumen> {
    console.log('[SIGMA:Personal] Generando resumen de EMOs');

    const [items, ultimaSincronizacion] = await Promise.all([
      this.getEmosPersonal(),
      this.fetchUltimaSincronizacion(),
    ]);

    return {
      totalPersonal: items.length,
      aptosCampo: items.filter(
        (i) =>
          (i.estadoAptitud === 'apto' || i.estadoAptitud === 'apto_con_restricciones') &&
          i.estadoEmo === 'vigente',
      ).length,
      porVencer: items.filter((i) => i.estadoEmo === 'por_vencer').length,
      vencidos: items.filter((i) => i.estadoEmo === 'vencido').length,
      sinEmo: items.filter((i) => i.estadoEmo === 'sin_emo').length,
      ultimaSincronizacion,
    };
  }
}
