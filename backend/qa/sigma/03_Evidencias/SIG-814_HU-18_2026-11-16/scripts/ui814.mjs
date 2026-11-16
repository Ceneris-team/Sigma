// SIG-814 · HU-18 · simulación «¿qué pasaría si?» en pantalla (Edge, build de desarrollo, usuario supervisor sin permiso de configurar). Datos sintéticos QA-EQ-008.
import { writeFileSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { abrir, simular } from './uilib.mjs';
const require = createRequire('C:/Proyectos/Sigma/backend/package.json');
const ExcelJS = require('exceljs');
const PSQL = 'C:/Program Files/PostgreSQL/18/bin/psql.exe';
const psql = (q) => execFileSync(PSQL, ['-h', 'localhost', '-p', '5435', '-U', 'qa', '-d', 'sigma_qa_local', '-Atc', q], { encoding: 'utf8' }).trim();
const TABLAS = ['gas_umbrales', 'gas_lecturas', 'gas_importaciones', 'gas_justificaciones', 'gas_alarma_justificaciones', 'gas_archivos_originales', 'gas_analisis_ia', 'gas_detectores', 'gas_registro_seguridad'];
const instantanea = () => { const r = {}; for (const t of TABLAS) r[t] = psql(`select count(*) || ' filas, md5 ' || coalesce(md5(string_agg(x::text, '|' order by x::text)), '-') from ${t} x`); r.auditoria_acciones = psql('select count(*) from auditoria_acciones'); return r; };
mkdirSync('img', { recursive: true }); mkdirSync('descargas', { recursive: true });
const antes = instantanea();
const res = [];
const reg = (id, prueba, esperado, obtenido, ok) => res.push({ id, prueba, esperado: String(esperado), obtenido: String(obtenido).replace(/\s+/g, ' ').slice(0, 260), ok: !!ok });
const { b, p } = await abrir();
const texto = async () => (await p.locator('body').innerText()).replace(/[\t\u00a0]+/g, ' ');
const foto = (n) => p.screenshot({ path: `img/${n}.png`, fullPage: true });

// UI-1 vigente
let t = await texto();
await foto('EV-HU18-02_vigente');
reg('UI-1', 'serie vigente de H₂S (QA-EQ-008)', '1 hora fuera; TWA 1.24; fuente SSOst0026; Reporte técnico activo; botón Simular visible', `fuera 1 h: ${/fuera de límite en 1 hora/.test(t)}; TWA 1.24: ${/TWA · 8 H\s+1\.24/.test(t)}; fuente: ${/Fuente: SSOst0026 6\.1\.5\.A/.test(t)}; reporte activo: ${await p.getByRole('button', { name: /Reporte técnico/ }).isEnabled()}; Simular: ${await p.getByRole('button', { name: 'Simular escenario' }).isVisible()}`, /fuera de límite en 1 hora/.test(t) && /TWA · 8 H\s+1\.24/.test(t) && /Fuente: SSOst0026 6\.1\.5\.A/.test(t) && await p.getByRole('button', { name: /Reporte técnico/ }).isEnabled() && await p.getByRole('button', { name: 'Simular escenario' }).isVisible());

// UI-2 activar
await p.getByRole('button', { name: 'Simular escenario' }).click(); await p.waitForTimeout(1500);
const panel = p.getByLabel('Modo simulación');
const iniciales = await panel.locator('input').evaluateAll((els) => els.map((e) => `${e.name}=${e.value}`).join(', '));
t = await texto();
await foto('EV-HU18-03_panel_de_simulacion');
reg('UI-2', 'activar el modo simulación', 'panel con los 5 valores vigentes; Reporte técnico deshabilitado; asistente IA avisa', `campos: ${iniciales}; reporte deshabilitado: ${await p.getByRole('button', { name: /Reporte técnico/ }).isDisabled()}; aviso IA: ${/sal de la simulación para usarlo/.test(t)}`, iniciales === 'limiteSuperior=10, evacuacion=15, stel=15, twa=10, jornadaHoras=8' && await p.getByRole('button', { name: /Reporte técnico/ }).isDisabled() && /sal de la simulación para usarlo/.test(t));

// UI-3 CA-1 alarma baja 0.5
await simular(p, { limiteSuperior: 0.5 });
t = await texto();
await foto('EV-HU18-04_alarma_baja_0_5');
reg('UI-3', 'CA-1: alarma baja de 10 a 0.5 ppm', '9 horas fuera; fuente «Escenario simulado»; tabla Vigente/Simulado 1 → 9; cambios listados', `9 h fuera: ${/fuera de límite en 9 horas/.test(t)}; fuente: ${/Fuente: Escenario simulado/.test(t)}; tabla: ${/Horas fuera de límite 1 9/.test(t)}; cambios: ${/Cambios del escenario: Alarma baja \/ máximo: 10 ppm → 0\.5 ppm/.test(t)}`, /fuera de límite en 9 horas/.test(t) && /Fuente: Escenario simulado/.test(t) && /Horas fuera de límite 1 9/.test(t) && /Cambios del escenario: Alarma baja \/ máximo: 10 ppm → 0\.5 ppm/.test(t));

// UI-4 CA-1 jornada 12 h (alarma vuelve a 10)
await simular(p, { limiteSuperior: 10, jornadaHoras: 12 });
t = await texto();
await foto('EV-HU18-05_jornada_12_h');
const m = t.match(/TWA de la jornada (\S+) ppm (\S+) ppm/); const lim = t.match(/Límite TWA ajustado (\S+) ppm (\S+) ppm/); const jor = t.match(/Jornada del TWA (\S+) h (\S+) h/);
reg('UI-4', 'CA-1: jornada de 8 a 12 h (oráculo: TWA 0.825 ppm, límite ajustado 5 ppm)', 'jornada 8 → 12; TWA 1.24 → 0.83 (o 0.82); límite 10 → 5', `jornada ${jor?.[1]}→${jor?.[2]}; TWA ${m?.[1]}→${m?.[2]}; límite ${lim?.[1]}→${lim?.[2]}`, jor?.[1] === '8' && jor?.[2] === '12' && m?.[1] === '1.24' && ['0.83', '0.82'].includes(m?.[2]) && lim?.[1] === '10' && lim?.[2] === '5');

// UI-5 errores en pantalla (cada uno se aplica sobre el último escenario válido)
async function intento(valores) {
  const pn = p.getByLabel('Modo simulación');
  for (const [k, v] of Object.entries(valores)) await pn.locator(`input[name="${k}"]`).fill(String(v));
  await pn.getByRole('button', { name: 'Aplicar escenario' }).click(); await p.waitForTimeout(2500);
  return (await pn.innerText()).replace(/\s+/g, ' ');
}
let r1 = await intento({ limiteSuperior: 16, jornadaHoras: 12 });
await foto('EV-HU18-06_error_alarma_baja_mayor_que_alta');
t = await texto();
reg('UI-5a', 'error: alarma baja 16 > alarma alta 15', 'mensaje claro; los resultados no cambian (siguen con jornada 12 h)', `mensaje: ${(r1.match(/[^.]*debe ser menor[^.]*\./) || ['(sin mensaje visible)'])[0]}; sigue 8→12: ${/Jornada del TWA 8 h 12 h/.test(t)}`, /debe ser menor|menor que/.test(r1) && /Jornada del TWA 8 h 12 h/.test(t));
let r2 = await intento({ limiteSuperior: 10, jornadaHoras: 30 });
await foto('EV-HU18-07_error_jornada_30_h');
reg('UI-5b', 'error: jornada de 30 h', 'mensaje «entre 1 y 24 h»', (r2.match(/[^.]*entre 1 y 24[^.]*\./) || ['(sin mensaje visible)'])[0], /entre 1 y 24/.test(r2));
let r3 = await intento({ jornadaHoras: 12, stel: 'abc' });
await foto('EV-HU18-08_error_texto_en_campo');
reg('UI-5c', 'error: texto «abc» en el campo STEL', 'mensaje que pide un número', (r3.match(/[^.]*número[^.]*\./) || ['(sin mensaje visible)'])[0], /número/.test(r3));
let r4 = await intento({ stel: 15, limiteSuperior: -1 });
reg('UI-5d', 'error: límite negativo', 'mensaje «no puede ser negativo»', (r4.match(/[^.]*negativo[^.]*\./) || ['(sin mensaje visible)'])[0], /negativo/.test(r4));
// restaurar un escenario válido con alarma 0.5 + jornada 12 para las pruebas siguientes
await simular(p, { limiteSuperior: 0.5, jornadaHoras: 12, stel: 15, twa: 10, evacuacion: 15 });

// UI-6 CA-3 exportar a Excel en simulación
await p.getByText('Alarmas por rango', { exact: true }).first().click(); await p.waitForTimeout(1500);
t = await texto();
reg('UI-6a', 'CA-1 y CA-3: la tabla de alarmas avisa que es un escenario y evalúa con él', 'texto «ESCENARIO SIMULADO…»; columna «acepta < 0.5»; 9 bloques «Sobre máximo»', `aviso: ${/ESCENARIO SIMULADO\. El estado de cada bloque se evalúa con el escenario/.test(t)}; acepta < 0.5: ${/acepta < 0\.5/.test(t)}; bloques sobre máximo: ${(t.match(/Sobre máximo/g) || []).length}`, /ESCENARIO SIMULADO\. El estado de cada bloque se evalúa con el escenario/.test(t) && /acepta < 0\.5/.test(t) && (t.match(/Sobre máximo/g) || []).length >= 9);
await foto('EV-HU18-09_alarmas_por_rango_simulado');
const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), p.getByRole('button', { name: /Exportar a Excel/ }).first().click()]);
const nombre = dl.suggestedFilename(); await dl.saveAs(`descargas/${nombre}`);
const wb = new ExcelJS.Workbook(); await wb.xlsx.readFile(`descargas/${nombre}`);
const hojas = []; wb.eachSheet((ws) => { let txt = ''; ws.eachRow((row) => row.eachCell((c) => { txt += ' ' + String(c.value?.richText ? c.value.richText.map((x) => x.text).join('') : c.value ?? ''); })); hojas.push({ hoja: ws.name, filas: ws.rowCount, simulado: /ESCENARIO SIMULADO/i.test(txt), cambios: /0\.5|0,5/.test(txt) }); });
reg('UI-6b', 'CA-3: Excel exportado durante la simulación', 'archivo «SIMULADO-…xlsx»; cada hoja con «ESCENARIO SIMULADO» y los cambios', `archivo ${nombre}; hojas: ${hojas.map((h) => `${h.hoja} (simulado=${h.simulado}, cambios=${h.cambios})`).join(' | ')}`, /^SIMULADO-.*\.xlsx$/i.test(nombre) && hojas.length > 0 && hojas.every((h) => h.simulado));
writeFileSync('EV-HU18-10_excel_simulado_hojas.json', JSON.stringify({ nombre, hojas }, null, 1));
// PDF deshabilitado
const pdfDes = await p.getByRole('button', { name: /Reporte técnico/ }).isDisabled();
reg('UI-6c', 'CA-3: el «Reporte técnico» (PDF) queda deshabilitado en simulación (OBS-68, decisión del PO)', 'botón deshabilitado con explicación', `deshabilitado: ${pdfDes}; explicación: ${(await p.getByRole('button', { name: /Reporte técnico/ }).getAttribute('title')) ?? '(sin title)'}`.slice(0, 250), pdfDes);

