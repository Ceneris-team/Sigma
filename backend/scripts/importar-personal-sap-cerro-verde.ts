/**
 * Carga el listado SAP de Cerro Verde que RRHH entrega al monitorista
 * ("Listado de Nombres ... - base de datos de usuarios monitoreados.xlsx") en
 * `personal_sap` y, de paso, en `personal` (programa CV) — exactamente lo mismo
 * que hace el botón de importar de /inicioCV/personal, pero sin pasar por la UI.
 *
 * Reutiliza `PersonalSapService` a propósito: la lógica de upsert por código SAP
 * y de sincronización con `personal` vive ahí y no debe duplicarse aquí.
 *
 * Uso: npm run db:importar:personal-sap -- "C:\ruta\al\listado.xlsx"
 */
import * as dotenv from 'dotenv';
import * as fs from 'fs';
import * as path from 'path';
import { db } from '../src/db';
import { PersonalSapService } from '../src/modules/personal/personal-sap.service';

dotenv.config({ path: path.join(__dirname, '..', '.env') });

const RUTA_POR_DEFECTO = path.join(
  process.env.USERPROFILE ?? '',
  'Desktop',
  'Listado de Nombres Junio 2026 - base de datos de usurioa monitoreados.xlsx',
);

async function main() {
  const ruta = process.argv[2] ?? RUTA_POR_DEFECTO;
  if (!fs.existsSync(ruta)) {
    throw new Error(`No se encontró el Excel en: ${ruta}`);
  }

  console.log(`Importando: ${ruta}`);
  const servicio = new PersonalSapService(db as never);
  const resultado = await servicio.importarExcel(fs.readFileSync(ruta));

  console.log('Listado SAP (personal_sap):');
  console.log(`  total leídos : ${resultado.total}`);
  console.log(`  creados      : ${resultado.creados}`);
  console.log(`  actualizados : ${resultado.actualizados}`);
  console.log('Colaboradores usables en cadenas (personal):');
  console.log(`  creados      : ${resultado.personalCreados}`);
  console.log(`  actualizados : ${resultado.personalActualizados}`);
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
