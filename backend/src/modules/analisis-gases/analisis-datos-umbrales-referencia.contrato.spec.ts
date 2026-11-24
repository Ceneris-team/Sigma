import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const raiz = join(__dirname, '..', '..', '..');
const leer = (ruta: string) => readFileSync(join(raiz, ruta), 'utf8');

describe('HU-03 / SIG-275: una plantilla activa, sin sincronizar copias SQL', () => {
  it('0079 solo mantiene estructura y no asigna umbrales a clientes', () => {
    const migracion = leer('drizzle/0079_gas_umbrales_setpoints.sql');
    expect(migracion).not.toMatch(
      /UPDATE gas_umbrales|INSERT INTO gas_umbrales|FROM \(VALUES/,
    );
    expect(migracion).toContain('ADD COLUMN IF NOT EXISTS evacuacion');
  });

  it('el servicio utiliza el catálogo y no una tabla paralela de referencia', () => {
    const servicio = leer(
      'src/modules/analisis-gases/umbrales/analisis-datos-umbrales.ts',
    );
    expect(servicio).not.toContain('UMBRALES_REFERENCIA');
    expect(servicio).toContain("from './normas-gases.catalogo'");
  });
});
// 0113 es una migración histórica ya desplegada: no se reescribe ni se exige
// que su foto de datos coincida para siempre con la plantilla activa.
