import { AlmacenamientoService } from '../src/modules/upload/almacenamiento.service';

/** Doble explícito para suites de otras HU sin tablas de almacenamiento/ClamAV.
 * SS-31 verifica el servicio real por SQL y HTTP en ss31-sql.integration.spec.ts.
 * No sustituye JWT, permisos, validación de archivos ni el parser del escenario.
 */
export const ALMACENAMIENTO_FIXTURE = {
  provide: AlmacenamientoService,
  useValue: {
    async proteger<T>(
      _archivos: unknown[],
      materializar: () => Promise<void>,
      continuar: () => Promise<T>,
    ): Promise<T> {
      await materializar();
      return continuar();
    },
  },
};
