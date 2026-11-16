import { defineConfig } from '@playwright/test';

// Las salidas van fuera de backend/ (QA_HU08_SALIDA): `nest --watch` reinicia el API si algo se escribe dentro.
export default defineConfig({
  testDir: '.',
  testMatch: 'hu08.spec.js',
  timeout: 120_000,
  workers: 1,
  fullyParallel: false,
  reporter: [['list'], ['json', { outputFile: `${process.env.QA_HU08_SALIDA}/playwright.json` }], ['html', { outputFolder: `${process.env.QA_HU08_SALIDA}/playwright`, open: 'never' }]],
  outputDir: `${process.env.QA_HU08_SALIDA}/resultados`,
  use: {
    baseURL: 'http://localhost:3000',
    channel: 'msedge',
    viewport: { width: 1280, height: 900 },
    locale: 'es-PE',
    timezoneId: 'America/Lima',
    screenshot: 'on',
  },
});
