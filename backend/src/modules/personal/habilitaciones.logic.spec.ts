import {
  calcularEstadoDesdeFecha,
  evaluarAptoSede,
  estadoPermiteIngreso,
  type HabilitacionRegistro,
  type TipoRequerido,
} from './habilitaciones.logic';

describe('habilitaciones.logic (HU-08)', () => {
  const sedeA: TipoRequerido[] = [
    { id: 'tipo-sctr', nombre: 'SCTR', obligatorio: true },
    { id: 'tipo-anexo4', nombre: 'Anexo 4', obligatorio: true },
  ];

  const sedeB: TipoRequerido[] = [
    { id: 'tipo-sctr', nombre: 'SCTR', obligatorio: true },
  ];

  it('Anexo 4 vencido en Sede A → No apto; Sede B sin Anexo 4 → Apto', () => {
    const habs: HabilitacionRegistro[] = [
      {
        id: 'h1',
        tipoHabilitacionId: 'tipo-sctr',
        estado: 'vigente',
        vigente: true,
        fechaVencimiento: '2030-01-01',
      },
      {
        id: 'h2',
        tipoHabilitacionId: 'tipo-anexo4',
        estado: 'vencida',
        vigente: true,
        fechaVencimiento: '2020-01-01',
      },
    ];

    const resA = evaluarAptoSede(sedeA, habs);
    expect(resA.apto).toBe(false);
    expect(resA.documentoFaltanteOVencido).toBe('Anexo 4');

    const resB = evaluarAptoSede(sedeB, habs);
    expect(resB.apto).toBe(true);
    expect(resB.documentoFaltanteOVencido).toBeNull();
  });

  it('por_vencer sigue permitiendo ingreso', () => {
    expect(estadoPermiteIngreso('por_vencer')).toBe(true);
    expect(estadoPermiteIngreso('vigente')).toBe(true);
    expect(estadoPermiteIngreso('vencida')).toBe(false);
    expect(estadoPermiteIngreso('sin_documento')).toBe(false);
  });

  it('calcularEstadoDesdeFecha alinea con trigger (vigente / por_vencer / vencida)', () => {
    const hoy = '2026-05-21';
    expect(calcularEstadoDesdeFecha('2027-12-08', hoy)).toBe('vigente');
    expect(calcularEstadoDesdeFecha('2026-06-01', hoy)).toBe('por_vencer');
    expect(calcularEstadoDesdeFecha('2026-05-01', hoy)).toBe('vencida');
    expect(calcularEstadoDesdeFecha(null, hoy)).toBe('vigente');
  });

  it('documento obligatorio faltante → No apto', () => {
    const res = evaluarAptoSede(sedeA, [
      {
        id: 'h1',
        tipoHabilitacionId: 'tipo-sctr',
        estado: 'vigente',
        vigente: true,
        fechaVencimiento: '2030-06-01',
      },
    ]);
    expect(res.apto).toBe(false);
    expect(res.motivo).toContain('Falta documento');
  });
});
