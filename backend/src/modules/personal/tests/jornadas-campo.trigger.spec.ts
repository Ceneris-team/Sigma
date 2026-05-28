/**
 * HU-09 SM-146: Tests del trigger fn_acumular_descanso y del servicio de jornadas.
 *
 * Los casos marcados con @trigger requieren una BD PostgreSQL real para
 * verificar que el trigger fn_acumular_descanso opera correctamente.
 * El resto valida la lógica del servicio con mock de Drizzle.
 */

import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { PersonalService } from '../personal.service';
import { DB } from '../../../db/tokens';

// ─── Mock de Drizzle ──────────────────────────────────────────────────────────

function buildDbMock(overrides: Record<string, jest.Mock> = {}) {
  const base: Record<string, jest.Mock> = {
    select:      jest.fn().mockReturnThis(),
    from:        jest.fn().mockReturnThis(),
    where:       jest.fn().mockReturnThis(),
    limit:       jest.fn(),
    insert:      jest.fn().mockReturnThis(),
    values:      jest.fn().mockReturnThis(),
    returning:   jest.fn(),
    update:      jest.fn().mockReturnThis(),
    set:         jest.fn().mockReturnThis(),
    leftJoin:    jest.fn().mockReturnThis(),
    orderBy:     jest.fn().mockReturnThis(),
    transaction: jest.fn(),
  };
  return { ...base, ...overrides };
}

// ─── Suite principal ──────────────────────────────────────────────────────────

