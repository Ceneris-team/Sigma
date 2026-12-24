/* eslint-disable @typescript-eslint/no-require-imports -- Script CommonJS de Node. */
/**
 * QA · SS-27 (HT-11): dos programas (A = SM, B = CV) con archivos ficticios en
 * uploads/ (prefijo qa-ss27-) y sus entidades. Solo corre en una base cuyo nombre
 * contenga «ss27». Uso, desde backend/:
 *   DATABASE_URL_ADMIN=… SS27_DATOS=<archivo.json> node qa/sigma/scripts_ss27/sembrar-ss27.cjs [--limpiar]
 * Ronda 2: firmas y gráficos con el nombre que genera el sistema y sustentos con su
 * registro en almacenamiento_subidas, como los deja la subida real.
 * La contraseña de prueba se genera en cada siembra y solo queda en SS27_DATOS.
 */
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID, randomBytes } = require('node:crypto');
const postgres = require('postgres');
const { hash } = require('bcrypt');
const sharp = require('sharp');

const RAIZ = path.resolve(process.cwd(), 'uploads');
const PRE = 'qa-ss27-';
// Los archivos con nombre del sistema no llevan prefijo: se borran por esta lista.
const LISTA = path.join(__dirname, '..', '_local', 'ss27-archivos.json');
let hechos = fs.existsSync(LISTA) ? JSON.parse(fs.readFileSync(LISTA, 'utf8')) : [];
const borrar = (dir) => {
  if (!fs.existsSync(dir)) return;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.name.startsWith(PRE) || hechos.includes(p)) fs.rmSync(p, { recursive: true });
    else if (e.isDirectory()) borrar(p);
  }
};
if (process.argv.includes('--limpiar')) { borrar(RAIZ); process.exit(0); }

const url = process.env.DATABASE_URL_ADMIN ?? '';
if (!/ss27/.test(new URL(url).pathname)) throw new Error('Base no permitida: usa una desechable con «ss27» en el nombre.');
const sql = postgres(url, { max: 1, onnotice: () => {} });
const clave = randomBytes(12).toString('base64url') + 'aA1!';

const png = (r, g, b) => sharp({ create: { width: 240, height: 90, channels: 3, background: { r, g, b } } }).png().toBuffer();
const pdf = (t) => Buffer.from(`%PDF-1.4\n% ${t}\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj 3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF`);
const guardar = (rel, buf) => {
  const destino = path.join(RAIZ, rel);
  fs.mkdirSync(path.dirname(destino), { recursive: true });
  if (fs.existsSync(destino) && !hechos.includes(destino)) throw new Error('Ya existe y no es de QA: ' + rel);
  fs.writeFileSync(destino, buf);
  hechos.push(destino);
  fs.mkdirSync(path.dirname(LISTA), { recursive: true });
  fs.writeFileSync(LISTA, JSON.stringify(hechos));
  return '/uploads/' + rel;
};

