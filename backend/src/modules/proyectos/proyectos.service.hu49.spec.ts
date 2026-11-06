import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { ProyectosService } from './proyectos.service';
import { DB } from '../../db/tokens';
import { CronogramaService } from '../cronograma/cronograma.service';
import { ChangeEstadoProyectoDto } from './dto/change-estado-proyecto.dto';

const cronogramaMock = {
  detectarConflictosCronograma: jest.fn().mockResolvedValue({
    personales: [],
    equipos: [],
    ausencias: [],
    tieneConflictos: false,
  }),
};

/**
 * Mock de Drizzle: cada cadena (`db.select()...`, `tx.update()...`) es un
 * builder encadenable que, al hacer `await`, entrega el siguiente resultado
 * de la cola, en el orden en que el servicio ejecuta sus consultas. Así el
 * mock no depende de qué método cierra cada cadena (`limit`, `where`, ...).
 */
const METODOS = [
  'select',
  'from',
  'where',
  'limit',
  'offset',
  'innerJoin',
  'leftJoin',
  'orderBy',
  'insert',
  'values',
  'update',
  'set',
  'returning',
] as const;

type DbMock = Record<(typeof METODOS)[number] | 'transaction', jest.Mock>;

function crearDbMock(resultados: unknown[]): DbMock {
  const cola = [...resultados];
  const db = {} as DbMock;
  const crearBuilder = (): Record<string, unknown> => {
    const builder: Record<string, unknown> = {};
    for (const k of METODOS) {
      builder[k] = (...args: unknown[]): unknown =>
        db[k].call(builder, ...args) as unknown;
    }
    builder.then = (
      ok: (v: unknown) => unknown,
      ko?: (e: unknown) => unknown,
    ) => Promise.resolve(cola.length ? cola.shift() : []).then(ok, ko);
    return builder;
  };
  // Un builder por cadena: el primer método la abre y los demás la continúan.
  for (const m of METODOS) {
    db[m] = jest.fn(function (this: unknown): unknown {
      return this && this !== db ? this : crearBuilder();
    });
  }
  db.transaction = jest.fn((cb: (tx: DbMock) => unknown) =>
    Promise.resolve(cb(db)),
  );
  return db;
}

async function crearServicio(db: unknown): Promise<ProyectosService> {
  const module: TestingModule = await Test.createTestingModule({
    providers: [
      ProyectosService,
      { provide: DB, useValue: db },
      { provide: CronogramaService, useValue: cronogramaMock },
    ],
  }).compile();
  return module.get<ProyectosService>(ProyectosService);
}

const baseProyecto = (estado: string) => ({
  id: 'proj-1',
  codigo: 'P-001',
  nombre: 'Proy A',
  clienteId: 'cli-1',
  sedeMineraId: 'sede-1',
  fechaInicio: '2026-06-01',
  fechaFin: '2026-06-30',
  estado,
  puntajeLider: null,
  encargadoPersonalId: 'enc-1',
});

/** Fila de `obtenerPorId` (proyectos ⋈ clientes ⟕ sedes_mineras). */
const detalle = (estado: string) => [
  {
    proyectos: baseProyecto(estado),
    clientes: { id: 'cli-1', razonSocial: 'Cliente SA' },
    sedes_mineras: { id: 'sede-1', nombre: 'Sede 1' },
  },
];

