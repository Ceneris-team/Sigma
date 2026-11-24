import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { and, desc, eq, sql } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import * as schema from '../../db/schema';
import { DB } from '../../db/tokens';
import { programaIdParaNuevo } from '../../common/programa-contexto';
import {
  lmpConfiguraciones as configs,
  lmpNormas as normas,
  lmpEvaluaciones as evaluaciones,
} from '../../db/schema/lmp';
import {
  agentesMonitoreo as agentes,
  proyectos,
} from '../../db/schema/proyectos';
import { auditoriaAcciones } from '../../db/schema/auth';
import { fichasMonitoreo as fichas } from '../../db/schema/monitoreo';
import type { CrearNormaLmpDto, ConfigurarLmpDto } from './lmp.dto';
import { limiteMasEstricto } from './lmp.reglas';

@Injectable()
export class LmpService {
  constructor(
    @Inject(DB) private readonly db: PostgresJsDatabase<typeof schema>,
  ) {}
  catalogo() {
    return this.db
      .select()
      .from(normas)
      .orderBy(normas.agenteClave, normas.codigo, normas.version);
  }
  async crearNorma(dto: CrearNormaLmpDto, usuarioId: string) {
    return this.db.transaction(async (tx) => {
      const [creada] = await tx
        .insert(normas)
        .values({ ...dto, valor: String(dto.valor) })
        .onConflictDoNothing()
        .returning();
      if (!creada)
        throw new ConflictException(
          'Ya existe esa versión de la norma para el parámetro y agente.',
        );
      await tx.insert(auditoriaAcciones).values({
        usuarioId,
        accion: 'lmp.norma_crear',
        tablaAfectada: 'lmp_normas_globales',
        registroId: creada.id,
        datosDespues: creada,
      });
      return creada;
    });
  }
  async estadoNorma(id: string, activo: boolean, usuarioId: string) {
    return this.db.transaction(async (tx) => {
      const [antes] = await tx
        .select()
        .from(normas)
        .where(eq(normas.id, id))
        .for('update');
      if (!antes) throw new NotFoundException('Norma no encontrada.');
      if (antes.activo === activo) return antes;
      const [despues] = await tx
        .update(normas)
        .set({ activo })
        .where(eq(normas.id, id))
        .returning();
      await tx.insert(auditoriaAcciones).values({
        usuarioId,
        accion: 'lmp.norma_estado',
        tablaAfectada: 'lmp_normas_globales',
        registroId: id,
        datosAntes: antes,
        datosDespues: despues,
      });
      return despues;
    });
  }
  async configuracion() {
    const tenantId = programaIdParaNuevo();
    const [lista, configuraciones, listaProyectos] = await Promise.all([
      this.db
        .select({
          id: agentes.id,
          nombre: agentes.nombre,
          clave: agentes.clave,
          activo: agentes.activo,
        })
        .from(agentes)
        .where(eq(agentes.tenantId, tenantId))
        .orderBy(agentes.nombre),
      this.db.select().from(configs).where(eq(configs.tenantId, tenantId)),
      this.db
        .select({ id: proyectos.id, nombre: proyectos.nombre })
        .from(proyectos)
        .where(eq(proyectos.tenantId, tenantId))
        .orderBy(proyectos.nombre),
    ]);
    return { agentes: lista, configuraciones, proyectos: listaProyectos };
  }
  async configurar(agenteId: string, dto: ConfigurarLmpDto, usuarioId: string) {
    const tenantId = programaIdParaNuevo();
    return this.db.transaction(async (tx) => {
      const [agente] = await tx
        .select()
        .from(agentes)
        .where(and(eq(agentes.id, agenteId), eq(agentes.tenantId, tenantId)))
        .for('share');
      if (!agente)
        throw new NotFoundException('Agente no encontrado en este espacio.');
      const [norma] = await tx
        .select()
        .from(normas)
        .where(eq(normas.id, dto.normaId));
      if (!norma || norma.agenteClave !== agente.clave)
        throw new BadRequestException(
          'La norma debe corresponder a la clave del agente.',
        );
      await tx.execute(
        sql`SELECT pg_advisory_xact_lock(hashtext(${tenantId}), hashtext(${agenteId + ':' + norma.campo}))`,
      );
      const [antes] = await tx
        .select()
        .from(configs)
        .where(
          and(
            eq(configs.tenantId, tenantId),
            eq(configs.agenteId, agenteId),
            eq(configs.campo, norma.campo),
          ),
        )
        .for('update');
      if (!norma.activo && (!antes || antes.normaId !== norma.id))
        throw new BadRequestException(
          'Selecciona una versión activa de la norma.',
        );
      if (!limiteMasEstricto(dto.valor, Number(norma.valor), norma.comparador))
        throw new BadRequestException(
          'El límite del cliente debe ser igual o más estricto que la norma global.',
        );
      const [despues] = await tx
        .insert(configs)
        .values({
          tenantId,
          agenteId,
          normaId: norma.id,
          campo: norma.campo,
          valor: String(dto.valor),
          activo: dto.activo,
        })
        .onConflictDoUpdate({
          target: [configs.tenantId, configs.agenteId, configs.campo],
          set: {
            normaId: norma.id,
            valor: String(dto.valor),
            activo: dto.activo,
          },
        })
        .returning();
      await tx.insert(auditoriaAcciones).values({
        usuarioId,
        accion: 'lmp.configurar',
        tablaAfectada: 'lmp_configuraciones',
        registroId: despues.id,
        datosAntes: antes ?? null,
        datosDespues: despues,
      });
      return despues;
    });
  }
  async reporte(consulta: {
    agenteId?: string;
    proyectoId?: string;
    desde?: string;
    hasta?: string;
    pagina: number;
    estado?: string;
  }) {
    const tenantId = programaIdParaNuevo();
    const filtro = and(
      eq(evaluaciones.tenantId, tenantId),
      eq(fichas.estado, 'aprobada'),
      consulta.estado
        ? eq(
            evaluaciones.estado,
            consulta.estado as typeof evaluaciones.$inferSelect.estado,
          )
        : undefined,
      consulta.agenteId ? eq(fichas.agenteId, consulta.agenteId) : undefined,
      consulta.proyectoId
        ? eq(fichas.proyectoId, consulta.proyectoId)
        : undefined,
      consulta.desde
        ? sql`${fichas.fechaCampo} >= ${consulta.desde}::date`
        : undefined,
      consulta.hasta
        ? sql`${fichas.fechaCampo} <= ${consulta.hasta}::date`
        : undefined,
    );
    const base = this.db
      .select({
        id: evaluaciones.id,
        fichaId: fichas.id,
        codigo: fichas.codigoCadena,
        fecha: fichas.fechaCampo,
        agente: agentes.nombre,
        proyecto: proyectos.nombre,
        estado: evaluaciones.estado,
        detalle: evaluaciones.detalle,
        aprobadoEn: evaluaciones.creadoEn,
      })
      .from(evaluaciones)
      .innerJoin(
        fichas,
        and(
          eq(fichas.id, evaluaciones.fichaId),
          eq(fichas.tenantId, evaluaciones.tenantId),
        ),
      )
      .innerJoin(
        agentes,
        and(eq(agentes.id, fichas.agenteId), eq(agentes.tenantId, tenantId)),
      )
      .innerJoin(
        proyectos,
        and(
          eq(proyectos.id, fichas.proyectoId),
          eq(proyectos.tenantId, tenantId),
        ),
      )
      .where(filtro);
    const filas = await base
      .orderBy(desc(evaluaciones.creadoEn), desc(evaluaciones.id))
      .limit(51)
      .offset((consulta.pagina - 1) * 50);
    return {
      filas: filas.slice(0, 50),
      pagina: consulta.pagina,
      hayMas: filas.length > 50,
    };
  }
}
