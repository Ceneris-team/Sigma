/**
 * HU-34 · SIG-298: la norma con que nacen los límites de gases es
 * configuración del espacio (programas.norma_gases), no un código de cliente.
 */
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { ActualizarEspacioDto } from '../configuracion-espacio/dto/actualizar-espacio.dto';
import {
  NORMAS_GASES,
  REFERENCIA_SSO,
  referenciaDeNorma,
  SIN_REFERENCIA,
} from './umbrales/analisis-datos-umbrales';

const errores = (cuerpo: object) =>
  validateSync(plainToInstance(ActualizarEspacioDto, cuerpo)).map(
    (e) => e.property,
  );

describe('HU-34 · norma de gases por configuración del espacio', () => {
  it('sin norma, todo gas nace sin límites', () => {
    expect(referenciaDeNorma(null, 'H2S')).toEqual(SIN_REFERENCIA);
    expect(referenciaDeNorma(undefined, 'O2')).toEqual(SIN_REFERENCIA);
  });

  it('con SSOst0026 nacen los valores del estándar y su cita', () => {
    expect(referenciaDeNorma(REFERENCIA_SSO, 'H2S')).toEqual(
      NORMAS_GASES[REFERENCIA_SSO].valores.H2S,
    );
    expect(referenciaDeNorma(REFERENCIA_SSO, 'H2S').fuenteNorma).toBe(
      REFERENCIA_SSO,
    );
  });

  it('un gas que la norma no cubre nace sin límites (el LEL es configuración de equipos)', () => {
    expect(referenciaDeNorma(REFERENCIA_SSO, 'LEL')).toEqual(SIN_REFERENCIA);
    expect(referenciaDeNorma(REFERENCIA_SSO, 'XYZ')).toEqual(SIN_REFERENCIA);
  });

  it('una clave desconocida no siembra nada', () => {
    expect(referenciaDeNorma('Otra norma', 'H2S')).toEqual(SIN_REFERENCIA);
  });

  it('el catálogo ofrece los gases del estándar, no el LEL', () => {
    expect(Object.keys(NORMAS_GASES[REFERENCIA_SSO].valores).sort()).toEqual([
      'CL2',
      'CO',
      'CO2',
      'CS2',
      'H2S',
      'NH3',
      'NOX',
      'O2',
      'SO2',
    ]);
  });

  it('PATCH /configuracion-espacio acepta una norma del catálogo o null, y rechaza otra', () => {
    expect(errores({ normaGases: REFERENCIA_SSO })).toEqual([]);
    expect(errores({ normaGases: null })).toEqual([]);
    expect(errores({})).toEqual([]);
    expect(errores({ normaGases: 'Norma inventada' })).toEqual(['normaGases']);
  });
});
