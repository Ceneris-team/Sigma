/**
 * HT-52 · utilidades comunes de la suite: usuarios sembrados, sesión,
 * proyecto E2E de cada espacio y espera de la respuesta de cada paso del
 * diagrama (#61).
 */
import {
  expect,
  type APIRequestContext,
  type Browser,
  type BrowserContext,
  type Page,
  type Response,
  type TestInfo,
} from '@playwright/test';

export type Espacio = 'SM' | 'CV';
export type Rol = 'monitorista' | 'supervisor' | 'aprobador';

const DOMINIO = '@e2e-ht52.test';

export function correo(rol: Rol, esp: Espacio): string {
  return rol === 'aprobador' ? `aprobador.cv${DOMINIO}` : `${rol}.${esp.toLowerCase()}${DOMINIO}`;
}

export function clave(): string {
  const c = process.env.E2E_CLAVE;
  if (!c) throw new Error('Falta E2E_CLAVE (e2e/.env.local o variable de entorno).');
  return c;
}

/** Espera la respuesta de un paso del diagrama y comprueba su estado HTTP. */
export async function paso(
  page: Page,
  metodo: string,
  ruta: RegExp,
  accion: () => Promise<unknown>,
  estados: number[] = [200, 201],
): Promise<Response> {
  const [res] = await Promise.all([
    page.waitForResponse((r) => r.request().method() === metodo && ruta.test(new URL(r.url()).pathname), {
      timeout: 30_000,
    }),
    accion(),
  ]);
  expect(estados, `${metodo} ${new URL(res.url()).pathname} respondió ${res.status()}`).toContain(res.status());
  return res;
}

/** F1 por la pantalla: el login real con su redirección al espacio. */
export async function entrarPorPantalla(page: Page, rol: Rol, esp: Espacio): Promise<Response> {
  await page.goto('/login');
  await page.getByPlaceholder('usuario@sigma.pe').fill(correo(rol, esp));
  await page.locator('input[type="password"]').fill(clave());
  const res = await paso(page, 'POST', /\/api\/auth\/login$/, () => page.locator('button[type="submit"]').click());
  await page.waitForURL((u) => u.pathname.startsWith(`/espacios/${esp}`), { timeout: 30_000 });
  return res;
}

/**
 * Sesión por API para preparar un escenario cuyo flujo no es el login: deja
 * las cookies en el contexto del navegador (comparte almacén con `page`).
 */
export async function entrarPorApi(request: APIRequestContext, rol: Rol, esp: Espacio): Promise<void> {
  const res = await request.post('/api/auth/login', { data: { email: correo(rol, esp), password: clave() } });
  expect(res.status(), `login API de ${correo(rol, esp)}`).toBe(200);
}

export async function salir(request: APIRequestContext): Promise<void> {
  await request.post('/api/auth/logout');
}

/**
 * Cada actor del diagrama en su propio navegador (como en la operación real:
 * el monitorista en su tablet, el supervisor en su PC). Compartir el contexto
 * dejaría en localStorage los permisos del actor anterior.
 */
export async function actor(
  browser: Browser,
  rol: Rol,
  esp: Espacio,
  testInfo: TestInfo,
): Promise<{ page: Page; context: BrowserContext; cerrar: () => Promise<void> }> {
  const context = await browser.newContext(testInfo.project.use);
  const page = await context.newPage();
  await entrarPorApi(page.request, rol, esp);
  return { page, context, cerrar: () => context.close() };
}

/** Proyecto E2E del espacio (su id cambia con cada siembra). */
export async function proyectoE2E(request: APIRequestContext, esp: Espacio): Promise<{ id: string; nombre: string }> {
  const res = await request.get('/api/monitoreo/proyectos');
  expect(res.ok(), 'GET /monitoreo/proyectos').toBeTruthy();
  const lista = (await res.json()) as { id: string; nombre: string }[];
  const p = lista.find((x) => x.nombre === `E2E HT-52 ${esp}`);
  if (!p) throw new Error(`No está el proyecto «E2E HT-52 ${esp}»: corre npm run semilla.`);
  return p;
}

export async function agenteId(request: APIRequestContext, nombre: string): Promise<string> {
  const res = await request.get('/api/monitoreo/agentes');
  const lista = (await res.json()) as { id: string; nombre: string }[];
  const a = lista.find((x) => x.nombre === nombre);
  if (!a) throw new Error(`No existe el agente «${nombre}».`);
  return a.id;
}

