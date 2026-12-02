import { Inject, Injectable } from '@nestjs/common';
import { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import * as schema from '../../../db/schema';
import { DB } from '../../../db/tokens';
import {
  sqlAgrupacionJornadas,
  type ConsultaAgrupacionJornadas,
  type GrupoJornada,
} from './agrupacion-jornadas';
import type { ProgramaPeticion } from '../programa-peticion';
import { AnalisisDatosJornada } from './analisis-datos-jornada';
import {
  consultarJornadas,
  type JornadasVeredicto,
  type ParamsJornadas,
} from './analisis-datos-veredicto';
import type {
  AlarmasRango,
  GuardarJustificacionAlarmaInput,
  GuardarJustificacionInput,
  GuardarRegistroSeguridadInput,
  JornadaSeguridad,
  Justificacion,
  JustificacionAlarma,
  ParamsAlarmasRango,
  ParamsSeguridad,
  RegistroSeguridad,
} from '../analisis-datos.contrato';

/**
 * Jornadas (HT-09): el veredicto de conformidad de cada jornada
 * (`analisis-datos-veredicto.ts`), los episodios de alarma por rango
 * (`analisis-datos-alarmas.ts`) y lo que la persona registra sobre la jornada
 * —justificaciones y registro de seguridad— (`analisis-datos-jornada.ts`).
 */
@Injectable()
export class JornadasGasesService {
  async agrupadas(
    programa: ProgramaPeticion,
    params: ConsultaAgrupacionJornadas,
  ): Promise<GrupoJornada[]> {
    return [
      ...(await this.db.execute<GrupoJornada>(
        sqlAgrupacionJornadas(await programa(), params),
      )),
    ];
  }
  constructor(
    @Inject(DB) private readonly db: PostgresJsDatabase<typeof schema>,
  ) {}

  private get registro(): AnalisisDatosJornada {
    return new AnalisisDatosJornada(this.db);
  }

  /** HU-08: las jornadas del espacio con su estado de conformidad. */
  async jornadas(
    programa: ProgramaPeticion,
    params: ParamsJornadas,
  ): Promise<JornadasVeredicto> {
    return consultarJornadas(this.db, await programa(), params);
  }

  async seguridad(
    programa: ProgramaPeticion,
    params: ParamsSeguridad,
  ): Promise<JornadaSeguridad[]> {
    return this.registro.seguridad(await programa(), params);
  }

  async alarmasRango(
    programa: ProgramaPeticion,
    params: ParamsAlarmasRango,
  ): Promise<AlarmasRango> {
    return this.registro.alarmasRango(await programa(), params);
  }

  async guardarJustificacion(
    programa: ProgramaPeticion,
    input: GuardarJustificacionInput,
    usuarioId: string | null,
  ): Promise<Justificacion> {
    return this.registro.guardarJustificacion(
      await programa(),
      input,
      usuarioId,
    );
  }

  async guardarJustificacionAlarma(
    programa: ProgramaPeticion,
    input: GuardarJustificacionAlarmaInput,
    usuarioId: string | null,
  ): Promise<JustificacionAlarma> {
    return this.registro.guardarJustificacionAlarma(
      await programa(),
      input,
      usuarioId,
    );
  }

  async guardarRegistroSeguridad(
    programa: ProgramaPeticion,
    input: GuardarRegistroSeguridadInput,
    usuarioId: string | null,
  ): Promise<RegistroSeguridad> {
    return this.registro.guardarRegistroSeguridad(
      await programa(),
      input,
      usuarioId,
    );
  }
}
