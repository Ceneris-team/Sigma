import { getTableName, type SQL, type Table } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import {
  programaContextoStorage,
  type ProgramaContexto,
} from '../../common/programa-contexto';
import { MonitoreoService } from './monitoreo.service';
import { validarTrabajadorEvaluadoParaFichaCampo } from './monitoreo-validacion-trabajador.util';
import { MonitoreoBiologicosService } from './monitoreo-biologicos.service';
import { MonitoreoDisergonomicosService } from './monitoreo-disergonomicos.service';
import { MonitoreoDosimetriaService } from './monitoreo-dosimetria.service';
import { MonitoreoEstresTermicoCalorService } from './monitoreo-estres-termico-calor.service';
import { MonitoreoEstresTermicoFrioService } from './monitoreo-estres-termico-frio.service';
import { MonitoreoGasesService } from './monitoreo-gases.service';
import { MonitoreoPsicosocialService } from './monitoreo-psicosocial.service';
import { MonitoreoRadiacionUvService } from './monitoreo-radiacion-uv.service';
import { MonitoreoSiliceService } from './monitoreo-silice.service';
import { MonitoreoUsoPantallasService } from './monitoreo-uso-pantallas.service';
import { MonitoreoVibracionCuerpoCompletoService } from './monitoreo-vibracion-cuerpo-completo.service';
import { MonitoreoVibracionManoBrazoService } from './monitoreo-vibracion-mano-brazo.service';

const SM: ProgramaContexto = {
  id: 'espacio-sm',
  codigo: 'SM',
  esDemo: false,
  plantillaCodigo: null,
};
const CV: ProgramaContexto = { ...SM, id: 'espacio-cv', codigo: 'CV' };
const MIN: ProgramaContexto = { ...SM, id: 'espacio-minsur', codigo: 'MINSUR' };
const dialecto = new PgDialect();
const fechaCampo = '2026-12-15';
const personalSM = {
  id: 'persona-sm-luis',
  dni: '12345678',
  nombres: 'Luis',
  apellidos: 'Gonzales',
  cargo: 'Operador',
  area: 'Operaciones',
  areaNombre: 'Operaciones',
  programaOrigenId: SM.id,
  activo: true,
  asignaciones: [] as string[],
};
const personas = [
  personalSM,
  {
    ...personalSM,
    id: 'persona-sm-monitorista',
    dni: '23456789',
    cargo: 'Monitorista',
  },
  { ...personalSM, id: 'persona-sm-inactiva', dni: '34567890', activo: false },
  { ...personalSM, id: 'persona-cv-mismo-dni', programaOrigenId: CV.id },
  {
    ...personalSM,
    id: 'persona-cv-otra',
    dni: '45678901',
    programaOrigenId: CV.id,
  },
  {
    ...personalSM,
    id: 'persona-minsur',
    dni: '56789012',
    programaOrigenId: MIN.id,
  },
];
const proyectos = [
  {
    id: 'proyecto-shougang',
    codigo: 'SH',
    nombre: 'Shougang',
    programaId: SM.id,
    motorExport: 'pdf_descriptor',
  },
  {
    id: 'proyecto-otro-sm',
    codigo: 'OT',
    nombre: 'Otro SM',
    programaId: SM.id,
    motorExport: 'pdf_descriptor',
  },
  {
    id: 'proyecto-cv',
    codigo: 'CV',
    nombre: 'Cerro Verde',
    programaId: CV.id,
    motorExport: 'excel_plantilla',
  },
];

