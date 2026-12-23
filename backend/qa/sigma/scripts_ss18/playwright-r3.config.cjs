/* eslint-disable @typescript-eslint/no-require-imports -- Script CommonJS de Node. */
// QA · SS-18 (HT-06) ronda 3. Uso, desde backend/:
//   SS18_WEB=http://127.0.0.1:3110 SS18_DATOS=<archivo de sembrar-ss18-r3.cjs> SS18_OUT=<carpeta> \
//   npx playwright test -c qa/sigma/scripts_ss18/playwright-r3.config.cjs --repeat-each=3
const path = require('node:path');
const OUT = process.env.SS18_OUT;
module.exports = {
  testDir: __dirname,
  testMatch: /qa-ss18-r3\.pw\.cjs$/,
  timeout: 60_000,
  workers: 2,
  outputDir: path.join(OUT, '_tmp_resultados'),
  use: { channel: 'msedge', baseURL: process.env.SS18_WEB, viewport: { width: 1440, height: 1000 }, timezoneId: 'America/Lima', locale: 'es-PE' },
  reporter: [
    ['list'],
    ['html', { outputFolder: path.join(OUT, 'playwright'), open: 'never' }],
    ['json', { outputFile: path.join(OUT, 'EV-HT06_playwright_r3.json') }],
  ],
};
