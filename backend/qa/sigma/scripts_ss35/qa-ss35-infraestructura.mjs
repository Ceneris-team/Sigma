#!/usr/bin/env node
// QA SS-35 / HT-19 - ronda 1 - Elliot_QA
// Verificacion estatica e independiente de los 4 CA sobre infra/.
// No contacta AWS, no ejecuta terraform: lee el HCL versionado en la rama.
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const RAIZ = process.argv[2] ?? 'infra';
const leer = r => readFileSync(join(RAIZ, r), 'utf8');
const AMB = ['dev', 'staging', 'prod'];
let ok = 0, fallos = 0;
const check = (id, desc, cond, detalle = '') => {
  if (cond) { ok++; console.log(`  PASA  ${id}  ${desc}${detalle ? ' -> ' + detalle : ''}`); }
  else { fallos++; console.log(`  FALLA ${id}  ${desc}${detalle ? ' -> ' + detalle : ''}`); }
};

console.log('== CA-01 · Los tres ambientes se definen con Terraform ==');
for (const a of AMB) {
  const f = `${a}/main.tf`;
  check('CA-01', `existe ${f}`, existsSync(join(RAIZ, f)));
  const s = leer(f);
  check('CA-01', `${a} instancia modules/ambiente con ambiente="${a}"`,
    /source\s*=\s*"\.\.\/modules\/ambiente"/.test(s) && new RegExp(`ambiente\\s*=\\s*"${a}"`).test(s));
}
const mod = leer('modules/ambiente/main.tf');
check('CA-01', 'el modulo rechaza un ambiente fuera de dev/staging/prod',
  /contains\(\["dev", "staging", "prod"\], var\.ambiente\)/.test(mod));
const versiones = ['bootstrap/main.tf', 'dev/main.tf', 'staging/main.tf', 'prod/main.tf',
  'modules/ambiente/versions.tf', 'modules/bucket/main.tf'].map(f => {
  const s = leer(f);
  return { f, tf: s.match(/required_version\s*=\s*"([^"]+)"/)?.[1], aws: s.match(/version\s*=\s*"([\d.]+)"/)?.[1] };
});
check('CA-01', 'misma version de Terraform fijada en las 6 configuraciones',
  new Set(versiones.map(v => v.tf)).size === 1, versiones[0].tf);
check('CA-01', 'misma version exacta del proveedor AWS',
  new Set(versiones.map(v => v.aws)).size === 1, 'aws ' + versiones[0].aws);

console.log('\n== CA-02 · Red, base de datos y almacenamiento separados por ambiente ==');
const cidr = Object.fromEntries(AMB.map(a => [a, mod.match(new RegExp(`${a} = "([\\d./]+)"`))?.[1]]));
check('CA-02', 'un CIDR distinto por ambiente', new Set(Object.values(cidr)).size === 3, JSON.stringify(cidr));
const octetos = Object.values(cidr).map(c => c.split('.').slice(0, 2).join('.'));
check('CA-02', 'los tres rangos /16 no se solapan', new Set(octetos).size === 3, octetos.join(' '));
check('CA-02', 'las subredes se derivan del CIDR del ambiente', /cidrsubnet\(local\.cidr, 8, count\.index\)/.test(mod));
check('CA-02', 'dos subredes privadas en dos zonas', /count\s*=\s*2/.test(mod) && /us-east-1a", "us-east-1b/.test(mod));
check('CA-02', 'ninguna subred asigna IP publica', /map_public_ip_on_launch\s*=\s*false/.test(mod));
check('CA-02', 'identificador y nombre de base por ambiente',
  /identifier\s+=\s+local\.prefijo/.test(mod) && /db_name\s+=\s+"sigma_\$\{var\.ambiente\}"/.test(mod));
check('CA-02', 'bucket de archivos propio por ambiente',
  /nombre = "sigma-\$\{var\.account_id\}-\$\{var\.ambiente\}-archivos"/.test(mod));
check('CA-02', 'el bucket de estado es distinto del de archivos',
  /nombre = "sigma-\$\{var\.account_id\}-tfstate"/.test(leer('bootstrap/main.tf')));
check('CA-02', 'la base solo acepta 5432 desde el grupo de aplicacion',
  /referenced_security_group_id = aws_security_group\.app\.id/.test(mod) && /from_port\s+= 5432/.test(mod));
check('CA-02', 'la base no es publica', /publicly_accessible\s+= false/.test(mod));