/** Ejecuta sobre datos sintéticos los predicados relevantes de las consultas Drizzle. */
function preparar(conAusencia = false) {
  const consultas: Array<{ tabla: string; sql: string; params: unknown[] }> =
    [];
  const db = {
    select: jest.fn(() => {
      let tabla = '',
        condicion: SQL | undefined,
        asignacion: string | undefined,
        limite = Infinity;
      const cadena = {
        from: (t: Table) => {
          tabla = getTableName(t);
          return cadena;
        },
        innerJoin: (t: Table, on: SQL) => {
          if (getTableName(t) === 'proyecto_personal')
            asignacion = dialecto
              .sqlToQuery(on)
              .params.find(
                (p) => typeof p === 'string' && p.startsWith('proyecto-'),
              ) as string | undefined;
          return cadena;
        },
        leftJoin: () => cadena,
        orderBy: () => cadena,
        where: (where: SQL) => {
          condicion = where;
          return cadena;
        },
        limit: (n: number) => {
          limite = n;
          return cadena;
        },
        then: (
          resolve: (rows: Record<string, unknown>[]) => unknown,
          reject?: (error: unknown) => unknown,
        ) => {
          const query = condicion
            ? dialecto.sqlToQuery(condicion)
            : { sql: '', params: [] };
          consultas.push({ tabla, ...query });
          let rows: Record<string, unknown>[] = [];
          if (tabla === 'personal') {
            rows = personas.filter(
              (p) => !query.sql.includes('activo') || p.activo,
            );
            if (query.sql.includes('programa_origen_id'))
              rows = rows.filter((p) =>
                query.params.includes(p.programaOrigenId),
              );
            const dni = query.params.find(
              (p) => typeof p === 'string' && /^\d{1,8}$/.test(p),
            );
            if (dni) rows = rows.filter((p) => p.dni === dni);
            const prefijo = query.params.find(
              (p) => typeof p === 'string' && /^\d+%$/.test(p),
            );
            if (typeof prefijo === 'string')
              rows = rows.filter((p) =>
                String(p.dni).startsWith(prefijo.slice(0, -1)),
              );
            const id = query.params.find(
              (p) => typeof p === 'string' && p.startsWith('persona-'),
            );
            if (id) rows = rows.filter((p) => p.id === id);
            if (asignacion)
              rows = rows.filter((p) =>
                (p.asignaciones as string[]).includes(asignacion),
              );
          }
          if (tabla === 'proyectos') {
            rows = proyectos.filter((p) => query.params.includes(p.id));
            if (query.sql.includes('programa_id'))
              rows = rows.filter((p) => query.params.includes(p.programaId));
            rows = rows.map((p) => ({
              ...p,
              proyectoId: p.id,
              proyectoCodigo: p.codigo,
              proyectoNombre: p.nombre,
              sedeId: 'sede',
              sedeNombre: 'Sede',
            }));
          }
          if (tabla === 'agentes_monitoreo')
            rows = [{ id: 'agente', nombre: query.params[0] || 'Gases' }];
          if (tabla === 'ausencias' && conAusencia)
            rows = [{ tipo: 'vacaciones', motivo: null, estado: 'aprobada' }];
          if (query.sql.includes('FALSE')) rows = [];
          return Promise.resolve(rows.slice(0, limite)).then(resolve, reject);
        },
      };
      return cadena;
    }),
  };
  const servicio = Object.create(
    MonitoreoService.prototype,
  ) as MonitoreoService;
  Object.defineProperty(servicio, 'db', { value: db });
  return { db, servicio, consultas };
}

describe('Personal de San Martín compartido entre todos sus proyectos', () => {
  it('Shougang y otro proyecto ven todo el personal activo SM, incluido el personal con rol de monitorista', async () => {
    const h = preparar();
    const shougang = await programaContextoStorage.run(SM, () =>
      h.servicio.listarPersonalProyecto('proyecto-shougang', 'monitorista'),
    );
    const otro = await programaContextoStorage.run(SM, () =>
      h.servicio.listarPersonalProyecto('proyecto-otro-sm', 'monitorista'),
    );
    expect(shougang.map((p) => p.id)).toEqual([
      'persona-sm-luis',
      'persona-sm-monitorista',
    ]);
    expect(otro.map((p) => p.id)).toEqual(shougang.map((p) => p.id));
    expect(shougang[0]).toMatchObject({
      dni: '12345678',
      cargo: 'Operador',
      area: 'Operaciones',
    });
    expect(
      h.consultas
        .filter((c) => c.tabla === 'personal')
        .every(
          (c) =>
            c.sql.includes('programa_origen_id') && c.params.includes(SM.id),
        ),
    ).toBe(true);
  });

  it('por DNI devuelve a la persona de SM aunque CV tenga el mismo DNI, sin exigir asignación', async () => {
    const h = preparar();
    const p = await programaContextoStorage.run(SM, () =>
      h.servicio.buscarPersonalPorDni(
        '12345678',
        'proyecto-shougang',
        fechaCampo,
      ),
    );
    expect(p).toMatchObject({
      id: 'persona-sm-luis',
      nombreCompleto: 'Luis Gonzales',
      puestoReal: 'Operador',
      area: 'Operaciones',
      proyectoId: 'proyecto-shougang',
    });
    expect(h.consultas.some((c) => c.tabla === 'proyecto_personal')).toBe(
      false,
    );
  });

  it.each(['45678901', '56789012', '34567890'])(
    'no encuentra personal de CV, Minsur o inactivo por DNI %s',
    async (dni) => {
      const h = preparar();
      await expect(
        programaContextoStorage.run(SM, () =>
          h.servicio.buscarPersonalPorDni(dni, 'proyecto-shougang', fechaCampo),
        ),
      ).rejects.toThrow('no encontrado o inactivo');
    },
  );

  it('las sugerencias por prefijo de DNI usan el mismo padrón SM', async () => {
    const h = preparar();
    const rows = await programaContextoStorage.run(SM, () =>
      h.servicio.buscarPersonalPorPrefijo(
        '123',
        'proyecto-shougang',
        fechaCampo,
      ),
    );
    expect(rows.map((p) => p.id)).toEqual(['persona-sm-luis']);
  });

  it('no permite consultar un proyecto CV desde el contexto de SM', async () => {
    const h = preparar();
    await expect(
      programaContextoStorage.run(SM, () =>
        h.servicio.listarPersonalProyecto('proyecto-cv'),
      ),
    ).rejects.toThrow('espacio actual');
  });

  it('el catálogo CV continúa limitado a su propio programa', async () => {
    const h = preparar();
    const rows = await programaContextoStorage.run(CV, () =>
      h.servicio.listarPersonalProyecto('proyecto-cv', 'owner'),
    );
    expect(rows.map((p) => p.id)).toEqual([
      'persona-cv-mismo-dni',
      'persona-cv-otra',
    ]);
  });

  it('el guardado acepta personal SM no asignado a Shougang', async () => {
    const h = preparar();
    const p = await programaContextoStorage.run(SM, () =>
      validarTrabajadorEvaluadoParaFichaCampo(
        h.db as unknown as Parameters<
          typeof validarTrabajadorEvaluadoParaFichaCampo
        >[0],
        {
          proyectoId: 'proyecto-shougang',
          personalId: 'persona-sm-luis',
          dniEvaluado: '12345678',
          fechaCampo,
        },
      ),
    );
    expect(p).toMatchObject({
      personalId: 'persona-sm-luis',
      nombreCompleto: 'Luis Gonzales',
    });
    expect(h.consultas.some((c) => c.tabla === 'proyecto_personal')).toBe(
      false,
    );
  });

  it('el guardado rechaza un ID de personal CV aunque se manipule el formulario', async () => {
    const h = preparar();
    await expect(
      programaContextoStorage.run(SM, () =>
        validarTrabajadorEvaluadoParaFichaCampo(
          h.db as unknown as Parameters<
            typeof validarTrabajadorEvaluadoParaFichaCampo
          >[0],
          {
            proyectoId: 'proyecto-shougang',
            personalId: 'persona-cv-otra',
            fechaCampo,
          },
        ),
      ),
    ).rejects.toThrow('no encontrado o inactivo');
  });

  it('compartir el padrón no elimina la validación de ausencias', async () => {
    const h = preparar(true);
    await expect(
      programaContextoStorage.run(SM, () =>
        validarTrabajadorEvaluadoParaFichaCampo(
          h.db as unknown as Parameters<
            typeof validarTrabajadorEvaluadoParaFichaCampo
          >[0],
          {
            proyectoId: 'proyecto-shougang',
            personalId: 'persona-sm-luis',
            fechaCampo,
          },
        ),
      ),
    ).rejects.toThrow('Vacaciones');
  });
});

