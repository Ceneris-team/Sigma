import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { readFileSync, writeFileSync } from 'node:fs';
import { deflateSync, crc32 } from 'node:zlib';
import postgres from 'postgres';

// SIG-445 · HU-27: fichas de campo sin conexión (IndexedDB cifrado, sincronización, pendientes, reapertura sin red).
// Contra el build de producción de la web (:3002) y la API real (:3001) de SIGMA local. Programa MINSUR, agente Sonometría.
const WEB = 'http://localhost:3002';
const PROYECTO = '782dc79e-8daf-4fb4-939b-ea270d596640'; // QA-HU23 Proyecto A (auditoría)
const FORM = `${WEB}/espacios/MINSUR/campo/sonometria?proyecto_id=${PROYECTO}`;
const OUT = process.env.OUT_DIR ?? __dirname + '/out';
const CLAVE = readFileSync('C:/Proyectos/Sigma/backend/scripts/seed-minsur-access-local.mjs', 'utf8').match(/const password = '([^']+)'/)![1];
const sql = postgres(process.env.DB_URL ?? 'postgresql://qa@localhost:5435/sigma_hu27', { max: 1, onnotice: () => {} });
const CORRIDA = Date.now().toString(36).toUpperCase();
const AREA_REVISION = `QA445 revision ${CORRIDA}`; // ficha «en revisión»: se sube a mano
const AREA_AUTO = `QA445 auto ${CORRIDA}`; // ficha «lista»: se sube sola
const AREA_CORTE = `QA445 corte ${CORRIDA}`; // ficha cuyo envío se corta a medias
const ev: Record<string, unknown> = { corrida: CORRIDA };

function png(w: number, h: number) {
  const fila = w * 3 + 1;
  const raw = Buffer.alloc(fila * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w * 3; x++) raw[y * fila + 1 + x] = Math.floor(Math.random() * 256);
  const trozo = (t: string, d: Buffer) => {
    const l = Buffer.alloc(4); l.writeUInt32BE(d.length);
    const td = Buffer.concat([Buffer.from(t), d]);
    const c = Buffer.alloc(4); c.writeUInt32BE(crc32(td) >>> 0);
    return Buffer.concat([l, td, c]);
  };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), trozo('IHDR', ihdr), trozo('IDAT', deflateSync(raw)), trozo('IEND', Buffer.alloc(0))]);
}

async function foto(p: Page, nombre: string) { await p.waitForTimeout(700); await p.screenshot({ path: `${OUT}/${nombre}.png` }); }

async function entrar(ctx: BrowserContext) {
  const page = await ctx.newPage();
  await page.goto(`${WEB}/login`);
  await page.locator('input[type="email"]').fill('minsur.monitorista@local.test');
  await page.locator('input[type="password"]').fill(CLAVE);
  await page.getByRole('button', { name: /Ingresar al sistema/ }).click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 60_000 });
  return page;
}

/** Abre el formulario con conexión (así el Service Worker guarda la pantalla y el catálogo) y espera el sonómetro. */
async function abrirFormulario(page: Page) {
  await page.goto(`${WEB}/espacios/MINSUR/campo`);
  await page.waitForTimeout(2500);
  await page.goto(`${WEB}/espacios/MINSUR/campo/seguimiento`); // otra pantalla de campo, guardada para el paso «con la pestaña en otra pantalla»
  await page.waitForTimeout(2500);
  await page.goto(`${WEB}/espacios/MINSUR/campo/sincronizacion`); // para reabrirla sin conexión
  await page.waitForTimeout(2500);
  await page.goto(FORM);
  await expect(page.getByText('Sonometría de Ruido')).toBeVisible({ timeout: 30_000 });
  await expect.poll(() => page.locator("xpath=//label[contains(normalize-space(.),'Sonómetro')]/following-sibling::div//select/option").count(), { timeout: 30_000 }).toBeGreaterThan(1);
}

async function llenarFicha(page: Page, area: string, fotoPng: Buffer) {
  await page.locator("xpath=//label[contains(normalize-space(.),'Área evaluada')]/following-sibling::input[1]").fill(area);
  await page.locator("xpath=//label[contains(normalize-space(.),'Sonómetro')]/following-sibling::div//select").selectOption({ index: 1 });
  await page.locator("xpath=//label[normalize-space(.)='Hora inicio']/following-sibling::input[1]").fill('08:00');
  await page.locator("xpath=//label[normalize-space(.)='Hora fin']/following-sibling::input[1]").fill('09:00');
  await page.locator('input[type="file"]').last().setInputFiles({ name: 'foto.png', mimeType: 'image/png', buffer: fotoPng });
  await expect(page.getByText('Pendiente de subir')).toBeVisible();
}

