const path = require('node:path');
const { defineConfig } = require('@playwright/test');

// HU18_EVIDENCIA permite separar las rondas (p. ej. ../03_Evidencias/HU-18/ronda2).
const evidence = path.resolve(__dirname, process.env.HU18_EVIDENCIA || '../03_Evidencias/HU-18');
module.exports = defineConfig({
  testDir: __dirname,
  testMatch: '*.spec.cjs',
  workers: 1,
  timeout: 90000,
  expect: { timeout: 15000 },
  reporter: [
    ['list'],
    ['html', { outputFolder: path.join(evidence, 'playwright'), open: 'never' }],
    ['json', { outputFile: path.join(evidence, 'playwright.json') }],
  ],
  outputDir: path.join(process.env.HU18_BUZON, '..', 'playwright-results'),
  use: {
    baseURL: 'http://127.0.0.1:30078',
    channel: 'msedge',
    locale: 'es-PE',
    timezoneId: 'America/Lima',
    viewport: { width: 1360, height: 900 },
  },
});
