/**
 * QA · SS-48 / HU-34 · Landing pública de SIGMA · ronda 1
 *
 * Comprobaciones independientes de QA, complementarias a scripts/qa/ss48-landing.mjs
 * (del desarrollo, que cubre navegación y menú móvil). Aquí se verifica contenido,
 * accesibilidad, contraste real calculado sobre los colores renderizados, enlaces
 * externos y desbordamiento horizontal.
 *
 * Uso:  node qa-ss48-landing.mjs <base-url> <carpeta-de-evidencias>
 * No modifica la aplicación ni la base de datos: solo navega y lee.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from '../../../node_modules/playwright/index.mjs';

const base = new URL(process.argv[2] ?? 'http://127.0.0.1:3048');
if (!['localhost', '127.0.0.1', '[::1]'].includes(base.hostname)) {
  throw new Error('Solo se permite un servidor local');
}
const salida = new URL(`file:///${(process.argv[3] ?? './evidencias').replace(/\\/g, '/')}/`);
await mkdir(salida, { recursive: true });

const casos = [];
const registrar = (cp, titulo, ok, detalle) => {
  casos.push({ cp, titulo, resultado: ok ? 'Aprobado' : 'Fallido', detalle });
  console.log(`${ok ? 'OK  ' : 'FALLA'} ${cp} · ${titulo} · ${detalle}`);
};

// ── contraste WCAG ────────────────────────────────────────────────────────────
const canal = (c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const luminancia = ([r, g, b]) =>
  0.2126 * canal(r / 255) + 0.7152 * canal(g / 255) + 0.0722 * canal(b / 255);
const contraste = (a, b) => {
  const [l1, l2] = [luminancia(a), luminancia(b)].sort((x, y) => y - x);
  return (l1 + 0.05) / (l2 + 0.05);
};

const navegador = await chromium.launch({ channel: process.env.SS48_BROWSER_CHANNEL || undefined });
try {
  const contexto = await navegador.newContext({ viewport: { width: 1440, height: 900 } });
  const pagina = await contexto.newPage();
  const consola = [];
  pagina.on('console', (m) => m.type() === 'error' && consola.push(m.text()));
  pagina.on('pageerror', (e) => consola.push(String(e)));
  const fallos = [];
  pagina.on('response', (r) => r.status() >= 400 && fallos.push(`${r.status()} ${r.url()}`));

  const respuesta = await pagina.goto(base.href, { waitUntil: 'networkidle' });

  // CP-404 · smoke
  registrar('CP-404', 'La raíz responde y muestra el encabezado principal',
    respuesta.status() === 200 && (await pagina.getByRole('heading', { level: 1 }).isVisible()),
    `HTTP ${respuesta.status()}; h1 = «${(await pagina.getByRole('heading', { level: 1 }).innerText()).replace(/\n/g, ' ')}»`);

  // CP-405 · contenido y metadatos
  const meta = await pagina.evaluate(() => ({
    titulo: document.title,
    descripcion: document.querySelector('meta[name=description]')?.content ?? null,
    lang: document.documentElement.lang,
    encabezados: [...document.querySelectorAll('h1,h2,h3')].map((h) => `${h.tagName}:${h.innerText.replace(/\s+/g, ' ').trim().slice(0, 48)}`),
    avisos: [...document.querySelectorAll('*')].filter((e) => e.children.length === 0)
      .map((e) => e.innerText?.trim()).filter(Boolean)
      .filter((t) => /DATOS DE EJEMPLO|VISTA ILUSTRATIVA|dependen\s+de los m/i.test(t)),
  }));
  registrar('CP-405', 'Metadatos y avisos de alcance',
    Boolean(meta.titulo && meta.descripcion) && meta.avisos.length >= 2,
    `title=«${meta.titulo}»; description=${meta.descripcion ? 'presente' : 'AUSENTE'}; avisos=${meta.avisos.length}`);

  // CP-406 · secciones
  const secciones = await pagina.evaluate(() =>
    ['inicio', 'funcionalidades', 'beneficios', 'contacto'].map((id) => ({
      id, existe: Boolean(document.getElementById(id)),
      encabezado: document.querySelector(`#${id} h1, #${id} h2`)?.innerText.replace(/\s+/g, ' ').trim() ?? null,
    })));
  const tarjetas = await pagina.locator('#funcionalidades article').count();
  const beneficios = await pagina.locator('#beneficios article').count();
  registrar('CP-406', 'Las cuatro secciones con su encabezado, 3 funcionalidades y 4 beneficios',
    secciones.every((s) => s.existe && s.encabezado) && tarjetas === 3 && beneficios === 4,
    `${secciones.filter((s) => s.existe).length}/4 secciones; funcionalidades=${tarjetas}; beneficios=${beneficios}`);

  // CP-408 · accesos a SIGMA
  const accesos = await pagina.locator('a[href="/login"]').all();
  const textos = await Promise.all(accesos.map((a) => a.innerText()));
  registrar('CP-408a', 'Hay accesos a SIGMA en la página', accesos.length >= 2,
    `${accesos.length} enlaces a /login: ${textos.map((t) => t.replace(/\s+/g, ' ').trim()).join(' | ')}`);

  // CP-409 · contacto
  const contacto = await pagina.evaluate(() => {
    const correo = document.querySelector('#contacto a[href^="mailto:"]');
    const externo = document.querySelector('#contacto a[target="_blank"]');
    return {
      correo: correo?.getAttribute('href') ?? null,
      externo: externo?.getAttribute('href') ?? null,
      rel: externo?.getAttribute('rel') ?? null,
      aviso: /nueva pesta/i.test(externo?.innerText ?? '') || /nueva pesta/i.test(externo?.textContent ?? ''),
    };
  });
  registrar('CP-409', 'Correo de contacto y enlace externo seguro',
    Boolean(contacto.correo) && (contacto.rel ?? '').includes('noopener') && (contacto.rel ?? '').includes('noreferrer'),
    `mailto=${contacto.correo}; externo=${contacto.externo}; rel=${contacto.rel}; aviso de pestaña nueva=${contacto.aviso}`);

  // CP-413 · idioma del documento y salto al contenido
  registrar('CP-413a', 'El documento declara el idioma del contenido', meta.lang?.toLowerCase().startsWith('es'),
    `<html lang="${meta.lang}"> con la landing íntegramente en español`);

  await pagina.keyboard.press('Tab');
  const primerFoco = await pagina.evaluate(() => {
    const el = document.activeElement;
    return { texto: el?.innerText?.trim() ?? '', href: el?.getAttribute?.('href') ?? '' };
  });
  registrar('CP-413b', 'El primer tabulado es «Saltar al contenido»',
    primerFoco.href === '#contenido', `foco en «${primerFoco.texto}» (${primerFoco.href})`);

  // CP-413c · contraste real de los textos visibles
  const contrastes = await pagina.evaluate(() => {
    const aColor = (s) => (s.match(/\d+(\.\d+)?/g) ?? []).slice(0, 3).map(Number);
    const fondoDe = (el) => {
      let n = el;
      while (n && n !== document.documentElement) {
        const c = getComputedStyle(n).backgroundColor;
        const a = Number((c.match(/[\d.]+/g) ?? [])[3] ?? 1);
        if (a > 0.5 && !/rgba?\(0, 0, 0, 0\)/.test(c)) return aColor(c);
        n = n.parentElement;
      }
      return [255, 255, 255];
    };
    const vistos = [];
    for (const el of document.querySelectorAll('p,span,small,a,h1,h2,h3,strong,li,button')) {
      if (el.children.length) continue;
      const t = el.innerText?.trim();
      if (!t || t.length < 3) continue;
      const caja = el.getBoundingClientRect();
      if (!caja.width || !caja.height) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || cs.opacity === '0') continue;
      vistos.push({
        texto: t.slice(0, 40),
        color: aColor(cs.color),
        fondo: fondoDe(el),
        px: parseFloat(cs.fontSize),
        peso: cs.fontWeight,
      });
    }
    return vistos;
  });
  const malos = contrastes.map((c) => {
    const r = contraste(c.color, c.fondo);
    const grande = c.px >= 24 || (c.px >= 18.66 && Number(c.peso) >= 700);
    return { ...c, ratio: Number(r.toFixed(2)), minimo: grande ? 3 : 4.5, cumple: r >= (grande ? 3 : 4.5) };
  }).filter((c) => !c.cumple);
  registrar('CP-413c', 'Contraste AA de los textos visibles',
    malos.length === 0,
    malos.length === 0
      ? `${contrastes.length} textos medidos, todos por encima del mínimo`
      : `${malos.length} de ${contrastes.length} textos por debajo: ` +
        malos.slice(0, 6).map((m) => `«${m.texto}» ${m.ratio}:1 (mín ${m.minimo})`).join('; '));

  // CP-411 · desbordamiento horizontal
  const anchos = [];
  for (const [nombre, width, height] of [['escritorio', 1440, 900], ['laptop', 1024, 768], ['tableta', 768, 1024], ['celular', 390, 844], ['celular-estrecho', 320, 640], ['celular-apaisado', 667, 260]]) {
    await pagina.setViewportSize({ width, height });
    await pagina.waitForTimeout(250);
    const medida = await pagina.evaluate(() => ({
      scroll: document.documentElement.scrollWidth,
      cliente: document.documentElement.clientWidth,
    }));
    anchos.push({ nombre, width, ...medida, ok: medida.scroll <= width });
    await writeFile(new URL(`qa-${nombre}.png`, salida), await pagina.screenshot({ fullPage: false }));
  }
  registrar('CP-411', 'Sin desbordamiento horizontal en seis anchos',
    anchos.every((a) => a.ok),
    anchos.map((a) => `${a.nombre} ${a.width}→${a.scroll}`).join('; '));

  // CP-408b · el acceso lleva al login
  await pagina.setViewportSize({ width: 1440, height: 900 });
  await pagina.locator('a[href="/login"]:visible').first().click();
  await pagina.waitForURL((u) => u.pathname === '/login', { timeout: 20000 });
  const hayClave = await pagina.locator('input[type=password]').count();
  registrar('CP-408b', 'El acceso abre la pantalla de inicio de sesión',
    hayClave > 0, `URL ${new URL(pagina.url()).pathname}; campos de contraseña: ${hayClave}`);
  await writeFile(new URL('qa-login.png', salida), await pagina.screenshot());

  registrar('CP-404b', 'Sin errores de consola ni recursos rotos en la landing',
    consola.length === 0 && fallos.length === 0,
    `errores de consola: ${consola.length}${consola.length ? ` (${consola.slice(0, 3).join(' | ')})` : ''}; respuestas ≥400: ${fallos.length}${fallos.length ? ` (${fallos.slice(0, 3).join(' | ')})` : ''}`);

  const informe = {
    historia: 'SS-48', hu: 'HU-34', ronda: 1, commit: '664c90b8', base: base.href,
    fecha: new Date().toISOString(),
    aprobados: casos.filter((c) => c.resultado === 'Aprobado').length,
    fallidos: casos.filter((c) => c.resultado === 'Fallido').length,
    casos, contraste_fallido: malos, anchos, consola, respuestas_fallidas: fallos,
    encabezados: meta.encabezados, secciones,
  };
  await writeFile(new URL('qa-ss48-resultados.json', salida), JSON.stringify(informe, null, 2) + '\n');
  console.log(`\nAprobados ${informe.aprobados} · Fallidos ${informe.fallidos}`);
  await contexto.close();
} finally {
  await navegador.close();
}