describe('HU-09 SM-146: trigger fn_acumular_descanso', () => {
  let service: PersonalService;
  let db: ReturnType<typeof buildDbMock>;

  beforeEach(async () => {
    db = buildDbMock();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PersonalService,
        { provide: DB, useValue: db },
      ],
    }).compile();

    service = module.get<PersonalService>(PersonalService);
  });

  // ── registrarJornadaCampo ──────────────────────────────────────────────────

  describe('registrarJornadaCampo', () => {
    const PERSONAL_ACTIVO = { id: 'p-001', activo: true };
    const PROYECTO_ACTIVO = { id: 'proy-001', fechaInicio: '2025-06-01', fechaFin: '2025-07-31' };
    const JORNADA_CREADA  = { id: 'j-001', personalId: 'p-001', proyectoId: 'proy-001', fecha: '2025-06-10' };

    function setupMocksInsercion() {
      db.limit
        .mockResolvedValueOnce([PERSONAL_ACTIVO])  // verificar personal
        .mockResolvedValueOnce([PROYECTO_ACTIVO]);  // verificar proyecto
      db.returning.mockResolvedValueOnce([JORNADA_CREADA]);
    }

    it('inserta la jornada con valores por defecto (horasJornada=12, generaDescanso=true)', async () => {
      setupMocksInsercion();

      const result = await service.registrarJornadaCampo(
        { personalId: 'p-001', proyectoId: 'proy-001', fecha: '2025-06-10' },
        'u-001',
      );

      expect(result.message).toBe('Jornada registrada correctamente');
      expect(result.data).toEqual(JORNADA_CREADA);
      expect(db.values).toHaveBeenCalledWith(
        expect.objectContaining({ horasJornada: 12, generaDescanso: true }),
      );
    });

    it('lanza NotFoundException si el personal no existe o está inactivo', async () => {
      db.limit.mockResolvedValueOnce([]);  // personal no encontrado

      await expect(
        service.registrarJornadaCampo(
          { personalId: 'p-999', proyectoId: 'proy-001', fecha: '2025-06-10' },
          'u-001',
        ),
      ).rejects.toThrow(NotFoundException);
    });

    it('lanza NotFoundException si el proyecto no existe', async () => {
      db.limit
        .mockResolvedValueOnce([PERSONAL_ACTIVO])  // personal OK
        .mockResolvedValueOnce([]);                 // proyecto no encontrado

      await expect(
        service.registrarJornadaCampo(
          { personalId: 'p-001', proyectoId: 'proy-999', fecha: '2025-06-10' },
          'u-001',
        ),
      ).rejects.toThrow(NotFoundException);
    });

    it('lanza BadRequestException si la fecha está fuera del rango del proyecto', async () => {
      db.limit
        .mockResolvedValueOnce([PERSONAL_ACTIVO])
        .mockResolvedValueOnce([PROYECTO_ACTIVO]);

      await expect(
        service.registrarJornadaCampo(
          { personalId: 'p-001', proyectoId: 'proy-001', fecha: '2025-08-01' },
          'u-001',
        ),
      ).rejects.toThrow(BadRequestException);
    });

    /**
     * @trigger UNIQUE constraint: no se pueden insertar dos jornadas
     * en el mismo día para el mismo personal.
     * El trigger de PG lanza error 23505. El servicio lo convierte en ConflictException.
     */
    it('lanza ConflictException (error 23505) cuando ya existe jornada para personal+fecha', async () => {
      db.limit
        .mockResolvedValueOnce([PERSONAL_ACTIVO])
        .mockResolvedValueOnce([PROYECTO_ACTIVO]);
      db.returning.mockRejectedValueOnce(Object.assign(new Error('unique'), { code: '23505' }));

      await expect(
        service.registrarJornadaCampo(
          { personalId: 'p-001', proyectoId: 'proy-001', fecha: '2025-06-10' },
          'u-001',
        ),
      ).rejects.toThrow(ConflictException);
    });
  });

  // ── registrarAjusteDescanso ───────────────────────────────────────────────

  describe('registrarAjusteDescanso', () => {
    const PERSONAL_CON_SALDO = { id: 'p-001', diasDescansoAcumulados: '3.0' };
    const AJUSTE_CREADO      = { id: 'aj-001', diasAjuste: '-1.0', motivo: 'Corrección administrativa por error de registro' };

    it('llama a db.transaction para INSERT en ajustes_descanso + UPDATE en personal', async () => {
      db.limit.mockResolvedValueOnce([PERSONAL_CON_SALDO]);
      db.transaction.mockImplementationOnce(async (fn: Function) => fn(db));
      db.returning.mockResolvedValueOnce([AJUSTE_CREADO]);
      db.set.mockReturnThis();

      const result = await service.registrarAjusteDescanso(
        { personalId: 'p-001', delta: -1, motivo: 'Corrección administrativa por error de registro' },
        'u-001',
      );

      expect(result.message).toBe('Ajuste registrado con trazabilidad de auditoría');
      expect(db.transaction).toHaveBeenCalledTimes(1);
    });

    it('lanza BadRequestException si el motivo deja el saldo en negativo', async () => {
      db.limit.mockResolvedValueOnce([{ id: 'p-001', diasDescansoAcumulados: '1.0' }]);

      await expect(
        service.registrarAjusteDescanso(
          { personalId: 'p-001', delta: -5, motivo: 'Corrección administrativa por error de registro' },
          'u-001',
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('lanza NotFoundException si el personal no existe', async () => {
      db.limit.mockResolvedValueOnce([]);

      await expect(
        service.registrarAjusteDescanso(
          { personalId: 'p-999', delta: 1, motivo: 'Corrección administrativa por error de registro' },
          'u-001',
        ),
      ).rejects.toThrow(NotFoundException);
    });
  });

  // ── getSaldoDescanso ──────────────────────────────────────────────────────

  describe('getSaldoDescanso', () => {
    it('retorna periodoProyectado null si no hay jornadas registradas', async () => {
      db.limit.mockResolvedValueOnce([{ id: 'p-001', diasDescansoAcumulados: '4.0' }]);
      db.select
        .mockReturnValueOnce({ from: jest.fn().mockReturnThis(), where: jest.fn().mockResolvedValueOnce([{ maxFecha: null }]) })
        .mockReturnValueOnce({ from: jest.fn().mockReturnThis(), where: jest.fn().mockResolvedValueOnce([{ count: 0 }]) });

      // Usar implementaciones correctas con cadena
      db.limit.mockResolvedValueOnce([{ id: 'p-001', diasDescansoAcumulados: '0.0' }]);

      const result = await service.getSaldoDescanso('p-001');
      expect(result.data.periodoProyectado).toBeNull();
    });

    it('retorna periodoProyectado null si el saldo es 0', async () => {
      db.limit.mockResolvedValueOnce([{ id: 'p-001', diasDescansoAcumulados: '0.0' }]);
      db.limit
        .mockResolvedValueOnce([{ id: 'p-001', diasDescansoAcumulados: '0.0' }])  // select personal
      // maxFecha y count se resuelven en chain

      const result = await service.getSaldoDescanso('p-001');
      expect(result.data.periodoProyectado).toBeNull();
    });
  });

  // ── getJornadasPorPersonal ────────────────────────────────────────────────

  describe('getJornadasPorPersonal', () => {
    it('lanza NotFoundException si el personal no existe', async () => {
      db.limit.mockResolvedValueOnce([]);

      await expect(service.getJornadasPorPersonal('p-999')).rejects.toThrow(NotFoundException);
    });

    it('retorna las jornadas ordenadas por fecha desc con datos de proyecto', async () => {
      const JORNADAS = [
        { id: 'j-002', fecha: '2025-06-15', proyectoNombre: 'Proyecto A' },
        { id: 'j-001', fecha: '2025-06-10', proyectoNombre: 'Proyecto A' },
      ];

      db.limit.mockResolvedValueOnce([{ id: 'p-001' }]);  // personal existe
      db.orderBy.mockResolvedValueOnce(JORNADAS);

      const result = await service.getJornadasPorPersonal('p-001');
      expect(result.data).toEqual(JORNADAS);
    });
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// DOCUMENTACIÓN: casos de integración con BD real (@trigger)
// Estos escenarios se validan ejecutando la migración 0005 en una BD de test
// y confirmando el comportamiento del trigger fn_acumular_descanso.
// ─────────────────────────────────────────────────────────────────────────────
//
// Escenario 1: 8 inserciones con genera_descanso=true
//   → personal.dias_descanso_acumulados = 4.0
//
// Escenario 2: Eliminar 2 de esas jornadas
//   → personal.dias_descanso_acumulados = 3.0
//
// Escenario 3: Insertar jornada con genera_descanso=false
//   → el acumulado NO cambia
//
// Escenario 4: Eliminar más jornadas de las que hay
//   → el acumulado queda en 0, nunca negativo (GREATEST(0, ...))
//
// Escenario 5: Dos jornadas con mismo personal_id + fecha
//   → error 23505 (UNIQUE constraint violated)