// UI-7 Registro de la jornada en simulación
await p.getByText('Registro de la jornada', { exact: true }).first().click(); await p.waitForTimeout(1500);
t = await texto();
const editables = await p.locator('textarea, input[type=text]:not([name]), input[type=time]').evaluateAll((els) => els.filter((e) => e.offsetParent !== null).map((e) => (e.disabled || e.readOnly ? 'bloqueado' : 'editable')));
await foto('EV-HU18-11_registro_de_la_jornada_en_simulacion');
const guardarActivo = await p.getByRole('button', { name: 'Guardar borrador' }).first().isEnabled().catch(() => null);
reg('UI-7', 'el Registro de la jornada durante la simulación', 'aviso de que usa límites vigentes (informativo): ¿los campos quedan bloqueados?', `aviso: ${/trabaja siempre con los límites vigentes/.test(t)}; campos: ${editables.filter((x) => x === 'editable').length} editables y ${editables.filter((x) => x === 'bloqueado').length} bloqueados; «Guardar borrador» activo: ${guardarActivo}`, /trabaja siempre con los límites vigentes/.test(t));

// UI-8 cambiar de gas durante la simulación
const selGas = p.locator('select', { has: p.locator('option', { hasText: /lecturas/ }) }).last();
await selGas.selectOption({ index: 2 }, { force: true }); await p.waitForTimeout(3000); // SO2
t = await texto();
const sigue = await p.getByLabel('Modo simulación').count();
await foto('EV-HU18-12_cambio_de_gas_en_simulacion');
reg('UI-8', 'cambiar de gas (H₂S → SO₂) durante la simulación', 'la simulación no se arrastra al otro gas: vuelven los valores vigentes', `panel de simulación abierto: ${sigue > 0}; fuente simulada visible: ${/Fuente: Escenario simulado/.test(t)}; campos del panel: ${sigue ? await p.getByLabel('Modo simulación').locator('input').evaluateAll((els) => els.map((e) => `${e.name}=${e.value}`).join(', ')) : '-'}`, !/Fuente: Escenario simulado/.test(t) || (sigue > 0 && !/limiteSuperior=0\.5/.test(await p.getByLabel('Modo simulación').locator('input').evaluateAll((els) => els.map((e) => `${e.name}=${e.value}`).join(', ')))));

