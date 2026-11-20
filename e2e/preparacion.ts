/**
 * Antes de la corrida: en local, resiembra la base (limpia las fichas de
 * corridas anteriores y deja usuarios, proyecto y luxómetro E2E de cero).
 * Contra staging (E2E_BASE_URL) no toca nada: los datos los prepara T03.
 */
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export default function preparacion(): void {
  const local = !process.env.E2E_BASE_URL || ['localhost', '127.0.0.1', '[::1]'].includes(new URL(process.env.E2E_BASE_URL).hostname);
  if (!local || process.env.E2E_SIN_SEMILLA === '1') return;
  execFileSync(process.execPath, [fileURLToPath(new URL('./semilla.cjs', import.meta.url))], {
    stdio: 'inherit',
    env: process.env,
  });
}
