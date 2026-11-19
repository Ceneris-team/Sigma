import { readFileSync } from 'fs';
import { join } from 'path';
import {
  obligatoriosVacios,
  validarDatosFicha,
  type ModoValidacionDatos,
} from './datos-ficha-esquema';
import {
  plantillaFormulario,
  type FormularioEsquema,
} from './formulario-esquema';

/**
 * HT-43-T02 (SIG-343): validación de valores de la ficha contra el esquema.
 * Los casos del JSON los corre también el frontend
 * (modules/campo/validar-datos-ficha.test.mjs): cliente y servidor deben
 * aceptar, rechazar y explicar lo mismo.
 */
interface Caso {
  nombre: string;
  modo: ModoValidacionDatos;
  datos: unknown;
  errores: { clave: string; mensaje: string }[];
  datosNormalizados?: Record<string, unknown>;
}
const { formulario, casos } = JSON.parse(
  readFileSync(join(__dirname, 'datos-ficha.casos.json'), 'utf8'),
) as { formulario: FormularioEsquema; casos: Caso[] };

describe('validarDatosFicha — casos compartidos con el frontend', () => {
  it.each(casos.map((c) => [c.nombre, c] as const))('%s', (_n, caso) => {
    const r = validarDatosFicha(formulario, caso.datos, caso.modo);
    expect(r.errores).toEqual(caso.errores);
    expect(r.valido).toBe(caso.errores.length === 0);
    if (caso.datosNormalizados) expect(r.datos).toEqual(caso.datosNormalizados);
  });
});

describe('validarDatosFicha — reglas propias del servidor', () => {
  it('la plantilla de la biblioteca global valida un envío completo', () => {
    const f = plantillaFormulario({
      clave: 'dosimetria',
      tipoReferencia: 'puesto',
    });
    const r = validarDatosFicha(
      f,
      {
        fecha: '2026-11-18',
        hora_inicio: '07:00',
        hora_fin: '15:00',
        puesto: 'Operador',
        equipo: 'Dosímetro',
        serie: 'D-01',
        resultado: 82.35,
      },
      'envio',
    );
    expect(r).toEqual(expect.objectContaining({ valido: true, errores: [] }));
  });

  it('el borrador no exige obligatorios, pero el envío sí', () => {
    const f = plantillaFormulario({
      clave: 'iluminacion',
      tipoReferencia: 'area',
    });
    expect(validarDatosFicha(f, {}, 'borrador').valido).toBe(true);
    const envio = validarDatosFicha(f, {}, 'envio');
    expect(envio.valido).toBe(false);
    expect(envio.errores.map((e) => e.clave)).toEqual(
      obligatoriosVacios(f, {}).map((c) => c.clave),
    );
  });

  it('no deja pasar claves fuera del esquema (no se cuelan datos por la API)', () => {
    const r = validarDatosFicha(
      formulario,
      { __proto__x: 1, resultado: 10 },
      'borrador',
    );
    expect(r.valido).toBe(false);
    expect(r.datos).toEqual({ resultado: 10 });
  });

  it('obligatoriosVacios ignora opcionales y ve los llenos', () => {
    expect(
      obligatoriosVacios(formulario, { fecha: '2026-11-18', puesto: 'x' }).map(
        (c) => c.clave,
      ),
    ).toEqual(['hora_inicio', 'resultado']);
  });
});
