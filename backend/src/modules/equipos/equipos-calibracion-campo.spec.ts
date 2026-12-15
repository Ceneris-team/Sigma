import { BadRequestException, ConflictException } from '@nestjs/common';
import { EquiposService } from './equipos.service';
import { CalibracionAlertService } from './services/calibracion-alert.service';
import { MonitoreoDosimetriaService } from '../monitoreo/monitoreo-dosimetria.service';
import { CadenasCustodiaService } from '../cadenas-custodia/cadenas-custodia.service';
import { CodigosFichaService } from '../monitoreo/codigos-ficha.service';
import { MonitoreoService } from '../monitoreo/monitoreo.service';

const ESTADOS = ['vigente', 'por_vencer', 'vencida', 'sin_certificado'];
const proyecto = {
  id: 'proyecto-sm',
  nombre: 'Campo SM',
  fechaInicio: '2026-12-01',
  fechaFin: '2026-12-31',
};

function consulta(filas: object[]) {
  let filasDevueltas = filas;
  const metodos = {
    from: jest.fn(),
    innerJoin: jest.fn(),
    where: jest.fn(),
    orderBy: jest.fn(),
    limit: jest.fn(),
  };
  const resultado = {
    ...metodos,
    then: (
      resolve: (datos: object[]) => unknown,
      reject?: (error: unknown) => unknown,
    ) => Promise.resolve(filasDevueltas).then(resolve, reject),
  };
  Object.values(metodos).forEach((metodo) => metodo.mockReturnValue(resultado));
  metodos.limit.mockImplementation((cantidad: number) => {
    filasDevueltas = filasDevueltas.slice(0, cantidad);
    return resultado;
  });
  return resultado;
}

function preparar() {
  const values = jest.fn().mockResolvedValue([]);
  const whereUpdate = jest.fn().mockResolvedValue([]);
  const set = jest
    .fn<{ where: typeof whereUpdate }, [Record<string, unknown>]>()
    .mockReturnValue({ where: whereUpdate });
  const db = {
    query: { proyectos: { findFirst: jest.fn().mockResolvedValue(proyecto) } },
    select: jest.fn(),
    insert: jest.fn().mockReturnValue({ values }),
    update: jest.fn().mockReturnValue({ set }),
  };
  const equipos = new EquiposService(
    db as unknown as ConstructorParameters<typeof EquiposService>[0],
    {} as CalibracionAlertService,
  );
  const dosimetria = new MonitoreoDosimetriaService(
    db as unknown as ConstructorParameters<
      typeof MonitoreoDosimetriaService
    >[0],
    {} as CadenasCustodiaService,
    {} as CodigosFichaService,
  );
  return { db, set, values, equipos, dosimetria };
}

function equipo(estadoCalibracion: string) {
  return {
    id: 'equipo-sm',
    equipoId: 'equipo-sm',
    numeroSerie: 'SM-1',
    marca: 'Marca',
    modelo: 'Modelo',
    tipoNombre: 'Dosímetro',
    tipoEquipoNombre: 'Dosímetro',
    estadoCalibracion,
    estadoOperatividad: 'operativo',
    activo: true,
  };
}

