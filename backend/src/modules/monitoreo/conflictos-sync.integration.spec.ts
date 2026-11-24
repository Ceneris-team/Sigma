import { randomUUID } from 'node:crypto';
import { ConflictException, NotFoundException } from '@nestjs/common';
import { config } from 'dotenv';
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { programaContextoStorage } from '../../common/programa-contexto';
import * as schema from '../../db/schema';
import { CodigosFichaService } from './codigos-ficha.service';
import type { GuardarFichaDinamicaDto } from './dto/guardar-ficha-dinamica.dto';
import { MonitoreoFichaDinamicaService } from './monitoreo-ficha-dinamica.service';

config({ quiet: true });
const url = process.env.DATABASE_URL;
const describeSql = url && ['localhost', '127.0.0.1', '[::1]'].includes(new URL(url).hostname)
  ? describe : describe.skip;
const rollback = new Error('Rollback HU-33');

describeSql('HU-33 · conflictos de sincronización en PostgreSQL', () => {
  it('conserva ambas versiones, exige comparar la revisión vigente y audita las dos decisiones', async () => {
    const cx = postgres(url!, { max: 1, connect_timeout: 5 });
    const db = drizzle(cx, { schema });
    try {
      await db.transaction(async (tx) => {
        const [programa, otroPrograma] = await tx.insert(schema.programas).values(
          ['Ficha de campo', 'Otro espacio'].map((nombre) => ({
            codigo: `QA-${randomUUID().slice(0, 8)}`, nombre, esDemo: true,
          })),
        ).returning();
        const programaId = programa.id;
        const [cliente] = await tx.insert(schema.clientes).values({ programaId, razonSocial: 'QA' }).returning();
        const [sede] = await tx.insert(schema.sedesMineras).values({ programaId, nombre: 'QA' }).returning();
        const [proyecto] = await tx.insert(schema.proyectos).values({
          programaId, clienteId: cliente.id, sedeMineraId: sede.id, nombre: 'QA',
          fechaInicio: '2026-11-01', fechaFin: '2026-11-30',
        }).returning();
        const [agente] = await tx.insert(schema.agentesMonitoreo).values({
          programaId, nombre: 'Medición QA', clave: 'medicion-qa', tipoReferencia: 'area',
          formularioEsquema: {
            version: 1,
            secciones: [{ id: 'medicion', titulo: 'Medición', campos: [
              { id: 'resultado', clave: 'resultado', etiqueta: 'Resultado', tipo: 'numero', obligatorio: true },
            ] }],
          },
        }).returning();
        const [rol] = await tx.insert(schema.roles).values({
          nombre: `qa-${randomUUID().slice(0, 8)}`, etiqueta: 'Supervisor QA',
        }).returning();
        const actores = await tx.insert(schema.usuarios).values(['Dispositivo A', 'Dispositivo B', 'Supervisor'].map((nombres) => ({
          nombres, apellidos: 'QA', email: `${randomUUID()}@sigma.test`, passwordHash: 'solo-qa', rolId: rol.id, programaId,
        }))).returning();
        const contexto = { id: programaId, codigo: programa.codigo, esDemo: true, plantillaCodigo: null };
        const service = new MonitoreoFichaDinamicaService(tx, new CodigosFichaService(tx));
        await programaContextoStorage.run(contexto, async () => {
          const base: GuardarFichaDinamicaDto = {
            accion: 'borrador', codigoCadena: 'QA-HU33', proyectoId: proyecto.id, agenteId: agente.id,
            fechaCampo: '2026-11-20', horaInicio: '08:00', horaFin: '09:00', datosAgente: { resultado: 1 },
          };
          const nueva = await service.guardar(base, actores[0].id);
          if ('conflictoId' in nueva) throw new Error('La ficha nueva debe quedar guardada.');
          expect(nueva.versionEdicion).toBe(1);
          const editar = (versionEdicion: number, resultado: number): GuardarFichaDinamicaDto => ({
            ...base, fichaId: nueva.fichaId, versionEdicion, intentoEdicionId: randomUUID(), datosAgente: { resultado },
          });
          await expect(service.guardar({ ...base, fichaId: nueva.fichaId }, actores[0].id))
            .rejects.toThrow('Vuelve a abrir la ficha');
          expect(await service.guardar(editar(1, 2), actores[0].id)).toMatchObject({ versionEdicion: 2 });
          const propuesta = editar(1, 3);
          const r = await service.guardar(propuesta, actores[1].id);
          if (!('conflictoId' in r)) throw new Error('El segundo dispositivo debe generar un conflicto.');
          const id = r.conflictoId;
          expect(await service.guardar(propuesta, actores[1].id)).toEqual({ conflictoId: id });
          expect(await service.compararConflicto(id)).toMatchObject({
            versionBase: 1, versionEdicion: 2,
            servidor: { datosAgente: { resultado: 2 } },
            dispositivo: { datosAgente: { resultado: 3 } },
          });
          expect(await service.listarConflictos()).toMatchObject([{ id }]);

          await programaContextoStorage.run({ ...contexto, id: otroPrograma.id }, async () => {
            expect(await service.listarConflictos()).toEqual([]);
            await expect(service.compararConflicto(id)).rejects.toBeInstanceOf(NotFoundException);
            await expect(service.resolverConflicto(id, { decision: 'dispositivo', versionEdicion: 2 }, actores[2].id))
              .rejects.toBeInstanceOf(NotFoundException);
          });

          await service.guardar(editar(2, 4), actores[0].id);
          await expect(service.resolverConflicto(id, { decision: 'dispositivo', versionEdicion: 2 }, actores[2].id))
            .rejects.toBeInstanceOf(ConflictException);
          const aplicar = { decision: 'dispositivo', versionEdicion: 3 } as const;
          expect(await service.resolverConflicto(id, aplicar, actores[2].id)).toMatchObject({ versionEdicion: 4 });
          expect(await service.resolverConflicto(id, aplicar, actores[2].id)).toMatchObject({ versionEdicion: 4 });

          const segundo = await service.guardar(editar(3, 5), actores[0].id);
          if (!('conflictoId' in segundo)) throw new Error('La propuesta sigue basada en una versión anterior.');
          await service.resolverConflicto(segundo.conflictoId, { decision: 'servidor', versionEdicion: 4 }, actores[2].id);
          expect(await service.listarConflictos()).toEqual([]);
          const [ficha] = await tx.select().from(schema.fichasMonitoreo).where(eq(schema.fichasMonitoreo.id, nueva.fichaId));
          expect(ficha.versionEdicion).toBe(4);
          expect(ficha.datosAgente).toMatchObject({ resultado: 3 });

          const audit = await tx.select().from(schema.auditoriaAcciones)
            .where(eq(schema.auditoriaAcciones.registroId, nueva.fichaId));
          expect(audit).toHaveLength(4);
          expect(audit).toEqual(expect.arrayContaining([
            expect.objectContaining({
              accion: 'ficha_sync.conflicto_detectado', usuarioId: actores[1].id,
              datosDespues: expect.objectContaining({ conflictoId: id, tenantId: programaId, versionBase: 1, versionDetectada: 2 }),
            }),
            expect.objectContaining({
              accion: 'ficha_sync.conflicto_resuelto', usuarioId: actores[2].id,
              datosDespues: expect.objectContaining({ conflictoId: id, decision: 'dispositivo', versionEdicion: 4 }),
            }),
            expect.objectContaining({
              accion: 'ficha_sync.conflicto_resuelto', usuarioId: actores[2].id,
              datosDespues: expect.objectContaining({ conflictoId: segundo.conflictoId, decision: 'servidor', versionEdicion: 4 }),
            }),
          ]));
        });
        throw rollback;
      });
    } catch (e) {
      if (e !== rollback) throw e;
    } finally {
      await cx.end();
    }
  }, 30000);
});
