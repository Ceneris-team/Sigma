/** Comprobación de desarrollo SS-15 con PostgreSQL temporal sin TCP. No certifica RLS ni triggers de producción. */
const fs=require('fs'),cp=require('child_process'),path=require('path'),crypto=require('crypto');
process.chdir(path.resolve(__dirname,'../..'));
process.env.TS_NODE_PROJECT=path.resolve('backend/tsconfig.json');require('../node_modules/ts-node/register/transpile-only');
const {getTableConfig,PgDialect}=require('../node_modules/drizzle-orm/pg-core');
const schema=require('../src/db/schema/monitoreo.ts');
const dialect=new PgDialect();const lit=v=>v===null?'NULL':typeof v==='boolean'||typeof v==='number'?String(v):"'"+String(v).replace(/'/g,"''")+"'";
const tablas=Object.values(schema).map(t=>{try{return getTableConfig(t)}catch{return null}}).filter(c=>c&&['gas_importaciones','gas_lecturas','gas_lectura_fuentes','gas_archivos_originales','gas_umbrales','gas_detectores','gas_registro_seguridad','gas_justificaciones','gas_alarma_justificaciones','gas_analisis_ia'].includes(c.name));
if(tablas.length!==10)throw Error('No se encontraron diez tablas');
let sql='CREATE TABLE organizaciones(id uuid PRIMARY KEY); CREATE TABLE programas(id uuid PRIMARY KEY,codigo text,tenant_id uuid); CREATE FUNCTION sigma_tenant_permitido(uuid) RETURNS boolean LANGUAGE SQL AS $$ SELECT true $$;\n';
for(const t of tablas){const cols=t.columns.map(c=>'"'+c.name+'" '+c.getSQLType()+(c.primary?' PRIMARY KEY':'')+(c.notNull?' NOT NULL':'')+(c.default!==undefined?' DEFAULT '+(c.default&&typeof c.default==='object'?dialect.sqlToQuery(c.default).sql:lit(c.default)):''));for(const u of t.uniqueConstraints)cols.push('UNIQUE ('+u.columns.map(c=>'"'+c.name+'"').join(',')+')');for(const p of t.primaryKeys)cols.push('PRIMARY KEY ('+p.columns.map(c=>'"'+c.name+'"').join(',')+')');sql+='CREATE TABLE '+t.name+'('+cols.join(',')+');\n';}
const ids={CV:crypto.randomUUID(),MINSUR:crypto.randomUUID()}, imports={CV:crypto.randomUUID(),MINSUR:crypto.randomUUID()};
sql+='ALTER TABLE programas ADD UNIQUE(id,tenant_id);\n';
for(const t of tablas)for(const fk of t.foreignKeys){const r=fk.reference();const parent=getTableConfig(r.foreignTable).name;if(parent!=='programas'&&!tablas.some(t=>t.name===parent))continue;sql+=`ALTER TABLE ${t.name} ADD FOREIGN KEY (${r.columns.map(c=>'"'+c.name+'"').join(',')}) REFERENCES ${parent}(${r.foreignColumns.map(c=>'"'+c.name+'"').join(',')}) ON DELETE ${fk.onDelete||'NO ACTION'};\n`;}
for(const code of ['CV','MINSUR']){
const id=ids[code];sql+=`INSERT INTO organizaciones VALUES (${lit(id)});INSERT INTO programas VALUES (${lit(id)},${lit(code)},${lit(id)});\n`;
for(const t of tablas.filter(t=>t.name!=='gas_lectura_fuentes')){
const values={tenant_id:lit(id),programa_id:lit(id),gas:"'H2S'",equipo:"'DETECTOR-1'",serie:"'DETECTOR-1'",unidad:"'ppm'",fecha_local:"'2026-11-27 08:00:00'",hora:"'2026-11-27 08:00:00'",inicio:"'2026-11-27 08:00:00'",fecha:"'2026-11-27'",desde:"'2026-11-27'",hasta:"'2026-11-28'",hash:"repeat('a',40)",valor:'20',limite_superior:code==='CV'?'10':'8',importacion_id:lit(imports[code]),id:t.name==='gas_importaciones'?lit(imports[code]):undefined};
const fields=[],vals=[];for(const c of t.columns){let v=values[c.name];if(v===undefined&&c.notNull&&c.default===undefined&&!/serial/.test(c.getSQLType())){const type=c.getSQLType();v=type==='uuid'?lit(crypto.randomUUID()):/timestamp|date/.test(type)?"'2026-11-27'":/int|numeric|double/.test(type)?'1':type==='boolean'?'false':type==='bytea'?"decode('abcd','hex')":type.includes('json')?"'{}'":type.endsWith('[]')?"'{}'":"'fixture'";}if(v!==undefined){fields.push('"'+c.name+'"');vals.push(v);}}
sql+=`INSERT INTO ${t.name}(${fields.join(',')}) VALUES (${vals.join(',')});\n`;
}
}
sql+=`INSERT INTO gas_lectura_fuentes(lectura_id,importacion_id,tenant_id) SELECT id,importacion_id,tenant_id FROM gas_lecturas;\n`;
const migration=fs.readFileSync('backend/drizzle/0130_migrar_gases_cv_a_minsur.sql','utf8').replace(/-->\s*statement-breakpoint/g,'');
const assertSql=(expr,msg)=>`DO $$ BEGIN IF NOT (${expr}) THEN RAISE EXCEPTION '${msg}'; END IF; END $$;\n`;
sql+='BEGIN;\n'+migration+'\nCOMMIT;\n';
for(const t of tablas.filter(t=>t.name!=='gas_lectura_fuentes'))sql+=assertSql(`(SELECT count(*) FROM ${t.name} WHERE programa_id=${lit(ids.CV)})=0`,'Origen no vacio '+t.name);
sql+=assertSql(`(SELECT limite_superior FROM gas_umbrales WHERE programa_id=${lit(ids.MINSUR)})=8`,'Se sobreescribio umbral propio');
sql+=assertSql('(SELECT count(*) FROM gas_lecturas)=1','Lecturas duplicadas');
sql+=assertSql('(SELECT count(*) FROM gas_lectura_fuentes)=2','Fuentes perdidas');
sql+=assertSql("EXISTS(SELECT 1 FROM gas_migracion_espacio WHERE accion='fusionada') AND EXISTS(SELECT 1 FROM gas_migracion_espacio WHERE accion='conservada') AND EXISTS(SELECT 1 FROM gas_migracion_espacio WHERE accion='copiada')",'Falta trazabilidad');
sql+='CREATE TEMP TABLE ss15_conteo AS SELECT count(*) n FROM gas_migracion_espacio; BEGIN;\n'+migration+'\nCOMMIT;\n';
sql+=assertSql('(SELECT count(*) FROM gas_migracion_espacio)=(SELECT n FROM ss15_conteo)','Segunda pasada no idempotente');
sql+='BEGIN;\n'+fs.readFileSync('backend/drizzle/0130_migrar_gases_cv_a_minsur.down.sql','utf8')+'\nCOMMIT;\n';
sql+=assertSql(`(SELECT count(*) FROM gas_importaciones WHERE programa_id=${lit(ids.CV)})=1`,'Reversion no restauro importacion');
sql+=assertSql(`(SELECT count(*) FROM gas_lecturas WHERE programa_id=${lit(ids.CV)})=1`,'Reversion no restauro lectura');
sql+=assertSql(`(SELECT limite_superior FROM gas_umbrales WHERE programa_id=${lit(ids.MINSUR)})=8`,'Reversion altero umbral Minsur');
sql+="CREATE TABLE roles(id uuid PRIMARY KEY,nombre text,activo boolean);CREATE TABLE permisos(id uuid PRIMARY KEY,modulo text,accion text);CREATE TABLE roles_permisos(rol_id uuid,permiso_id uuid);CREATE TABLE programa_rol_modulos(programa_id uuid,rol_id uuid,modulo_clave text,visible boolean,UNIQUE(programa_id,rol_id,modulo_clave));\n";
const rol=crypto.randomUUID(),permiso=crypto.randomUUID();
sql+=`INSERT INTO roles VALUES (${lit(rol)},'administrador',true);INSERT INTO permisos VALUES (${lit(permiso)},'campo','fichas_revisar');INSERT INTO roles_permisos VALUES (${lit(rol)},${lit(permiso)});\n`;
const command=fs.readFileSync('backend/scripts/habilitar-minsur-gases.mjs','utf8');
const visibility=command.match(/INSERT INTO programa_rol_modulos[\s\S]*?DO NOTHING/)[0].replaceAll('${minsur.id}',lit(ids.MINSUR));
sql+=visibility+';\n'+visibility+';\n';
sql+=assertSql('(SELECT count(*) FROM programa_rol_modulos WHERE visible)=1','Visibilidad no idempotente');
sql+="SELECT 'SS15_SQL_PASA' AS resultado;\n";
// OBS-192: PG_BIN explícito, pg_config, PATH o instalaciones locales Windows.
const extension=process.platform==='win32'?'.exe':'';
let candidatos=[];
if(process.env.PG_BIN){candidatos=[path.resolve(process.env.PG_BIN)];}
else {
  const config=cp.spawnSync('pg_config'+extension,['--bindir'],{encoding:'utf8',windowsHide:true,timeout:5000});
  if(config.status===0&&config.stdout.trim())candidatos.push(config.stdout.trim());
  candidatos.push(...(process.env.PATH||'').split(path.delimiter).filter(Boolean));
  if(process.platform==='win32'&&process.env.ProgramFiles){
    const base=path.join(process.env.ProgramFiles,'PostgreSQL');
    if(fs.existsSync(base))candidatos.push(...fs.readdirSync(base).sort((a,b)=>b.localeCompare(a,undefined,{numeric:true})).map(v=>path.join(base,v,'bin')));
  }
}
const bin=candidatos.find(p=>['initdb','postgres'].every(n=>fs.existsSync(path.join(p,n+extension))));
if(!bin)throw Error('No se encuentran initdb y postgres. Configura PG_BIN con la carpeta bin de PostgreSQL.');
const dir=fs.mkdtempSync(path.join(require('os').tmpdir(),'ss15_pg_'));
const init=cp.spawnSync(path.join(bin,'initdb'+extension),['-D',dir,'-U','ss15','--auth=trust','--no-locale','-E','UTF8'],{encoding:'utf8',windowsHide:true,timeout:30000});if(init.status!==0)throw Error(init.error?.message||init.stderr);
const result=cp.spawnSync(path.join(bin,'postgres'+extension),['--single','-j','-D',dir,'postgres'],{input:sql.split(/\r?\n/).filter(l=>l.trim()).join('\n')+'\n\n',encoding:'utf8',windowsHide:true,timeout:30000,maxBuffer:4e6});
if(result.status!==0||/ERROR:|FATAL:/.test(result.stderr)||!result.stdout.includes('SS15_SQL_PASA')){console.error(result.stderr.split('\n').filter(l=>/ERROR:|DETAIL:|FATAL:/.test(l)).join('\n'));process.exitCode=1;}else console.log('PASA: traslado de diez tablas; origen vacío; umbral Minsur conservado; lecturas fusionadas; fuentes completas; trazabilidad de tres acciones; segunda pasada idempotente; reversión con FK; visibilidad por rol idempotente.');
