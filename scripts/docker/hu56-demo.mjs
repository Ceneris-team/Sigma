/** Datos ficticios para revisar HU-56. Solo opera sobre la demo sigma-hu29. */
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
const project = 'sigma-hu29';
const compose = args => execFileSync('docker', ['compose', '-p', project, ...args], { encoding: 'utf8' }).trim();
assert.equal(compose(['exec', '-T', 'backend', 'node', '-p', 'process.env.SIGMA_LOCAL_DEMO']), 'true', 'Solo se permite la base demo');
const query = `
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM programas WHERE codigo='MINSUR' AND nombre='MINSUR demostración local' AND ia_habilitada=false)
  THEN RAISE EXCEPTION 'No es el espacio ficticio con IA externa desactivada'; END IF;
END $$;
INSERT INTO gas_importaciones (id,tenant_id,programa_id,nombre_archivo,origen,tipo_export,filas_total,filas_importadas,desde,hasta,jornada_horas)
SELECT '56560000-0000-4000-8000-000000000001',tenant_id,id,'HU56_datos_ficticios.csv','crowcon','crowcon',388,388,'2026-11-11 08:00','2026-11-11 16:00',8 FROM programas WHERE codigo='MINSUR'
ON CONFLICT(id) DO NOTHING;
INSERT INTO gas_umbrales (tenant_id,programa_id,gas,unidad,limite_inferior,limite_superior,evacuacion,stel,twa,umbral_cambio,fuente_norma)
SELECT p.tenant_id,p.id,g.gas,g.unidad,g.inferior,g.superior,g.evacuacion,g.stel,g.twa,0.5,'Datos ficticios HU-56'
FROM programas p CROSS JOIN (VALUES ('H2S','ppm',NULL::numeric,10,15,15,10),('O2','%vol',19.5,23.5,NULL,NULL,NULL)) AS g(gas,unidad,inferior,superior,evacuacion,stel,twa)
WHERE p.codigo='MINSUR' ON CONFLICT(programa_id,gas) DO NOTHING;
INSERT INTO gas_lecturas (tenant_id,programa_id,importacion_id,gas,equipo,origen,usuario,fecha_local,zona_horaria,valor,unidad,eventos,hash)
SELECT p.tenant_id,p.id,'56560000-0000-4000-8000-000000000001',g.gas,e.equipo,'crowcon','Persona ficticia HU56',
  timestamp '2026-11-11 08:00' + n*interval '5 minutes','America/Lima',
  CASE WHEN g.gas='H2S' THEN CASE WHEN n BETWEEN 24 AND 28 THEN 16.2 ELSE 0.4+abs(sin(n::numeric))*0.8 END
  ELSE CASE WHEN n BETWEEN 48 AND 50 THEN 18.8 ELSE 20.8+sin(n::numeric)*0.2 END END,
  g.unidad,'{}'::text[],md5('hu56-demo-'||g.gas||e.equipo||n::text)||'00000000'
FROM programas p CROSS JOIN generate_series(0,96) n
CROSS JOIN (VALUES ('H2S','ppm'),('O2','%vol')) AS g(gas,unidad)
CROSS JOIN (VALUES ('HU56-DEMO-01'),('HU56-DEMO-02')) AS e(equipo)
WHERE p.codigo='MINSUR' ON CONFLICT(programa_id,hash) DO NOTHING;
`;
compose(['exec', '-T', 'postgres', 'psql', '-U', 'sigma', '-d', 'sigma_local', '-v', 'ON_ERROR_STOP=1', '-c', query]);
console.log('HU56: dos detectores y dos gases ficticios listos en MINSUR. IA externa desactivada.');
