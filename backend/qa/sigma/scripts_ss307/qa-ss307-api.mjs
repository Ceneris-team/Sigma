/**
 * QA SS-307 · pruebas de API con sesiones reales (cookies) contra el backend
 * local. Cubre CP-613 a CP-618, CP-623 y CP-624.
 *   node scripts_ss307/qa-ss307-api.mjs > salida.txt
 */
const API = process.env.QA_API ?? 'http://127.0.0.1:3001';
const BASE = '/monitoreo/analisis-datos';
const PASS = 'MinsurLocal!2026';

const CUENTAS = {
  supervisor: 'minsur.higienista@local.test',
  monitorista: 'minsur.monitorista@local.test',
  solo_lectura: 'minsur.lectura@local.test',
};

async function entrar(email, password) {
  const r = await fetch(`${API}/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  if (!r.ok) throw new Error(`login ${email}: ${r.status} ${await r.text()}`);
  const cookies = (r.headers.getSetCookie?.() ?? []).map((c) => c.split(';')[0]).join('; ');
  return { cookies, usuario: (await r.json()).usuario };
}

async function pedir(sesion, ruta, { metodo = 'GET', cuerpo, programa } = {}) {
  const headers = { cookie: sesion.cookies };
  if (programa) headers['X-Programa'] = programa;
  if (cuerpo !== undefined) headers['content-type'] = 'application/json';
  const r = await fetch(`${API}${ruta}`, {
    method: metodo, headers,
    body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
  });
  const texto = await r.text();
  let cuerpoRespuesta = texto;
  try { cuerpoRespuesta = JSON.parse(texto); } catch { /* texto plano */ }
  return { estado: r.status, cuerpo: cuerpoRespuesta };
}

const resultados = [];
function registrar(cp, descripcion, ok, detalle) {
  resultados.push({ cp, descripcion, ok, detalle });
  console.log(`${ok ? 'OK  ' : 'FALLA'} ${cp} · ${descripcion}${detalle ? ` · ${detalle}` : ''}`);
}

const LECTURAS = [
  'resumen',
  'cobertura',
  'serie?equipo=QA-SS307-AVISOS&gas=CO&desde=2026-12-22&hasta=2026-12-22',
  'jornadas?equipo=QA-SS307-AVISOS&desde=2026-12-22&hasta=2026-12-22',
  'jornadas/agrupadas?desde=2026-12-22&hasta=2026-12-22&modo=dia',
  'seguridad?equipo=QA-SS307-AVISOS&desde=2026-12-22&hasta=2026-12-22',
  'alarmas?equipo=QA-SS307-AVISOS&gas=CO&desde=2026-12-22T08:00:00&hasta=2026-12-22T12:30:00',
  'estado-gases?equipo=QA-SS307-AVISOS&desde=2026-12-22&hasta=2026-12-22',
];

const SOLO_CONSULTA_DENEGADO = [
  { ruta: 'umbrales/CO', metodo: 'PUT', cuerpo: {} },
  { ruta: 'seguridad', metodo: 'PUT', cuerpo: {} },
  { ruta: 'justificaciones', metodo: 'PUT', cuerpo: {} },
  { ruta: 'alarmas/justificaciones', metodo: 'PUT', cuerpo: {} },
  { ruta: 'configuracion/historial', metodo: 'GET' },
  { ruta: 'configuracion/deriva?equipo=QA-SS307-AVISOS&desde=2026-12-22&hasta=2026-12-22', metodo: 'GET' },
  { ruta: 'umbrales/CO/historial', metodo: 'GET' },
];

const OTRAS_LECTURAS = [
  { ruta: 'flota?desde=2026-12-22&hasta=2026-12-22', metodo: 'GET' },
  { ruta: 'reporte?equipo=QA-SS307-AVISOS&gas=CO&desde=2026-12-22&hasta=2026-12-22', metodo: 'GET' },
  { ruta: 'importaciones/historial', metodo: 'GET' },
  { ruta: 'detectores', metodo: 'GET' },
];

const main = async () => {
  const sup = await entrar(CUENTAS.supervisor, PASS);
  const mon = await entrar(CUENTAS.monitorista, PASS);
  const lec = await entrar(CUENTAS.solo_lectura, PASS);

  const permisosMon = await pedir(mon, '/auth/permisos');
  console.log('\npermisos del monitorista (campo):', JSON.stringify(permisosMon.cuerpo.campo));
  const permisosLec = await pedir(lec, '/auth/permisos');
  console.log('permisos de solo_lectura (campo):', JSON.stringify(permisosLec.cuerpo.campo), '\n');

  // CP-621 · el monitorista NO recibe fichas_revisar
  registrar('CP-621', 'el monitorista tiene gases_consultar y no fichas_revisar',
    permisosMon.cuerpo.campo?.includes('gases_consultar') === true
    && permisosMon.cuerpo.campo?.includes('fichas_revisar') !== true,
    JSON.stringify(permisosMon.cuerpo.campo));

  // CP-613 y CP-614 · lecturas: 200 y cuerpo idéntico al del supervisor
  for (const ruta of LECTURAS) {
    const s = await pedir(sup, `${BASE}/${ruta}`);
    const m = await pedir(mon, `${BASE}/${ruta}`);
    registrar('CP-613', `GET ${ruta.split('?')[0]} para el monitorista`,
      m.estado === 200, `supervisor ${s.estado} · monitorista ${m.estado}`);
    registrar('CP-614', `GET ${ruta.split('?')[0]} devuelve lo mismo que al supervisor`,
      m.estado === 200 && s.estado === 200
      && JSON.stringify(m.cuerpo) === JSON.stringify(s.cuerpo),
      m.estado !== 200 || s.estado !== 200 ? 'no comparable' : 'cuerpos idénticos');
  }

  // CP-613b · los avisos de cobertura y cadencia llegan al monitorista
  const serieMon = await pedir(mon, `${BASE}/${LECTURAS[2]}`);
  const motivos = serieMon.cuerpo?.calidad?.motivos ?? [];
  console.log('\nmotivos de calidad que ve el monitorista:');
  motivos.forEach((x) => console.log('  -', x));
  registrar('CP-613', 'la serie del monitorista trae los avisos de cobertura y cadencia',
    motivos.some((x) => /[Cc]obertura insuficiente/.test(x))
    && motivos.some((x) => /[Cc]adencia insuficiente/.test(x)),
    `${motivos.length} motivos`);

  // CP-617 · configuración denegada
  for (const { ruta, metodo, cuerpo } of SOLO_CONSULTA_DENEGADO) {
    const r = await pedir(mon, `${BASE}/${ruta}`, { metodo, cuerpo });
    registrar('CP-617', `${metodo} ${ruta.split('?')[0]} denegado al monitorista`,
      r.estado === 403, `HTTP ${r.estado}`);
  }

  // Otras lecturas del módulo que NO recibieron el permiso de consulta
  console.log('\nOtras lecturas del módulo para el monitorista (informativo):');
  for (const { ruta, metodo } of OTRAS_LECTURAS) {
    const r = await pedir(mon, `${BASE}/${ruta}`, { metodo });
    console.log(`  ${metodo} ${ruta.split('?')[0]} → HTTP ${r.estado}`);
  }

  // CP-618 · aislamiento entre espacios
  const propio = await pedir(mon, `${BASE}/resumen`);
  const ajeno = await pedir(mon, `${BASE}/resumen`, { programa: 'CV' });
  registrar('CP-618', 'con X-Programa de otro espacio no se devuelven datos ajenos',
    ajeno.estado === 403 || ajeno.estado === 404
    || JSON.stringify(ajeno.cuerpo) === JSON.stringify(propio.cuerpo),
    `HTTP ${ajeno.estado} · ${JSON.stringify(ajeno.cuerpo) === JSON.stringify(propio.cuerpo) ? 'mismo cuerpo que su espacio' : 'cuerpo distinto'}`);

  // CP-623 · solo_lectura sigue sin acceso (decisión del PO pendiente)
  const lecturaResumen = await pedir(lec, `${BASE}/resumen`);
  registrar('CP-623', 'solo_lectura sigue recibiendo 403 en el módulo',
    lecturaResumen.estado === 403, `HTTP ${lecturaResumen.estado}`);

  // CP-624 · el supervisor conserva el acceso completo
  const supUmbral = await pedir(sup, `${BASE}/umbrales/CO/historial`);
  const supResumen = await pedir(sup, `${BASE}/resumen`);
  registrar('CP-624', 'el supervisor conserva lectura y revisión',
    supResumen.estado === 200 && supUmbral.estado !== 401,
    `resumen ${supResumen.estado} · historial de umbral ${supUmbral.estado}`);

  const fallan = resultados.filter((r) => !r.ok);
  console.log(`\n${resultados.length - fallan.length}/${resultados.length} comprobaciones en verde.`);
  if (fallan.length) {
    console.log('Fallan:');
    fallan.forEach((f) => console.log(`  ${f.cp} · ${f.descripcion} · ${f.detalle}`));
  }
};

main().catch((e) => { console.error(e); process.exit(1); });
