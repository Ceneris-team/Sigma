// SS-44 · el owner crea un usuario desde el panel de administración de un espacio
// (pantalla de develop en :3003, API con RLS en :3016). Registra la petición real.
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
const { chromium } = createRequire('C:/Proyectos/CERVEMANT/apps/client/')('playwright');
const CLAVE = readFileSync('clave.txt', 'utf8').trim();
const WEB = process.env.WEB ?? 'http://localhost:3003';
const ESP = process.env.ESP ?? 'QAHU46C';
const ETQ = process.env.ETQ ?? 'rls';
const b = await chromium.launch({ channel: 'msedge', headless: true });
const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
const red = [];
p.on('request', (r) => {
  if (r.url().includes('/usuarios') && r.method() === 'POST') red.push({ url: r.url().replace(WEB, ''), cabeceraXPrograma: r.headers()['x-programa'] ?? '(sin cabecera)', cuerpo: (r.postData() ?? '').replace(/"contrasena":"[^"]*"/, '"contrasena":"***"') });
});
p.on('response', async (r) => {
  if (r.url().includes('/usuarios') && r.request().method() === 'POST') { const x = red.find((y) => !y.estado); if (x) { x.estado = r.status(); x.respuesta = (await r.text().catch(() => '')).slice(0, 160); } }
});
await p.goto(WEB + '/login');
await p.fill('input[type="email"]', 'owner@sigma.pe');
await p.fill('input[type="password"]', CLAVE);
await p.keyboard.press('Enter');
await p.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 60000 });
const activo = await p.evaluate(() => localStorage.getItem('sigma:programa-activo'));
await p.goto(`${WEB}/espacios/${ESP}/admin/usuarios`, { waitUntil: 'networkidle', timeout: 90000 });
await p.getByRole('button', { name: /nuevo usuario/i }).first().click();
await p.waitForTimeout(800);
const form = p.locator('form', { has: p.getByRole('button', { name: /añadir usuario/i }) });
const correo = `qa.owner.${Date.now()}@qa-ss44.example.com`;
await form.getByPlaceholder('Ej. López García').fill('Owner QA');
await form.getByPlaceholder('Ej. María').fill('QA');
await form.locator('input[type="email"]').fill(correo);
await form.getByPlaceholder('Contraseña').fill(CLAVE + 'x1');
await form.getByRole('button', { name: /seleccionar rol/i }).click();
await p.waitForTimeout(500);
await p.screenshot({ path: `capturas/EV-SS44-OW01_desplegable_${ETQ}.png` });
const visibles = await p.evaluate(() => [...document.querySelectorAll('button, li, [role=option], div, span')]
  .filter((e) => /^(supervisor|administrador|l[ií]der|gabinete)/i.test(e.textContent.trim()) && e.getBoundingClientRect().height > 0 && e.closest('form'))
  .map((e) => `${e.tagName}:${e.textContent.trim().slice(0, 30)}`));
const op = form.getByText(/^supervisor/i).last();
await op.click();
await p.waitForTimeout(300);
await p.screenshot({ path: `capturas/EV-SS44-OW02_formulario_${ETQ}.png` });
await form.getByRole('button', { name: /añadir usuario/i }).click();
await p.waitForTimeout(3500);
await p.screenshot({ path: `capturas/EV-SS44-OW03_resultado_${ETQ}.png` });
const texto = (await p.locator('body').innerText()).replace(/\s+/g, ' ');
const mensaje = texto.match(/(Programa con c[oó]digo[^.]*\.?|no encontrad[^.]*|Usuario creado[^.]*|ya existe[^.]*)/i)?.[0] ?? '(sin mensaje visible)';
const pg = createRequire('C:/Proyectos/Sigma/backend/')('postgres');
const sql = pg({ host: 'localhost', port: 5436, user: 'qa', database: process.env.BD ?? 'sigma_ss44', max: 1 });
const [{ n }] = await sql`SELECT count(*)::int n FROM usuarios WHERE email=${correo}`;
await sql.end();
const salida = { conexion: ETQ, espacioActivoGuardado: activo, panelDelEspacio: ESP, opcionesVisibles: visibles, peticiones: red, mensajeEnPantalla: mensaje, usuarioCreadoEnLaBase: n === 1 };
writeFileSync(`ui_owner_${ETQ}.json`, JSON.stringify(salida, null, 1));
console.log(JSON.stringify(salida, null, 1));
await b.close();
