import { Inject, Injectable } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import { PostgresJsDatabase } from 'drizzle-orm/postgres-js';

import { rolComplementario, rolesEfectivos } from '../../common/roles-hibridos';
import * as schema from '../../db/schema';
import { roles, usuarios } from '../../db/schema/auth';
import { programaModulos, programaRolModulos } from '../../db/schema/configuracion';
import { ComplementosGasesService, MODULO_GASES } from './complementos-gases.service';
import { programas } from '../../db/schema/proyectos';
import { organizaciones } from '../../db/schema/organizaciones';
import { modulos, moduloDependencias } from '../../db/schema/configuracion';
import { modulosEfectivos, permitidosDelPlan } from './politica-modulos';
import { DB } from '../../db/tokens';

/** Corto a propósito: si falla una invalidación, un módulo apagado tarda esto en cerrarse. */
const CACHE_TTL_MS = 30_000;

/**
 * Módulos efectivos de cada programa y contrato de tenant/plan (sin caché de autorización), y los que
 * cada rol tiene ocultos en él (`programa_rol_modulos.visible = false`),
 * estos últimos cacheados en memoria para el `ModuloActivoGuard`, que los consulta en CADA
 * petición a un endpoint con @RequiereModulo. Los cambios del panel
 * (fijarModulos / cambiarModulo / fijarRolesModulos) llaman a `invalidar` y
 * se notan en la siguiente petición.
 */
@Injectable()
export class ModulosActivosService {
  private readonly cache = new Map<string, { claves: Set<string>; en: number }>();
  private readonly enCurso = new Map<string, Promise<Set<string>>>();

  constructor(
    @Inject(DB) private readonly db: PostgresJsDatabase<typeof schema>,
    private readonly complementosGases: ComplementosGasesService,
  ) {}

  async activos(programaId: string, requeridos?: string[], escrituraGases = false): Promise<Set<string>> {
    const activos = await this.cargarActivos(programaId);
    activos.delete(MODULO_GASES);
    if (requeridos && !requeridos.includes(MODULO_GASES)) return activos;
    const acceso = await this.accesoGases(programaId);
    if (acceso === 'completo' || (acceso === 'solo_lectura' && !escrituraGases)) {
      activos.add(MODULO_GASES);
    }
    return activos;
  }

  async accesoGases(programaId: string) {
    const accesos = await this.complementosGases.accesosPorEspacio([programaId]);
    return accesos.get(programaId) ?? 'sin_acceso';
  }

  /**
   * Módulos que el rol tiene OCULTOS en el programa (HT-03). Solo cuenta una
   * fila explícita con `visible = false`: un módulo sin fila para el rol (p. ej.
   * `subproyectos`, que no sale en el menú) no se le restringe.
   */
  async ocultos(programaId: string, rolNombre: string): Promise<Set<string>> {
    return this.cacheado(`ocultos|${programaId}|${rolNombre}`, () => this.cargarOcultos(programaId, rolNombre));
  }

  /**
   * Rol con el que trabaja ahora el usuario: el complementario si tiene un
   * híbrido vigente. Se lee de la BD en cada llamada (sin caché), porque el
   * préstamo tiene que notarse al momento; ver common/roles-hibridos.
   */
  async rolEfectivo(usuarioId: string, rolNombre: string): Promise<string> {
    if (!rolComplementario(rolNombre)) return rolNombre;
    const [fila] = await this.db
      .select({ hibrido: usuarios.hibrido, expira: usuarios.hibridoExpiraEn })
      .from(usuarios)
      .where(eq(usuarios.id, usuarioId))
      .limit(1);
    const vigente = !!fila?.hibrido && !(fila.expira && new Date(fila.expira) <= new Date());
    return rolesEfectivos(rolNombre, vigente)[0];
  }

  invalidar(programaId?: string): void {
    if (!programaId) {
      this.cache.clear();
      return;
    }
    for (const clave of this.cache.keys()) {
      if (clave.split('|')[1] === programaId) this.cache.delete(clave);
    }
  }

  private async cacheado(clave: string, cargar: () => Promise<Set<string>>): Promise<Set<string>> {
    const guardado = this.cache.get(clave);
    if (guardado && Date.now() - guardado.en < CACHE_TTL_MS) return guardado.claves;

    let carga = this.enCurso.get(clave);
    if (!carga) {
      carga = cargar()
        .then((claves) => {
          this.cache.set(clave, { claves, en: Date.now() });
          return claves;
        })
        .finally(() => this.enCurso.delete(clave));
      this.enCurso.set(clave, carga);
    }
    return carga;
  }

  private async cargarActivos(programaId: string): Promise<Set<string>> {
    const [filas, catalogo, deps, [organizacion]] = await Promise.all([
      this.db.select({ clave: programaModulos.moduloClave }).from(programaModulos)
        .where(and(eq(programaModulos.programaId, programaId), eq(programaModulos.activo, true))),
      this.db.select({ clave: modulos.clave, esCore: modulos.esCore }).from(modulos),
      this.db.select().from(moduloDependencias),
      this.db.select({ plan: organizaciones.plan, configuracion: organizaciones.configuracion })
        .from(programas).innerJoin(organizaciones, eq(organizaciones.id, programas.tenantId))
        .where(eq(programas.id, programaId)).limit(1),
    ]);
    if (!organizacion) return new Set();
    return modulosEfectivos(filas.map((f) => f.clave),
      permitidosDelPlan(organizacion.configuracion, organizacion.plan), catalogo, deps);
  }

  private async cargarOcultos(programaId: string, rolNombre: string): Promise<Set<string>> {
    const filas = await this.db
      .select({ clave: programaRolModulos.moduloClave })
      .from(programaRolModulos)
      .innerJoin(roles, eq(roles.id, programaRolModulos.rolId))
      .where(
        and(
          eq(programaRolModulos.programaId, programaId),
          eq(roles.nombre, rolNombre),
          eq(programaRolModulos.visible, false),
        ),
      );
    return new Set(filas.map((f) => f.clave));
  }
}
