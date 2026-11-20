/**
 * HT-52 · suite E2E de los flujos críticos (#61).
 *
 * Local:   frontend en :3002 (`next dev -p 3002`) + backend en :3001 SIN --watch,
 *          base local sembrada con `npm run semilla` y E2E_CLAVE en `.env.local`.
 * CI (HT-52-T03, .github/workflows/e2e.yml): staging efímero con la composición de
 *          HT-30 en :3000; la semilla corre dentro de Compose y aquí E2E_SIN_SEMILLA=1.
 *
 * Cada escenario se titula con los pasos del diagrama que cubre (`F4.3–F4.6`) y
 * el espacio (`[SM]`, `[CV]`): `matriz.mjs` arma la trazabilidad desde el JSON.
 */
import { defineConfig } from '@playwright/test';
import { readFileSync, existsSync } from 'node:fs';

// .env.local (ignorado por git) con E2E_CLAVE; en CI la variable llega del entorno.
if (existsSync(new URL('./.env.local', import.meta.url))) {
  for (const linea of readFileSync(new URL('./.env.local', import.meta.url), 'utf8').split(/\r?\n/)) {
    const m = /^([A-Z0-9_]+)=(.*)$/.exec(linea.trim());
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
  }
}

export default defineConfig({
  testDir: './flujos',
  globalSetup: './preparacion.ts',
  timeout: 90_000,
  expect: { timeout: 15_000 },
  // Los flujos comparten la base: en serie, como corre la operación real.
  workers: 1,
  fullyParallel: false,
  retries: process.env.CI ? 1 : 0,
  reporter: [
    ['list'],
    ['html', { outputFolder: 'reporte/html', open: 'never' }],
    ['json', { outputFile: 'reporte/resultados.json' }],
  ],
  outputDir: 'test-results',
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:3002',
    // Local: Edge instalado. CI (Linux): Chromium de Playwright (E2E_CANAL=chromium).
    channel: process.env.E2E_CANAL === 'chromium' ? undefined : (process.env.E2E_CANAL ?? 'msedge'),
    viewport: { width: 1280, height: 900 },
    locale: 'es-PE',
    timezoneId: 'America/Lima',
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
    acceptDownloads: true,
  },
});
