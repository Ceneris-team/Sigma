import {
  aplicarAjustes,
  basePlantilla,
  esVacio,
  validarAjustes,
  SECCIONES,
} from './plantilla.model';

describe('HU-29 · configuración e herencia', () => {
  it('hereda la base y modifica únicamente las propiedades explícitas del agente', () => {
    const base = aplicarAjustes(basePlantilla('informe'), {
      titulo: 'Base minera',
      textoLegal: 'Condición del cliente',
      secciones: { resultados: { titulo: 'Mediciones aprobadas' } },
    });
    const agente = aplicarAjustes(base, {
      omitirVacios: true,
      secciones: { resultados: { visible: false } },
    });
    expect(agente.titulo).toBe('Base minera');
    expect(agente.textoLegal).toBe('Condición del cliente');
    expect(agente.secciones.resultados).toEqual({
      titulo: 'Mediciones aprobadas',
      visible: false,
    });
    expect(base.secciones.resultados.visible).toBe(true);
    expect(base.omitirVacios).toBe(false);
  });
  it('la herencia sigue cambios posteriores de la base y permite borrar un texto heredado', () => {
    const base = aplicarAjustes(basePlantilla('cadena'), {
      textoLegal: 'Nuevo texto',
      titulo: 'Nueva base',
    });
    const agente = aplicarAjustes(base, { textoLegal: '' });
    expect(agente.titulo).toBe('Nueva base');
    expect(agente.textoLegal).toBe('');
    expect(aplicarAjustes(base, {})).toEqual(base);
  });
  it.each([null, undefined, '', '   ', []])(
    'reconoce ausencia de datos: %p',
    (value) => expect(esVacio(value)).toBe(true),
  );
  it.each([0, false, '0', 'No', ['dato']])(
    'conserva valores válidos: %p',
    (value) => expect(esVacio(value)).toBe(false),
  );
  it.each([
    { orden: ['proyecto'] },
    { orden: SECCIONES.map(() => 'legal') },
    { titulo: '' },
    { titulo: 'x'.repeat(121) },
    { textoLegal: 'x'.repeat(8001) },
    { omitirVacios: 'true' },
    { secciones: { desconocida: {} } },
    { secciones: { legal: { visible: 'false' } } },
    { secciones: { legal: { titulo: '' } } },
    { tenantId: 'otro' },
    { constructor: 'ejecutable' },
    { secciones: null },
  ])('rechaza configuración inválida o claves desconocidas: %p', (value) =>
    expect(() => validarAjustes(value)).toThrow(),
  );
  it('admite un orden completo sin duplicados y texto plano', () => {
    const ajustes = {
      orden: [...SECCIONES].reverse(),
      textoLegal: '<script>texto literal</script>',
    };
    expect(() => validarAjustes(ajustes)).not.toThrow();
  });
});
