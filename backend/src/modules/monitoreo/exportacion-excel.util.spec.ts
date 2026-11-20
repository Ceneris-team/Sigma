import { agruparMonitoristas } from './exportacion-excel.util';

describe('HU-35 OBS-43 · agruparMonitoristas', () => {
  it('une las formas de escribir al mismo monitorista y muestra la mejor escrita', () => {
    expect(
      agruparMonitoristas([
        { nombre: 'LUIS PEREZ', fichas: 5 },
        { nombre: 'Luis Pérez', fichas: 1 },
        { nombre: 'luis  perez', fichas: 2 },
        { nombre: 'María Gómez', fichas: 1 },
      ]),
    ).toEqual(['Luis Pérez', 'María Gómez']);
  });

  it('si la escritura empata, gana la más usada; ignora nombres vacíos y ordena sin importar tildes', () => {
    expect(
      agruparMonitoristas([
        { nombre: 'Ana Ruiz', fichas: 1 },
        { nombre: 'ana ruiz', fichas: 3 },
        { nombre: '   ', fichas: 4 },
        { nombre: 'Álvaro Díaz', fichas: 1 },
      ]),
    ).toEqual(['Álvaro Díaz', 'ana ruiz']);
  });
});
