import { getTableName, type SQL, type Table } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import {
  programaContextoStorage,
  type ProgramaContexto,
} from '../../common/programa-contexto';
import { MonitoreoService } from './monitoreo.service';
import { MonitoreoDosimetriaService } from './monitoreo-dosimetria.service';
import { MonitoreoRadiacionUvService } from './monitoreo-radiacion-uv.service';

const SM: ProgramaContexto = {
  id: 'tenant-sm',
  codigo: 'SM',
  esDemo: false,
  plantillaCodigo: null,
};
const CV: ProgramaContexto = { ...SM, id: 'tenant-cv', codigo: 'CV' };
const dialecto = new PgDialect();

function equipo(
  id: string,
  estadoOperatividad = 'operativo',
  estadoCalibracion = 'sin_certificado',
) {
  return {
    id,
    numeroSerie: id,
    programaId: SM.id,
    activo: true,
    estadoOperatividad,
    estadoCalibracion,
    tipoNombre: 'Dosímetro',
    marca: 'Marca',
    modelo: 'Modelo',
    asignaciones: [] as string[],
  };
}
type EquipoPrueba = ReturnType<typeof equipo>;
type ConsultaRegistrada = {
  tabla: string;
  sql: string;
  params: unknown[];
  joins: string[];
};
const inventario = [
  equipo('equipo-sm-operativo'),
  equipo('equipo-sm-pendiente', 'pendiente_revision'),
  equipo('equipo-sm-mantenimiento', 'en_mantenimiento', 'vencida'),
  equipo('equipo-sm-inoperativo', 'inoperativo'),
  { ...equipo('equipo-sm-inactivo'), activo: false },
  { ...equipo('equipo-cv'), programaId: CV.id, asignaciones: ['proyecto-cv'] },
  { ...equipo('equipo-sm-uv'), tipoNombre: 'Medidor UV' },
  { ...equipo('equipo-cv-uv'), programaId: CV.id, tipoNombre: 'Medidor UV' },
];

/** Base simulada que respeta los predicados de tenant/actividad/operatividad y los joins de asignación. */
function preparar(datos: EquipoPrueba[] = inventario) {
  const consultas: ConsultaRegistrada[] = [];
  const db = {
    select: jest.fn(() => {
      let tabla = '',
        condicion: SQL | undefined,
        proyecto: string | undefined,
        limite = Infinity;
      const joins: string[] = [];
      const cadena = {
        from: (t: Table) => {
          tabla = getTableName(t);
          return cadena;
        },
        innerJoin: (t: Table, on: SQL) => {
          const nombre = getTableName(t);
          joins.push(nombre);
          if (nombre === 'proyecto_equipos')
            proyecto = dialecto
              .sqlToQuery(on)
              .params.find(
                (p) => typeof p === 'string' && p.startsWith('proyecto-'),
              ) as string | undefined;
          return cadena;
        },
        where: (where: SQL) => {
          condicion = where;
          return cadena;
        },
        orderBy: () => cadena,
        limit: (n: number) => {
          limite = n;
          return cadena;
        },
        then: (
          resolve: (rows: EquipoPrueba[]) => unknown,
          reject?: (e: unknown) => unknown,
        ) => {
          const consulta = condicion
            ? dialecto.sqlToQuery(condicion)
            : { sql: '', params: [] };
          consultas.push({ tabla, ...consulta, joins });
          let rows = tabla === 'equipos' ? datos.filter((e) => e.activo) : [];
          if (/false/i.test(consulta.sql)) rows = [];
          if (consulta.sql.includes('programa_id'))
            rows = rows.filter((e) => consulta.params.includes(e.programaId));
          if (consulta.sql.includes('estado_operatividad'))
            rows = rows.filter((e) => e.estadoOperatividad === 'operativo');
          const id = consulta.params.find(
            (p) => typeof p === 'string' && p.startsWith('equipo-'),
          );
          if (id) rows = rows.filter((e) => e.id === id);
          if (proyecto)
            rows = rows.filter((e) => e.asignaciones.includes(proyecto));
          return Promise.resolve(rows.slice(0, limite)).then(resolve, reject);
        },
      };
      return cadena;
    }),
  };
  const monitoreo = Object.create(
    MonitoreoService.prototype,
  ) as MonitoreoService;
  const dosimetria = Object.create(
    MonitoreoDosimetriaService.prototype,
  ) as MonitoreoDosimetriaService;
  const uv = Object.create(
    MonitoreoRadiacionUvService.prototype,
  ) as MonitoreoRadiacionUvService;
  for (const servicio of [monitoreo, dosimetria, uv])
    Object.defineProperty(servicio, 'db', { value: db });
  return { monitoreo, dosimetria, uv, consultas };
}

