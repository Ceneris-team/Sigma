// HU-20 · panel «Roles de la organización» en Edge.
import { createRequire } from 'node:module';
import { writeFileSync, mkdirSync } from 'node:fs';
import { CLAVE, S, bd, login, http } from './lib.mjs';
const require = createRequire('C:/Proyectos/CERVEMANT/apps/client/package.json');
const { chromium } = require('@playwright/test');
mkdirSync(S + 'capturas', { recursive: true });
const sql = bd();
const res = []; const reg = (id, prueba, obt, ok) => { res.push({ id, prueba, obtenido: String(obt).replace(/\s+/g, ' ').slice(0, 300), ok: !!ok }); console.log((ok ? 'OK   ' : 'FALLA') + ' ' + id + ' ' + prueba + ' :: ' + String(obt).replace(/\s+/g, ' ').slice(0, 200)); };
const b = await chromium.launch({ channel: 'msedge' });
const errs = [];
async function sesion(correo) {
  const ctx = await b.newContext({ viewport: { width: 1440, height: 1100 }, locale: 'es-PE', timezoneId: 'America/Lima' });
  const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:3002/login'); await p.fill('input[type="email"]', correo); await p.fill('input[type="password"]', CLAVE); await p.keyboard.press('Enter');
  await p.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 90000 }).catch(() => {});
  return p;
}
const foto = async (p, nombre, sel) => {
  const el = sel ? p.locator(sel).first() : null;
  if (el) { await el.scrollIntoViewIfNeeded(); await p.waitForTimeout(300); await el.screenshot({ path: S + `capturas/${nombre}.png` }); } else await p.screenshot({ path: S + `capturas/${nombre}.png` });
};
const sufijo = Date.now().toString().slice(-5);
const COD = `ui_revisor_${sufijo}`, NOM = `Revisor UI ${sufijo}`, NOM2 = `Revisor UI editado ${sufijo}`;
const p = await sesion('admin.qahu03n@qa-hu03.example.com');
await p.goto('http://localhost:3002/espacios/QAHU03N/admin/usuarios', { waitUntil: 'load' });
await p.getByRole('heading', { name: 'Roles de la organización' }).waitFor({ timeout: 90000 });
await p.waitForTimeout(2500);
const panel = p.locator('xpath=//h3[normalize-space()="Roles de la organización"]/ancestor::div[contains(@class,"my-6")][1]');
const t0 = (await panel.innerText()).replace(/\s+/g, ' ');
const filasBase = await panel.locator('tbody tr').count();
const adminFila = panel.locator('tbody tr', { hasText: 'Administrador (base)' });
reg('UI-01', 'El panel «Roles de la organización» lista los roles base del tenant con su plantilla y estado; el administrador base no ofrece Editar ni Desactivar', `${filasBase} filas; ${t0.slice(0, 170)}`, filasBase >= 8 && /\(base\)/.test(t0) && (await adminFila.getByRole('button', { name: /Editar|Desactivar/ }).count()) === 0 && (await adminFila.getByRole('button', { name: 'Ver auditoría' }).count()) === 1);
await foto(p, 'EV-HU20-UI01_roles_base', 'xpath=//h3[normalize-space()="Roles de la organización"]/ancestor::div[contains(@class,"my-6")][1]');
// crear
const sel = panel.locator('select').first();
const opt = await sel.evaluate((e) => [...e.options].map((o) => ({ v: o.value, t: o.text })));
const sup = opt.find((o) => /supervisor/i.test(o.t));
await sel.selectOption(sup.v);
const guardarBtn = panel.getByRole('button', { name: 'Guardar rol' });
reg('UI-02', 'Con la plantilla elegida, el botón «Guardar rol» sigue deshabilitado mientras falten el código y el nombre visible, y rechaza un código con mayúsculas', `deshabilitado: ${await guardarBtn.isDisabled()}`, await guardarBtn.isDisabled());
const campos = panel.locator('fieldset input[type="text"], fieldset input:not([type])');
await campos.nth(0).fill('Mal Codigo'); await campos.nth(1).fill(NOM);
const dMal = await guardarBtn.isDisabled();
await campos.nth(0).fill(COD); await campos.nth(2).fill('Rol creado desde la pantalla en la QA de HU-20');
const checks = panel.locator('[aria-label="Permisos del rol"] input[type="checkbox"]');
const nChecks = await checks.count();
await checks.nth(nChecks - 1).uncheck(); await checks.nth(nChecks - 2).uncheck();
const marcados = await checks.evaluateAll((l) => l.filter((x) => x.checked).length);
reg('UI-03', 'Con código en mayúsculas el botón sigue deshabilitado; con código válido se habilita y los permisos de la plantilla aparecen marcados para quitar los que no se deleguen', `con código inválido deshabilitado=${dMal}; ahora habilitado=${!(await guardarBtn.isDisabled())}; permisos: ${nChecks} (marcados ${marcados})`, dMal && !(await guardarBtn.isDisabled()) && marcados === nChecks - 2);
await foto(p, 'EV-HU20-UI02_crear_rol', 'xpath=//h3[normalize-space()="Roles de la organización"]/ancestor::div[contains(@class,"my-6")][1]');
const PANEL = 'xpath=//h3[normalize-space()="Roles de la organización"]/ancestor::div[contains(@class,"my-6")][1]';
const alerta = async () => (await panel.locator('[role=alert]').allInnerTexts()).join(' ').replace(/\s+/g, ' ');
const permisosMarcados = await checks.evaluateAll((l) => l.filter((x) => x.checked).map((x) => x.parentElement.textContent.trim()));
const aN = await login('admin.qahu03n@qa-hu03.example.com');
const RUTA = '/configuracion-espacio/QAHU03N/roles-tenant';
const recargar = async () => { await p.reload({ waitUntil: 'load' }); await p.getByRole('heading', { name: 'Roles de la organización' }).waitFor({ timeout: 90000 }); await p.waitForTimeout(2500); };
// 1) Crear desde la pantalla
await guardarBtn.click();
const guardo = await p.getByText('Cambio guardado y auditado.').waitFor({ timeout: 8000 }).then(() => true).catch(() => false);
const al = await alerta();
const dbRol0 = (await sql`SELECT * FROM roles_tenant WHERE nombre=${COD}`)[0];
reg('UI-04', 'DEFECTO · «Guardar rol» crea el rol: aparece «Cambio guardado y auditado.» y la fila queda en la base', `guardó=${guardo}; mensaje de error en pantalla: «${al}»; fila en la base: ${dbRol0 ? 'sí' : 'no'}`, guardo && !!dbRol0);
await foto(p, 'EV-HU20-UI02b_error_al_guardar', PANEL);
// seguimos: el rol se crea por API para poder probar el resto del panel
const cr = await http(aN, 'POST', RUTA, { nombre: COD, etiqueta: NOM, descripcion: 'Rol creado por API porque el panel no guarda (QA HU-20)', rolBaseId: sup.v, permisos: permisosMarcados });
await recargar();
const fila = () => panel.locator('tbody tr', { hasText: /Revisor UI/ }).filter({ hasText: sufijo });
// 2) Editar desde la pantalla
await fila().getByRole('button', { name: 'Editar' }).click();
const leg = await panel.locator('legend').innerText();
await panel.locator('fieldset input').nth(1).fill(NOM2);
await panel.getByRole('button', { name: 'Guardar rol' }).click();
const g2 = await p.getByText('Cambio guardado y auditado.').waitFor({ timeout: 8000 }).then(() => true).catch(() => false);
const al2 = await alerta();
const dbEd = (await sql`SELECT etiqueta, version FROM roles_tenant WHERE nombre=${COD}`)[0];
reg('UI-05', 'DEFECTO · Editar abre el formulario («Editar rol», plantilla bloqueada) y «Guardar rol» cambia el nombre visible y sube la versión', `${leg} · guardó=${g2}; error: «${al2}»; en la base: ${dbEd.etiqueta} v${dbEd.version}`, /Editar rol/.test(leg) && g2 && dbEd.version === 2);
await recargar();
// 3) Asignar (sin cuerpo: sí funciona)
const supUser = panel.locator('label', { hasText: 'QA sup' }).first().locator('select');
const optsU = await supUser.evaluate((e) => [...e.options].map((o) => o.text));
await supUser.selectOption({ label: optsU.find((t) => t.includes(NOM)) });
const gA = await p.getByText('Cambio guardado y auditado.').waitFor({ timeout: 20000 }).then(() => true).catch(() => false);
const idSup = (await sql`SELECT id FROM usuarios WHERE email='sup.qahu03n@qa-hu03.example.com'`)[0].id;
const asg = (await sql`SELECT r.nombre FROM roles_tenant_asignaciones a JOIN roles_tenant r ON r.id=a.rol_tenant_id WHERE a.usuario_id=${idSup}`)[0];
reg('UI-06', 'En «Asignar roles a usuarios del espacio» el supervisor ofrece solo roles de su plantilla y al elegir la variante queda asignada (esta acción no envía cuerpo y sí funciona)', `opciones: ${optsU.join(' | ')}; guardó=${gA}; asignado: ${asg?.nombre}`, !optsU.some((t) => /Monitorista|Gabinete|L[ií]der/.test(t)) && gA && asg?.nombre === COD);
await foto(p, 'EV-HU20-UI03_asignar_usuario', 'xpath=//h4[contains(.,"Asignar roles")]/..');
// 4) Desactivar desde la pantalla
await fila().getByRole('button', { name: 'Desactivar' }).click();
const g3 = await p.getByText('Cambio guardado y auditado.').waitFor({ timeout: 8000 }).then(() => true).catch(() => false);
const al3 = await alerta();
const act = (await sql`SELECT activo FROM roles_tenant WHERE nombre=${COD}`)[0].activo;
reg('UI-07', 'DEFECTO · «Desactivar» deja el rol Inactivo', `guardó=${g3}; error: «${al3}»; activo en la base: ${act}`, g3 && act === false);
await http(aN, 'PATCH', RUTA + '/' + cr.datos.id, { activo: false });
await recargar();
const estado = (await fila().innerText()).replace(/\s+/g, ' ');
const textoSel = await supUser.evaluate((e) => e.options[e.selectedIndex]?.text);
reg('UI-08', 'Un rol desactivado se ve «Inactivo» y el usuario que lo tenía queda marcado «Rol asignado inactivo o incompatible». OBSERVADO: no hay aviso ni confirmación sobre ese usuario (que no puede iniciar sesión)', `${estado.slice(0, 70)} · el usuario muestra: ${textoSel}`, /Inactivo/.test(estado) && /inactivo o incompatible/.test(textoSel ?? ''));
await foto(p, 'EV-HU20-UI04_desactivado', PANEL);
await fila().getByRole('button', { name: 'Reactivar' }).click();
const g4 = await p.getByText('Cambio guardado y auditado.').waitFor({ timeout: 8000 }).then(() => true).catch(() => false);
const act2 = (await sql`SELECT activo FROM roles_tenant WHERE nombre=${COD}`)[0].activo;
reg('UI-09', 'DEFECTO · «Reactivar» vuelve a dejar el rol Activo', `guardó=${g4}; activo en la base: ${act2}`, g4 && act2 === true);
await http(aN, 'PATCH', RUTA + '/' + cr.datos.id, { activo: true });
await recargar();
// 5) Auditoría
await fila().getByRole('button', { name: 'Ver auditoría' }).click();
await panel.getByText('Auditoría del rol').waitFor({ timeout: 20000 });
const aud = await panel.locator('pre').innerText();
reg('UI-10', 'Ver auditoría muestra el historial del rol. OBSERVADO: se presenta como JSON en bruto, no como una lista legible', `acciones: ${[...new Set(aud.match(/rol_tenant\.[a-z]+/g) ?? [])].join(', ')}; ${aud.length} caracteres`, /rol_tenant\.crear/.test(aud) && /rol_tenant\.asignar/.test(aud));
await foto(p, 'EV-HU20-UI05_auditoria', 'xpath=//h4[normalize-space()="Auditoría del rol"]/..');
const idBase = (await sql`SELECT id FROM roles_tenant WHERE es_base AND rol_base_id=${sup.v} AND tenant_id=(SELECT tenant_id FROM programas WHERE codigo='QAHU03N')`)[0].id;
await http(aN, 'PUT', RUTA + '/' + idBase + '/usuarios/' + idSup);
// supervisor no ve el panel
const s = await sesion('sup.qahu03n@qa-hu03.example.com');
await s.goto('http://localhost:3002/espacios/QAHU03N/admin/usuarios', { waitUntil: 'load' }); await s.waitForTimeout(7000);
const tS = (await s.locator('body').innerText()).replace(/\s+/g, ' ');
reg('UI-11', 'Un supervisor (aunque tenga un rol propio) no ve la gestión de roles de la organización', tS.slice(0, 130), !/Roles de la organización/.test(tS));
reg('UI-12', 'Sin errores de página durante el recorrido', `${errs.length} errores ${errs.slice(0, 2).join(' ; ')}`, errs.length === 0);
writeFileSync(S + 'ui20_resultados.json', JSON.stringify(res, null, 1));
await b.close(); await sql.end();
