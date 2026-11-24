import { compilarAgente, validarEsquema } from './motor-esquema';
import { motorAgente, obtenerEsquemaAgente } from './catalogo';

const muestras = {
  dosimetria: {
    ubicacion: 'Taller de mantenimiento',
    respuesta: 'Lenta',
    tasaCambio: 3,
    ponderacion: 'A',
    precalibracionDb: 114,
    postcalibracionDb: 114,
    periodoEvaluacion: 8,
    dosisPorcentaje: 75,
    twa12DbA: 82,
    lpAeqT: 84,
    lmp: 85,
    serieDosimetro: 'DOS-001',
    serieCalibrador: 'CAL-001',
    operaEquipo: 'no',
  },
  vibracion: {
    ubicacion: 'Operaciones',
    tipoVibracion: 'Cuerpo Completo',
    operaEquipo: 'si',
    numeroEquipo: 'CAM-001',
    serieVibrometro: 'VIB-001',
    tiempoExposicion: 8,
    aceleracionX: 0.4,
    aceleracionY: 0.3,
    aceleracionZ: 0.6,
    sistemaAmortiguacion: 'Mecánico',
    estadoAsiento: 'Sin Irregularidades',
  },
  polvo: {
    ubicacion: 'Chancado',
    tipoMuestreo: 'Personal',
    nombreColaborador: 'Trabajador de prueba',
    registro: 'PRUEBA-001',
    regimen: '5x5',
    serieBomba: 'BOM-001',
    serieCalibrador: 'CAL-001',
    codigoCassette: 'CAS-001',
    flujoPre: 2,
    flujoPost: 2.2,
    tiempoMuestreo: 480,
  },
};

