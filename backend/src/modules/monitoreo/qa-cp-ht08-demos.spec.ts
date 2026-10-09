/**
 * Ejecución QA de MIN-55 (HT-08) · el personal de un invitado queda en su demo.
 * Archivo propio para que la historia se pueda correr sola
 * (`npx jest src/modules/monitoreo/qa-cp-ht08-demos.spec.ts`). El arnés está en `qa-sprint2.harness.ts`.
 */
import { randomUUID } from 'node:crypto';
import { ConflictException, ForbiddenException } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { UsuariosService, LLAMADA_INTERNA } from '../usuarios/usuarios.service';
import { ProgramasService } from '../programas/programas.service';
import {
  describeBase,
  conectarBase,
  enTransaccion,
  filas,
  programa,
  restos,
  type Tx,
} from './qa-sprint2.harness';

conectarBase('CP-049');

// El describe raíz no nombra ningún CP: qa-trazabilidad le atribuiría a uno
// solo las pruebas de todos (marco §6).
describeBase('QA · MIN-55 · invitados en demos', () => {
  jest.setTimeout(60_000);

  describe('CP-049 · el personal de un invitado queda en su demo', () => {
    /** El servicio de usuarios de producción sobre la transacción. */
    const usuariosDe = (tx: Tx) =>
      Object.assign(Object.create(UsuariosService.prototype) as object, {
        db: tx,
      }) as unknown as UsuariosService;

    /** El de programas, con la caché del contexto apagada. */
    const programasDe = (tx: Tx) =>
      Object.assign(Object.create(ProgramasService.prototype) as object, {
        db: tx,
        contexto: { invalidar: () => {} },
      }) as unknown as ProgramasService;

    const altaMonitorista = (tx: Tx, codigo: string, dni: string) =>
      usuariosDe(tx).crear(
        {
          nombres: 'Invitado',
          apellidos: 'De Prueba',
          email: `qa-ht08-${randomUUID().slice(0, 8)}@sigma.test`,
          contrasena: 'Clave-de-prueba-123',
          rol: 'monitorista',
          programa: codigo,
          dni,
        } as never,
        LLAMADA_INTERNA,
      );

    it('la ficha que nace con la cuenta lleva el programa del demo, no queda huérfana', async () => {
      const r = await enTransaccion(async (tx) => {
        const demo = await programa(tx, 'QA-HT08', true);
        const dni = `9${String(Date.now()).slice(-7)}`;
        await altaMonitorista(tx, demo.codigo, dni);
        const [ficha] = await filas<{ programa_origen_id: string | null }>(
          tx,
          sql`SELECT programa_origen_id FROM personal WHERE dni = ${dni}`,
        );
        return { ficha, demo };
      });
      expect(r.ficha.programa_origen_id).toBe(r.demo.id);
    });

    it('una cuenta del demo no puede enlazarse por DNI al trabajador de otro programa', async () => {
      const r = await enTransaccion(async (tx) => {
        const real = await programa(tx, 'QA-HT08');
        const demo = await programa(tx, 'QA-HT08', true);
        const dni = `8${String(Date.now()).slice(-7)}`;
        await tx.execute(sql`
          INSERT INTO personal (dni, nombres, apellidos, cargo, programa_origen_id)
          VALUES (${dni}, 'Trabajador', 'Real', 'Monitorista', ${real.id})
        `);
        let error: unknown = null;
        try {
          await altaMonitorista(tx, demo.codigo, dni);
        } catch (e) {
          error = e;
        }
        const [{ n }] = await filas<{ n: number }>(
          tx,
          sql`SELECT count(*)::int AS n FROM usuarios WHERE programa_id = ${demo.id}`,
        );
        return { error, cuentasEnDemo: n };
      });
      expect(r.error).toBeInstanceOf(ConflictException);
      expect(String((r.error as Error).message)).toMatch(/otro programa/);
      expect(r.cuentasEnDemo).toBe(0);
    });

    it('al borrar el demo se va también su personal', async () => {
      const r = await enTransaccion(async (tx) => {
        const demo = await programa(tx, 'QA-HT08', true);
        const dni = `7${String(Date.now()).slice(-7)}`;
        await altaMonitorista(tx, demo.codigo, dni);
        const programasSvc = programasDe(tx);
        await programasSvc.eliminarDemo(demo.codigo, 'owner');
        const [{ n }] = await filas<{ n: number }>(
          tx,
          sql`SELECT count(*)::int AS n FROM personal WHERE dni = ${dni}`,
        );
        return { personalQueQueda: n };
      });
      expect(r.personalQueQueda).toBe(0);
    });

    it('solo el owner puede borrar un demo', async () => {
      await expect(
        enTransaccion(async (tx) => {
          const demo = await programa(tx, 'QA-HT08', true);
          const svc = programasDe(tx);
          await svc.eliminarDemo(demo.codigo, 'administrador');
        }),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('no queda nada fuera de la transacción', async () => {
      expect(await restos(['QA-HT08'])).toBe(0);
    });
  });
});