describe('Catálogo de equipos de campo de San Martín', () => {
  it('Shougang y otro proyecto SM ven solo equipos operativos sin exigir asignación', async () => {
    const h = preparar();
    const shougang = await programaContextoStorage.run(SM, () =>
      h.monitoreo.buscarEquipos(undefined, undefined, 'proyecto-shougang'),
    );
    const otro = await programaContextoStorage.run(SM, () =>
      h.monitoreo.buscarEquipos(undefined, undefined, 'proyecto-otro'),
    );
    expect(shougang.map((e) => e.id)).toEqual(otro.map((e) => e.id));
    expect(h.consultas[0].sql).toContain('programa_id');
    expect(shougang).toHaveLength(2);
    expect(shougang.every((e) => e.estadoOperatividad === 'operativo')).toBe(
      true,
    );
    expect(
      shougang.every(
        (e) => e.id.startsWith('equipo-sm-') && e.id !== 'equipo-sm-inactivo',
      ),
    ).toBe(true);
    expect(
      h.consultas.every(
        (c) =>
          c.params.includes(SM.id) && !c.joins.includes('proyecto_equipos'),
      ),
    ).toBe(true);
  });

  it('devuelve más de 100 equipos de SM sin incluir los de CV', async () => {
    const datos = Array.from({ length: 112 }, (_, i) =>
      equipo(`equipo-sm-${i}`),
    );
    const h = preparar([
      ...datos,
      { ...equipo('equipo-cv'), programaId: CV.id },
    ]);
    const rows = await programaContextoStorage.run(SM, () =>
      h.monitoreo.buscarEquipos(undefined, undefined, 'proyecto-shougang'),
    );
    expect(rows).toHaveLength(112);
    expect(rows.at(-1)?.id).toBe('equipo-sm-111');
  });

  it('CV conserva su asignación por proyecto y no obtiene el catálogo de SM', async () => {
    const h = preparar();
    const rows = await programaContextoStorage.run(CV, () =>
      h.monitoreo.buscarEquipos(undefined, undefined, 'proyecto-cv'),
    );
    expect(rows.map((e) => e.id)).toEqual(['equipo-cv']);
    expect(h.consultas[0].params).toContain(CV.id);
    expect(h.consultas[0].joins).toContain('proyecto_equipos');
  });

  it('sin contexto del espacio no devuelve inventario', async () => {
    const h = preparar();
    expect(
      await programaContextoStorage.run(null, () =>
        h.monitoreo.buscarEquipos(undefined, undefined, 'proyecto-shougang'),
      ),
    ).toEqual([]);
  });

  it('Dosimetría en SM permite generar con un equipo propio no asignado al proyecto', async () => {
    const h = preparar();
    const resultado = await programaContextoStorage.run(SM, () =>
      h.dosimetria.validarEquipo(
        'equipo-sm-operativo',
        'proyecto-shougang',
        'dosimetro',
        true,
      ),
    );
    expect(resultado).toMatchObject({
      id: 'equipo-sm-operativo',
      estadoCalibracion: 'sin_certificado',
      certificadoVigente: null,
    });
    expect(h.consultas.some((c) => c.tabla === 'proyecto_equipos')).toBe(false);
  });

  it.each(['inoperativo', 'en_mantenimiento', 'pendiente_revision'])(
    'rechaza equipos con estado %s por ID en Dosimetría y Radiación UV',
    async (estado) => {
      const h = preparar([
        equipo('equipo-sm-dos', estado),
        { ...equipo('equipo-sm-uv', estado), tipoNombre: 'Medidor UV' },
      ]);
      await programaContextoStorage.run(SM, async () => {
        await expect(
          h.dosimetria.validarEquipo(
            'equipo-sm-dos',
            'proyecto-shougang',
            'dosimetro',
            true,
          ),
        ).rejects.toThrow('operativo');
        await expect(h.uv.validarEquipo('equipo-sm-uv')).rejects.toThrow(
          'operativo',
        );
        expect(await h.uv.buscarEquiposProyecto('proyecto-shougang')).toEqual(
          [],
        );
      });
    },
  );

  it('Dosimetría no acepta un equipo de CV dentro de una ficha SM', async () => {
    const h = preparar();
    await expect(
      programaContextoStorage.run(SM, () =>
        h.dosimetria.validarEquipo(
          'equipo-cv',
          'proyecto-shougang',
          'dosimetro',
          true,
        ),
      ),
    ).rejects.toThrow('no encontrado o inactivo');
  });

  it('fuera de SM se conserva la validación de asignación al generar', async () => {
    const h = preparar();
    await expect(
      programaContextoStorage.run(CV, () =>
        h.dosimetria.validarEquipo(
          'equipo-cv',
          'proyecto-otro',
          'dosimetro',
          true,
        ),
      ),
    ).rejects.toThrow('no está asignado');
  });

  it('Radiación UV rechaza un equipo ajeno al programa al validar por ID', async () => {
    const h = preparar();
    await expect(
      programaContextoStorage.run(CV, () => h.uv.validarEquipo('equipo-sm-uv')),
    ).rejects.toThrow('no encontrado o inactivo');
  });

  it('Radiación UV usa el inventario de SM y conserva el filtro de tipo de instrumento', async () => {
    const h = preparar();
    const rows = await programaContextoStorage.run(SM, () =>
      h.uv.buscarEquiposProyecto('proyecto-shougang'),
    );
    expect(rows.map((e) => e.id)).toEqual(['equipo-sm-uv']);
    expect(h.consultas[0].params).toContain(SM.id);
  });
});