describe('HT-42: contrato versionado de higiene', () => {
  test.each([null, undefined, [], 42, 'texto'])(
    'rechaza una raíz inválida: %p',
    (datos) => {
      expect(motorAgente('polvo', '1.0.0').evaluar(datos).valido).toBe(false);
    },
  );
  test.each(Object.keys(muestras))(
    '%s cumple Draft-07 y el contrato del motor',
    (agente) => {
      expect(validarEsquema(obtenerEsquemaAgente(agente, '1.0.0'))).toEqual([]);
      const resultado = motorAgente(agente, '1.0.0').evaluar(
        muestras[agente as keyof typeof muestras],
      );
      expect(resultado.errores).toEqual([]);
      expect(resultado.valido).toBe(true);
    },
  );

  test('opera equipo exige su número; no opera permite omitirlo y oculta la sección', () => {
    const motor = motorAgente('dosimetria', '1.0.0');
    expect(
      motor.evaluar({ ...muestras.dosimetria, operaEquipo: 'si' }).valido,
    ).toBe(false);
    expect(motor.evaluar(muestras.dosimetria).valido).toBe(true);
    expect(
      motor.seccionesVisibles(muestras.dosimetria).map((s) => s.id),
    ).not.toContain('equipo');
    expect(
      motor.seccionesVisibles({ operaEquipo: 'si' }).map((s) => s.id),
    ).toContain('equipo');
  });

  test('sin selector no se activa if y se informa el required del selector', () => {
    const datos: Record<string, unknown> = { ...muestras.dosimetria };
    delete datos.operaEquipo;
    const errores = motorAgente('dosimetria', '1.0.0').evaluar(datos).errores;
    expect(errores.some((e) => e.regla === 'required')).toBe(true);
    expect(errores.some((e) => e.regla === 'if')).toBe(false);
  });

  test('vibración separa mano-brazo y cuerpo completo, y condiciona asiento al equipo', () => {
    const motor = motorAgente('vibracion', '1.0.0');
    const datos: Record<string, unknown> = { ...muestras.vibracion };
    delete datos.estadoAsiento;
    expect(motor.evaluar(datos).valido).toBe(false);
    expect(motor.evaluar({ ...datos, operaEquipo: 'no' }).valido).toBe(true);
    const mano = { ...datos, tipoVibracion: 'Mano - Brazo' };
    expect(motor.evaluar(mano).valido).toBe(false);
    expect(motor.evaluar({ ...mano, herramienta: 'Taladro' }).valido).toBe(
      true,
    );
    const visibles = motor.seccionesVisibles(mano).map((s) => s.id);
    expect(visibles).toContain('mano');
    expect(visibles).not.toContain('cuerpo');
  });

  test('polvo ambiental exige No Aplica; personal exige identificación', () => {
    const motor = motorAgente('polvo', '1.0.0');
    expect(
      motor.evaluar({ ...muestras.polvo, tipoMuestreo: 'Ambiental' }).valido,
    ).toBe(false);
    expect(
      motor.evaluar({
        ...muestras.polvo,
        tipoMuestreo: 'Ambiental',
        nombreColaborador: 'No Aplica',
        registro: 'No Aplica',
        regimen: 'No Aplica',
      }).valido,
    ).toBe(true);
    expect(motor.evaluar({ ...muestras.polvo, registro: '' }).valido).toBe(
      false,
    );
  });

  test('calcula caudal y volumen con unidades explícitas; ignora derivados del cliente', () => {
    const original = { ...muestras.polvo, volumenM3: 999 };
    const r = motorAgente('polvo', '1.0.0').evaluar(original);
    expect(r.valido).toBe(true);
    expect(r.datos.flujoPromedio).toBeCloseTo(2.1);
    expect(r.datos.volumenLitros).toBeCloseTo(1008);
    expect(r.datos.volumenM3).toBeCloseTo(1.008);
    expect(original.volumenM3).toBe(999);
  });

  test.each([
    ['humedad', 101],
    ['temperatura', -90],
    ['presion', 0],
    ['tasaCambio', '3'],
    ['periodoEvaluacion', 0],
    ['campoInventado', 123],
  ])(
    'rechaza %s inválido sin convertir tipos ni descartar campos',
    (campo, valor) => {
      expect(
        motorAgente('dosimetria', '1.0.0').evaluar({
          ...muestras.dosimetria,
          [campo]: valor,
        }).valido,
      ).toBe(false);
    },
  );

  test('fotos valida tipo, tamaño, cantidad y descripción', () => {
    const motor = motorAgente('polvo', '1.0.0');
    const foto = {
      archivoId: 'foto-001',
      mime: 'image/jpeg',
      bytes: 1024,
      descripcion: 'Bomba instalada',
    };
    const evaluar = (fotos: unknown[]) =>
      motor.evaluar({ ...muestras.polvo, fotos }).valido;
    expect(evaluar([foto])).toBe(true);
    expect(evaluar([{ ...foto, mime: 'application/pdf' }])).toBe(false);
    expect(evaluar([{ ...foto, bytes: 15728641 }])).toBe(false);
    expect(evaluar([{ ...foto, descripcion: '   ' }])).toBe(false);
    expect(evaluar(Array(11).fill(foto))).toBe(false);
  });

  test('revisión desconocida falla sin recurrir a la última y catálogo no se muta', () => {
    expect(() => motorAgente('polvo', '2.0.0')).toThrow('no soportado');
    const esquema = obtenerEsquemaAgente('polvo', '1.0.0');
    esquema['x-sigma'].revision = '9.0.0';
    expect(motorAgente('polvo', '1.0.0').identidad.revision).toBe('1.0.0');
    expect(validarEsquema(esquema)).toContain(
      '$id no coincide con agente y revisión',
    );
  });

  test('rechaza referencias desconocidas, ciclos y operaciones arbitrarias', () => {
    const esquema = obtenerEsquemaAgente('polvo', '1.0.0');
    esquema['x-sigma'].calculos[0].entradas = ['volumenM3'];
    expect(validarEsquema(esquema).join()).toContain('circular');
    (esquema['x-sigma'].calculos[0] as { operacion: string }).operacion =
      'eval';
    expect(() => compilarAgente(esquema)).toThrow('Esquema inválido');
    const otro = obtenerEsquemaAgente('polvo', '1.0.0');
    otro['x-sigma'].secciones[0].campos.push('inexistente');
    expect(validarEsquema(otro)).toContain('Campo desconocido: inexistente');
  });

  test('rechaza $ref externo y keyword de JSON Schema mal formado', () => {
    const esquema = obtenerEsquemaAgente('polvo', '1.0.0');
    (esquema.properties.ubicacion as Record<string, unknown>).$ref =
      'https://example.com/schema';
    expect(validarEsquema(esquema)).toContain('Solo se admiten $ref locales');
    (esquema.properties.ubicacion as Record<string, unknown>).minLength = -1;
    expect(validarEsquema(esquema).length).toBeGreaterThan(0);
  });

  test('cálculos incompletos no retienen valores previos; cero y NaN no se aceptan', () => {
    const motor = motorAgente('polvo', '1.0.0');
    const datos: Record<string, unknown> = {
      ...muestras.polvo,
      volumenM3: 123,
    };
    delete datos.flujoPre;
    const r = motor.evaluar(datos);
    expect(r.valido).toBe(false);
    expect(r.datos.volumenM3).toBeUndefined();
    expect(motor.evaluar({ ...muestras.polvo, flujoPre: NaN }).valido).toBe(
      false,
    );
    const esquema = obtenerEsquemaAgente('polvo', '1.0.0');
    esquema['x-sigma'].calculos[2].entradas = ['volumenLitros', 0];
    expect(
      compilarAgente(esquema)
        .evaluar(muestras.polvo)
        .errores.some((e) => e.regla === 'calculo'),
    ).toBe(true);
  });
});
