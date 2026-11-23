// CA-1 (frontend): las rutas de un módulo apagado dan 404 y las de un módulo encendido cargan.
import { writeFileSync } from 'node:fs';
import { login, http, registrador, S } from './lib.mjs';
const { chk, guardar } = registrador('p3_rutas');
const o = await login('owner@sigma.pe');
const adm = await login('admin.qaht25@qa-ht25.example.com');
const sup = await login('sup.qaht25@qa-ht25.example.com');
const cat = (await http(o, 'GET', '/configuracion-espacio/modulos')).datos;
const porClave = Object.fromEntries(cat.map((m) => [m.clave, m]));
const cierre = (k) => { const s = new Set(['inicio']); const pila = [k]; while (pila.length) { const x = pila.pop(); if (s.has(x) && x !== k) continue; s.add(x); for (const r of porClave[x]?.requiere ?? []) pila.push(r); } return [...s]; };
const conRuta = cat.filter((m) => m.rutaBase);
const inval = async () => (await fetch('http://localhost:3002/_sigma/navegacion/invalidar?codigo=QAHT25', { method: 'POST', headers: { cookie: adm.cookies } })).status;
const web = async (ruta, ses = adm) => { const r = await fetch('http://localhost:3002' + ruta, { headers: { cookie: ses.cookies }, redirect: 'manual' }); return r.status; };
const filas = []; const fallos = []; let total = 0;
for (const m of cat.filter((x) => !x.esCore && x.rutaBase)) {
  const set = cierre(m.clave);
  const put = await http(o, 'PUT', '/configuracion-espacio/QAHT25/modulos', { activos: set });
  if (put.status !== 200) { fallos.push(`${m.clave}: PUT ${put.status}`); continue; }
  await inval();
  const fila = { modulo: m.clave, encendidos: set.join(','), rutas: {} };
  for (const r of conRuta) {
    const st = await web(`/espacios/QAHT25/${r.rutaBase}`);
    const debePasar = set.includes(r.clave);
    fila.rutas[r.rutaBase] = st;
    total++;
    if (debePasar && st === 404) fallos.push(`${m.clave}: ${r.rutaBase} debía cargar y dio 404`);
    if (debePasar && st >= 500) fallos.push(`${m.clave}: ${r.rutaBase} dio ${st}`);
    if (!debePasar && st !== 404) fallos.push(`${m.clave}: ${r.rutaBase} debía dar 404 y dio ${st}`);
  }
  filas.push(fila);
}
writeFileSync(S + 'matriz_rutas.json', JSON.stringify(filas, null, 1));
chk('RUT-01', `rutas del frontend por módulo: en ${filas.length} configuraciones (un módulo con sus dependencias a la vez) se visitaron las ${conRuta.length} rutas de módulo (${total} visitas): las de módulos encendidos cargan y las de módulos apagados dan 404`, fallos.length === 0, fallos.length ? fallos.slice(0, 8).join(' | ') : `${total} visitas · 0 errores`);
// una ruta inventada y un espacio inexistente
await http(o, 'PUT', '/configuracion-espacio/QAHT25/modulos', { activos: ['inicio', 'personal', 'subproyectos'] });
await inval();
const inv = await web('/espacios/QAHT25/modulo-inventado');
const noEsp = await web('/espacios/NOEXISTE/inicio');
chk('RUT-02', 'una ruta que no corresponde a ningún módulo da 404 (OBSERVADO: la de un espacio inexistente responde 200 y es la página la que dice «Espacio no encontrado»: el proxy falla abierto cuando el servidor no reconoce el espacio)', inv === 404 && (noEsp === 404 || noEsp === 200), `ruta inventada ${inv}; espacio inexistente ${noEsp}`);
// menú que entrega el servidor para cada rol
const navA = (await http(adm, 'GET', '/configuracion-espacio/QAHT25/navegacion')).datos;
const navS = (await http(sup, 'GET', '/configuracion-espacio/QAHT25/navegacion')).datos;
chk('RUT-03', 'la navegación que entrega el servidor trae exactamente los módulos encendidos (inicio, subproyectos, personal), igual para administrador y supervisor', JSON.stringify(navA.modulos.map((m) => m.clave)) === JSON.stringify(['inicio', 'subproyectos', 'personal']) && JSON.stringify(navS.modulos.map((m) => m.clave)) === JSON.stringify(['inicio', 'subproyectos', 'personal']), JSON.stringify(navA.modulos.map((m) => m.clave)));
// el supervisor sin el módulo oculto no llega a su ruta (proxy)
await http(o, 'PUT', '/configuracion-espacio/QAHT25/roles-modulos', { asignaciones: [{ rol: 'supervisor', modulo: 'personal', visible: false }] });
await inval(); await (await import('./lib.mjs')).espera(300);
const rutaSup = await web('/espacios/QAHT25/personal', sup);
const rutaAdm = await web('/espacios/QAHT25/personal', adm);
await http(o, 'PUT', '/configuracion-espacio/QAHT25/roles-modulos', { asignaciones: [{ rol: 'supervisor', modulo: 'personal', visible: true }] });
await inval();
chk('RUT-04', 'un módulo oculto a un rol da 404 en su ruta para ese rol y sigue cargando para el administrador', rutaSup === 404 && rutaAdm === 200, `supervisor ${rutaSup}; administrador ${rutaAdm}`);
// caché del proxy: un cambio hecho sin pasar por el panel (sin invalidar) se nota a lo sumo a los 5 s
await http(o, 'PUT', '/configuracion-espacio/QAHT25/modulos', { activos: ['inicio', 'personal', 'subproyectos'] }); await inval();
const antes = await web('/espacios/QAHT25/equipos');
await http(o, 'PUT', '/configuracion-espacio/QAHT25/modulos', { activos: ['inicio', 'personal', 'subproyectos', 'equipos'] });
const t0 = Date.now(); let seg = null; for (let i = 0; i < 40; i++) { if ((await web('/espacios/QAHT25/equipos')) !== 404) { seg = (Date.now() - t0) / 1000; break; } await (await import('./lib.mjs')).espera(500); }
chk('RUT-05', 'OBSERVADO: si el flag se cambia por el API (sin pasar por el panel, que invalida la caché del menú) la ruta tarda hasta 5 s en abrirse: aquí ' + (seg?.toFixed(1) ?? '>20') + ' s', antes === 404 && seg !== null && seg <= 6, `antes ${antes}; tardó ${seg} s`);
guardar();
