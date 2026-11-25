import { defineConfig } from '@playwright/test';

// Salidas fuera de backend/ (QA_HU40_SALIDA); se copian a 03_Evidencias/HU-40 al final.
export default defineConfig({
  testDir: '.',
  testMatch: 'hu40.spec.js',
  timeout: 240_000,
  workers: 1,
  fullyParallel: false,
  reporter: [['list'], ['html', { outputFolder: `${process.env.QA_HU40_SALIDA}/playwright`, open: 'never' }]],
  outputDir: `${process.env.QA_HU40_SALIDA}/resultados`,
  use: {
    baseURL: 'http://localhost:3002',
    channel: 'msedge',
    viewport: { width: 1280, height: 800 },
    locale: 'es-PE',
    timezoneId: 'America/Lima',
    screenshot: 'on',
  },
});