export async function estadoFicha(request: APIRequestContext, fichaId: string): Promise<string> {
  const res = await request.get(`/api/monitoreo/fichas/${fichaId}`);
  expect(res.ok(), `GET /monitoreo/fichas/${fichaId}`).toBeTruthy();
  const f = (await res.json()) as { estado?: string; ficha?: { estado?: string } };
  return f.estado ?? f.ficha?.estado ?? '';
}

export const HOY = '2026-11-20';

/** Precondición SM (F4–F6): ficha de iluminación completa creada por API. */
export async function fichaIluminacionSM(
  request: APIRequestContext,
  opciones: { accion?: 'borrador' | 'firmas'; zona?: string; incompleta?: boolean } = {},
): Promise<string> {
  const proyecto = await proyectoE2E(request, 'SM');
  const equipos = (await (await request.get(`/api/monitoreo/equipos?proyecto_id=${proyecto.id}`)).json()) as {
    id: string;
    numeroSerie?: string;
  }[];
  const lux = equipos.find((e) => (e.numeroSerie ?? '').startsWith('E2E-HT52-LUX'));
  const res = await request.post('/api/monitoreo/fichas/iluminacion', {
    data: {
      accion: opciones.accion ?? 'firmas',
      proyectoId: proyecto.id,
      equipoId: lux?.id,
      agenteId: await agenteId(request, 'Iluminación'),
      fechaCampo: HOY,
      horaInicio: '07:00',
      horaFin: '19:00',
      puntoMonitoreo: opciones.zona ?? 'Zona E2E',
      valorMin: 380,
      valorMax: 420,
      valorTwa: 400,
      // Lo que exige la completitud de iluminación (ficha-campos-agente.schema.ts)
      // para que la firma la mande a Informes y no la deje en Borradores.
      datosAgente: opciones.incompleta
        ? { area: 'Taller E2E', zonaEvaluacion: opciones.zona ?? 'Zona E2E', resultados: [] }
        : {
        area: 'Taller E2E',
        zonaEvaluacion: opciones.zona ?? 'Zona E2E',
        resultados: [{ numero: '01', puntoReferencial: 'P1', max: '420', min: '380', avg: '400', observaciones: 'Cumple' }],
        puestosArea: [{ puesto: 'Mecánico', actividades: 'Mantenimiento' }],
        tiposLuminaria: [
          { key: 'fluorescente', label: 'FLUORESCENTE', cantidad: '6', especificar: '', seleccionado: true, observaciones: 'Operativas' },
        ],
        descripcionAmbiente: { pared: 'Concreto', ventana: 'No', puerta: 'Metálica', observaciones: 'Nave cerrada' },
        monitorista: 'Monitorista E2E SM',
      },
    },
  });
  expect(res.status(), `crear ficha SM: ${await res.text()}`).toBeLessThan(300);
  return ((await res.json()) as { fichaId: string }).fichaId;
}

/** Precondición CV (F4–F6): cadena de iluminación por API con la acción pedida. */
export async function cadenaIluminacionCV(
  request: APIRequestContext,
  accion: 'borrador' | 'pasar_revision' | 'generar',
  fichaId?: string,
): Promise<string> {
  const proyecto = await proyectoE2E(request, 'CV');
  const res = await request.post('/api/monitoreo/fichas/polvo', {
    data: {
      fichaId,
      accion,
      proyectoId: proyecto.id,
      agenteId: await agenteId(request, 'Iluminación'),
      fechaCampo: HOY,
      horaInicio: '08:00',
      horaFin: '10:00',
      puestoEvaluado: 'Chancado E2E',
      datosAgente: {
        areaUbicacion: 'Chancado E2E',
        informacionTecnica: { luxometroMarcaModelo: 'E2E LX', luxometroNumeroSerie: 'E2E-LX-CV', rangoLux: '0-2000' },
        resultadosEvaluacion: [
          { puntoReferencial: 'P1', puestosActividades: 'Operador', tipoLuminaria: 'LED', max: '420', min: '380', avg: '400', nivelLux: '300', tipoNivel: 'General', desviacionLux: '100', estado: 'Cumple', descripcionAmbiente: 'Nave' },
        ],
        responsableEvaluacion: 'Monitorista E2E CV',
        supervisorResponsable: 'Supervisor E2E CV',
      },
    },
  });
  expect(res.status(), `crear cadena CV (${accion}): ${await res.text()}`).toBeLessThan(300);
  return ((await res.json()) as { fichaId: string }).fichaId;
}
