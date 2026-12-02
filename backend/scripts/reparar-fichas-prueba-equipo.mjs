/** Reparación autorizada de dos fichas de prueba con equipo seleccionado por error. */
import 'dotenv/config';
import postgres from 'postgres';
const modo = process.argv[2] || '--check';
if (!['--check', '--apply'].includes(modo) || process.argv.length > 3) throw new Error('Usa --check o --apply.');
const conexion = process.env.DATABASE_URL_ADMIN || process.env.DATABASE_URL;
if (!conexion) throw new Error('Falta conexión.');
const destino = new URL(conexion);
if (!['localhost', '127.0.0.1', '[::1]'].includes(destino.hostname) || destino.pathname !== '/sigma_db') {
  throw new Error('Solo se permite la base local de pruebas sigma_db.');
}
const ids = ['7324ee0c-ab91-4678-96cd-664d466ffb2d', '85569377-e1cb-4073-b08a-8e847650eedb'];
const equipo = '2008fa6d-6d51-4ddb-9c99-e641290f4d90';
const proyecto = 'fcaf771c-995e-44f9-9af0-df76adf86641';
const sql = postgres(conexion, { max: 1, connect_timeout: 10 });
try {
  await sql.begin(modo === '--check' ? 'read only' : '', async (tx) => {
    const [base] = await tx`SELECT current_database() AS nombre`;
    if (base.nombre !== 'sigma_db') throw new Error('Base inesperada.');
    const fichas = await tx`SELECT id, proyecto_id, equipo_id FROM fichas_monitoreo WHERE id IN ${tx(ids)} ORDER BY id`;
    console.log(JSON.stringify({ base: base.nombre, modo, fichas }, null, 2));
    if (modo === '--check') return;
    await tx`SELECT id FROM fichas_monitoreo WHERE id IN ${tx(ids)} FOR UPDATE`;
    const actuales = await tx`SELECT f.id, f.proyecto_id, f.equipo_id, p.codigo
      FROM fichas_monitoreo f JOIN proyectos pr ON pr.id=f.proyecto_id
      JOIN programas p ON p.id=pr.programa_id WHERE f.id IN ${tx(ids)}`;
    if (actuales.length !== 2 || actuales.some(f => f.proyecto_id !== proyecto || f.codigo !== 'CV' || (f.equipo_id !== null && f.equipo_id !== equipo))) {
      throw new Error('Las fichas cambiaron respecto al diagnóstico. No se modifica nada.');
    }
    const cambios = await tx`UPDATE fichas_monitoreo SET equipo_id=NULL
      WHERE id IN ${tx(ids)} AND proyecto_id=${proyecto} AND equipo_id=${equipo} RETURNING id`;
    for (const f of cambios) {
      await tx`INSERT INTO auditoria_acciones(accion, tabla_afectada, registro_id, datos_antes, datos_despues)
        VALUES ('reparacion.ficha_equipo_prueba', 'fichas_monitoreo', ${f.id},
          ${tx.json({ equipoId: equipo })}, ${tx.json({ equipoId: null, motivo: 'Selección errónea confirmada por el responsable; base local de pruebas' })})`;
    }
    console.log(`Referencias equivocadas retiradas: ${cambios.length}. Equipo SM y fichas conservados.`);
  });
} finally { await sql.end(); }