/** Guardar borrador → modal «Sin conexión»: con `revisada` marca el envío automático; las firmas se dejan pendientes. */
async function guardarSinConexion(page: Page, revisada: boolean) {
  await page.getByRole('button', { name: 'Guardar borrador' }).click();
  await expect(page.getByText('Sin conexión — guardar la ficha en este dispositivo')).toBeVisible();
  if (revisada) await page.getByLabel(/Ya revisé la ficha/).check();
}
const SYNC = `${WEB}/espacios/MINSUR/campo/sincronizacion`;
let redireccionRegistrada = false;
async function dejarFirmasPendientes(page: Page) {
  await page.getByRole('button', { name: 'Dejar firmas pendientes' }).click();
  // Observación: la app manda a /campo/sincronizacion (sin /espacios/<código>) y sin conexión eso muestra «Sin conexión».
  await page.waitForURL(/\/campo\/sincronizacion/, { timeout: 15_000 }).catch(() => undefined);
  if (!redireccionRegistrada) {
    redireccionRegistrada = true;
    ev.redireccionTrasGuardar = { url: page.url(), avisoSinConexion: await page.getByText('Esta pantalla no se abrió antes con conexión').isVisible() };
    await foto(page, 'EV-HU27-OBS_redireccion-sin-conexion');
  }
  await page.goto(SYNC);
}

const indicador = (p: Page) => p.getByText(/ficha(s)? sin sincronizar/).first();

async function inspeccionarAlmacen(page: Page, marcas: string[]) {
  return page.evaluate(async (m) => {
    const abrir = () => new Promise<IDBDatabase>((res, rej) => { const r = indexedDB.open('sigma-offline'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
    const db = await abrir();
    const leer = (s: string) => new Promise<any[]>((res, rej) => { const r = db.transaction(s).objectStore(s).getAll(); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
    const registros = await leer('registros');
    const llaves = await leer('llaves');
    const latin1 = new TextDecoder('latin1');
    const contiene = (b: Uint8Array, p: number[]) => { for (let i = 0; i <= b.length - p.length; i++) { if (b[i] === p[0] && p.every((x, j) => b[i + j] === x)) return true; } return false; };
    const detalle = registros.map((r) => {
      const bytes = new Uint8Array(r.datos);
      const texto = latin1.decode(bytes);
      const meta = JSON.stringify(r.meta);
      return {
        coleccion: r.coleccion,
        bytes: bytes.length,
        metaClaves: Object.keys(r.meta),
        ivBytes: r.iv?.length,
        // Firma completa de un PNG (8 bytes): buscar solo «PNG» daría falsos positivos en 3 MB de datos al azar.
        textoClaro: [...[...m, 'QA-SON-445', 'foto.png', 'iVBOR', 'Sonom'].filter((x) => texto.includes(x) || meta.includes(x)),
          ...(contiene(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]) ? ['firma PNG'] : [])],
      };
    });
    let llave: Record<string, unknown> = { cantidad: llaves.length };
    for (const l of llaves) {
      const k = Object.values(l).find((v) => typeof CryptoKey !== 'undefined' && v instanceof CryptoKey) as CryptoKey | undefined;
      if (k) {
        let exportable = true;
        try { await crypto.subtle.exportKey('raw', k); } catch { exportable = false; }
        llave = { ...llave, algoritmo: k.algorithm, extractable: k.extractable, exportKeyFunciona: exportable };
      }
    }
    return { detalle, llave, localStorage: { fichas_pendientes: localStorage.getItem('fichas_pendientes'), cv: localStorage.getItem('cv_offline_pendientes_v1') } };
  }, marcas);
}

test.describe.configure({ mode: 'serial' });
let ctx: BrowserContext;
let page: Page;

test.beforeAll(async ({ browser }) => {
  ctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, extraHTTPHeaders: { 'X-Forwarded-For': '203.0.113.60' } });
  page = await entrar(ctx);
});
test.afterAll(async () => { writeFileSync(`${OUT}/EV-HU27_resultados.json`, JSON.stringify(ev, null, 2)); await sql.end(); await ctx.close(); });

test('CA1 · la ficha con foto se guarda sin conexión cifrada en IndexedDB (SIG-442)', async () => {
  await abrirFormulario(page);
  ev.serviceWorker = await page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).map((r) => r.active?.state));
  await ctx.setOffline(true);
  await expect(page.getByText(/Sin conexión/).first()).toBeVisible({ timeout: 15_000 });
  const foto3mb = png(1000, 1000); // ~3 MB sin compresión: con localStorage (~5 MB) no entraban 2
  ev.fotoBytes = foto3mb.length;
  await llenarFicha(page, AREA_REVISION, foto3mb);
  await guardarSinConexion(page, false);
  await foto(page, 'EV-HU27-01_modal-sin-conexion');
  await dejarFirmasPendientes(page);
  await expect(page.getByText('En revisión: se sincroniza a mano').first()).toBeVisible({ timeout: 20_000 });
  await foto(page, 'EV-HU27-02_ficha-guardada-local');

  const alm = await inspeccionarAlmacen(page, [AREA_REVISION]);
  ev.almacen = alm;
  expect(alm.detalle.length).toBeGreaterThanOrEqual(1);
  const reg = alm.detalle.find((d) => d.coleccion === 'campo-sm-fichas')!;
  expect(reg, 'registro en la colección campo-sm-fichas').toBeTruthy();
  expect(reg.bytes, 'la foto de ~3 MB viaja dentro del registro').toBeGreaterThan(2_500_000);
  expect(reg.textoClaro, 'ningún dato ni foto en texto claro').toEqual([]);
  expect(reg.ivBytes).toBe(12);
  expect((alm.llave as any).extractable).toBe(false);
  expect((alm.llave as any).exportKeyFunciona).toBe(false);
  expect(alm.localStorage.fichas_pendientes).toBeNull();
});

