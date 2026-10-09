/**
 * Ejecución QA de MIN-52 (HT-01) · el módulo vive en el espacio de Minsur, no en
 * el de Cerro Verde. Archivo propio para que la historia se pueda correr sola
 * (`npx jest src/modules/monitoreo/qa-cp-ht01-modulo.spec.ts`). El arnés está en
 * `qa-sprint2.harness.ts`.
 *
 * CP-051 se ejecutó por API y en navegador; esto es su parte automática. Corre el
 * `ModuloActivoGuard` y el `ModulosActivosService` de producción contra la base,
 * con los metadatos reales del controlador de Análisis de Datos: dos programas de
 * usar y tirar, uno con el módulo encendido (como Minsur) y otro apagado (como
 * Cerro Verde).
 */
import { ForbiddenException, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { sql } from 'drizzle-orm';
import { ModuloActivoGuard } from '../../common/guards/modulo-activo.guard';
import { REQUEST_PROGRAMA_KEY } from '../../common/programa-contexto';
import { ModulosActivosService } from '../configuracion-espacio/modulos-activos.service';
import { AnalisisDatosController } from './analisis-datos.controller';
import {
  describeBase,
  conectarBase,
  enTransaccion,
  programa,
  restos,
  type Tx,
} from './qa-sprint2.harness';

conectarBase('CP-051 (parte automática)');

/** El contexto que Nest le da al guard en una petición a `GET resumen`. */
const peticion = (
  programaId: string,
  codigo: string,
  rolNombre: string,
): ExecutionContext =>
  ({
    // El guard solo lee los metadatos del método; nunca lo llama.
    // eslint-disable-next-line @typescript-eslint/unbound-method
    getHandler: () => AnalisisDatosController.prototype.resumen,
    getClass: () => AnalisisDatosController,
    switchToHttp: () => ({
      getRequest: () => ({
        [REQUEST_PROGRAMA_KEY]: { id: programaId, codigo },
        user: { rolNombre },
      }),
    }),
  }) as unknown as ExecutionContext;

/** Un programa con el módulo de análisis de datos encendido o apagado. */
async function espacio(tx: Tx, encendido: boolean) {
  const p = await programa(tx, 'QA-HT01');
  await tx.execute(sql`
    INSERT INTO programa_modulos (programa_id, modulo_clave, activo)
    VALUES (${p.id}, 'inicio', true), (${p.id}, 'campo', true),
           (${p.id}, 'analisis_datos', ${encendido})
  `);
  return p;
}

/** Lo que responde el guard de producción: 'pasa' o el cuerpo del 403. */
async function responde(
  tx: Tx,
  p: { id: string; codigo: string },
  rol: string,
) {
  const guard = new ModuloActivoGuard(
    new Reflector(),
    new ModulosActivosService(tx as never),
  );
  try {
    return (await guard.canActivate(peticion(p.id, p.codigo, rol)))
      ? 'pasa'
      : 'no pasa';
  } catch (e) {
    if (e instanceof ForbiddenException)
      return e.getResponse() as Record<string, unknown>;
    throw e;
  }
}

// El describe raíz no nombra ningún CP: qa-trazabilidad le atribuiría a uno
// solo las pruebas de todos (marco §6).
describeBase('QA · MIN-52 · el módulo es del espacio de Minsur', () => {
  jest.setTimeout(60_000);

  describe('CP-051 · el módulo se sirve solo donde está encendido', () => {
    it('todo el controlador de Análisis de Datos exige el módulo analisis_datos', () => {
      const claves = new Reflector().get<string[]>(
        'requiereModulo',
        AnalisisDatosController,
      );
      expect(claves).toEqual(['analisis_datos']);
    });

    it('en el espacio con el módulo encendido, el supervisor pasa', async () => {
      const r = await enTransaccion(async (tx) =>
        responde(tx, await espacio(tx, true), 'supervisor'),
      );
      expect(r).toBe('pasa');
    });

    it('en el espacio con el módulo apagado responde 403 «no está activo», también al owner', async () => {
      const r = await enTransaccion(async (tx) => {
        const cv = await espacio(tx, false);
        return {
          supervisor: await responde(tx, cv, 'supervisor'),
          owner: await responde(tx, cv, 'owner'),
        };
      });
      for (const x of [r.supervisor, r.owner]) {
        expect(x).toMatchObject({
          statusCode: 403,
          moduloInactivo: ['analisis_datos'],
        });
      }
    });

    it('un espacio sin fila para el módulo tampoco lo sirve', async () => {
      const r = await enTransaccion(async (tx) =>
        responde(tx, await programa(tx, 'QA-HT01'), 'supervisor'),
      );
      expect(r).toMatchObject({
        statusCode: 403,
        moduloInactivo: ['analisis_datos'],
      });
    });

    it('no queda nada fuera de la transacción', async () => {
      expect(await restos(['QA-HT01'])).toBe(0);
    });
  });
});