describe('HU-49: Cambio manual de estado y motivo obligatorio', () => {
  it('cambia activo → reprogramado cuando motivo >= 5 chars', async () => {
    const db = crearDbMock([
      [baseProyecto('activo')], // obtener proyecto
      [{ id: 'user-1' }], // _resolverUsuarioId
      [], // snapshot: bloques
      [], // snapshot: días
      undefined, // tx.update
      undefined, // tx.insert historial
      detalle('reprogramado'), // obtenerPorId
    ]);
    const service = await crearServicio(db);

    const result = await service.cambiarEstadoProyecto(
      'proj-1',
      { estado: 'reprogramado', motivo: 'Bloqueo de vías' } as any,
      'user-1',
    );

    expect(result.id).toBe('proj-1');
    expect(db.insert).toHaveBeenCalled();
    expect(db.update).toHaveBeenCalled();
  });

  it('rechaza transición en_planificacion → completado (no permitida)', async () => {
    const service = await crearServicio(
      crearDbMock([[baseProyecto('en_planificacion')]]),
    );

    await expect(
      service.cambiarEstadoProyecto(
        'proj-1',
        { estado: 'completado', motivo: 'Algo' } as any,
        'user-1',
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('rechaza si motivo < 5 chars (validación del DTO)', async () => {
    const corto = plainToInstance(ChangeEstadoProyectoDto, {
      estado: 'reprogramado',
      motivo: 'hola',
    });
    const errores = await validate(corto);
    expect(errores.map((e) => e.property)).toContain('motivo');

    const valido = plainToInstance(ChangeEstadoProyectoDto, {
      estado: 'reprogramado',
      motivo: 'Bloqueo de vías',
    });
    expect(await validate(valido)).toHaveLength(0);
  });

  it('rechaza reactivar (completado → activo) si ya tiene puntaje de líder', async () => {
    const service = await crearServicio(
      crearDbMock([[{ ...baseProyecto('completado'), puntajeLider: 4 }]]),
    );

    await expect(
      service.cambiarEstadoProyecto(
        'proj-1',
        { estado: 'activo', motivo: 'Necesito reactivar' } as any,
        'user-1',
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('permite cerrar definitivamente: completado → cerrado', async () => {
    const service = await crearServicio(
      crearDbMock([
        [baseProyecto('completado')], // obtener proyecto
        [{ id: 'user-1' }], // _resolverUsuarioId
        undefined, // tx.update
        undefined, // tx.insert historial
        detalle('cerrado'), // obtenerPorId
      ]),
    );

    const result = await service.cambiarEstadoProyecto(
      'proj-1',
      { estado: 'cerrado', motivo: 'Proyecto facturado y cerrado' } as any,
      'user-1',
    );

    expect(result.id).toBe('proj-1');
  });

  it('lanza NotFound si el proyecto no existe', async () => {
    const service = await crearServicio(crearDbMock([[]]));

    await expect(
      service.cambiarEstadoProyecto(
        'proj-inexistente',
        { estado: 'activo', motivo: 'cualquier cosa' } as any,
        'user-1',
      ),
    ).rejects.toThrow(NotFoundException);
  });
});

describe('HU-49: getHistorial paginado', () => {
  it('devuelve items paginados del historial', async () => {
    const service = await crearServicio(
      crearDbMock([
        [{ id: 'proj-1' }], // proyecto existe
        [
          {
            id: 'h1',
            tipoCambio: 'cambio_estado',
            campoModificado: 'estado',
            valorAnterior: 'activo',
            valorNuevo: 'reprogramado',
            motivo: 'Bloqueo',
            estadoAnterior: 'activo',
            estadoNuevo: 'reprogramado',
            fechaInicioAnterior: null,
            fechaFinAnterior: null,
            snapshotOriginal: null,
            registradoPor: 'u1',
            createdAt: '2026-06-15T10:00:00Z',
          },
        ], // filas del historial
        [{ count: 1 }], // total
        [{ id: 'u1', nombres: 'Ana', apellidos: 'Pérez' }], // usuarios
      ]),
    );

    const result = await service.getHistorial('proj-1', { page: 1, limit: 20 });
    expect(result.items).toHaveLength(1);
    const [item] = result.items as Array<{ registradoPorUsuario: unknown }>;
    expect(item.registradoPorUsuario).toEqual(
      expect.objectContaining({ id: 'u1' }),
    );
    expect(result.total).toBe(1);
    expect(result.page).toBe(1);
  });
});