describe('Fichas de campo: la calibración informa sin bloquear', () => {
  it('el selector de fichas recibe todos los equipos asignados, incluso más de 100 y sin calibración vigente', async () => {
    const h = preparar();
    const filas = Array.from({ length: 112 }, (_, indice) => ({
      ...equipo(ESTADOS[indice % ESTADOS.length]),
      id: `equipo-${indice}`,
    }));
    h.db.select.mockReturnValueOnce(consulta(filas));
    const monitoreo = Object.create(
      MonitoreoService.prototype,
    ) as MonitoreoService;
    Object.defineProperty(monitoreo, 'db', { value: h.db });
    const resultado = await monitoreo.buscarEquipos(
      undefined,
      undefined,
      proyecto.id,
    );
    expect(resultado).toHaveLength(112);
    expect(resultado.at(-1)).toMatchObject({
      id: 'equipo-111',
      estadoCalibracion: 'sin_certificado',
    });
  });

  it.each(ESTADOS)(
    'permite asignar al proyecto un equipo %s sin modificar su calibración',
    async (estado) => {
      const h = preparar();
      h.db.select
        .mockReturnValueOnce(consulta([equipo(estado)]))
        .mockReturnValueOnce(consulta([]))
        .mockReturnValueOnce(consulta([]));
      const resultado = await h.equipos.asignarEquipos(
        proyecto.id,
        { equipoIds: ['equipo-sm'] },
        'usuario-sm',
      );
      expect(resultado.data.asignados).toBe(1);
      expect(h.values).toHaveBeenCalledWith([
        expect.objectContaining({
          proyectoId: proyecto.id,
          equipoId: 'equipo-sm',
        }),
      ]);
      expect(Object.keys(h.set.mock.calls[0][0]).sort()).toEqual([
        'ubicacion',
        'updatedAt',
      ]);
    },
  );

  it.each(ESTADOS)(
    'el catálogo de asignación muestra disponible el equipo %s y conserva su estado',
    async (estado) => {
      const h = preparar();
      h.db.select
        .mockReturnValueOnce(consulta([equipo(estado)]))
        .mockReturnValueOnce(consulta([]))
        .mockReturnValueOnce(consulta([]));
      const resultado = await h.equipos.listarDisponiblesParaProyecto(
        proyecto.id,
      );
      expect(resultado.data[0]).toMatchObject({
        disponible: true,
        motivoBloqueo: null,
        estadoCalibracion: estado,
      });
    },
  );

  it.each(ESTADOS)(
    'Dosimetría permite generar con equipo %s y devuelve su estado real',
    async (estado) => {
      const h = preparar();
      h.db.select
        .mockReturnValueOnce(consulta([equipo(estado)]))
        .mockReturnValueOnce(consulta([{ id: 'asignacion-sm' }]))
        .mockReturnValueOnce(consulta([]));
      const resultado = await h.dosimetria.validarEquipo(
        'equipo-sm',
        proyecto.id,
        'dosimetro',
        true,
      );
      expect(resultado).toMatchObject({
        estadoCalibracion: estado,
        certificadoVigente: null,
      });
      expect(h.db.update).not.toHaveBeenCalled();
    },
  );

  it('mantiene la validación de asignación al generar Dosimetría', async () => {
    const h = preparar();
    h.db.select
      .mockReturnValueOnce(consulta([equipo('sin_certificado')]))
      .mockReturnValueOnce(consulta([]));
    await expect(
      h.dosimetria.validarEquipo('equipo-sm', proyecto.id, 'dosimetro', true),
    ).rejects.toThrow('no está asignado');
  });

  it('mantiene la validación de categoría del equipo', async () => {
    const h = preparar();
    h.db.select.mockReturnValueOnce(consulta([equipo('vencida')]));
    await expect(
      h.dosimetria.validarEquipo('equipo-sm', proyecto.id, 'calibrador', true),
    ).rejects.toThrow(BadRequestException);
  });

  it('rechaza equipos inexistentes o inactivos en Dosimetría', async () => {
    const h = preparar();
    h.db.select.mockReturnValueOnce(consulta([]));
    await expect(
      h.dosimetria.validarEquipo('equipo-sm', proyecto.id, 'dosimetro', true),
    ).rejects.toThrow('no encontrado o inactivo');
  });

  it.each(['inoperativo', 'en_mantenimiento', 'pendiente_revision'])(
    'no elimina el bloqueo por operatividad %s',
    async (estadoOperatividad) => {
      const h = preparar();
      h.db.select
        .mockReturnValueOnce(
          consulta([{ ...equipo('sin_certificado'), estadoOperatividad }]),
        )
        .mockReturnValueOnce(consulta([]));
      await expect(
        h.equipos.asignarEquipos(
          proyecto.id,
          { equipoIds: ['equipo-sm'] },
          'usuario-sm',
        ),
      ).rejects.toThrow(ConflictException);
      expect(h.db.insert).not.toHaveBeenCalled();
    },
  );

  it('no elimina el bloqueo por solapamiento con otro proyecto', async () => {
    const h = preparar();
    h.db.select
      .mockReturnValueOnce(consulta([equipo('vencida')]))
      .mockReturnValueOnce(
        consulta([{ equipoId: 'equipo-sm', proyectoNombre: 'Otro proyecto' }]),
      );
    await expect(
      h.equipos.asignarEquipos(
        proyecto.id,
        { equipoIds: ['equipo-sm'] },
        'usuario-sm',
      ),
    ).rejects.toThrow(ConflictException);
    expect(h.db.insert).not.toHaveBeenCalled();
  });
});
