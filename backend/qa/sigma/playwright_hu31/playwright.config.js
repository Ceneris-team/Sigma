import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: '.',
  testMatch: 'hu31.spec.js',
  timeout: 180_000,
  workers: 1,
  fullyParallel: false,
  reporter: [['list'], ['html', { outputFolder: `${process.env.QA_HU31_SALIDA}/playwright`, open: 'never' }]],
  outputDir: `${process.env.QA_HU31_SALIDA}/resultados`,
  use: {
    baseURL: 'http://localhost:3012',
    channel: 'msedge',
    viewport: { width: 1280, height: 800 },
    locale: 'es-PE',
    timezoneId: 'America/Lima',
    screenshot: 'on',
    acceptDownloads: true,
  },
});
