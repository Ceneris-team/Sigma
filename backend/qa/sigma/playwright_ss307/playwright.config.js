import { defineConfig } from '@playwright/test';

const chrome = process.env.QA_NAVEGADOR;

export default defineConfig({
  testDir: '.',
  testMatch: 'ss307.spec.js',
  timeout: 90_000,
  workers: 1,
  fullyParallel: false,
  reporter: [
    ['list'],
    ['html', { outputFolder: `${process.env.QA_SS307_SALIDA}/playwright`, open: 'never' }],
  ],
  outputDir: `${process.env.QA_SS307_SALIDA}/resultados`,
  use: {
    baseURL: process.env.QA_SS307_BASE ?? 'http://127.0.0.1:3002',
    ...(chrome ? { launchOptions: { executablePath: chrome } } : { channel: 'msedge' }),
    viewport: { width: 1440, height: 900 },
    locale: 'es-PE',
    timezoneId: 'America/Lima',
    screenshot: 'on',
    trace: 'retain-on-failure',
  },
});
