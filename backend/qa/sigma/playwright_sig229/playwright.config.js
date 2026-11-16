import { defineConfig } from '@playwright/test';

// Las salidas van fuera de backend/ (QA_SIG229_SALIDA) y se copian después a
// 03_Evidencias/SIG-229/.
export default defineConfig({
  testDir: '.',
  testMatch: 'sig229.spec.js',
  timeout: 150_000,
  workers: 1,
  fullyParallel: false,
  reporter: [
    ['list'],
    ['html', { outputFolder: `${process.env.QA_SIG229_SALIDA}/playwright`, open: 'never' }],
    ['json', { outputFile: `${process.env.QA_SIG229_SALIDA}/EV-SIG229_playwright.json` }],
  ],
  outputDir: `${process.env.QA_SIG229_SALIDA}/resultados`,
  use: {
    baseURL: 'http://localhost:3000',
    channel: 'msedge',
    viewport: { width: 1280, height: 800 },
    locale: 'es-PE',
    timezoneId: 'America/Lima',
    screenshot: 'on',
  },
});
