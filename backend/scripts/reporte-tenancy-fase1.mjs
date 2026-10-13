/**
 * Informe previo al backfill de `programa_id` (Fase 1, tarea 1). SOLO LECTURA:
 * no ejecuta un solo INSERT/UPDATE/DELETE, así que puede correrse contra
 * producción sin riesgo.
 *
 * Responde la pregunta que decide la migración: de las filas con
 * `programa_id IS NULL` de los 6 catálogos, ¿cuáles son de San Martín, cuáles
 * solo las consume Cerro Verde y cuáles son AMBIGUAS?
 *
 * Cómo atribuye una fila a un programa: no por su nombre, sino por quién la
 * referencia. Para cada FK entrante busca un camino hasta `programas`
 * (`programa_id` directo, o `proyecto_id` → `proyectos.programa_id`) y cuenta
 * las referencias por programa. Una fila referenciada solo desde proyectos de
 * CV es de CV; una referenciada desde los dos es AMBIGUA y la decide una
 * persona, no este script.
 *
 *   node scripts/reporte-tenancy-fase1.mjs                      # usa DATABASE_URL del .env
 *   node scripts/reporte-tenancy-fase1.mjs --tabla=agentes_monitoreo
 *
 * Para mirar OTRA base (producción) sin tocar el .env, pasa la cadena por
 * variable de entorno y no por argumento, para que no quede en el historial
 * del shell:
 *
 *   REPORTE_DB_URL='postgresql://…' node scripts/reporte-tenancy-fase1.mjs
 */
import 'dotenv/config';
import pg from 'pg';

const TABLAS = [
  'agentes_monitoreo',
  'catalogo_opciones',
  'tipos_equipo',
  'clientes',
  'sedes_mineras',
  'proyectos',
];

/** Columna que sirve de etiqueta legible en cada catálogo. */
const ETIQUETA = {
  agentes_monitoreo: 'nombre',
  catalogo_opciones: "campo || ' = ' || valor",
  tipos_equipo: 'nombre',
  clientes: 'razon_social',
  sedes_mineras: 'nombre',
  proyectos: "coalesce(codigo, '(sin código)') || ' · ' || nombre",
};

/**
 * `catalogo_opciones` no tiene NI UNA FK entrante: sus valores se guardan como
 * texto en `datos_agente`, así que no hay forma de atribuir una fila por
 * referencia. Se informa agrupada por `campo`, cuyo prefijo sí dice de quién
 * es (`cv_*` y los prefijos de agentes que solo existen en Cerro Verde).
 */
const PREFIJOS_CV = ['cv', 'metales', 'plomo', 'neblina', 'acido', 'polvo', 'arsenico'];

const filtroTabla = process.argv.find((a) => a.startsWith('--tabla='))?.split('=')[1];
const tablas = filtroTabla ? TABLAS.filter((t) => t === filtroTabla) : TABLAS;

const filasNulas = (campos) => campos.reduce((a, c) => a + c.valores, 0);

const urlBase = process.env.REPORTE_DB_URL ?? process.env.DATABASE_URL;
if (!urlBase) {
  console.error('Falta DATABASE_URL (o REPORTE_DB_URL) con la cadena de conexión.');
  process.exit(1);
}

const cliente = new pg.Client({
  connectionString: urlBase,
  // Las Postgres gestionadas (Render, RDS…) exigen TLS con certificado propio.
  ssl: /localhost|127\.0\.0\.1/.test(urlBase) ? false : { rejectUnauthorized: false },
});
await cliente.connect();
const q = async (sql, params = []) => (await cliente.query(sql, params)).rows;

// Nunca se imprime usuario ni contraseña: solo host y nombre de la base.
const host = urlBase.replace(/^postgres(ql)?:\/\/[^@]*@/, '').replace(/\?.*$/, '');
console.log(`\n=== INFORME DE TENANCY · FASE 1 · base: ${host} ===`);

// ---------------------------------------------------------------- programas
const programas = await q(
  `SELECT id, codigo, es_demo, plantilla_codigo FROM programas ORDER BY es_demo, codigo`,
);
console.log('\n## Programas');
for (const p of programas) {
  const tipo = p.es_demo ? `demo de ${p.plantilla_codigo ?? '?'}` : 'real';
  console.log(`   ${p.codigo.padEnd(14)} ${tipo}`);
}
const porId = new Map(programas.map((p) => [p.id, p]));
const etiquetaPrograma = (id) => (id === null ? 'NULL' : (porId.get(id)?.codigo ?? id.slice(0, 8)));