console.log('\n== CA-03 · PostgreSQL administrado con alta disponibilidad en produccion ==');
check('CA-03', 'motor PostgreSQL administrado (RDS) version fijada',
  /engine\s+= "postgres"/.test(mod) && /engine_version\s+= "17"/.test(mod));
check('CA-03', 'Multi-AZ solo en produccion', /multi_az\s+= local\.prod/.test(mod));
check('CA-03', 'proteccion de borrado solo en produccion', /deletion_protection\s+= local\.prod/.test(mod));
check('CA-03', 'retencion de respaldos 14 dias en produccion', /backup_retention_period\s+= local\.prod \? 14 : 1/.test(mod));
check('CA-03', 'snapshot final en produccion', /skip_final_snapshot\s+= !local\.prod/.test(mod));
check('CA-03', 'almacenamiento cifrado y clave maestra administrada',
  /storage_encrypted\s+= true/.test(mod) && /manage_master_user_password\s+= true/.test(mod));
check('CA-03', 'clase de instancia mayor en produccion', /instance_class\s+= local\.prod \?/.test(mod));

console.log('\n== CA-04 · Estado remoto con bloqueo y ambientes reproducibles ==');
for (const a of AMB) {
  const s = leer(`${a}/main.tf`);
  check('CA-04', `${a}: backend S3 con bloqueo y cifrado`,
    /backend "s3"/.test(s) && /use_lockfile\s*=\s*true/.test(s) && /encrypt\s*=\s*true/.test(s));
}
const claves = AMB.map(a => leer(`${a}/main.tf`).match(/key\s*=\s*"([^"]+)"/)[1]);
check('CA-04', 'una clave de estado distinta por ambiente', new Set(claves).size === 3, claves.join(' '));
const bucket = leer('modules/bucket/main.tf');
check('CA-04', 'el bucket de estado es privado, versionado, cifrado y protegido',
  ['block_public_acls', 'block_public_policy', 'ignore_public_acls', 'restrict_public_buckets', 'prevent_destroy']
    .every(c => new RegExp(c + '\\s*=\\s*true').test(bucket))
  && /status = "Enabled"/.test(bucket) && /sse_algorithm = "AES256"/.test(bucket));
const locks = ['bootstrap', 'dev', 'staging', 'prod', 'modules/ambiente'].map(d => leer(`${d}/.terraform.lock.hcl`));
check('CA-04', 'los 5 ficheros de bloqueo son identicos', new Set(locks).size === 1);
check('CA-04', 'cada bloqueo trae huella de linux y de windows',
  locks.every(l => (l.match(/h1:[A-Za-z0-9+/]{43}=/g) ?? []).length >= 2));
check('CA-04', 'el bloqueo fija la misma version del proveedor que el codigo',
  locks[0].includes(`version     = "${versiones[0].aws}"`), 'aws ' + versiones[0].aws);
check('CA-04', 'el bucket del backend esta versionado en el repo (init reproducible sin parametros)',
  AMB.every(a => /bucket\s*=/.test(leer(`${a}/main.tf`).split('backend "s3"')[1].split('}')[0]))
  || existsSync(join(RAIZ, 'dev/backend.tfbackend')),
  'ningun .tfbackend versionado y .gitignore excluye *.tfbackend');

console.log('\n== Riesgos operativos revisados por QA (fuera del texto literal de los CA) ==');
check('R-5', 'produccion con autoescalado de almacenamiento', /max_allocated_storage/.test(mod));
check('R-5', 'base con exportacion de registros a CloudWatch', /enabled_cloudwatch_logs_exports/.test(mod));
check('R-5', 'base con Performance Insights', /performance_insights_enabled/.test(mod));
check('R-5', 'TLS obligatorio hacia PostgreSQL (grupo de parametros con rds.force_ssl)',
  /parameter_group_name|rds\.force_ssl/.test(mod));
check('R-5', 'etiquetas de ambiente en los recursos (default_tags o tags)',
  AMB.every(a => /default_tags/.test(leer(`${a}/main.tf`))));
check('R-6', 'zonas de disponibilidad resueltas por data source',
  /data "aws_availability_zones"/.test(mod));
check('R-3', 'el estado de bootstrap se migra al bucket que crea', /backend "s3"/.test(leer('bootstrap/main.tf')));

console.log(`\n== Resumen ==\n  comprobaciones: ${ok + fallos}  ·  pasan: ${ok}  ·  fallan: ${fallos}`);
console.log('  Nota: todo es verificacion estatica del codigo. Ningun ambiente fue aprovisionado en AWS.');