(async () => {
  borrar(RAIZ);
  hechos = [];
  const passwordHash = await hash(clave, 10);
  const verde = await png(0, 170, 80);
  const azul = await png(0, 60, 220);
  const magenta = await png(230, 0, 200);
  const datos = { clave, usuarios: {}, A: {}, B: {} };
  const rolId = async (n) => {
    const [r] = await sql`SELECT id FROM roles WHERE nombre = ${n}`;
    if (r) return r.id;
    return (await sql`INSERT INTO roles (nombre, etiqueta) VALUES (${n}, ${n}) RETURNING id`)[0].id;
  };
  const usuario = async (alias, rol, programa, firma = null) => {
    const email = `${PRE}${alias}@local.test`.toLowerCase(); // la app los guarda así
    const rid = await rolId(rol);
    const [u] = await sql`
      INSERT INTO usuarios (rol_id, programa_id, nombres, apellidos, email, password_hash, firma_imagen_url)
      VALUES (${rid}, ${programa}, ${'QA ' + alias}, 'Ficticio', ${email}, ${passwordHash}, ${firma})
      ON CONFLICT (email) DO UPDATE SET rol_id = excluded.rol_id, programa_id = excluded.programa_id, password_hash = excluded.password_hash,
        firma_imagen_url = excluded.firma_imagen_url, activo = true, intentos_fallidos = 0, bloqueado_hasta = NULL
      RETURNING id`;
    if (programa) {
      await sql`DELETE FROM usuario_programa_rol WHERE usuario_id = ${u.id}`;
      await sql`INSERT INTO usuario_programa_rol (usuario_id, programa_id, rol_id, tenant_id) VALUES (${u.id}, ${programa}, ${rid}, ${programa})`;
    }
    datos.usuarios[alias] = { id: u.id, email, rol };
  };

  for (const [k, codigo, color, colorFirma] of [['A', 'SM', verde, azul], ['B', 'CV', magenta, magenta]]) {
    const d = datos[k];
    const [p] = await sql`SELECT id, codigo FROM programas WHERE codigo = ${codigo}`;
    d.programa = p.id; d.codigo = codigo;
    await sql`INSERT INTO programa_modulos (programa_id, modulo_clave, activo, tenant_id) SELECT ${p.id}, clave, true, ${p.id} FROM modulos
              ON CONFLICT (programa_id, modulo_clave) DO UPDATE SET activo = true`;
    await sql`DELETE FROM programa_rol_modulos WHERE programa_id = ${p.id} AND visible = false`;
    // Archivos: «random» como los del sistema, con el prefijo de QA para poder limpiarlos.
    const s = randomBytes(6).toString('hex');
    d.ficha = randomUUID();
    const f = (d.archivos = {
      firma: guardar(`firmas/${d.ficha}_monitorista_${Date.now()}_${s}.png`, colorFirma),
      grafico: guardar(`campo-graficos/${d.ficha}_grafico_iluminacion_${Date.now()}_${s}.png`, color),
      sustentoAntiguo: guardar(`sustentos/${PRE}${k}-antiguo-${s}.pdf`, pdf(`QA-SS27 sustento antiguo ${k}`)),
      firmaUsuario: guardar(`firmas-usuarios/${PRE}${k}-${s}.png`, color),
      sustento: guardar(`sustentos/${PRE}${k}-${s}.pdf`, pdf(`QA-SS27 sustento ${k}`)),
      certificado: guardar(`certificados/${PRE}${k}-${s}.pdf`, pdf(`QA-SS27 certificado ${k}`)),
      headcount: guardar(`headcounts/${PRE}${k}/${PRE}${s}.xlsx`, Buffer.from('PK qa headcount ' + k)),
      ausencia: guardar(`ausencias/${PRE}${k}-${s}.pdf`, pdf(`QA-SS27 ausencia ${k}`)),
      habilitacion: guardar(`habilitaciones/${PRE}${k}-${s}.pdf`, pdf(`QA-SS27 habilitacion ${k}`)),
      informe: guardar(`informes/${PRE}${k}-${s}.pdf`, pdf(`QA-SS27 informe ${k}`)),
      foto: guardar(`monitoreo-fotos/${PRE}${k} ñandú ${s}.png`, color),
      portada: guardar(`portadas/${PRE}${k}-${s}.png`, color),
      datosEquipo: guardar(`monitoreo-data/${PRE}${k}-${s}.csv`, Buffer.from('qa;' + k)),
      huerfano: guardar(`firmas/${PRE}${k}-huerfano-${s}.png`, color),
    });
    const uno = async (q) => (await q)[0].id;
    const cliente = await uno(sql`INSERT INTO clientes (razon_social, programa_id, tenant_id) VALUES (${'QA Cliente ' + k}, ${p.id}, ${p.id}) RETURNING id`);
    const sede = await uno(sql`INSERT INTO sedes_mineras (nombre, programa_id, tenant_id) VALUES (${'QA Sede ' + k + s}, ${p.id}, ${p.id}) RETURNING id`);
    d.proyecto = await uno(sql`INSERT INTO proyectos (codigo, nombre, cliente_id, sede_minera_id, fecha_inicio, fecha_fin, programa_id, tenant_id, sustento_doc_url, sustento_doc_nombre)
      VALUES (${'QA27' + k + s.slice(0, 4)}, ${'QA SS27 ' + k}, ${cliente}, ${sede}, '2026-12-01', '2026-12-31', ${p.id}, ${p.id}, ${f.sustento}, 'sustento.pdf') RETURNING id`);
    await sql`INSERT INTO proyecto_sustentos (proyecto_id, doc_url, doc_nombre, tenant_id) VALUES (${d.proyecto}, ${f.sustento}, 'sustento.pdf', ${p.id})`;
    await sql`INSERT INTO almacenamiento_subidas (tenant_id, url, estado, tamano_bytes, sha256) VALUES (${p.id}, ${f.sustento}, 'limpio', 300, ${s.repeat(6).slice(0, 64)})`;
    // Subido antes de la migración 0149: está en el historial del proyecto, sin registro de subida.
    await sql`INSERT INTO proyecto_sustentos (proyecto_id, doc_url, doc_nombre, tenant_id, created_at) VALUES (${d.proyecto}, ${f.sustentoAntiguo}, 'antiguo.pdf', ${p.id}, '2026-11-02')`;
    await sql`INSERT INTO cronograma_bloques (proyecto_id, tipo_bloque, fecha_inicio, fecha_fin, orden, tenant_id)
      VALUES (${d.proyecto}, (enum_range(null::tipo_bloque_cronograma))[1], '2026-12-01', '2026-12-31', 1, ${p.id})`;
    let [ag] = await sql`SELECT id FROM agentes_monitoreo WHERE programa_id = ${p.id} AND clave = 'iluminacion'`;
    if (!ag) [ag] = await sql`INSERT INTO agentes_monitoreo (nombre, clave, programa_id, tenant_id) VALUES ('Iluminación', 'iluminacion', ${p.id}, ${p.id}) RETURNING id`;
    d.agente = ag.id;
    await uno(sql`INSERT INTO fichas_monitoreo (id, proyecto_id, agente_id, fecha_campo, hora_inicio, hora_fin, unidad, tenant_id, vinculacion_tipo, punto_monitoreo, datos_agente)
      VALUES (${d.ficha}, ${d.proyecto}, ${ag.id}, '2026-12-10', '08:00', '09:00', 'lux', ${p.id}, 'punto_fisico', 'QA punto', ${sql.json({ area: 'QA', zonaEvaluacion: 'QA', graficoReferencialUrl: f.grafico })}) RETURNING id`);
    // Ficha firmada por un monitorista con firma predefinida, sin imagen capturada (CP-478).
    d.fichaPredefinida = await uno(sql`INSERT INTO fichas_monitoreo (proyecto_id, agente_id, fecha_campo, hora_inicio, hora_fin, unidad, tenant_id, vinculacion_tipo, punto_monitoreo, datos_agente)
      VALUES (${d.proyecto}, ${ag.id}, '2026-12-12', '08:00', '09:00', 'lux', ${p.id}, 'punto_fisico', 'QA predefinida', ${sql.json({ area: 'QA', zonaEvaluacion: 'QA' })}) RETURNING id`);
    await sql`INSERT INTO ficha_firmas (ficha_id, rol_firmante, nombre_firmante, estado_firma, tenant_id) VALUES (${d.fichaPredefinida}, 'monitorista', 'Israel Curipuri', 'pendiente', ${p.id})`;
    f.cadena = guardar(`cadenas-custodia/${PRE}${k}-${s}.pdf`, pdf(`QA-SS27 cadena ${k}`));
    d.cadena = await uno(sql`INSERT INTO cadenas_custodia (proyecto_id, agente_id, sede_id, periodo_inicio, periodo_fin, codigo, archivo_pdf_url, archivo_pdf_nombre, tenant_id)
      VALUES (${d.proyecto}, ${ag.id}, ${sede}, '2026-12-01', '2026-12-31', ${'QA27-' + k + s}, ${f.cadena}, 'qa.pdf', ${p.id}) RETURNING id`);
    for (const rol of ['monitorista', 'cliente'])
      await sql`INSERT INTO ficha_firmas (ficha_id, rol_firmante, nombre_firmante, firma_imagen_url, estado_firma, firmado_en, tenant_id)
        VALUES (${d.ficha}, ${rol}, 'QA Firmante', ${f.firma}, 'capturada', now(), ${p.id})
        ON CONFLICT (ficha_id, rol_firmante) DO UPDATE SET firma_imagen_url = excluded.firma_imagen_url, estado_firma = 'capturada'`;
    await sql`INSERT INTO ficha_fotos (ficha_id, proyecto_id, fecha_campo, foto_url, tenant_id) VALUES (${d.ficha}, ${d.proyecto}, '2026-12-10', ${f.foto}, ${p.id})`;
    const tipoEq = await uno(sql`INSERT INTO tipos_equipo (nombre, programa_id, tenant_id) VALUES (${'Luxómetro QA ' + s}, ${p.id}, ${p.id}) RETURNING id`);
    const equipo = d.equipo = await uno(sql`INSERT INTO equipos (tipo_equipo_id, numero_serie, programa_id, tenant_id) VALUES (${tipoEq}, ${'QA27-' + s}, ${p.id}, ${p.id}) RETURNING id`);
    await sql`INSERT INTO ficha_archivos_equipo ${sql(await obligatorias('ficha_archivos_equipo', { ficha_id: d.ficha, equipo_id: equipo, archivo_url: f.datosEquipo, tenant_id: p.id }))}`;
    await sql`INSERT INTO certificados_calibracion (equipo_id, numero_certificado, laboratorio, fecha_emision, fecha_vencimiento, archivo_pdf_url, tenant_id)
      VALUES (${equipo}, ${'QA' + s}, 'QA Lab', '2026-01-01', '2027-01-01', ${f.certificado}, ${p.id})`;
    await sql`INSERT INTO proyecto_headcount_importaciones (proyecto_id, archivo_url, nombre_original, total_filas, creados, actualizados, omitidos, tenant_id)
      VALUES (${d.proyecto}, ${f.headcount}, 'qa.xlsx', 1, 1, 0, 0, ${p.id})`;
    const persona = await uno(sql`INSERT INTO personal (dni, nombres, apellidos, programa_origen_id, tenant_id) VALUES (${String(parseInt(s.slice(0, 6), 16)).padStart(8, '9')}, 'QA', 'Ficticio', ${p.id}, ${p.id}) RETURNING id`);
    await sql`INSERT INTO ausencias (personal_id, tipo, fecha_inicio, fecha_fin, documento_respaldo_url, tenant_id) VALUES (${persona}, 'enfermedad', '2026-12-01', '2026-12-02', ${f.ausencia}, ${p.id})`;
    const tipoHab = await uno(sql`INSERT INTO tipos_habilitacion ${sql(await obligatorias('tipos_habilitacion', { nombre: 'QA hab ' + s, tenant_id: p.id, sede_minera_id: sede }))} RETURNING id`);
    await sql`INSERT INTO personal_habilitaciones (personal_id, tipo_habilitacion_id, fecha_emision, archivo_pdf_url, tenant_id) VALUES (${persona}, ${tipoHab}, '2026-12-01', ${f.habilitacion}, ${p.id})`;
    const informe = await uno(sql`INSERT INTO informes (proyecto_id, tipo_informe, titulo, tenant_id) VALUES (${d.proyecto}, 'tecnico_campo', 'QA informe', ${p.id}) RETURNING id`);
    d.version = await uno(sql`INSERT INTO informe_versiones (informe_id, numero_version, archivo_url, archivo_nombre, tenant_id) VALUES (${informe}, 1, ${f.informe}, ${path.basename(f.informe)}, ${p.id}) RETURNING id`);
    await sql`UPDATE programas SET imagen_url = ${f.portada} WHERE id = ${p.id}`;
    await usuario(`admin${k}`, 'administrador', p.id, f.firmaUsuario);
  }
  for (const [alias, rol] of [['liderA', 'lider_proyecto'], ['supervisorA', 'supervisor'], ['monitoristaA', 'monitorista'],
    ['gabineteA', 'gabinete'], ['aprobadorA', 'aprobador_firmante'], ['soporteA', 'soporte_tecnico'], ['lecturaA', 'solo_lectura'], ['temporalA', 'lider_proyecto']])
    await usuario(alias, rol, datos.A.programa);
  await usuario('owner', 'owner', null);
  // El dueño de la firma predefinida solo pertenece al programa B.
  await usuario('predefinidoB', 'monitorista', datos.B.programa);
  await sql`UPDATE usuarios SET nombres = 'Israel', apellidos = 'Curipuri' WHERE id = ${datos.usuarios.predefinidoB.id}`;
  datos.B.archivos.predefinida = guardar('firmas_monitoristas/Israel Curipuri.jpeg', await sharp(magenta).jpeg({ quality: 100, chromaSubsampling: '4:4:4' }).toBuffer());
  fs.writeFileSync(process.env.SS27_DATOS, JSON.stringify(datos, null, 2));
  console.log('Siembra lista:', Object.keys(datos.usuarios).join(', '));
})().catch((e) => { console.error(e.message, e.detail ?? '', e.query ?? ''); process.exitCode = 1; }).finally(() => sql.end());

/** Completa las columnas obligatorias que dependen de la versión del esquema. */
async function obligatorias(tabla, base) {
  const cols = await sql`SELECT column_name AS c, udt_name AS t FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = ${tabla} AND is_nullable = 'NO' AND column_default IS NULL`;
  for (const { c, t } of cols) if (!(c in base)) base[c] = /int|numeric/.test(t) ? 1 : t === 'date' ? '2026-12-10' : t === 'uuid' ? randomUUID() : 'qa';
  return base;
}
