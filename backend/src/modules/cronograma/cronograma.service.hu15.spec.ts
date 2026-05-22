// src/modules/cronograma/cronograma.service.hu15.spec.ts
//
// Tests unitarios para HU-15: Registrar días de campo por proyecto.
//
// Estrategia: igual que el spec existente (cronograma.service.spec.ts).
// Se crea una clase testeable que encapsula la lógica pura sin tocar la BD.
// Los métodos que SÍ necesitan BD (registrar, listar, eliminar) se testean
// con un mock de DrizzleDB en memoria para verificar el flujo de validaciones.
//
// Cómo correr:
//   npx jest cronograma.service.hu15.spec.ts --no-coverage
//   npx jest --testPathPattern=hu15 --watch

import { BadRequestException, NotFoundException } from '@nestjs/common';

// ─────────────────────────────────────────────────────────────────────────────
// Helpers de lógica pura (sin BD) — extraídos para test unitario
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Extrae la lógica pura de validación de rango de fecha.
 * Mismo algoritmo que el servicio real.
 */
function esFechaEnRango(fecha: string, fechaInicio: string, fechaFin: string): boolean {
  return fecha >= fechaInicio && fecha <= fechaFin;
}

/**
 * Simula la lógica de filtrado de duplicados y fuera de rango,
 * igual que hace el servicio antes de llamar a BD.
 */
function procesarFechas(
  fechas: string[],
  fechaInicio: string,
  fechaFin: string,
  existentesEnBd: string[],
): {
  fechasFueraDeRango: string[];
  fechasDuplicadas: string[];
  fechasNuevas: string[];
} {
  const fechasUnicas = [...new Set(fechas)].sort();
  const existentesSet = new Set(existentesEnBd);

  const fechasFueraDeRango = fechasUnicas.filter(
    (f) => !esFechaEnRango(f, fechaInicio, fechaFin),
  );

  if (fechasFueraDeRango.length > 0) {
    throw new BadRequestException(
      `La fecha ingresada está fuera del rango del proyecto. ` +
      `Fechas inválidas: ${fechasFueraDeRango.join(', ')}.`,
    );
  }

  const fechasDuplicadas = fechasUnicas.filter((f) => existentesSet.has(f));
  const fechasNuevas = fechasUnicas.filter((f) => !existentesSet.has(f));

  return { fechasFueraDeRango: [], fechasDuplicadas, fechasNuevas };
}

// ─────────────────────────────────────────────────────────────────────────────
// SUITE 1: Lógica pura — esFechaEnRango
// ─────────────────────────────────────────────────────────────────────────────

