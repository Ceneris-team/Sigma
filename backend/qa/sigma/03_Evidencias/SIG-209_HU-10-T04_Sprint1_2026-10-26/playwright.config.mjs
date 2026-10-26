// SIG-209 · HU-10-T04 contra el SIGMA local (API :3001, web :3002, BD sigma_qa_local :5435).
// .mjs y no .ts: backend/tsconfig.json incluye esta carpeta y SIGMA no tiene @playwright/test.
// Uso, con @playwright/test 1.62 instalado: npx playwright test --config playwright.config.mjs
export default {
  testDir: '.',
  workers: 1,
  fullyParallel: false,
  timeout: 120_000,
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'reporte-playwright' }], ['json', { outputFile: 'resultado-playwright.json' }]],
  use: { channel: 'msedge', viewport: { width: 1440, height: 900 }, screenshot: 'on' },
};
