/** Integración HU-26. Solo demo sigma-hu29; no opera sobre producción. */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
const project = "sigma-hu29";
const compose = (args, input) =>
  execFileSync("docker", ["compose", "-p", project, ...args], {
    encoding: "utf8",
    input,
    stdio: ["pipe", "pipe", "pipe"],
  }).trim();
assert.equal(
  compose([
    "exec",
    "-T",
    "backend",
    "node",
    "-p",
    "process.env.SIGMA_LOCAL_DEMO",
  ]),
  "true",
);
const password = compose([
  "exec",
  "-T",
  "backend",
  "node",
  "-e",
  "process.stdout.write(require('fs').readFileSync('/run/sigma-secrets/demo-password','utf8').trim())",
]);
const db = (q) =>
  compose([
    "exec",
    "-T",
    "postgres",
    "psql",
    "-U",
    "sigma",
    "-d",
    "sigma_local",
    "-qAt",
    "-v",
    "ON_ERROR_STOP=1",
    "-c",
    q,
  ]);
assert.equal(
  db("SELECT nombre FROM programas WHERE codigo='CV'"),
  "CV demostración local",
);
const checks = [];
async function check(nombre, fn) {
  await fn();
  checks.push({ nombre, aprobado: true });
  console.log(`APROBADO: ${nombre}`);
}
const agent = randomUUID(),
  old = randomUUID(),
  newer = randomUUID();
