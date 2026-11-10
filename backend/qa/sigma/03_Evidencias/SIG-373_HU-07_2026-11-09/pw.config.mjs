import { defineConfig, devices } from '@playwright/test';
export default defineConfig({ testDir: '.', testMatch: ['hu07.spec.ts', 'movil.spec.ts'], outputDir: './res', workers: 1, timeout: 180_000,
  reporter: [['list'], ['html', { open: 'never', outputFolder: './reporte-playwright' }]],
  use: { viewport: { width: 1366, height: 900 }, screenshot: 'only-on-failure' },
  projects: [{ name: 'c', use: { ...devices['Desktop Chrome'], channel: 'msedge', viewport: { width: 1366, height: 900 } } }] });