// --------------------------------------------------------------- FKs
// Para cada tabla de catálogo, quién la referencia y por qué columna.
const fks = await q(
  `SELECT src.relname AS origen, a.attname AS columna, dst.relname AS destino
     FROM pg_constraint k
     JOIN pg_class src ON src.oid = k.conrelid
     JOIN pg_class dst ON dst.oid = k.confrelid
     JOIN unnest(k.conkey) WITH ORDINALITY AS u(attnum, ord) ON TRUE
     JOIN pg_attribute a ON a.attrelid = src.oid AND a.attnum = u.attnum
    WHERE k.contype = 'f' AND dst.relname = ANY($1)
    ORDER BY dst.relname, src.relname`,
  [TABLAS],
);

/** Columnas de cada tabla, para saber por dónde llegar a `programas`. */
const columnasPorTabla = new Map();
for (const r of await q(
  `SELECT table_name, column_name FROM information_schema.columns WHERE table_schema = 'current_schema'`,
).catch(() => [])) {
  void r;
}
for (const r of await q(
  `SELECT c.relname AS tabla, a.attname AS columna
     FROM pg_class c
     JOIN pg_namespace n ON n.oid = c.relnamespace AND n.nspname = 'public'
     JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
    WHERE c.relkind = 'r'`,
)) {
  if (!columnasPorTabla.has(r.tabla)) columnasPorTabla.set(r.tabla, new Set());
  columnasPorTabla.get(r.tabla).add(r.columna);
}

/**
 * SQL que resuelve el programa de una fila de `tabla`, o null si no hay camino.
 * Prueba los dos caminos y se queda con el primero que dé un valor: el
 * `programa_id` propio puede estar NULL (es el caso de `equipos`, donde TODAS
 * las filas lo tienen a NULL) y entonces el proyecto asignado es el único que
 * dice de quién es la fila.
 */
function caminoAPrograma(tabla, alias) {
  const cols = columnasPorTabla.get(tabla) ?? new Set();
  const colProyecto = ['proyecto_id', 'proyecto_asignado_id'].find((c) => cols.has(c));
  const porProyecto = colProyecto
    ? `(SELECT p.programa_id FROM proyectos p WHERE p.id = ${alias}.${colProyecto})`
    : null;

  if (cols.has('programa_id') && porProyecto) {
    return {
      expr: `COALESCE(${alias}.programa_id, ${porProyecto})`,
      via: `programa_id, si no ${colProyecto} → proyectos`,
    };
  }
  if (cols.has('programa_id')) return { expr: `${alias}.programa_id`, via: 'programa_id' };
  if (porProyecto) return { expr: porProyecto, via: `${colProyecto} → proyectos.programa_id` };
  return null;
}

// --------------------------------------------------------------- conteos
console.log('\n## Conteo por tabla');
console.log(`   ${'tabla'.padEnd(20)} ${'total'.padStart(6)} ${'NULL'.padStart(6)} ${'con programa'.padStart(13)}`);
for (const t of TABLAS) {
  const [r] = await q(`
    SELECT COUNT(*)::int AS total,
           COUNT(*) FILTER (WHERE programa_id IS NULL)::int AS nulos,
           COUNT(*) FILTER (WHERE programa_id IS NOT NULL)::int AS con
    FROM ${t}`);
  console.log(`   ${t.padEnd(20)} ${String(r.total).padStart(6)} ${String(r.nulos).padStart(6)} ${String(r.con).padStart(13)}`);
}

