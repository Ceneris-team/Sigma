import { MonitoreoController } from './monitoreo.controller';
import { CATALOGO_AGENTES_HIGIENE } from '../agentes/agentes-catalogo.constants';

describe('Precarga de agentes químicos', () => {
  it.each([
    ['prefillSilice', 'silice'],
    ['prefillParticulasRespirables', 'particulas-respirables'],
    ['prefillParticulasInhalables', 'particulas-inhalables'],
    ['prefillHumosMetalicos', 'humos-metalicos'],
  ] as const)('%s busca el nombre del catálogo', (metodo, clave) => {
    const obtenerPrefill = jest.fn();
    const controlador = Object.assign(
      Object.create(MonitoreoController.prototype) as MonitoreoController,
      { siliceService: { obtenerPrefill } },
    );
    void controlador[metodo]('proyecto', undefined, {});
    const nombre = CATALOGO_AGENTES_HIGIENE.find(
      (a) => a.clave === clave,
    )?.nombre;
    expect(nombre).toBeDefined();
    expect(obtenerPrefill).toHaveBeenCalledWith(
      'proyecto',
      nombre,
      undefined,
      null,
    );
  });
});