const base = "http://127.0.0.1:3003";
async function request(route, cookie, body, method = "GET") {
  return fetch(base + route, {
    method,
    headers: {
      "Content-Type": "application/json",
      "X-Programa": "CV",
      ...(cookie ? { Cookie: cookie } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(30000),
  });
}
async function json(route, cookie, body, method = "GET") {
  const r = await request(route, cookie, body, method);
  assert.ok(
    r.ok,
    `${method} ${route}: HTTP ${r.status} ${await r.clone().text()}`,
  );
  return r.json();
}
async function login(email) {
  const r = await request("/auth/login", "", { email, password }, "POST");
  assert.equal(r.status, 200);
  return r.headers.get("set-cookie").split(";")[0];
}
const owner = await login("owner@local.sigma.test"),
  otro = await login("sm@local.sigma.test");
const ruta = `/configuracion-espacio/CV/agentes/${agent}/versiones`;
db(`INSERT INTO agentes_monitoreo(tenant_id,programa_id,id,clave,nombre,descripcion,tipo_referencia,meta_puntos_por_dia)
SELECT id,id,'${agent}','hu26-${agent.slice(0, 8)}','Dosimetría HU-26 · ${agent.slice(0,8)}','Definición original HU26','area',5 FROM programas WHERE codigo='CV';
INSERT INTO programa_agentes(tenant_id,programa_id,agente_id,activo) SELECT id,id,'${agent}',true FROM programas WHERE codigo='CV';`);
const crear = (id, proyecto = "CV") =>
  db(`INSERT INTO fichas_monitoreo(id,proyecto_id,agente_id,fecha_campo,hora_inicio,hora_fin,unidad,vinculacion_tipo,nombre_evaluado,datos_agente)
 SELECT '${id}',p.id,'${agent}',current_date,'08:00','16:00','dBA','area','Punto ficticio HU26','{"respuesta":"HU26","lmp":"85","empresa":"Demo ficticia"}' FROM proyectos p JOIN programas pr ON pr.id=p.programa_id WHERE pr.codigo='${proyecto}' LIMIT 1;`);
crear(old);
const ficha = (id) => json(`/monitoreo/fichas/${id}`, owner);
const original = await ficha(old);
await check("T01: ficha nueva recibe vínculo y snapshot de v1", () => {
  assert.ok(original.agenteVersionId);
  assert.equal(original.agenteDefinicion.version, 1);
  assert.equal(
    original.agenteDefinicion.descripcion,
    "Definición original HU26",
  );
});
await check("T01: migración vincula todas las fichas existentes", () =>
  assert.equal(
    db(
      "SELECT count(*) FROM fichas_monitoreo WHERE agente_version_id IS NULL OR agente_definicion IS NULL",
    ),
    "0",
  ),
);
const revision1 = await json(ruta, owner);
const exportar = async (id) => {
  const r = await request(
    `/monitoreo/fichas/${id}/export/dosimetria-excel`,
    owner,
  );
  assert.equal(r.status, 200, await r.clone().text());
  return Buffer.from(await r.arrayBuffer());
};
const antes = await exportar(old);
const publicar = (versionActual, descripcion, extra = {}) =>
  request(
    ruta,
    owner,
    {
      versionActual,
      descripcion,
      metaPuntosPorDia: 6,
      motivo: "Prueba ficticia HU26",
      ...extra,
    },
    "POST",
  );
await check("T02: publicación crea v2 con autor y fecha", async () => {
  const r = await publicar(1, "Nueva descripción HU26");
  assert.equal(r.status, 201, await r.clone().text());
  const v = await r.json();
  assert.equal(v.version, 2);
  assert.ok(v.autor);
  assert.ok(v.fecha);
});
await check(
  "T02: publicar no cambia la ficha anterior ni su snapshot",
  async () => {
    const f = await ficha(old);
    assert.equal(f.agenteVersionId, original.agenteVersionId);
    assert.deepEqual(f.agenteDefinicion, original.agenteDefinicion);
    assert.deepEqual(f.datosAgente, original.datosAgente);
    assert.equal(f.updatedAt, original.updatedAt);
  },
);
crear(newer);
await check(
  "T01: ficha posterior usa v2, ficha anterior conserva v1",
  async () => {
    const f = await ficha(newer);
    assert.equal(f.agenteDefinicion.version, 2);
    assert.equal(f.agenteDefinicion.descripcion, "Nueva descripción HU26");
    assert.equal((await ficha(old)).agenteDefinicion.version, 1);
  },
);
await check(
  "T03: historial muestra ambas revisiones, autor, fecha y uso",
  async () => {
    const h = await json(ruta, owner);
    assert.equal(h.versiones.length, 2);
    assert.equal(h.versiones[0].autor, "Owner Demo local");
    assert.ok(h.versiones.every((v) => v.fecha && v.autor));
    assert.equal(h.versiones[1].origen, "linea_base");
    assert.equal(h.versiones[1].fichas, 1);
  },
);
const despues = await exportar(old);
let pdfExportado;
await check('T02: PDF exportado después de publicar conserva la definición v1 adjunta',async()=>{
  const r=await request(`/monitoreo/fichas/${old}/export/dosimetria-pdf`,owner);
  assert.equal(r.status,200,await r.clone().text());pdfExportado=Buffer.from(await r.arrayBuffer());
  const datos=JSON.parse(compose(['exec','-T','backend','node','-e',"const p=require('pdf-lib');let b=[];process.stdin.on('data',x=>b.push(x));process.stdin.on('end',async()=>{const d=await p.PDFDocument.load(Buffer.from(Buffer.concat(b).toString(),'base64'));const a=d.catalog.lookup(p.PDFName.of('Names'),p.PDFDict).lookup(p.PDFName.of('EmbeddedFiles'),p.PDFDict).lookup(p.PDFName.of('Names'),p.PDFArray);const s=a.lookup(1,p.PDFDict).lookup(p.PDFName.of('EF'),p.PDFDict).lookup(p.PDFName.of('F'),p.PDFRawStream);console.log(JSON.stringify({paginas:d.getPageCount(),definicion:JSON.parse(Buffer.from(p.decodePDFRawStream(s).decode()).toString('utf8'))}))});"],pdfExportado.toString('base64')));
  assert.ok(datos.paginas>0);assert.deepEqual(datos.definicion,original.agenteDefinicion);
});
function extraer(buffer) {
  return JSON.parse(
    compose(
      [
        "exec",
        "-T",
        "backend",
        "node",
        "-e",
        "const Excel=require('exceljs');let b=[];process.stdin.on('data',x=>b.push(x));process.stdin.on('end',async()=>{const w=new Excel.Workbook();await w.xlsx.load(Buffer.from(Buffer.concat(b).toString(),'base64'));const s=w.getWorksheet('Definición del agente');const o={};s.eachRow((r,i)=>{if(i>1)o[r.getCell(1).text]=r.getCell(2).text});console.log(JSON.stringify({definicion:o,estado:s.state,hojas:w.worksheets.map(x=>x.name)}))});",
      ],
      buffer.toString("base64"),
    ),
  );
}
await check(
  "T02: Excel antes y después de publicar conserva evidencia de v1",
  () => {
    const a = extraer(antes),
      d = extraer(despues);
    assert.deepEqual(a.definicion, d.definicion);
    assert.equal(d.definicion.version, "1");
    assert.equal(d.definicion.descripcion, "Definición original HU26");
    assert.equal(d.estado, "veryHidden");
  },
);
await check("Publicación concurrente: una gana y otra recibe 409", async () => {
  const r = await Promise.all([
    publicar(2, "Publicación concurrente A"),
    publicar(2, "Publicación concurrente B"),
  ]);
  assert.deepEqual(r.map((x) => x.status).sort(), [201, 409]);
  assert.equal((await json(ruta, owner)).versiones.length, 3);
});
await check("Rechaza publicar sobre una versión desactualizada", async () =>
  assert.equal((await publicar(1, "Cambio obsoleto")).status, 409),
);
await check("Rechaza metadatos inválidos y motivo vacío", async () => {
  assert.equal(
    (await publicar(3, "Prueba", { metaPuntosPorDia: -1 })).status,
    400,
  );
  assert.equal((await publicar(3, "Prueba", { motivo: "  " })).status, 400);
});
await check("Sin sesión no consulta ni publica versiones", async () => {
  assert.equal((await request(ruta, "")).status, 401);
  assert.equal(
    (
      await request(
        ruta,
        "",
        {
          versionActual: 3,
          descripcion: "x",
          metaPuntosPorDia: 5,
          motivo: "x",
        },
        "POST",
      )
    ).status,
    401,
  );
});
await check("Administrador de SM no accede a versiones de CV", async () => {
  assert.equal((await request(ruta, otro)).status, 403);
  assert.equal(
    (
      await request(
        ruta,
        otro,
        {
          versionActual: 3,
          descripcion: "x",
          metaPuntosPorDia: 5,
          motivo: "x",
        },
        "POST",
      )
    ).status,
    403,
  );
});
await check("Agente ajeno a la ruta del espacio responde 404", async () =>
  assert.equal(
    (await request(ruta.replace("/CV/", "/SM/"), owner)).status,
    404,
  ),
);
await check("DB impide modificar una revisión publicada", () =>
  assert.throws(() =>
    db(
      `UPDATE agente_definicion_versiones SET motivo='alterado' WHERE id='${revision1.versiones[0].id}'`,
    ),
  ),
);
await check("DB impide reasignar versión o snapshot de una ficha", () => {
  assert.throws(() =>
    db(
      `UPDATE fichas_monitoreo SET agente_version_id=(SELECT id FROM agente_definicion_versiones WHERE agente_id='${agent}' AND version=2) WHERE id='${old}'`,
    ),
  );
  assert.throws(() =>
    db(`UPDATE fichas_monitoreo SET agente_definicion='{}' WHERE id='${old}'`),
  );
});
await check("DB exige publicación para cambiar la definición activa", () =>
  assert.throws(() =>
    db(
      `UPDATE agentes_monitoreo SET descripcion='sin publicación' WHERE id='${agent}'`,
    ),
  ),
);
await check("DB rechaza ficha con proyecto de otro tenant", () =>
  assert.throws(() => crear(randomUUID(), "SM")),
);
await check(
  "Editar los datos de la ficha conserva la definición original",
  async () => {
    db(
      `UPDATE fichas_monitoreo SET notas_campo='Nota ficticia posterior HU26' WHERE id='${old}'`,
    );
    assert.deepEqual(
      (await ficha(old)).agenteDefinicion,
      original.agenteDefinicion,
    );
  },
);
mkdirSync("docs/hu26/evidencias", { recursive: true });
writeFileSync("docs/hu26/evidencias/ficha-v1.xlsx", despues);
writeFileSync('docs/hu26/evidencias/ficha-v1.pdf',pdfExportado);
writeFileSync(
  "docs/hu26/evidencias/integracion.json",
  JSON.stringify(
    {
      fecha: new Date().toISOString(),
      entorno: project,
      rama: "Ccasani",
      agenteId: agent,
      fichaOriginal: old,
      fichaPosterior: newer,
      comprobaciones: checks,
    },
    null,
    2,
  ) + "\n",
);
console.log(
  `HU26: ${checks.length} comprobaciones aprobadas; agente ficticio ${agent}; ficha original ${old}.`,
);
