/* Config de QA para qa-ss27.pw.cjs. Reporte HTML en SS27_OUT/playwright. */
const path = require('node:path');
module.exports = {
  testDir: __dirname, testMatch: 'qa-ss27.pw.cjs', workers: 1, retries: 0, timeout: 60_000,
  outputDir: process.env.SS27_TMP,
  use: { channel: 'msedge', headless: true, locale: 'es-PE', timezoneId: 'America/Lima' },
  reporter: [['list'], ['html', { open: 'never', outputFolder: path.join(process.env.SS27_OUT, 'playwright') }], ['json', { outputFile: path.join(process.env.SS27_OUT, 'EV-PW_resultados.json') }]],
};
