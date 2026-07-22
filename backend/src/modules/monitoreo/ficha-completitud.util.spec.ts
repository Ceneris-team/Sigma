import {
  camposFaltantes,
  camposObligatoriosCompletos,
  evaluarCamposFicha,
  type FichaParaCompletitud,
} from './ficha-completitud.util';

const FICHA_BASE: FichaParaCompletitud = {
  fechaCampo: '2026-07-20',
  horaInicio: '08:00',
  horaFin: '20:00',
  dniEvaluado: null,
  nombreEvaluado: null,
  puestoEvaluado: null,
  areaEvaluado: 'Planta concentradora',
  puntoMonitoreo: 'Planta concentradora',
  codigoCadena: 'SM-001',
  equipoId: 'SN-123',
  datosAgente: null,
};

function evaluarSonometria(datosAgente: Record<string, unknown>) {
  return evaluarCamposFicha(
    { ...FICHA_BASE, datosAgente },
    'sonometria',
    true,
  );
}

describe('evaluarCamposFicha', () => {
  it('marca como pendiente un campo del agente que nunca llegó en datos_agente', () => {
    const campos = evaluarSonometria({ monitorista: 'Juan Pérez' });
    const puestos = campos.find((c) => c.clave === 'filasEvaluacion');

    expect(puestos).toBeDefined();
    expect(puestos?.obligatorio).toBe(true);
    expect(puestos?.completo).toBe(false);
    expect(camposObligatoriosCompletos(campos)).toBe(false);
  });

  it('no da por completa una tabla cuyas filas solo tienen marcadores «—»', () => {
    const campos = evaluarSonometria({
      monitorista: 'Juan Pérez',
      filasEvaluacion: [
        { puesto: '—', proteccionAuditiva: '—' },
        { puesto: '—', proteccionAuditiva: '—' },
      ],
    });

    expect(campos.find((c) => c.clave === 'filasEvaluacion')?.completo).toBe(false);
    expect(camposFaltantes(campos)).toContain(
      'Puestos que laboran dentro del área evaluada',
    );
  });

  it('da por completa una tabla con al menos una fila con todas sus celdas llenas', () => {
    const campos = evaluarSonometria({
      monitorista: 'Juan Pérez',
      filasEvaluacion: [
        { puesto: 'Operador de molino', proteccionAuditiva: 'Tapón 3M 1100' },
        { puesto: '—', proteccionAuditiva: '—' },
      ],
    });

    expect(campos.find((c) => c.clave === 'filasEvaluacion')?.completo).toBe(true);
  });

  it('exige los campos enviados por el formulario aunque no estén en el catálogo', () => {
    const campos = evaluarSonometria({
      monitorista: 'Juan Pérez',
      campoNuevoDelFormulario: '',
    });

    const nuevo = campos.find((c) => c.clave === 'campoNuevoDelFormulario');
    expect(nuevo?.obligatorio).toBe(true);
    expect(nuevo?.completo).toBe(false);
    expect(nuevo?.etiqueta).toBe('Campo nuevo del formulario');
  });

  it('ignora los datos técnicos y derivados de importaciones', () => {
    const campos = evaluarSonometria({ incluirGraficaPdf: false, estadisticas: [] });

    expect(campos.some((c) => c.clave === 'incluirGraficaPdf')).toBe(false);
    expect(campos.some((c) => c.clave === 'estadisticas')).toBe(false);
  });

  it('exige todas las respuestas de un cuestionario', () => {
    const campos = evaluarCamposFicha(
      {
        ...FICHA_BASE,
        dniEvaluado: '12345678',
        nombreEvaluado: 'Ana Torres',
        puestoEvaluado: 'Analista',
        datosAgente: {
          monitorista: 'Juan Pérez',
          apartado1: { p1: 'Siempre', p2: '' },
        },
      },
      'factores_psicosociales',
      false,
    );

    expect(campos.find((c) => c.clave === 'apartado1')?.completo).toBe(false);
  });

  it('no exige EPP en vibración: el catálogo está retirado de esa ficha', () => {
    const campos = evaluarCamposFicha(
      {
        ...FICHA_BASE,
        dniEvaluado: '12345678',
        nombreEvaluado: 'Ana Torres',
        puestoEvaluado: 'Operadora',
        datosAgente: { monitorista: 'Juan Pérez' },
      },
      'vibracion_mano_brazo',
      false,
    );

    expect(campos.some((c) => c.clave === 'epp')).toBe(false);
  });

  it('no exige la observación opcional de cada ítem del cuestionario', () => {
    const campos = evaluarCamposFicha(
      {
        ...FICHA_BASE,
        dniEvaluado: '12345678',
        nombreEvaluado: 'Ana Torres',
        puestoEvaluado: 'Analista',
        datosAgente: {
          monitorista: 'Juan Pérez',
          evaluacion: {
            item1: { respuesta: 'Sí', observacion: '' },
            item2: { respuesta: 'No', observacion: '' },
          },
        },
      },
      'uso_pantallas',
      false,
    );

    expect(campos.find((c) => c.clave === 'evaluacion')?.completo).toBe(true);
  });

  it('todos los campos listados son obligatorios', () => {
    const campos = evaluarSonometria({ monitorista: 'Juan Pérez' });
    expect(campos.every((c) => c.obligatorio)).toBe(true);
  });
});
