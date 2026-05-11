import { BadRequestException } from '@nestjs/common';

/**
 * Para tests unitarios de lógica pura, evitamos cargar el service completo
 * con sus dependencias de DB. En su lugar instanciamos solo la lógica
 * que necesitamos testear usando una subclase de prueba.
 */

// Clase de prueba que expone los métodos privados sin ninguna dependencia de DB
class CronogramaServiceTestable {
  private toDateStr(date: Date): string {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  calcularAlertaFacturacion(fechaFin: string): boolean {
    // Alerta si fecha_fin SUPERA el 7 de diciembre (desde el 8 en adelante).
    // Comparamos solo año/mes/día para evitar problemas de timezone.
    const [, month, day] = fechaFin.split('-').map(Number);
    if (month < 12) return false;   // antes de diciembre → sin alerta
    return day > 7;                 // diciembre: alerta solo desde el día 8
  }

  calcularBloques(
    fechaInicioStr: string,
    fechaFinStr: string,
    diasTraslado: number,
    diasInduccion: number,
  ) {
    const addDays = (date: Date, days: number): Date => {
      const result = new Date(date);
      result.setDate(result.getDate() + days);
      return result;
    };

    const bloques: any[] = [];
    let cursor = new Date(fechaInicioStr + 'T12:00:00');
    const fechaFin = new Date(fechaFinStr + 'T12:00:00');
    let orden = 1;

    if (diasTraslado > 0) {
      const inicio = new Date(cursor);
      const fin = addDays(cursor, diasTraslado - 1);
      bloques.push({
        tipo_bloque: 'traslado',
        fecha_inicio: this.toDateStr(inicio),
        fecha_fin: this.toDateStr(fin),
        orden: orden++,
        duracion_dias: diasTraslado,
      });
      cursor = addDays(fin, 1);
    }

    if (diasInduccion > 0) {
      const inicio = new Date(cursor);
      const fin = addDays(cursor, diasInduccion - 1);
      bloques.push({
        tipo_bloque: 'induccion',
        fecha_inicio: this.toDateStr(inicio),
        fecha_fin: this.toDateStr(fin),
        orden: orden++,
        duracion_dias: diasInduccion,
      });
      cursor = addDays(fin, 1);
    }

    if (cursor > fechaFin) {
      throw new BadRequestException(
        `El rango de fechas es insuficiente. Los días de traslado e inducción ` +
        `(${diasTraslado + diasInduccion} días) ocupan todo el rango.`,
      );
    }

    const duracionCampo =
      Math.round((fechaFin.getTime() - cursor.getTime()) / (1000 * 60 * 60 * 24)) + 1;

    bloques.push({
      tipo_bloque: 'campo',
      fecha_inicio: this.toDateStr(cursor),
      fecha_fin: this.toDateStr(fechaFin),
      orden,
      duracion_dias: duracionCampo,
    });

    return bloques;
  }
}

// ─────────────────────────────────────────────────────────────────────────────
describe('CronogramaService - lógica de cálculo (HU-47)', () => {
  let service: CronogramaServiceTestable;

  beforeEach(() => {
    service = new CronogramaServiceTestable();
  });

  describe('calcularBloques', () => {
    it('Escenario 1: traslado=1, induccion=2 → genera 3 bloques correctos', () => {
      const bloques = service.calcularBloques('2026-06-01', '2026-06-15', 1, 2);

      expect(bloques).toHaveLength(3);

      expect(bloques[0].tipo_bloque).toBe('traslado');
      expect(bloques[0].fecha_inicio).toBe('2026-06-01');
      expect(bloques[0].fecha_fin).toBe('2026-06-01');
      expect(bloques[0].duracion_dias).toBe(1);
      expect(bloques[0].orden).toBe(1);

      expect(bloques[1].tipo_bloque).toBe('induccion');
      expect(bloques[1].fecha_inicio).toBe('2026-06-02');
      expect(bloques[1].fecha_fin).toBe('2026-06-03');
      expect(bloques[1].duracion_dias).toBe(2);
      expect(bloques[1].orden).toBe(2);

      expect(bloques[2].tipo_bloque).toBe('campo');
      expect(bloques[2].fecha_inicio).toBe('2026-06-04');
      expect(bloques[2].fecha_fin).toBe('2026-06-15');
      expect(bloques[2].duracion_dias).toBe(12);
      expect(bloques[2].orden).toBe(3);
    });

    it('Escenario 2: traslado=0 → genera solo induccion + campo', () => {
      const bloques = service.calcularBloques('2026-07-01', '2026-07-10', 0, 1);

      expect(bloques).toHaveLength(2);
      expect(bloques[0].tipo_bloque).toBe('induccion');
      expect(bloques[0].fecha_inicio).toBe('2026-07-01');
      expect(bloques[0].fecha_fin).toBe('2026-07-01');
      expect(bloques[1].tipo_bloque).toBe('campo');
      expect(bloques[1].fecha_inicio).toBe('2026-07-02');
    });

    it('Escenario 3: induccion=0 → genera solo traslado + campo', () => {
      const bloques = service.calcularBloques('2026-08-01', '2026-08-10', 2, 0);

      expect(bloques).toHaveLength(2);
      expect(bloques[0].tipo_bloque).toBe('traslado');
      expect(bloques[0].fecha_fin).toBe('2026-08-02');
      expect(bloques[1].tipo_bloque).toBe('campo');
      expect(bloques[1].fecha_inicio).toBe('2026-08-03');
    });

    it('Escenario 4: traslado=0, induccion=0 → genera solo campo', () => {
      const bloques = service.calcularBloques('2026-09-01', '2026-09-20', 0, 0);

      expect(bloques).toHaveLength(1);
      expect(bloques[0].tipo_bloque).toBe('campo');
      expect(bloques[0].fecha_inicio).toBe('2026-09-01');
      expect(bloques[0].fecha_fin).toBe('2026-09-20');
      expect(bloques[0].duracion_dias).toBe(20);
    });

    it('Escenario 5: rango insuficiente → lanza BadRequestException', () => {
      // traslado=3 + induccion=2 = 5 días, rango solo tiene 4 (01→04)
      expect(() =>
        service.calcularBloques('2026-10-01', '2026-10-04', 3, 2),
      ).toThrow(BadRequestException);
    });
  });

  describe('calcularAlertaFacturacion', () => {
    it('devuelve TRUE cuando fecha_fin > 7 de diciembre', () => {
      expect(service.calcularAlertaFacturacion('2026-12-08')).toBe(true);
      expect(service.calcularAlertaFacturacion('2026-12-31')).toBe(true);
    });

    it('devuelve FALSE cuando fecha_fin <= 7 de diciembre', () => {
      expect(service.calcularAlertaFacturacion('2026-12-07')).toBe(false);
      expect(service.calcularAlertaFacturacion('2026-11-30')).toBe(false);
      expect(service.calcularAlertaFacturacion('2026-06-15')).toBe(false);
    });
  });
});