test('CA3 · indicador de pendientes y estado de cada ficha (SIG-444)', async () => {
  await expect(indicador(page)).toContainText('1 ficha sin sincronizar');
  await foto(page, 'EV-HU27-03_indicador-barra-superior');
  await page.goto(`${WEB}/espacios/MINSUR/campo/sincronizacion`).catch(() => undefined);
  await expect(page.getByText(AREA_REVISION).first()).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText('En revisión: se sincroniza a mano').first()).toBeVisible();
  await foto(page, 'EV-HU27-04_sincronizacion-offline-en-revision');
});

test('CA4 · cerrar la app y reabrirla sin conexión: la ficha sigue ahí (SIG-444)', async () => {
  await page.close();
  expect(await sql`select 1 from fichas_monitoreo where area_evaluado = ${AREA_REVISION}`).toHaveLength(0);
  page = await ctx.newPage();
  await page.goto(`${WEB}/espacios/MINSUR/campo/sincronizacion`);
  await expect(page.getByText('En revisión: se sincroniza a mano').first()).toBeVisible({ timeout: 30_000 });
  await expect(indicador(page)).toContainText('1 ficha sin sincronizar');
  await foto(page, 'EV-HU27-05_app-reabierta-sin-conexion');
  const alm = await inspeccionarAlmacen(page, [AREA_REVISION]);
  expect(alm.detalle.filter((d) => d.coleccion === 'campo-sm-fichas')).toHaveLength(1);
  ev.reapertura = { fichasEnAlmacen: alm.detalle.length };
});

test('CA2 · opción B: vuelve la señal y solo la ficha «lista» se sube sola (SIG-443)', async () => {
  await abrirFormularioSinRed(page);
  await llenarFicha(page, AREA_AUTO, png(600, 400));
  await guardarSinConexion(page, true);
  await foto(page, 'EV-HU27-06_modal-envio-automatico');
  await dejarFirmasPendientes(page);
  await expect(indicador(page)).toContainText('2 fichas sin sincronizar');
  await foto(page, 'EV-HU27-07_dos-pendientes');

  await page.goto(`${WEB}/espacios/MINSUR/campo/seguimiento`);
  await ctx.setOffline(false); // vuelve la señal con la pestaña en otra pantalla
  await expect.poll(async () => (await sql`select id from fichas_monitoreo where area_evaluado = ${AREA_AUTO}`).length, { timeout: 120_000, intervals: [3000] }).toBe(1);
  const [ficha] = await sql`select id, estado from fichas_monitoreo where area_evaluado = ${AREA_AUTO}`;
  await expect.poll(async () => (await sql`select 1 from ficha_fotos where ficha_id = ${ficha.id}`).length, { timeout: 60_000, intervals: [2000] }).toBe(1);
  ev.fichaAuto = { estado: ficha.estado };
  expect(await sql`select 1 from fichas_monitoreo where area_evaluado = ${AREA_REVISION}`, 'la ficha «en revisión» no se sube sola').toHaveLength(0);
  await expect(indicador(page)).toContainText('1 ficha sin sincronizar', { timeout: 30_000 });
  await foto(page, 'EV-HU27-08_subio-solo-la-lista');
});