const serviciosPrefill = [
  ['Biológicos', MonitoreoBiologicosService],
  ['Disergonómicos', MonitoreoDisergonomicosService],
  ['Dosimetría', MonitoreoDosimetriaService],
  ['Estrés por calor', MonitoreoEstresTermicoCalorService],
  ['Estrés por frío', MonitoreoEstresTermicoFrioService],
  ['Gases', MonitoreoGasesService],
  ['Psicosocial', MonitoreoPsicosocialService],
  ['Radiación UV', MonitoreoRadiacionUvService],
  ['Sílice', MonitoreoSiliceService],
  ['Uso de pantallas', MonitoreoUsoPantallasService],
  ['Vibración cuerpo completo', MonitoreoVibracionCuerpoCompletoService],
  ['Vibración mano brazo', MonitoreoVibracionManoBrazoService],
] as const;

describe.each(serviciosPrefill)(
  'Prefill de %s con personal compartido SM',
  (_nombre, Servicio) => {
    function prefill(h: ReturnType<typeof preparar>) {
      const servicio = Object.create(Servicio.prototype) as {
        obtenerPrefill: (
          proyectoId: string,
          dni?: string,
          tercerParametro?: string,
        ) => Promise<{ trabajador: Record<string, string | null> | null }>;
      };
      Object.defineProperties(servicio, {
        db: { value: h.db },
        generarCodigoEvaluacion: {
          value: () => Promise.resolve({ codigoCadena: 'PRUEBA' }),
        },
        generarCodigoCadena: {
          value: () => Promise.resolve({ codigoCadena: 'PRUEBA' }),
        },
      });
      return {
        obtenerPrefill: (proyectoId: string, dni: string) =>
          Servicio === MonitoreoSiliceService
            ? servicio.obtenerPrefill(proyectoId, 'Sílice', dni)
            : servicio.obtenerPrefill(proyectoId, dni),
      };
    }

    it('completa DNI, nombre, puesto y área de la persona SM sin asignación a Shougang', async () => {
      const h = preparar();
      const data = await programaContextoStorage.run(SM, () =>
        prefill(h).obtenerPrefill('proyecto-shougang', '12345678'),
      );
      expect(data.trabajador).toMatchObject({
        personalId: 'persona-sm-luis',
        dni: '12345678',
        puesto: 'Operador',
        area: 'Operaciones',
      });
      expect(data.trabajador?.nombre ?? data.trabajador?.nombreCompleto).toBe(
        'Luis Gonzales',
      );
    });

    it('rechaza la precarga de un proyecto de CV desde SM', async () => {
      const h = preparar();
      await expect(
        programaContextoStorage.run(SM, () =>
          prefill(h).obtenerPrefill('proyecto-cv', '12345678'),
        ),
      ).rejects.toThrow('Proyecto no encontrado');
    });

    it('no autocompleta a una persona registrada solamente en CV', async () => {
      const h = preparar();
      const data = await programaContextoStorage.run(SM, () =>
        prefill(h).obtenerPrefill('proyecto-shougang', '45678901'),
      );
      expect(data.trabajador).toBeNull();
    });
  },
);
