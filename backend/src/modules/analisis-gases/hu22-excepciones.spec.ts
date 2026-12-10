import { AnalisisDatosService } from './analisis-datos.service';
import { motivosFlota, type DetectorFlota } from './flota-gases';

const normal: Omit<DetectorFlota, 'motivos'> = {
  equipo: 'NORMAL',
  gas: 'H2S',
  gases: ['H2S'],
  alarmas: 0,
  horasFueraLimite: 0,
  jornadasSinRegistrar: 0,
  estadoCalibracion: 'vigente',
  fechaProximaCalibracion: '2027-12-31',
};
describe('HU-22 T01: condiciones de excepción', () => {
  it.each([
    [{ alarmas: 1 }, ['alarmas']],
    [{ horasFueraLimite: 1 / 3600 }, ['fuera_limite']],
    [{ jornadasSinRegistrar: 1 }, ['sin_registro']],
    [{ estadoCalibracion: 'vencida' }, ['calibracion_vencida']],
    [{ estadoCalibracion: 'sin_certificado' }, ['sin_certificado']],
    [{ estadoCalibracion: 'por_vencer' }, []],
    [{}, []],
  ])('clasifica %p sin añadir motivos inexistentes', (cambios, motivos) => {
    expect(motivosFlota({ ...normal, ...cambios } as typeof normal)).toEqual(
      motivos,
    );
  });
  it('conserva todos los motivos simultáneos y sin duplicados', () => {
    expect(
      motivosFlota({
        ...normal,
        alarmas: 3,
        horasFueraLimite: 0.5,
        jornadasSinRegistrar: 2,
        estadoCalibracion: 'vencida',
      }),
    ).toEqual([
      'alarmas',
      'fuera_limite',
      'sin_registro',
      'calibracion_vencida',
    ]);
  });
});

describe('HU-22 T02: respuesta de la consulta filtrada', () => {
  const fila = (equipo: string, cambios = {}) => ({
    equipo,
    gases: ['H2S'],
    gas_alarma: null,
    alarmas: 0,
    horas: 0,
    sin_registro: 0,
    calibracion: 'vigente',
    proxima: '2027-12-31',
    ...cambios,
  });
  function servicio(filas: unknown[]): AnalisisDatosService {
    const execute = jest.fn().mockResolvedValue(filas);
    const programaId = jest
      .fn()
      .mockResolvedValue('11111111-1111-4111-8111-111111111111');
    const instancia = Object.create(
      AnalisisDatosService.prototype,
    ) as AnalisisDatosService;
    Object.assign(instancia, { db: { execute }, programaId });
    return instancia;
  }
  const rango = { desde: '2026-12-01', hasta: '2026-12-02' };
  it('una flota sin mediciones devuelve cero totales y cero excepciones', async () => {
    expect(
      await servicio([]).flota({ ...rango, soloExcepciones: true }),
    ).toMatchObject({ totalEquipos: 0, equiposConExcepciones: 0, equipos: [] });
  });
  it('una flota conforme queda vacía al filtrar, manteniendo el total real', async () => {
    expect(
      await servicio([fila('A'), fila('B')]).flota({
        ...rango,
        soloExcepciones: true,
      }),
    ).toMatchObject({ totalEquipos: 2, equiposConExcepciones: 0, equipos: [] });
  });
  it('filtra los conformes y devuelve todos los motivos de cada excepción', async () => {
    const s = servicio([
      fila('A'),
      fila('B', {
        alarmas: 2,
        horas: 0.25,
        sin_registro: 1,
        calibracion: 'vencida',
      }),
      fila('C', { calibracion: 'sin_certificado' }),
    ]);
    const r = await s.flota({ ...rango, soloExcepciones: true });
    expect(r.totalEquipos).toBe(3);
    expect(r.equiposConExcepciones).toBe(2);
    expect(r.equipos.map((d) => d.equipo)).toEqual(['B', 'C']);
    expect(r.equipos[0].motivos).toEqual([
      'alarmas',
      'fuera_limite',
      'sin_registro',
      'calibracion_vencida',
    ]);
    expect(r.equipos[1].motivos).toEqual(['sin_certificado']);
  });
  it('permite consultar toda la flota sin cambiar los contadores', async () => {
    const s = servicio([fila('A'), fila('B', { alarmas: 1 })]);
    const filtrada = await s.flota({ ...rango, soloExcepciones: true });
    const completa = await s.flota({ ...rango, soloExcepciones: false });
    expect(completa.equipos).toHaveLength(2);
    expect(filtrada.equipos).toHaveLength(1);
    expect(completa.totalEquipos).toBe(filtrada.totalEquipos);
    expect(completa.equiposConExcepciones).toBe(filtrada.equiposConExcepciones);
  });
});
