import { faltantesBlackline, rangoFechas } from './analisis-datos.service';

describe('faltantesBlackline', () => {
  const eq = '3571044063';

  it('acepta el juego completo de un equipo, con o sin los opcionales', () => {
    expect(
      faltantesBlackline([
        { tipo: 'largo', equipos: [eq] },
        { tipo: 'device-log', equipos: [eq] },
        { tipo: 'device-report', equipos: [eq] },
      ]),
    ).toEqual([]);
    expect(
      faltantesBlackline([
        { tipo: 'largo', equipos: [eq] },
        { tipo: 'device-log', equipos: [eq] },
        { tipo: 'device-report', equipos: [eq] },
        { tipo: 'pivot-promedio', equipos: [] },
        { tipo: 'pivot-twa', equipos: [] },
      ]),
    ).toEqual([]);
  });

  it('rechaza el Device Log solo: fue el que dibujó huecos que el STEL cubría', () => {
    expect(faltantesBlackline([{ tipo: 'device-log', equipos: [eq] }])).toEqual(
      [{ equipo: eq, faltan: ['largo', 'device-report'] }],
    );
  });

  it('exige el juego por equipo cuando el lote trae varios', () => {
    expect(
      faltantesBlackline([
        { tipo: 'largo', equipos: [eq, 'B'] },
        { tipo: 'device-log', equipos: [eq] },
        { tipo: 'device-report', equipos: [eq, 'B'] },
      ]),
    ).toEqual([{ equipo: 'B', faltan: ['device-log'] }]);
  });

  it('rechaza un lote de solo pivots: traen límites, no serie', () => {
    expect(faltantesBlackline([{ tipo: 'pivot-twa', equipos: [] }])).toEqual([
      { equipo: null, faltan: ['largo', 'device-log', 'device-report'] },
    ]);
  });

  it('no le pide nada a Crowcon', () => {
    expect(faltantesBlackline([{ tipo: 'crowcon', equipos: ['X'] }])).toEqual(
      [],
    );
  });
});

describe('rangoFechas', () => {
  it('un hasta sin hora incluye todo el día', () => {
    expect(rangoFechas('2026-08-24', '2026-08-24')).toEqual({
      desde: '2026-08-24T00:00:00',
      hastaExcl: '2026-08-25T00:00:00',
    });
  });

  it('con hora corta al segundo, inclusive', () => {
    expect(rangoFechas('2026-08-24T05:35:23', '2026-08-24T18:23:26')).toEqual({
      desde: '2026-08-24T05:35:23',
      hastaExcl: '2026-08-24T18:23:27',
    });
    expect(rangoFechas('', '2026-08-24T18:23')).toEqual({
      desde: null,
      hastaExcl: '2026-08-24T18:23:01',
    });
  });
});
