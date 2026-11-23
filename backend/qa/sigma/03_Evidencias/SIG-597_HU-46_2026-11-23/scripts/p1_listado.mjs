import { login, http, bd, registrador, CLAVE } from './lib.mjs';
const { chk, guardar } = registrador('p1_listado');
const sql = bd();
const o = await login('owner@sigma.pe');
const ses = (cod, n = 'admin') => login(`${n}.${cod.toLowerCase()}@qa-hu46.example.com`);
const L = async (qs = '') => http(o, 'GET', '/organizaciones' + qs);
// estado limpio por si hubo corridas previas
await sql`UPDATE organizaciones SET suspendida_en=NULL, motivo_suspension=NULL, suspendida_por=NULL, plan='estandar' WHERE id IN (SELECT id FROM programas WHERE codigo LIKE 'QAHU46%')`;

// ───── acceso ─────
const aA = await ses('QAHU46A'), sA = await ses('QAHU46A', 'sup');
const r401 = await http(null, 'GET', '/organizaciones');
const r403a = await http(aA, 'GET', '/organizaciones');
const r403s = await http(sA, 'GET', '/organizaciones');
const rOk = await L();
chk('EV-01', 'solo el owner ve el listado: administrador 403, supervisor 403, sin sesión 401, owner 200', rOk.status === 200 && r403a.status === 403 && r403s.status === 403 && r401.status === 401, [rOk.status, r403a.status, r403s.status, r401.status]);
const sel = ['/organizaciones/indicadores', '/organizaciones/' + '00000000-0000-4000-8000-000000000000' + '/auditoria'];
const rr = []; for (const r of sel) rr.push((await http(aA, 'GET', r)).status);
chk('EV-02', 'el administrador de una organización tampoco accede a indicadores ni auditoría (403)', rr.every((s) => s === 403), rr.join());
// ───── contenido ─────
const todo = rOk.datos;
const [{ n: nOrg }] = await sql`SELECT count(*)::int n FROM organizaciones o JOIN programas p ON p.id=o.id`;
chk('EV-03', 'el listado trae todas las organizaciones con espacio (total = filas de la base)', todo.total === nOrg && todo.items.length === nOrg, `total=${todo.total} items=${todo.items.length} base=${nOrg}`);
const campos = ['id', 'nombre', 'codigo', 'plan', 'estado', 'tipo', 'visibleEnSelector', 'creadaEn', 'uso', 'suspension'];
chk('EV-04', 'cada organización informa plan, estado, tipo, uso (usuarios, cupo, subproyectos, último acceso) y suspensión', todo.items.every((i) => campos.every((c) => c in i) && ['usuarios', 'cupoUsuarios', 'proyectos', 'ultimoAcceso'].every((c) => c in i.uso)), Object.keys(todo.items[0]).join());
let uso = true; const det = [];
for (const i of todo.items) {
  const [{ u }] = await sql`WITH c AS (SELECT programa_id AS t, id FROM usuarios WHERE activo AND programa_id=${i.id} UNION SELECT m.tenant_id, u.id FROM usuario_programa_rol m JOIN usuarios u ON u.id=m.usuario_id WHERE m.activo AND u.activo AND m.tenant_id=${i.id}) SELECT count(DISTINCT id)::int u FROM c`;
  const [{ p }] = await sql`SELECT count(*)::int p FROM proyectos WHERE tenant_id=${i.id}`;
  if (u !== i.uso.usuarios || p !== i.uso.proyectos) { uso = false; det.push(`${i.codigo}: usuarios ${i.uso.usuarios}/${u}, proyectos ${i.uso.proyectos}/${p}`); }
}
chk('EV-05', 'el uso (usuarios activos y subproyectos) coincide con la base en las ' + todo.items.length + ' organizaciones', uso, det.join('; ') || 'coincide');
const a = todo.items.find((i) => i.codigo === 'QAHU46A');
chk('EV-06', 'el cupo de usuarios sale del plan (estandar 25; basico 3 y profesional 50 configurados)', a.uso.cupoUsuarios === 25 && a.uso.usuarios === 2, JSON.stringify(a.uso));
const ordenOk = todo.items.every((x, k, v) => k === 0 || !(v[k - 1].tipo === 'demo' && x.tipo === 'real'));
chk('EV-07', 'las reales van primero y luego los demos, por nombre', ordenOk, todo.items.map((i) => i.codigo + ':' + i.tipo[0]).join(' '));
chk('EV-08', 'las opciones de los filtros salen del conjunto completo (planes y estados)', todo.opciones.planes.join() === 'basico,estandar,profesional' && todo.opciones.estados.includes('suspendido') && todo.opciones.planesDisponibles.length === 3, JSON.stringify(todo.opciones));
const demo = todo.items.find((i) => i.codigo === 'QAHU46DEMO');
chk('EV-09', 'el demo se identifica como tipo demo', demo?.tipo === 'demo', demo?.tipo);
// último acceso
await ses('QAHU46B');
const b = (await L('?q=QAHU46B')).datos.items[0];
chk('EV-10', 'el último acceso se actualiza cuando un usuario de la organización inicia sesión', b.uso.ultimoAcceso && Math.abs(Date.now() - new Date(b.uso.ultimoAcceso)) < 120000, b.uso.ultimoAcceso);
// ───── filtros ─────
const q = async (qs) => (await L(qs)).datos;
const codigos = (d) => d.items.map((i) => i.codigo);
const f1 = await q('?q=qa%20org');
chk('EV-11', 'búsqueda por texto sin distinguir mayúsculas («qa org» → las 4 reales QA)', ['QAHU46A', 'QAHU46B', 'QAHU46C', 'QAHU46D'].every((c) => codigos(f1).includes(c)) && !codigos(f1).includes('MINSUR'), codigos(f1).join());
const f2 = await q('?q=' + encodeURIComponent('SAN MARTÍN'));
const f2b = await q('?q=martin');
chk('EV-12', 'sin distinguir tildes ni mayúsculas («martin» y «SAN MARTÍN» encuentran San Martín)', codigos(f2).includes('SM') && codigos(f2b).includes('SM'), codigos(f2) + ' | ' + codigos(f2b));
const f3 = await q('?q=minsur');
chk('EV-13', 'se busca también por código del espacio («minsur» → MINSUR)', codigos(f3).includes('MINSUR') && f3.items.length === 1, codigos(f3).join());
const f4 = await q('?q=QAHU46&tipo=demo');
const f5 = await q('?q=QAHU46&tipo=real');
chk('EV-14', 'filtro por tipo: demo devuelve solo el demo y real solo las reales', codigos(f4).join() === 'QAHU46DEMO' && codigos(f5).length === 4 && f5.items.every((i) => i.tipo === 'real'), codigos(f4) + ' | ' + codigos(f5));
const idB = b.id;
await sql`UPDATE organizaciones SET plan='basico' WHERE id=${idB}`;
const f6 = await q('?plan=basico');
chk('EV-15', 'filtro por plan («basico» devuelve solo las organizaciones con ese plan)', codigos(f6).join() === 'QAHU46B', codigos(f6).join());
await sql`UPDATE organizaciones SET plan='estandar' WHERE id=${idB}`;
await sql`UPDATE organizaciones SET suspendida_en=now(), motivo_suspension='QA: filtro de estado' WHERE id=${idB}`;
const f7 = await q('?estado=suspendido');
const f8 = await q('?estado=activo&q=QAHU46');
chk('EV-16', 'filtro por estado: suspendido devuelve la suspendida y activo la excluye', codigos(f7).join() === 'QAHU46B' && !codigos(f8).includes('QAHU46B') && f7.items[0].suspension?.motivo === 'QA: filtro de estado', codigos(f7) + ' | ' + codigos(f8));
await sql`UPDATE organizaciones SET suspendida_en=NULL, motivo_suspension=NULL WHERE id=${idB}`;
const f9 = await q('?q=QAHU46&tipo=real&estado=activo&plan=estandar');
const f10 = await q('?q=QAHU46&tipo=demo&plan=basico');
chk('EV-17', 'los filtros se combinan con Y (texto + tipo + estado + plan; combinación sin resultados devuelve vacío)', f9.items.length === 4 && f10.items.length === 0, `${f9.items.length} / ${f10.items.length}`);
const f11 = await q('?q=QAHU46');
chk('EV-18', '«total» es el número sin filtrar (no cambia con los filtros)', f11.total === todo.total && f11.items.length < f11.total, `${f11.items.length} de ${f11.total}`);
const f12 = await L('?estado=noexiste'); const f13 = await L('?plan=inexistente');
chk('EV-19', 'un estado o plan que no existe devuelve lista vacía (no error)', f12.status === 200 && f12.datos.items.length === 0 && f13.status === 200 && f13.datos.items.length === 0, [f12.status, f13.status]);
const bad = {};
bad.tipo = (await L('?tipo=otro')).status; bad.q201 = (await L('?q=' + 'x'.repeat(201))).status; bad.estadoLargo = (await L('?estado=' + 'x'.repeat(21))).status; bad.planVacio = (await L('?plan=')).status;
chk('EV-20', 'datos inválidos: tipo desconocido 400, texto de más de 200 caracteres 400, estado de más de 20 caracteres 400', bad.tipo === 400 && bad.q201 === 400 && bad.estadoLargo === 400, JSON.stringify(bad));
const esp = [];
for (const t of ["'", '%', '_', '\\', '"; DROP TABLE organizaciones; --', '<script>', '   ', '😀']) esp.push((await L('?q=' + encodeURIComponent(t))).status);
const [{ n: tras }] = await sql`SELECT count(*)::int n FROM organizaciones`;
chk('EV-21', 'caracteres especiales en la búsqueda (comilla, %, _, SQL, HTML, espacios, emoji) no rompen el listado y no alteran los datos', esp.every((s) => s === 200) && tras > 0, esp.join());
const f14 = await q('?q=%25');
chk('EV-22', '«%» y «_» se tratan como texto (no como comodín)', f14.items.length === 0, f14.items.length);
// ───── aislamiento de otras organizaciones: datos ajenos no se filtran por listado a no-owner ─────
const rLista = JSON.stringify(rOk.datos);
chk('EV-23', 'el listado no expone contraseñas, tokens ni correos de usuarios', !/password|hash|token|@qa-hu46|email/i.test(rLista), 'sin datos sensibles');
await sql.end();
guardar();
