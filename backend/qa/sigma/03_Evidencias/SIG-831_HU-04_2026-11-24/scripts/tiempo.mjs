import { readFileSync } from 'node:fs';
import { login, http, bd, CLAVE, API } from './lib.mjs';
const sql = bd(); const o = await login('owner@sigma.pe'); const cod = 'QAHWT';
await http(o, 'POST', '/programas', { nombre: 'QA Tiempo', codigo: cod, presetFicha: 'sm' });
const mods = (await sql`SELECT array_agg(pm.modulo_clave) a FROM programa_modulos pm JOIN programas p ON p.id=pm.programa_id WHERE p.codigo=${cod} AND pm.activo`)[0].a ?? [];
await http(o, 'PUT', `/configuracion-espacio/${cod}/modulos`, { activos: [...new Set([...mods, 'analisis_datos'])] });
await http(o, 'POST', '/usuarios', { nombres: 'QA', apellidos: cod, email: 'admin.qahwt@qa-hu04.example.com', contrasena: CLAVE, rol: 'administrador', programa: cod });
const a = await login('admin.qahwt@qa-hu04.example.com');
const fd = new FormData(); fd.append('archivos', new Blob([readFileSync('C:/Users/ceneris/Downloads/s4.xls')]), 's4.xls'); fd.append('confirmarCadencia', 'true'); fd.append('detectores', JSON.stringify([{ clave: 'archivo:0', numeroSerie: 'HW-S4', registrar: true }]));
const t = Date.now(); const iv = setInterval(async () => {}, 1000);
try { const r = await fetch(API + '/monitoreo/analisis-datos/importar-lote', { method: 'POST', headers: { cookie: a.cookies }, body: fd, signal: AbortSignal.timeout(150000) }); const d = await r.json(); console.log('respondió', r.status, ((Date.now() - t) / 1000).toFixed(1), 's', d.archivos?.[0]?.importacion?.filasImportadas); } catch (e) { console.log('SIN RESPUESTA tras', ((Date.now() - t) / 1000).toFixed(0), 's:', e.name, '· guardadas', (await sql`SELECT count(*)::int n FROM gas_lecturas`)[0].n); }
clearInterval(iv); await sql.end(); process.exit(0);
