/**
 * F1 · Login y sesión (docs/arquitectura/SIGMA_DiagramasSecuencia_v1.0.md#f1).
 * Mismo flujo en SM y CV; MINSUR lo comparte.
 */
import { test, expect } from '@playwright/test';
import { clave, correo, entrarPorPantalla, type Espacio } from '../lib/sigma';

for (const esp of ['SM', 'CV'] as Espacio[]) {
  test.describe(`[${esp}] F1 · login y sesión`, () => {
    test(`[${esp}] F1.1–F1.3 · el login entrega las dos cookies HttpOnly y lleva al espacio`, async ({ page, context }) => {
      const res = await entrarPorPantalla(page, 'monitorista', esp);
      expect(res.status()).toBe(200);
      const cookies = await context.cookies();
      const token = cookies.find((c) => c.name === 'sigma_token');
      const refresh = cookies.find((c) => c.name === 'sigma_refresh');
      expect(token?.httpOnly, 'sigma_token HttpOnly').toBe(true);
      expect(refresh?.httpOnly, 'sigma_refresh HttpOnly').toBe(true);
      expect(new URL(page.url()).pathname).toMatch(new RegExp(`^/espacios/${esp}/`));

      const me = await page.request.get('/api/auth/me');
      expect(me.status()).toBe(200);
      expect(JSON.stringify(await me.json())).toContain(correo('monitorista', esp));
    });

    test(`[${esp}] F1.4 · sin sesión el API responde 401 y la página vuelve al login`, async ({ page }) => {
      expect((await page.request.get('/api/auth/me')).status()).toBe(401);
      await page.goto(`/espacios/${esp}/campo`);
      await page.waitForURL((u) => u.pathname.startsWith('/login'));
    });

    test(`[${esp}] F1.5 · una clave errónea responde 401 y no abre sesión`, async ({ page, context }) => {
      await page.goto('/login');
      await page.getByPlaceholder('usuario@sigma.pe').fill(correo('supervisor', esp));
      await page.locator('input[type="password"]').fill(`${clave()}-mal`);
      const [res] = await Promise.all([
        page.waitForResponse((r) => r.url().endsWith('/api/auth/login')),
        page.locator('button[type="submit"]').click(),
      ]);
      expect(res.status()).toBe(401);
      await expect(page).toHaveURL(/\/login/);
      expect((await context.cookies()).some((c) => c.name === 'sigma_token')).toBe(false);
      // Un login correcto deja el contador en cero: la cuenta no queda a medio bloquear.
      await entrarPorPantalla(page, 'supervisor', esp);
    });

    test(`[${esp}] F1.6–F1.7 · el refresh rota y el refresh viejo, fuera de la gracia, cierra la sesión`, async ({ page, context }) => {
      test.setTimeout(120_000);
      await entrarPorPantalla(page, 'monitorista', esp);
      const viejo = (await context.cookies()).find((c) => c.name === 'sigma_refresh')!;

      const rotado = await page.request.post('/api/auth/refresh');
      expect(rotado.status()).toBe(200);
      const nuevo = (await context.cookies()).find((c) => c.name === 'sigma_refresh')!;
      expect(nuevo.value).not.toBe(viejo.value);

      // Gracia de 30 s para pestañas simultáneas: pasado ese plazo, reusar el viejo es robo.
      await page.waitForTimeout(31_000);
      await context.addCookies([{ ...viejo }]);
      expect((await page.request.post('/api/auth/refresh')).status()).toBe(401);
      // Reúso detectado: se cierra la sesión completa, también la del refresh nuevo.
      await context.clearCookies();
      await context.addCookies([nuevo]);
      expect((await page.request.post('/api/auth/refresh')).status()).toBe(401);
    });

    test(`[${esp}] F1.8 · cerrar sesión invalida el token en el servidor`, async ({ page, context }) => {
      await entrarPorPantalla(page, 'monitorista', esp);
      const token = (await context.cookies()).find((c) => c.name === 'sigma_token')!;
      expect((await page.request.post('/api/auth/logout')).status()).toBeLessThan(300);
      // Aunque alguien conserve la cookie, la sesión ya no existe.
      await context.addCookies([token]);
      expect((await page.request.get('/api/auth/me')).status()).toBe(401);
    });
  });
}
