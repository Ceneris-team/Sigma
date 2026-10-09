/**
 * Comprueba por la API, con el backend levantado, tres casos del MIN Sprint 2
 * que dependen de sesiones reales y no de un servicio suelto:
 *
 *   CP-035 · MIN-54 (HT-03)  un usuario sin campo:umbrales_editar puede
 *                            consultar pero no editar límites (403).
 *   CP-051 · MIN-52 (HT-01)  el módulo vive en el espacio de Minsur: Cerro
 *                            Verde lo tiene apagado y su API no lo sirve.
 *   CP-052 · MIN-53 (HT-02)  con sesión de Minsur no se leen datos de Cerro
 *                            Verde ni cambiando la cabecera X-Programa.
 *
 *   QA_EMAIL=… QA_PASSWORD=…            (owner)
 *   QA_SUP_EMAIL=… QA_SUP_PASSWORD=…    (supervisor de Minsur, sin umbrales_editar)
 *   node scripts/qa-aislamiento-minsur.mjs [--base=http://localhost:3001]
 *
 * Solo lee, salvo un PUT de umbral que se espera rechazado (403). Si por un
 * defecto se aceptara, el script lo devuelve a su valor y lo dice.
 */
const arg = (n, def) => {
  const p = process.argv.slice(2).find((a) => a.startsWith(`--${n}=`));
  return p ? p.slice(n.length + 3) : def;
};
const base = arg('base', 'http://localhost:3001').replace(/\/$/, '');
const AD = '/monitoreo/analisis-datos';

async function entrar(email, password) {
  const r = await fetch(`${base}/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  if (!r.ok) throw new Error(`login de ${email} rechazado (${r.status})`);
  const cookie = r.headers
    .getSetCookie()
    .map((c) => c.split(';')[0])
    .join('; ');
  const cuerpo = await r.json();
  return { cookie, usuario: cuerpo.usuario };
}

const pedir = async (sesion, ruta, { programa, ...op } = {}) => {
  const r = await fetch(base + ruta, {
    ...op,
    headers: {
      ...(op.headers ?? {}),
      cookie: sesion.cookie,
      ...(programa ? { 'x-programa': programa } : {}),
    },
  });
  const texto = await r.text();
  let json = null;
  try {
    json = JSON.parse(texto);
  } catch {
    /* PDF, vacío… */
  }
  return { estado: r.status, json };
};

const filas = [];
const comprobar = (cp, que, ok, dato) => {
  filas.push({ cp, que, ok, dato });
  console.log(`${ok ? '[OK]     ' : '[FALLIDO]'} ${cp}  ${que}  →  ${dato}`);
};

const owner = await entrar(process.env.QA_EMAIL, process.env.QA_PASSWORD);
const sup = await entrar(process.env.QA_SUP_EMAIL, process.env.QA_SUP_PASSWORD);

// ── CP-051 · el módulo es de Minsur ─────────────────────────────────────────
const programas = (await pedir(owner, '/programas')).json ?? [];
const minsur = programas.find((p) => p.codigo === 'MINSUR');
comprobar('CP-051', 'existe el espacio MINSUR', !!minsur, minsur ? `${minsur.nombre} (${minsur.codigo})` : 'no existe');
for (const codigo of ['MINSUR', 'CV', 'SM']) {
  const r = await pedir(owner, `${AD}/resumen`, { programa: codigo });
  const espera = codigo === 'MINSUR' ? 200 : 403;
  comprobar(
    'CP-051',
    `GET resumen en ${codigo}`,
    codigo === 'MINSUR' ? r.estado === 200 : r.estado >= 400,
    `HTTP ${r.estado} (se espera ${codigo === 'MINSUR' ? '200' : `rechazo, ${espera}/404`})`,
  );
}

// ── CP-035 · consultar sí, editar no ────────────────────────────────────────
const resumenSup = await pedir(sup, `${AD}/resumen`);
comprobar('CP-035', 'supervisor consulta el resumen', resumenSup.estado === 200, `HTTP ${resumenSup.estado}`);
const umbral = resumenSup.json?.umbrales?.[0];
if (umbral) {
  const cuerpo = {
    limiteInferior: umbral.limiteInferior,
    limiteSuperior: umbral.limiteSuperior,
    evacuacion: umbral.evacuacion,
    holgura: umbral.holgura,
    stel: umbral.stel,
    twa: umbral.twa,
    umbralCambio: umbral.umbralCambio,
  };
  const put = await pedir(sup, `${AD}/umbrales/${umbral.gas}`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(cuerpo),
  });
  comprobar('CP-035', `supervisor edita el umbral de ${umbral.gas}`, put.estado === 403, `HTTP ${put.estado} (se espera 403)`);
  if (put.estado < 300)
    await pedir(owner, `${AD}/umbrales/${umbral.gas}`, {
      programa: 'MINSUR',
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(cuerpo),
    });
  const hist = await pedir(sup, `${AD}/umbrales/${umbral.gas}/historial`);
  comprobar('CP-035', 'supervisor lee el historial (HU-17)', hist.estado === 200, `HTTP ${hist.estado}`);
} else comprobar('CP-035', 'hay un umbral que intentar editar', false, 'Minsur no tiene umbrales');

// ── CP-052 · la sesión de Minsur no lee Cerro Verde ─────────────────────────
const conCabecera = await pedir(sup, `${AD}/resumen`, { programa: 'CV' });
const equiposSup = (conCabecera.json?.series ?? []).map((s) => s.equipo);
const equiposMinsur = (resumenSup.json?.series ?? []).map((s) => s.equipo);
comprobar(
  'CP-052',
  'supervisor de Minsur manda X-Programa: CV',
  conCabecera.estado >= 400 || JSON.stringify(equiposSup) === JSON.stringify(equiposMinsur),
  conCabecera.estado >= 400
    ? `HTTP ${conCabecera.estado}`
    : `HTTP ${conCabecera.estado}, ve los mismos ${equiposSup.length} equipo(s) de Minsur`,
);
const sinSesion = await fetch(`${base}${AD}/resumen`, { headers: { 'x-programa': 'MINSUR' } });
comprobar('CP-052', 'sin sesión con X-Programa: MINSUR', sinSesion.status === 401, `HTTP ${sinSesion.status} (se espera 401)`);
for (const s of resumenSup.json?.series ?? []) {
  const serieCv = await pedir(owner, `${AD}/serie?equipo=${encodeURIComponent(s.equipo)}&gas=${encodeURIComponent(s.gas)}`, { programa: 'CV' });
  comprobar('CP-052', `owner en CV pide la serie ${s.equipo}/${s.gas} de Minsur`, serieCv.estado >= 400 || (serieCv.json?.puntos ?? []).length === 0, `HTTP ${serieCv.estado}`);
  break;
}

const fallidos = filas.filter((f) => !f.ok).length;
console.log(`\n${filas.length} comprobaciones · ${filas.length - fallidos} OK · ${fallidos} fallidas`);
console.log(`Sesión de supervisor: ${sup.usuario.email} · rol ${sup.usuario.rol?.nombre} · programa ${sup.usuario.programa?.codigo ?? sup.usuario.programa}`);
process.exitCode = fallidos ? 1 : 0;
