import { writeFileSync } from 'node:fs';
process.env.DATABASE_URL = 'postgresql://qa@localhost:5435/sigma_ht25';
(async () => {
  const { arrancarApp } = require('C:/Proyectos/Sigma/backend/scripts/ht22/arrancar-app');
  const { inventariarEndpoints } = require('C:/Proyectos/Sigma/backend/scripts/ht22/inventario-endpoints');
  const app = await arrancarApp();
  const eps = inventariarEndpoints(app).map((e: any) => ({ metodo: e.metodo, ruta: e.ruta, controlador: e.controlador, manejador: e.manejador, parametros: e.parametros, publico: e.publico, roles: e.roles, permiso: e.permiso, modulos: e.modulos }));
  writeFileSync(process.argv[2], JSON.stringify(eps, null, 1));
  console.log('endpoints', eps.length, 'con módulo', eps.filter((e: any) => e.modulos?.length).length);
  await app.close();
  process.exit(0);
})();
