const { defineConfig } = require('@playwright/test');

module.exports = defineConfig({
  testDir: '.',
  testMatch: 'ss551.spec.cjs',
  timeout: 60_000,
  expect: { timeout: 15_000 },
  workers: 3,
  fullyParallel: true,
  reporter: [['list'], ['html', { outputFolder: `${process.env.EV}/playwright`, open: 'never' }]],
  outputDir: `${process.env.QA_TEMP}/resultados`,
  use: {
    baseURL: process.env.QA_WEB ?? 'http://localhost:3160',
    viewport: { width: 1440, height: 900 },
    locale: 'es-PE',
    timezoneId: 'America/Lima',
    screenshot: 'on',
  },
});