test('CA2 · la ficha «en revisión» se sincroniza a mano y no se duplica (SIG-443)', async () => {
  await page.goto(`${WEB}/espacios/MINSUR/campo/sincronizacion`);
  await expect(page.getByText('En revisión: se sincroniza a mano').first()).toBeVisible({ timeout: 20_000 });
  await page.getByRole('button', { name: /Sincronizar todas/ }).click();
  await expect.poll(async () => (await sql`select id from fichas_monitoreo where area_evaluado = ${AREA_REVISION}`).length, { timeout: 90_000, intervals: [2000] }).toBe(1);
  const [ficha] = await sql`select id from fichas_monitoreo where area_evaluado = ${AREA_REVISION}`;
  await expect.poll(async () => (await sql`select 1 from ficha_fotos where ficha_id = ${ficha.id}`).length, { timeout: 60_000, intervals: [2000] }).toBe(1);
  await expect(page.getByText(/1 ficha sincronizada/)).toBeVisible({ timeout: 30_000 });
  await foto(page, 'EV-HU27-09_sincronizada-a-mano');
  await page.goto(SYNC);
  await expect(page.getByText('No hay fichas pendientes de sincronizar.')).toBeVisible({ timeout: 30_000 });
  await expect(indicador(page)).toHaveCount(0);
  await foto(page, 'EV-HU27-09b_sin-pendientes');
  const total = await sql`select count(*)::int n from fichas_monitoreo where area_evaluado like ${'QA445 % ' + CORRIDA}`;
  ev.fichasEnServidor = total[0].n;
  expect(total[0].n).toBe(2);
  const alm = await inspeccionarAlmacen(page, [AREA_REVISION]);
  expect(alm.detalle.filter((d) => d.coleccion === 'campo-sm-fichas'), 'el dispositivo queda limpio').toHaveLength(0);
});

test('CA2 · un corte a mitad del envío se reintenta sin duplicar la ficha (Idempotency-Key, SIG-443)', async () => {
  await abrirFormularioSinRed(page);
  await llenarFicha(page, AREA_CORTE, png(500, 400));
  await guardarSinConexion(page, true);
  await dejarFirmasPendientes(page);

  let cortes = 0;
  const claves: string[] = [];
  const posts: string[] = [];
  ctx.on('request', (r) => { if (r.method() === 'POST') posts.push(r.url().replace(WEB, '')); });
  await page.route(/\/api\/monitoreo\/fichas\/sonometria$/, async (route) => {
    const req = route.request();
    if (req.method() !== 'POST') return route.continue();
    claves.push(req.headers()['idempotency-key'] ?? '(sin clave)');
    if (cortes === 0) {
      cortes++;
      await route.fetch(); // el servidor sí la procesa…
      return route.abort('connectionreset'); // …pero la respuesta nunca llega
    }
    return route.continue();
  });
  await page.goto(`${WEB}/espacios/MINSUR/campo/seguimiento`);
  await ctx.setOffline(false);
  await expect.poll(async () => (await sql`select id from fichas_monitoreo where area_evaluado = ${AREA_CORTE}`).length, { timeout: 120_000, intervals: [3000] }).toBe(1);
  await expect.poll(() => claves.length, { timeout: 150_000, intervals: [3000] }).toBeGreaterThanOrEqual(2).catch(() => { ev.postsVistos = posts; writeFileSync(`${OUT}/debug-posts.json`, JSON.stringify(posts, null, 1)); throw new Error('POSTs vistos: ' + posts.join(' | ')); });
  await page.waitForTimeout(8_000);
  const filas = await sql`select id from fichas_monitoreo where area_evaluado = ${AREA_CORTE}`;
  ev.postsVistos = posts;
  ev.corte = { intentosPost: claves.length, clavesIguales: new Set(claves).size === 1, clave: claves[0], fichasCreadas: filas.length };
  expect(new Set(claves).size, 'el reintento usa la misma Idempotency-Key').toBe(1);
  expect(filas, 'una sola ficha pese al reintento').toHaveLength(1);
  await foto(page, 'EV-HU27-10_reintento-sin-duplicado');
});

async function abrirFormularioSinRed(p: Page) {
  // Con conexión primero (para que el catálogo y la pantalla estén guardados) y luego se corta.
  await ctx.setOffline(false);
  await abrirFormulario(p);
  await ctx.setOffline(true);
  await expect(p.getByText(/Sin conexión/).first()).toBeVisible({ timeout: 15_000 });
}
