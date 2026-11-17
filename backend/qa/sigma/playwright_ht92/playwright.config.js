import { defineConfig } from '@playwright/test';

// Las salidas van fuera de backend/ (QA_HT92_SALIDA): escribir bajo backend/
// reinicia el API de `nest start --watch` a mitad de la prueba.
export default defineConfig({
  testDir: '.',
  testMatch: 'ht92.spec.js',
  timeout: 90_000,
  workers: 1,
  fullyParallel: false,
  reporter: [['list'], ['html', { outputFolder: `${process.env.QA_HT92_SALIDA}/playwright`, open: 'never' }]],
  outputDir: `${process.env.QA_HT92_SALIDA}/resultados`,
  use: {
    baseURL: 'http://localhost:3000',
    channel: 'msedge',
    viewport: { width: 1280, height: 900 },
    locale: 'es-PE',
    timezoneId: 'America/Lima',
    screenshot: 'on',
  },
});