// --------------------------------------------------------------- detalle
for (const t of tablas) {
  const entrantes = fks.filter((f) => f.destino === t);
  console.log(`\n\n${'='.repeat(78)}\n## ${t}\n${'='.repeat(78)}`);

  // Cómo se puede atribuir cada fila: una subconsulta por FK entrante.
  const rutas = [];
  for (const f of entrantes) {
    const camino = caminoAPrograma(f.origen, 'o');
    if (!camino) {
      rutas.push({ ...f, usable: false });
      continue;
    }
    rutas.push({ ...f, usable: true, expr: camino.expr, via: camino.via });
  }

  console.log('\n   Referencias entrantes:');
  if (!rutas.length) console.log('      (ninguna)');
  for (const r of rutas) {
    console.log(
      `      ${r.origen}.${r.columna}`.padEnd(48) +
        (r.usable ? `atribuible vía ${r.via}` : 'SIN camino a programas'),
    );
  }

  const usables = rutas.filter((r) => r.usable);

  // Un UNION ALL de (catalogo_id, programa_id, tabla_origen) por cada FK usable.
  const usos = usables.length
    ? await q(
        usables
          .map(
            (r) => `SELECT o.${r.columna} AS cid, ${r.expr} AS pid, '${r.origen}' AS origen,
                           COUNT(*)::int AS n
                      FROM ${r.origen} o
                     WHERE o.${r.columna} IS NOT NULL
                     GROUP BY 1, 2, 3`,
          )
          .join('\n UNION ALL \n'),
      )
    : [];

  const porFila = new Map();
  for (const u of usos) {
    if (!porFila.has(u.cid)) porFila.set(u.cid, { programas: new Map(), origenes: new Set() });
    const e = porFila.get(u.cid);
    e.origenes.add(u.origen);
    const cod = etiquetaPrograma(u.pid);
    e.programas.set(cod, (e.programas.get(cod) ?? 0) + u.n);
  }

  // `catalogo_opciones`: sin FKs entrantes, se informa agrupado por `campo`.
  if (t === 'catalogo_opciones') {
    const campos = await q(
      `SELECT campo, COUNT(*)::int AS valores,
              COUNT(*) FILTER (WHERE activo)::int AS activos
         FROM catalogo_opciones
        WHERE programa_id IS NULL
        GROUP BY campo
        ORDER BY campo`,
    );
    console.log(`\n   Filas con programa_id IS NULL: ${filasNulas(campos)} en ${campos.length} campos`);
    console.log(`\n   ${'campo'.padEnd(46)} ${'vals'.padStart(5)} ${'act'.padStart(4)}  por prefijo`);
    console.log(`   ${'-'.repeat(46)} ----- ----  ------------`);
    let nCv = 0;
    let nResto = 0;
    for (const c of campos) {
      const pref = c.campo.split('_')[0];
      const esCv = PREFIJOS_CV.includes(pref);
      if (esCv) nCv += c.valores;
      else nResto += c.valores;
      console.log(
        `   ${c.campo.slice(0, 46).padEnd(46)} ${String(c.valores).padStart(5)} ${String(c.activos).padStart(4)}  ${esCv ? 'CV (prefijo)' : 'SIN PREFIJO CLARO'}`,
      );
    }
    console.log(`\n   → por prefijo CV: ${nCv} valores · sin prefijo claro: ${nResto} valores`);
    continue;
  }

  const cols = columnasPorTabla.get(t) ?? new Set();
  const colActivo = ['activo', 'activa'].find((c) => cols.has(c));
  const filas = await q(
    `SELECT id, ${ETIQUETA[t]} AS etiqueta, programa_id,
            ${colActivo ? `${colActivo} AS activo` : 'TRUE AS activo'},
            ${cols.has('catalogo_san_martin') ? 'catalogo_san_martin' : 'NULL AS catalogo_san_martin'}
       FROM ${t}
      WHERE programa_id IS NULL
      ORDER BY 2`,
  );

  console.log(`\n   Filas con programa_id IS NULL: ${filas.length}`);
  if (filas.length) {
    console.log(
      `\n   ${'etiqueta'.padEnd(46)} ${'act'.padEnd(4)} ${'cSM'.padEnd(4)} uso real (referencias por programa)`,
    );
    console.log(`   ${'-'.repeat(46)} ---- ---- ${'-'.repeat(40)}`);
    const resumen = { soloSM: 0, soloCV: 0, ambiguo: 0, sinUso: 0, soloDemo: 0 };
    for (const f of filas) {
      const e = porFila.get(f.id);
      const mapa = e ? [...e.programas.entries()].filter(([, n]) => n > 0) : [];
      const codigos = mapa.map(([c]) => c);
      const reales = codigos.filter((c) => c !== 'NULL' && !porId.get([...porId.keys()].find((k) => porId.get(k).codigo === c))?.es_demo);
      const tieneSM = reales.includes('SM');
      const tieneCV = reales.includes('CV');
      let clase;
      if (!mapa.length) clase = (resumen.sinUso++, 'SIN USO');
      else if (tieneSM && tieneCV) clase = (resumen.ambiguo++, '*** AMBIGUO ***');
      else if (tieneCV) clase = (resumen.soloCV++, 'solo CV');
      else if (tieneSM) clase = (resumen.soloSM++, 'solo SM');
      else if (!reales.length) clase = (resumen.soloDemo++, 'solo demos/NULL');
      else clase = `solo ${reales.join('+')}`;

      const uso = mapa.length
        ? mapa.sort((a, b) => b[1] - a[1]).map(([c, n]) => `${c}:${n}`).join(' ')
        : '—';
      console.log(
        `   ${String(f.etiqueta).slice(0, 46).padEnd(46)} ${(f.activo ? 'sí' : 'NO').padEnd(4)} ${(f.catalogo_san_martin === null ? '—' : f.catalogo_san_martin ? 'sí' : 'no').padEnd(4)} ${clase.padEnd(17)} ${uso}`,
      );
    }
    console.log(
      `\n   → solo SM: ${resumen.soloSM} · solo CV: ${resumen.soloCV} · AMBIGUO: ${resumen.ambiguo} · sin uso: ${resumen.sinUso} · solo demos: ${resumen.soloDemo}`,
    );
  }
}