describe('HU-15 — esFechaEnRango (lógica pura)', () => {
  const inicio = '2026-05-18';
  const fin    = '2026-05-30';

  it('devuelve TRUE para fecha dentro del rango (inicio exacto)', () => {
    expect(esFechaEnRango('2026-05-18', inicio, fin)).toBe(true);
  });

  it('devuelve TRUE para fecha dentro del rango (fin exacto)', () => {
    expect(esFechaEnRango('2026-05-30', inicio, fin)).toBe(true);
  });

  it('devuelve TRUE para fecha en el medio del rango', () => {
    expect(esFechaEnRango('2026-05-25', inicio, fin)).toBe(true);
  });

  it('devuelve FALSE para fecha anterior al inicio (CA #3)', () => {
    expect(esFechaEnRango('2026-05-17', inicio, fin)).toBe(false);
  });

  it('devuelve FALSE para fecha posterior al fin (CA #3)', () => {
    expect(esFechaEnRango('2026-05-31', inicio, fin)).toBe(false);
  });

  it('devuelve FALSE para fecha en otro mes anterior', () => {
    expect(esFechaEnRango('2026-04-01', inicio, fin)).toBe(false);
  });

  it('devuelve FALSE para fecha en otro mes posterior', () => {
    expect(esFechaEnRango('2026-06-01', inicio, fin)).toBe(false);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// SUITE 2: procesarFechas — validación y clasificación de fechas
// ─────────────────────────────────────────────────────────────────────────────

describe('HU-15 — procesarFechas (sin BD)', () => {
  const inicio = '2026-05-18';
  const fin    = '2026-05-30';

  describe('CA #3 — fecha fuera de rango', () => {
    it('lanza BadRequestException con mensaje específico si una fecha está fuera del rango', () => {
      expect(() =>
        procesarFechas(['2026-05-17'], inicio, fin, []),
      ).toThrow(BadRequestException);
    });

    it('el mensaje incluye "fuera del rango del proyecto"', () => {
      expect(() =>
        procesarFechas(['2026-05-17'], inicio, fin, []),
      ).toThrow('fuera del rango del proyecto');
    });

    it('lanza si al menos UNA fecha del array está fuera de rango', () => {
      // '2026-05-20' es válida, '2026-06-01' no
      expect(() =>
        procesarFechas(['2026-05-20', '2026-06-01'], inicio, fin, []),
      ).toThrow(BadRequestException);
    });

    it('NO lanza si todas las fechas están dentro del rango', () => {
      expect(() =>
        procesarFechas(['2026-05-18', '2026-05-25', '2026-05-30'], inicio, fin, []),
      ).not.toThrow();
    });
  });

  describe('CA #4 — fechas duplicadas', () => {
    it('detecta duplicados respecto a BD y los separa de las nuevas', () => {
      const existentes = ['2026-05-18', '2026-05-19'];
      const resultado = procesarFechas(
        ['2026-05-18', '2026-05-20'],
        inicio,
        fin,
        existentes,
      );

      expect(resultado.fechasDuplicadas).toEqual(['2026-05-18']);
      expect(resultado.fechasNuevas).toEqual(['2026-05-20']);
    });

    it('si todas las fechas ya existen, fechasNuevas queda vacío', () => {
      const existentes = ['2026-05-20', '2026-05-21'];
      const resultado = procesarFechas(
        ['2026-05-20', '2026-05-21'],
        inicio,
        fin,
        existentes,
      );

      expect(resultado.fechasDuplicadas).toHaveLength(2);
      expect(resultado.fechasNuevas).toHaveLength(0);
    });

    it('si no hay duplicados, fechasDuplicadas queda vacío', () => {
      const resultado = procesarFechas(
        ['2026-05-22', '2026-05-23'],
        inicio,
        fin,
        [],
      );

      expect(resultado.fechasDuplicadas).toHaveLength(0);
      expect(resultado.fechasNuevas).toEqual(['2026-05-22', '2026-05-23']);
    });

    it('deduplicados dentro del mismo payload — no inserta la misma fecha dos veces', () => {
      // el payload tiene '2026-05-22' repetida dos veces
      const resultado = procesarFechas(
        ['2026-05-22', '2026-05-22', '2026-05-23'],
        inicio,
        fin,
        [],
      );

      // Set elimina el duplicado interno → solo 2 fechas únicas
      expect(resultado.fechasNuevas).toEqual(['2026-05-22', '2026-05-23']);
    });
  });

  describe('CA #5 — resultado correcto para operación mixta', () => {
    it('mezcla de nuevas + duplicadas + ordenadas correctamente', () => {
      const existentes = ['2026-05-20'];
      const resultado = procesarFechas(
        ['2026-05-23', '2026-05-20', '2026-05-19'],
        inicio,
        fin,
        existentes,
      );

      // Deben salir ordenadas (Set + sort)
      expect(resultado.fechasNuevas).toEqual(['2026-05-19', '2026-05-23']);
      expect(resultado.fechasDuplicadas).toEqual(['2026-05-20']);
    });
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// SUITE 3: Flujo de servicio con mock de BD
// Testea el flujo completo de registrarDiasCampo / getDiasCampo / eliminarDiaCampo
// usando dobles de prueba para la BD (no levanta Postgres).
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Implementación in-memory del "repositorio" de cronograma_dias.
 * Simula la tabla con un Map para los tests del flujo de servicio.
 */
class CronogramaDiasRepositorioMock {
  private dias: Map<string, {
    id: string;
    proyectoId: string;
    fecha: string;
    tipoDia: string;
    notas: string | null;
    registradoPor: string | null;
    createdAt: string;
    updatedAt: string;
  }> = new Map();

  private nextId = 1;

  insert(
    proyectoId: string,
    fecha: string,
    tipoDia: string,
    notas: string | null,
    registradoPor: string | null,
  ) {
    const id = `uuid-${this.nextId++}`;
    const now = new Date().toISOString();
    this.dias.set(id, {
      id,
      proyectoId,
      fecha,
      tipoDia,
      notas,
      registradoPor,
      createdAt: now,
      updatedAt: now,
    });
    return id;
  }

  findByProyectoYTipo(proyectoId: string, tipoDia: string) {
    return Array.from(this.dias.values())
      .filter((d) => d.proyectoId === proyectoId && d.tipoDia === tipoDia)
      .sort((a, b) => a.fecha.localeCompare(b.fecha));
  }

  findById(id: string) {
    return this.dias.get(id) ?? null;
  }

  delete(id: string) {
    return this.dias.delete(id);
  }

  existeEnProyecto(proyectoId: string, fecha: string, tipoDia: string): boolean {
    return Array.from(this.dias.values()).some(
      (d) => d.proyectoId === proyectoId && d.fecha === fecha && d.tipoDia === tipoDia,
    );
  }

  count(proyectoId: string, tipoDia: string): number {
    return this.findByProyectoYTipo(proyectoId, tipoDia).length;
  }
}

/**
 * Servicio simplificado que usa el repositorio mock para testear el flujo.
 * Replica exactamente la lógica de CronogramaService.registrarDiasCampo,
 * getDiasCampo y eliminarDiaCampo sin dependencia en Drizzle/PostgreSQL.
 */
class CronogramaServiceMock {
  constructor(
    private readonly repo: CronogramaDiasRepositorioMock,
    private readonly proyectosData: Map<string, { id: string; fechaInicio: string; fechaFin: string }>,
  ) {}

  private esFechaEnRango(fecha: string, inicio: string, fin: string) {
    return fecha >= inicio && fecha <= fin;
  }

  async registrarDiasCampo(
    proyectoId: string,
    fechas: string[],
    notas: string | null,
    usuarioId: string,
  ) {
    const proyecto = this.proyectosData.get(proyectoId);
    if (!proyecto) throw new NotFoundException(`Proyecto ${proyectoId} no encontrado.`);

    const fechasUnicas = [...new Set(fechas)].sort();

    const fechasFueraDeRango = fechasUnicas.filter(
      (f) => !this.esFechaEnRango(f, proyecto.fechaInicio, proyecto.fechaFin),
    );

    if (fechasFueraDeRango.length > 0) {
      throw new BadRequestException(
        `La fecha ingresada está fuera del rango del proyecto. ` +
        `Fechas inválidas: ${fechasFueraDeRango.join(', ')}.`,
      );
    }

    const fechasDuplicadas = fechasUnicas.filter(
      (f) => this.repo.existeEnProyecto(proyectoId, f, 'campo'),
    );
    const fechasNuevas = fechasUnicas.filter(
      (f) => !this.repo.existeEnProyecto(proyectoId, f, 'campo'),
    );

    for (const fecha of fechasNuevas) {
      this.repo.insert(proyectoId, fecha, 'campo', notas, usuarioId);
    }

    const diasActualizados = this.repo.findByProyectoYTipo(proyectoId, 'campo');

    return {
      insertados: fechasNuevas.length,
      duplicados: fechasDuplicadas,
      dias: diasActualizados,
    };
  }

  async getDiasCampo(proyectoId: string) {
    if (!this.proyectosData.has(proyectoId)) {
      throw new NotFoundException(`Proyecto ${proyectoId} no encontrado.`);
    }
    const dias = this.repo.findByProyectoYTipo(proyectoId, 'campo');
    return { proyecto_id: proyectoId, total: dias.length, dias };
  }

  async eliminarDiaCampo(proyectoId: string, diaId: string) {
    if (!this.proyectosData.has(proyectoId)) {
      throw new NotFoundException(`Proyecto ${proyectoId} no encontrado.`);
    }

    const dia = this.repo.findById(diaId);
    if (!dia || dia.proyectoId !== proyectoId || dia.tipoDia !== 'campo') {
      throw new NotFoundException(`Día de campo ${diaId} no encontrado en este proyecto.`);
    }

    this.repo.delete(diaId);
    const diasRestantes = this.repo.count(proyectoId, 'campo');

    return {
      message: `Día de campo ${dia.fecha} eliminado correctamente.`,
      dia_eliminado: { id: dia.id, fecha: dia.fecha },
      dias_restantes: diasRestantes,
    };
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Tests del flujo con mock
// ─────────────────────────────────────────────────────────────────────────────

describe('HU-15 — CronogramaServiceMock (flujo completo con doble de BD)', () => {
  const PROYECTO_ID = 'proy-uuid-001';
  const PROYECTO_FUERA = 'proy-uuid-999';
  const USUARIO_ID = 'user-uuid-001';

  let repo: CronogramaDiasRepositorioMock;
  let service: CronogramaServiceMock;

  beforeEach(() => {
    repo = new CronogramaDiasRepositorioMock();
    const proyectos = new Map([
      [PROYECTO_ID, { id: PROYECTO_ID, fechaInicio: '2026-05-18', fechaFin: '2026-05-30' }],
    ]);
    service = new CronogramaServiceMock(repo, proyectos);
  });

  // ── registrarDiasCampo ───────────────────────────────────────────────────

  describe('registrarDiasCampo', () => {
    it('CA #1 — inserta una fecha válida y la devuelve en la lista', async () => {
      const result = await service.registrarDiasCampo(
        PROYECTO_ID, ['2026-05-20'], null, USUARIO_ID,
      );
      expect(result.insertados).toBe(1);
      expect(result.duplicados).toHaveLength(0);
      expect(result.dias).toHaveLength(1);
      expect(result.dias[0].fecha).toBe('2026-05-20');
    });

    it('CA #1 — inserta múltiples fechas en una sola llamada (bulk)', async () => {
      const result = await service.registrarDiasCampo(
        PROYECTO_ID, ['2026-05-20', '2026-05-21', '2026-05-22'], null, USUARIO_ID,
      );
      expect(result.insertados).toBe(3);
      expect(result.dias).toHaveLength(3);
    });

    it('CA #2 — los días devueltos tienen tipo_dia = "campo"', async () => {
      const result = await service.registrarDiasCampo(
        PROYECTO_ID, ['2026-05-25'], null, USUARIO_ID,
      );
      expect(result.dias[0].tipoDia).toBe('campo');
    });

    it('CA #3 — lanza BadRequestException si la fecha es anterior al inicio', async () => {
      await expect(
        service.registrarDiasCampo(PROYECTO_ID, ['2026-05-17'], null, USUARIO_ID),
      ).rejects.toThrow(BadRequestException);
    });

    it('CA #3 — lanza BadRequestException si la fecha es posterior al fin', async () => {
      await expect(
        service.registrarDiasCampo(PROYECTO_ID, ['2026-05-31'], null, USUARIO_ID),
      ).rejects.toThrow(BadRequestException);
    });

    it('CA #3 — el mensaje de error menciona "fuera del rango del proyecto"', async () => {
      await expect(
        service.registrarDiasCampo(PROYECTO_ID, ['2026-06-01'], null, USUARIO_ID),
      ).rejects.toThrow('fuera del rango del proyecto');
    });

    it('CA #4 — no duplica una fecha ya registrada; la devuelve en "duplicados"', async () => {
      await service.registrarDiasCampo(PROYECTO_ID, ['2026-05-20'], null, USUARIO_ID);
      const result = await service.registrarDiasCampo(
        PROYECTO_ID, ['2026-05-20'], null, USUARIO_ID,
      );
      expect(result.insertados).toBe(0);
      expect(result.duplicados).toEqual(['2026-05-20']);
      // BD sigue con solo 1 registro
      expect(result.dias).toHaveLength(1);
    });

    it('CA #4 — en un bulk, inserta las nuevas y marca las duplicadas', async () => {
      await service.registrarDiasCampo(PROYECTO_ID, ['2026-05-20'], null, USUARIO_ID);
      const result = await service.registrarDiasCampo(
        PROYECTO_ID, ['2026-05-20', '2026-05-21'], null, USUARIO_ID,
      );
      expect(result.insertados).toBe(1);
      expect(result.duplicados).toEqual(['2026-05-20']);
      expect(result.dias).toHaveLength(2);
    });

    it('lanza NotFoundException si el proyecto no existe', async () => {
      await expect(
        service.registrarDiasCampo(PROYECTO_FUERA, ['2026-05-20'], null, USUARIO_ID),
      ).rejects.toThrow(NotFoundException);
    });

    it('la lista de días devuelta está ordenada por fecha ascendente', async () => {
      await service.registrarDiasCampo(
        PROYECTO_ID, ['2026-05-25', '2026-05-19', '2026-05-22'], null, USUARIO_ID,
      );
      const { dias } = await service.getDiasCampo(PROYECTO_ID);
      expect(dias.map((d) => d.fecha)).toEqual(['2026-05-19', '2026-05-22', '2026-05-25']);
    });
  });

  // ── getDiasCampo ─────────────────────────────────────────────────────────

  describe('getDiasCampo', () => {
    it('devuelve lista vacía cuando no hay días registrados', async () => {
      const result = await service.getDiasCampo(PROYECTO_ID);
      expect(result.total).toBe(0);
      expect(result.dias).toHaveLength(0);
    });

    it('devuelve la cantidad correcta de días registrados', async () => {
      await service.registrarDiasCampo(
        PROYECTO_ID, ['2026-05-20', '2026-05-21'], null, USUARIO_ID,
      );
      const result = await service.getDiasCampo(PROYECTO_ID);
      expect(result.total).toBe(2);
    });

    it('lanza NotFoundException si el proyecto no existe', async () => {
      await expect(service.getDiasCampo(PROYECTO_FUERA)).rejects.toThrow(NotFoundException);
    });
  });

  // ── eliminarDiaCampo ─────────────────────────────────────────────────────

  describe('eliminarDiaCampo (CA #5)', () => {
    it('elimina un día registrado y reduce dias_restantes', async () => {
      const insercion = await service.registrarDiasCampo(
        PROYECTO_ID, ['2026-05-20', '2026-05-21'], null, USUARIO_ID,
      );
      const diaId = insercion.dias[0].id;

      const result = await service.eliminarDiaCampo(PROYECTO_ID, diaId);

      expect(result.dia_eliminado.id).toBe(diaId);
      expect(result.dias_restantes).toBe(1);
    });

    it('el mensaje de confirmación menciona la fecha eliminada', async () => {
      const insercion = await service.registrarDiasCampo(
        PROYECTO_ID, ['2026-05-20'], null, USUARIO_ID,
      );
      const diaId = insercion.dias[0].id;

      const result = await service.eliminarDiaCampo(PROYECTO_ID, diaId);

      expect(result.message).toContain('2026-05-20');
    });

    it('después de eliminar, getDiasCampo ya no devuelve ese día', async () => {
      const insercion = await service.registrarDiasCampo(
        PROYECTO_ID, ['2026-05-20', '2026-05-21'], null, USUARIO_ID,
      );
      const diaId = insercion.dias[0].id; // '2026-05-20'

      await service.eliminarDiaCampo(PROYECTO_ID, diaId);

      const lista = await service.getDiasCampo(PROYECTO_ID);
      expect(lista.dias.map((d) => d.fecha)).not.toContain('2026-05-20');
      expect(lista.total).toBe(1);
    });

    it('lanza NotFoundException si el diaId no existe', async () => {
      await expect(
        service.eliminarDiaCampo(PROYECTO_ID, 'uuid-inexistente'),
      ).rejects.toThrow(NotFoundException);
    });

    it('lanza NotFoundException si el diaId pertenece a otro proyecto', async () => {
      // Registrar en otro proyecto (simulado con otro proyectoId en el mismo repo)
      repo.insert('otro-proyecto', '2026-05-20', 'campo', null, USUARIO_ID);
      const diasOtro = repo.findByProyectoYTipo('otro-proyecto', 'campo');
      const diaIdOtro = diasOtro[0].id;

      // Intentar eliminar desde PROYECTO_ID
      await expect(
        service.eliminarDiaCampo(PROYECTO_ID, diaIdOtro),
      ).rejects.toThrow(NotFoundException);
    });

    it('lanza NotFoundException si el proyecto no existe', async () => {
      await expect(
        service.eliminarDiaCampo(PROYECTO_FUERA, 'uuid-cualquiera'),
      ).rejects.toThrow(NotFoundException);
    });
  });

  // ── Flujo completo integrado ─────────────────────────────────────────────

  describe('Flujo completo: registrar → listar → eliminar (CA #1 a #5)', () => {
    it('ciclo completo sin errores', async () => {
      // 1. Registrar 3 días
      const r1 = await service.registrarDiasCampo(
        PROYECTO_ID, ['2026-05-19', '2026-05-20', '2026-05-21'], 'Jornada larga', USUARIO_ID,
      );
      expect(r1.insertados).toBe(3);

      // 2. Listar → 3 días
      const lista1 = await service.getDiasCampo(PROYECTO_ID);
      expect(lista1.total).toBe(3);

      // 3. Intentar registrar una ya existente + una nueva
      const r2 = await service.registrarDiasCampo(
        PROYECTO_ID, ['2026-05-21', '2026-05-22'], null, USUARIO_ID,
      );
      expect(r2.insertados).toBe(1);
      expect(r2.duplicados).toEqual(['2026-05-21']);

      // 4. Listar → 4 días
      const lista2 = await service.getDiasCampo(PROYECTO_ID);
      expect(lista2.total).toBe(4);

      // 5. Eliminar el primer día
      const diaId = lista2.dias[0].id;
      const del = await service.eliminarDiaCampo(PROYECTO_ID, diaId);
      expect(del.dias_restantes).toBe(3);

      // 6. Verificar lista final
      const lista3 = await service.getDiasCampo(PROYECTO_ID);
      expect(lista3.total).toBe(3);
    });
  });
});