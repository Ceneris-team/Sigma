import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: '.',
  testMatch: 'hu23.spec.js',
  timeout: 60_000,
  workers: 1,
  fullyParallel: false,
  reporter: [['list'], ['html', { outputFolder: `${process.env.QA_HU23_SALIDA}/playwright`, open: 'never' }]],
  outputDir: `${process.env.QA_HU23_SALIDA}/resultados`,
  use: {
    baseURL: 'http://localhost:3002',
    channel: 'msedge',
    viewport: { width: 1280, height: 800 },
    locale: 'es-PE',
    timezoneId: 'America/Lima',
    screenshot: 'on',
  },
});