// ------------------------------------------------- mapeo de agentes de CV
/**
 * Cada `page.tsx` de Cerro Verde resuelve su `agente_id` con un nombre
 * CABLEADO A MANO contra `GET /monitoreo/agentes` (p. ej.
 * `agentes.find((a) => a.nombre === 'Dosimetría')`). No usa el slug de
 * `AGENTES_CERRO_VERDE`, que es solo la etiqueta del selector. Esta tabla es
 * ese mapeo, extraído de los 14 formularios: es la lista de filas que la
 * Fase 1 tiene que duplicar para CV, y la que hay que volver a comprobar en
 * producción antes de migrar.
 */
const MAPEO_CV = [
  ['dosimetria', ['Dosimetría']],
  ['vibracion', ['Vibración Cuerpo Completo', 'Vibración Mano Brazo']], // elige según el radio `tipoVibracion`
  ['polvo', ['Polvo Respirable y Sílice']],
  ['arsenico', ['Arsénico']],
  ['humos-metalicos', ['Humos Metálicos']],
  ['plomo', ['Plomo']],
  ['neblina-acida', ['Ácido Sulfúrico (Neblinas Ácidas)']],
  ['metales-pesados', ['Metales Pesados']],
  ['gases-voc', ['COV', 'COVs']], // `NOMBRES_AGENTE_VOC.includes(...)`: el primero que exista
  ['gases-voc-blackline', ['Gases VOC Blackline']],
  ['gases-so2-h2s', ['Gases SO2 y H2S']],
  ['acido-inorganico-volatil', ['Ácido Inorgánico Volátil']],
  ['iluminacion', ['Iluminación']],
  ['sonometria', ['Sonometría']],
];

console.log(`\n\n${'='.repeat(78)}\n## Mapeo de los 14 agentes de Cerro Verde → fila de agentes_monitoreo\n${'='.repeat(78)}`);
console.log(`\n   ${'slug (ruta /inicioCV/…)'.padEnd(26)} ${'nombre cableado en el page.tsx'.padEnd(36)} estado`);
console.log(`   ${'-'.repeat(26)} ${'-'.repeat(36)} ------`);
const aDuplicar = [];
for (const [slug, nombres] of MAPEO_CV) {
  for (const nombre of nombres) {
    const [fila] = await q(
      `SELECT a.id, a.catalogo_san_martin AS csm,
              (SELECT COUNT(*)::int FROM fichas_monitoreo f
                 JOIN proyectos p ON p.id = f.proyecto_id
                 JOIN programas g ON g.id = p.programa_id
                WHERE f.agente_id = a.id AND g.codigo = 'SM') AS fichas_sm,
              (SELECT COUNT(*)::int FROM fichas_monitoreo f
                 JOIN proyectos p ON p.id = f.proyecto_id
                 JOIN programas g ON g.id = p.programa_id
                WHERE f.agente_id = a.id AND g.codigo = 'CV') AS fichas_cv
         FROM agentes_monitoreo a
        WHERE a.nombre = $1 AND a.programa_id IS NULL`,
      [nombre],
    );
    let estado;
    if (!fila) estado = 'NO EXISTE la fila';
    else if (fila.fichas_sm > 0) {
      estado = `COMPARTIDA · duplicar para CV (fichas SM:${fila.fichas_sm} CV:${fila.fichas_cv})`;
      aDuplicar.push(nombre);
    } else estado = `solo CV · reasignar (fichas CV:${fila.fichas_cv})`;
    console.log(`   ${slug.padEnd(26)} ${nombre.slice(0, 36).padEnd(36)} ${estado}`);
  }
}
console.log(`\n   → filas COMPARTIDAS que hay que duplicar para CV: ${aDuplicar.length}`);
for (const n of aDuplicar) console.log(`        · ${n}`);

await cliente.end();
console.log('\n(informe de solo lectura: no se modificó ninguna fila)\n');