// UI-9 CA-2: salir
await selGas.selectOption({ index: 0 }, { force: true }); await p.waitForTimeout(2500);
if (await p.getByLabel('Modo simulación').count() === 0) await p.getByRole('button', { name: 'Simular escenario' }).click();
await simular(p, { limiteSuperior: 0.5, jornadaHoras: 12 });
await p.getByRole('button', { name: 'Salir de la simulación' }).first().click(); await p.waitForTimeout(2500);
await p.getByText('Resumen', { exact: true }).first().click(); await p.waitForTimeout(1500);
t = await texto();
await foto('EV-HU18-13_despues_de_salir');
reg('UI-9', 'CA-2: salir de la simulación', 'vuelven los límites vigentes: 1 hora fuera, TWA 1.24, fuente SSOst0026, sin rótulo de escenario; Reporte técnico activo', `1 h fuera: ${/fuera de límite en 1 hora/.test(t)}; TWA 1.24: ${/TWA · 8 H\s+1\.24/.test(t)}; fuente vigente: ${/Fuente: SSOst0026/.test(t)}; sin «ESCENARIO SIMULADO»: ${!/ESCENARIO SIMULADO/.test(t)}; panel cerrado: ${await p.getByLabel('Modo simulación').count() === 0}; reporte activo: ${await p.getByRole('button', { name: /Reporte técnico/ }).isEnabled()}`, /fuera de límite en 1 hora/.test(t) && /TWA · 8 H\s+1\.24/.test(t) && /Fuente: SSOst0026/.test(t) && !/ESCENARIO SIMULADO/.test(t) && await p.getByLabel('Modo simulación').count() === 0 && await p.getByRole('button', { name: /Reporte técnico/ }).isEnabled());
// UI-10 reabrir: no arrastra el escenario anterior
await p.getByRole('button', { name: 'Simular escenario' }).click(); await p.waitForTimeout(1500);
const reabierto = await p.getByLabel('Modo simulación').locator('input').evaluateAll((els) => els.map((e) => `${e.name}=${e.value}`).join(', '));
reg('UI-10', 'reabrir la simulación después de salir', 'empieza con los valores vigentes, no con el escenario anterior', reabierto, reabierto === 'limiteSuperior=10, evacuacion=15, stel=15, twa=10, jornadaHoras=8');
await p.getByRole('button', { name: 'Salir de la simulación' }).first().click(); await p.waitForTimeout(1000);
// UI-11 Excel normal (sin simulación) no lleva marca
await p.getByText('Alarmas por rango', { exact: true }).first().click(); await p.waitForTimeout(1500);
const [dl2] = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), p.getByRole('button', { name: /Exportar a Excel/ }).first().click()]);
const nombre2 = dl2.suggestedFilename(); await dl2.saveAs(`descargas/${nombre2}`);
const wb2 = new ExcelJS.Workbook(); await wb2.xlsx.readFile(`descargas/${nombre2}`);
let marca2 = false; wb2.eachSheet((ws) => ws.eachRow((row) => row.eachCell((c) => { if (/SIMULADO/i.test(String(c.value?.richText ? c.value.richText.map((x) => x.text).join('') : c.value ?? ''))) marca2 = true; })));
reg('UI-11', 'Excel exportado SIN simulación', 'nombre normal y sin la marca de simulado', `archivo ${nombre2}; marca simulada: ${marca2}`, !/^SIMULADO/i.test(nombre2) && !marca2);
await b.close();

// Nada se guardó
const despues = instantanea();
const difs = Object.keys(antes).filter((k) => antes[k] !== despues[k]);
reg('UI-12', 'CA-2: tras todo el recorrido (activar, cambiar, errores, exportar, salir) nada cambió en la base', 'sin diferencias en umbrales, lecturas, justificaciones, registro de seguridad ni auditoría', difs.length ? 'CAMBIARON: ' + difs.join(', ') : `sin diferencias en ${Object.keys(antes).length} tablas`, difs.length === 0);
writeFileSync('EV-HU18-14_pantalla.json', JSON.stringify({ antes, despues, resultados: res }, null, 1));
for (const r of res) console.log(`${r.ok ? 'OK   ' : 'FALLA'} ${r.id} · ${r.prueba} → esperado: ${r.esperado} | obtenido: ${r.obtenido}`);
