/**
 * Ejecución QA del proveedor de IA (Gemini) y del chat de Análisis de Datos
 * (2026-10-12).
 *
 * Nada de esto sale a la red ni necesita clave: la API se sustituye por un
 * `fetch` falso que guarda lo que se le pidió y responde lo que el caso
 * necesita, y el chat se prueba con un proveedor guionizado. Lo que se
 * verifica es lo que hace el código de la plataforma con esas respuestas.
 *
 * El formato de Gemini se fijó contra el documento de descubrimiento oficial
 * de la API v1beta (ver `ia/proveedor-gemini.ts`). Si Google lo cambia, estas
 * pruebas no lo detectan: para eso está la prueba en local con la clave.
 */
import { ExecutionContext, ForbiddenException, Logger } from '@nestjs/common';
import { createHash } from 'crypto';
import { Reflector } from '@nestjs/core';
import { PermisosGuard } from '../../common/guards/permisos.guard';
import { AnalisisDatosController } from './analisis-datos.controller';
import {
  AnalisisDatosAsistenteService,
  puedeConsultarSeguridad,
  seudonimizarHechos,
  construirHechos,
  separarSugerencias,
} from './asistente/analisis-datos-asistente.service';
import type {
  EstadoGas,
  JornadaSeguridad,
  Serie,
} from './analisis-datos.service';
import { crearProveedorIA } from './asistente/ia/crear-proveedor-ia';
import {
  NOMBRES_HERRAMIENTAS,
  declararHerramientas,
  ejecutarHerramienta,
} from './asistente/ia/herramientas-analisis';
import { ProveedorAnthropic } from './asistente/ia/proveedor-anthropic';
import { ProveedorEnCadena } from './asistente/ia/proveedor-en-cadena';
import { ProveedorGemini } from './asistente/ia/proveedor-gemini';
import { ProveedorOpenAI, mensajesOpenAI } from './asistente/ia/proveedor-openai';
import {
  ErrorProveedorIA,
  alcanceDelLimite,
  FetchIA,
  PeticionIA,
  ProveedorIA,
  RespuestaIA,
} from './asistente/ia/proveedor-ia';
import { Seudonimos } from './asistente/ia/seudonimos';

// Los avisos de "la IA falló, se usa reglas" son el comportamiento esperado: no ensucian la salida.
beforeAll(() => {
  Logger.overrideLogger(['error']);
});

// ── Dobles ───────────────────────────────────────────────────────────────────

/** Lo que se lee del cuerpo enviado a Gemini en estas pruebas. */
interface CuerpoPedido {
  systemInstruction?: unknown;
  contents: unknown[];
  generationConfig: { responseMimeType?: string };
  tools?: unknown;
}

interface Pedido {
  url: string;
  headers: Record<string, string>;
  cuerpo: CuerpoPedido;
}

/** `fetch` falso: guarda cada petición y responde en orden. Un `Error` simula la red caída. */
function fetchFalso(
  respuestas: Array<
    { status?: number; body: unknown; headers?: Record<string, string> } | Error
  >,
) {
  const pedidos: Pedido[] = [];
  const fn: FetchIA = (url, init) => {
    pedidos.push({
      url,
      headers: init.headers as Record<string, string>,
      cuerpo: JSON.parse(init.body as string) as CuerpoPedido,
    });
    const r = respuestas.shift();
    if (!r) return Promise.reject(new Error('el caso no previó esta petición'));
    if (r instanceof Error) return Promise.reject(r);
    return Promise.resolve(
      new Response(JSON.stringify(r.body), {
        status: r.status ?? 200,
        headers: { 'content-type': 'application/json', ...(r.headers ?? {}) },
      }),
    );
  };
  return { fn, pedidos };
}

/** Proveedor guionizado para el asistente. Copia cada petición: el servicio sigue mutando el historial. */
function proveedorGuion(
  guion: Array<RespuestaIA | Error>,
  usaDatosParaMejorar = true,
) {
  const peticiones: PeticionIA[] = [];
  const proveedor: ProveedorIA = {
    nombre: 'gemini',
    modelo: 'qa-gemini',
    usaDatosParaMejorar,
    generar: (p) => {
      peticiones.push(JSON.parse(JSON.stringify(p)) as PeticionIA);
      const r = guion.length > 1 ? guion.shift()! : guion[0];
      return r instanceof Error ? Promise.reject(r) : Promise.resolve(r);
    },
  };
  return { proveedor, peticiones };
}

const EQUIPO = '3571044063';
const DESTINATARIO = 'Juan Pérez';
const MONITORISTA = 'Ana Quispe';

const serie = {
  equipo: EQUIPO,
  origen: 'blackline',
  gas: 'SO2',
  unidad: 'ppm',
  umbral: { limiteInferior: null, limiteSuperior: 2, stel: 5, twa: 2 },
  horas: [
    {
      hora: '2026-08-24T06:00:00',
      lecturas: 12,
      intervalos: 12,
      promedio: 2.5,
      minimo: 1,
      maximo: 6.6,
      fueraLimite: true,
      horasDesdeAnterior: null,
      inflexion: false,
      justificacion: `Fuga en la línea; avisó ${DESTINATARIO}.`,
    },
  ],
  exposicion: {
    pico: { valor: 6.6, hora: '2026-08-24T06:39:00' },
    minimo: { valor: 1, hora: '2026-08-24T06:05:00' },
    stel: null,
    twa: null,
    aplicaExposicion: true,
    lecturas: 12,
    negativas: 0,
    coberturaMin: 60,
    periodoMin: 60,
  },
  eventos: [],
  rafagas: [],
} as unknown as Serie;

const jornadas = [
  {
    fecha: '2026-08-24',
    gases: ['SO2'],
    lecturas: 12,
    primeraLectura: '06:00',
    ultimaLectura: '07:00',
    alarmas: [
      {
        gas: 'SO2',
        unidad: 'ppm',
        nivel: 'alta',
        sentido: 'sobre',
        umbral: 5,
        inicio: '2026-08-24T06:39:14',
        fin: '2026-08-24T06:39:28',
        pico: 6.6,
        justificacion: null,
      },
    ],
    registro: {
      estado: 'borrador',
      cerradoEn: null,
      version: 1,
      horaInicio: '06:00',
      horaFin: '07:00',
      monitorista: MONITORISTA,
      acompanante: null,
      evacuacion: true,
      evacuacionHora: '06:40',
      comunicadoA: DESTINATARIO,
      comunicacionHora: '06:45',
      observaciones: null,
      actualizadoEn: '2026-08-24T08:00:00Z',
    },
  },
] as unknown as JornadaSeguridad[];

/** El resultado por gas de la pantalla, que es de donde el chat saca los gases. */
const gases: EstadoGas[] = [
  {
    gas: 'SO2',
    unidad: 'ppm',
    horasConDatos: 1,
    horasFuera: 1,
    pico: { valor: 6.6, hora: '2026-08-24T06:39:00' },
    minimo: { valor: 1, hora: '2026-08-24T06:05:00' },
  },
];

function asistente(proveedor: ProveedorIA | null, iaHabilitada = true) {
  const analisisDatos = {
    serie: () => Promise.resolve(serie),
    seguridad: jest.fn(() => Promise.resolve(jornadas)),
    estadoGases: jest.fn(() => Promise.resolve(gases)),
    programaId: () => Promise.resolve('programa-qa'),
  };
  const svc = new AnalisisDatosAsistenteService(
    analisisDatos as never,
    // Solo el interruptor por programa se simula; caché sin conexión en esta suite.
    { select: () => ({ from: () => ({ where: () => ({ limit: () => Promise.resolve([{ iaHabilitada }]) }) }) }) } as never,
    proveedor,
  );
  return { svc, analisisDatos };
}

const actorSeguridad = { rolNombre: 'administrador', permisos: ['campo:gases_configurar'] };

const respuestaGemini = (parts: unknown[]) => ({
  candidates: [{ content: { role: 'model', parts }, finishReason: 'STOP' }],
});

// ─────────────────────────────────────────────────────────────────────────────

describe('QA · proveedor de IA y chat de Análisis de Datos', () => {
  describe('SIG-761 · acceso al asistente según permisos', () => {
    const guard = new PermisosGuard(new Reflector());
    const contexto = (rolNombre: string, permisos: string[]) => ({
      getHandler: () => AnalisisDatosController.prototype.conversar,
      getClass: () => AnalisisDatosController,
      switchToHttp: () => ({ getRequest: () => ({ user: { rolNombre, permisos } }) }),
    }) as unknown as ExecutionContext;

    it('rechaza al usuario sin permiso de consulta antes de invocar el servicio', async () => {
      await expect(guard.canActivate(contexto('solo_lectura', []))).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('permite consultar métricas a quien tiene fichas_revisar', async () => {
      await expect(guard.canActivate(contexto('administrador', ['campo:fichas_revisar']))).resolves.toBe(true);
    });
  });

  describe('CP-053 · la petición a Gemini tiene el formato de generateContent', () => {
    it('modelo en la ruta, clave en la cabecera (nunca en la URL), instrucciones de sistema y JSON pedido', async () => {
      const { fn, pedidos } = fetchFalso([
        { body: respuestaGemini([{ text: '{"ok":true}' }]) },
      ]);
      const g = new ProveedorGemini(
        'clave-qa',
        'gemini-3.5-flash-lite',
        true,
        fn,
      );
      const r = await g.generar({
        sistema: 'Eres QA.',
        turnos: [{ rol: 'usuario', texto: 'Hola' }],
        json: true,
      });

      expect(r.texto).toBe('{"ok":true}');
      const p = pedidos[0];
      expect(p.url).toBe(
        'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent',
      );
      expect(p.url).not.toMatch(/key=/);
      expect(p.headers['x-goog-api-key']).toBe('clave-qa');
      expect(p.cuerpo.systemInstruction).toEqual({
        parts: [{ text: 'Eres QA.' }],
      });
      expect(p.cuerpo.contents).toEqual([
        { role: 'user', parts: [{ text: 'Hola' }] },
      ]);
      expect(p.cuerpo.generationConfig.responseMimeType).toBe(
        'application/json',
      );
    });

    it('herramientas: declara funciones, lee la llamada y devuelve el turno del modelo con su firma intacta', async () => {
      const turnoModelo = {
        role: 'model',
        parts: [
          { text: 'Razonando…', thought: true },
          {
            functionCall: {
              id: 'c1',
              name: 'resumen_exposicion',
              args: { gas: 'SO2' },
            },
            thoughtSignature: 'firma-opaca',
          },
        ],
      };
      const { fn, pedidos } = fetchFalso([
        { body: respuestaGemini(turnoModelo.parts) },
        { body: respuestaGemini([{ text: 'Listo.' }]) },
      ]);
      const g = new ProveedorGemini(
        'clave-qa',
        'gemini-3.5-flash-lite',
        true,
        fn,
      );
      const herramientas = [
        {
          nombre: 'resumen_exposicion',
          descripcion: 'Perfil',
          parametros: { type: 'object', properties: {} },
        },
      ];

      const r1 = await g.generar({
        sistema: 's',
        turnos: [{ rol: 'usuario', texto: '¿Y el SO2?' }],
        herramientas,
      });
      // El razonamiento no se muestra como respuesta.
      expect(r1.texto).toBe('');
      expect(r1.llamadas).toEqual([
        { id: 'c1', nombre: 'resumen_exposicion', argumentos: { gas: 'SO2' } },
      ]);
      expect(pedidos[0].cuerpo.tools).toEqual([
        {
          functionDeclarations: [
            {
              name: 'resumen_exposicion',
              description: 'Perfil',
              parametersJsonSchema: { type: 'object', properties: {} },
            },
          ],
        },
      ]);

      await g.generar({
        sistema: 's',
        herramientas,
        turnos: [
          { rol: 'usuario', texto: '¿Y el SO2?' },
          {
            rol: 'modelo',
            texto: r1.texto,
            llamadas: r1.llamadas,
            crudo: r1.crudo,
          },
          {
            rol: 'herramientas',
            resultados: [
              {
                id: 'c1',
                nombre: 'resumen_exposicion',
                resultado: { horas: [] },
              },
            ],
          },
        ],
      });
      const contents = pedidos[1].cuerpo.contents;
      // Gemini 3 rechaza el historial si se pierde la firma del razonamiento.
      expect(contents[1]).toEqual(turnoModelo);
      expect(contents[2]).toEqual({
        role: 'user',
        parts: [
          {
            functionResponse: {
              id: 'c1',
              name: 'resumen_exposicion',
              response: { horas: [] },
            },
          },
        ],
      });
    });
  });

  describe('CP-054 · límite de peticiones (429) y demás fallos caen al motor de reglas con un aviso claro', () => {
    const error429 = {
      status: 429,
      body: {
        error: {
          code: 429,
          status: 'RESOURCE_EXHAUSTED',
          message: 'Quota exceeded',
          details: [
            {
              '@type': 'type.googleapis.com/google.rpc.RetryInfo',
              retryDelay: '17s',
            },
          ],
        },
      },
    };

    it('el 429 se reconoce como límite y trae los segundos de espera de RetryInfo', async () => {
      const { fn } = fetchFalso([error429]);
      const e = await new ProveedorGemini('k', 'm', true, fn)
        .generar({ sistema: 's', turnos: [] })
        .catch((x: unknown) => x);
      expect(e).toBeInstanceOf(ErrorProveedorIA);
      expect(e).toMatchObject({ tipo: 'limite', reintentarEnSeg: 17 });
    });

    it.each([
      [
        'clave inválida (400 API_KEY_INVALID)',
        {
          status: 400,
          body: {
            error: {
              status: 'INVALID_ARGUMENT',
              details: [{ reason: 'API_KEY_INVALID' }],
            },
          },
        },
        'autenticacion',
      ],
      [
        'sin permiso (403)',
        { status: 403, body: { error: { status: 'PERMISSION_DENIED' } } },
        'autenticacion',
      ],
      [
        'caída del servicio (503)',
        { status: 503, body: { error: { status: 'UNAVAILABLE' } } },
        'servicio',
      ],
      [
        'consulta bloqueada',
        { body: { promptFeedback: { blockReason: 'SAFETY' } } },
        'bloqueo',
      ],
      [
        'respuesta vacía',
        {
          body: {
            candidates: [
              {
                content: { role: 'model', parts: [] },
                finishReason: 'MAX_TOKENS',
              },
            ],
          },
        },
        'respuesta',
      ],
    ])('%s → %s', async (_n, resp, tipo) => {
      const { fn } = fetchFalso([resp]);
      await expect(
        new ProveedorGemini('k', 'm', true, fn).generar({
          sistema: 's',
          turnos: [],
        }),
      ).rejects.toMatchObject({ tipo });
    });

    it('red caída → tipo red', async () => {
      const { fn } = fetchFalso([new TypeError('fetch failed')]);
      await expect(
        new ProveedorGemini('k', 'm', true, fn).generar({
          sistema: 's',
          turnos: [],
        }),
      ).rejects.toMatchObject({ tipo: 'red' });
    });

    it('Anthropic: el 429 también es límite y lee Retry-After', async () => {
      const { fn } = fetchFalso([
        {
          status: 429,
          body: { type: 'error' },
          headers: { 'retry-after': '30' },
        },
      ]);
      await expect(
        new ProveedorAnthropic('k', 'm', fn).generar({
          sistema: 's',
          turnos: [],
        }),
      ).rejects.toMatchObject({
        tipo: 'limite',
        reintentarEnSeg: 30,
      });
    });

    it('el análisis no se rompe: motor de reglas, misma estructura y el aviso dice que es el límite', async () => {
      const { proveedor } = proveedorGuion([
        new ErrorProveedorIA('Gemini 429', 'limite', 17),
      ]);
      const a = await asistente(proveedor).svc.analizar(
        { equipo: EQUIPO, gas: 'SO2' },
        { refrescar: true },
      );
      expect(a.motor).toBe('reglas');
      expect(a.aviso).toMatch(/muchas consultas/);
      expect(a.aviso).toMatch(/17 s/);
      expect(a.recomendaciones.length).toBeGreaterThan(0);
    });

    it('una respuesta que no es el JSON pedido también cae a reglas', async () => {
      const { proveedor } = proveedorGuion([
        { texto: 'No sé.', llamadas: [], crudo: null },
      ]);
      const a = await asistente(proveedor).svc.analizar(
        { equipo: EQUIPO, gas: 'SO2' },
        { refrescar: true },
      );
      expect(a.motor).toBe('reglas');
      expect(a.aviso).toBeTruthy();
    });
  });

  describe('CP-055 · el proveedor se elige por el entorno del servidor', () => {
    const entorno = (v: Record<string, string>) => (k: string) => v[k];

    it('sin claves no hay proveedor (y el asistente responde por reglas)', () => {
      expect(crearProveedorIA(entorno({}))).toBeNull();
    });

    it('con GEMINI_API_KEY: Gemini, modelo por defecto con nivel gratuito y marcado como "usa los datos"', () => {
      const p = crearProveedorIA(entorno({ GEMINI_API_KEY: 'k' }))!;
      expect(p.nombre).toBe('gemini');
      expect(p.modelo).toBe('gemini-3.5-flash-lite');
      expect(p.usaDatosParaMejorar).toBe(true);
      expect(
        crearProveedorIA(
          entorno({ GEMINI_API_KEY: 'k', GEMINI_MODEL: 'gemini-3.8-flash' }),
        )!.modelo,
      ).toBe('gemini-3.8-flash');
      expect(
        crearProveedorIA(
          entorno({ GEMINI_API_KEY: 'k', GEMINI_NIVEL_PAGO: 'true' }),
        )!.usaDatosParaMejorar,
      ).toBe(false);
    });

    it('en producción el nivel gratuito queda apagado salvo aceptación expresa', () => {
      expect(
        crearProveedorIA(
          entorno({ GEMINI_API_KEY: 'k', NODE_ENV: 'production' }),
        ),
      ).toBeNull();
      expect(
        crearProveedorIA(
          entorno({
            GEMINI_API_KEY: 'k',
            NODE_ENV: 'production',
            GEMINI_NIVEL_PAGO: 'true',
          }),
        ),
      ).not.toBeNull();
      expect(
        crearProveedorIA(
          entorno({
            GEMINI_API_KEY: 'k',
            NODE_ENV: 'production',
            GEMINI_PERMITIR_GRATUITO_EN_PRODUCCION: 'true',
          }),
        ),
      ).not.toBeNull();
    });

    it('IA_PROVEEDOR manda sobre el orden por defecto, y sin su clave no hay proveedor', () => {
      expect(
        crearProveedorIA(
          entorno({
            GEMINI_API_KEY: 'g',
            ANTHROPIC_API_KEY: 'a',
            IA_PROVEEDOR: 'anthropic',
          }),
        )!.nombre,
      ).toBe('anthropic');
      expect(
        crearProveedorIA(
          entorno({ ANTHROPIC_API_KEY: 'a', IA_PROVEEDOR: 'gemini' }),
        ),
      ).toBeNull();
      expect(
        crearProveedorIA(
          entorno({ GEMINI_API_KEY: 'g', IA_PROVEEDOR: 'ninguno' }),
        ),
      ).toBeNull();
    });
  });

  describe('CP-056 · a la IA no salen nombres, número de equipo ni coordenadas', () => {
    it('el permiso del usuario define el contexto de seguridad, con ausencia de actor cerrada', () => {
      expect(puedeConsultarSeguridad(null)).toBe(false);
      expect(puedeConsultarSeguridad({ rolNombre: 'gabinete', permisos: ['campo:fichas_revisar'] })).toBe(false);
      expect(puedeConsultarSeguridad(actorSeguridad)).toBe(true);
      expect(puedeConsultarSeguridad({ rolNombre: 'owner', permisos: [] })).toBe(true);
    });

    it('un lector no consulta jornadas ni recibe destinatarios en el análisis', async () => {
      const { proveedor, peticiones } = proveedorGuion([{ texto: '{"riesgo":"bajo","resumen":"Solo sensor.","hallazgos":[],"recomendaciones":[{"prioridad":"baja","titulo":"Informar","detalle":"Informar."}],"decision":"Informar."}', llamadas: [], crudo: null }]);
      const { svc, analisisDatos } = asistente(proveedor);
      await svc.analizar({ equipo: EQUIPO, gas: 'SO2' }, {
        refrescar: true,
        actor: { rolNombre: 'gabinete', permisos: ['campo:fichas_revisar'] },
      });
      expect(analisisDatos.seguridad).not.toHaveBeenCalled();
      const enviado = JSON.stringify(peticiones);
      expect((peticiones[0].turnos[0] as { texto: string }).texto).toContain('"contextoSeguridad":false');
      expect((peticiones[0].turnos[0] as { texto: string }).texto).not.toContain('PERSONA-1');
      expect(enviado).not.toContain(DESTINATARIO);
    });

    it('la caché con contexto operativo no se sirve a un lector', async () => {
      const huellaPrivilegiada = createHash('sha256')
        .update('comunicacion-v2:')
        .update(JSON.stringify(construirHechos(serie, jornadas)))
        .digest('hex');
      const fila = {
        hechosHash: huellaPrivilegiada,
        modelo: 'qa-gemini',
        createdAt: '2026-10-23T00:00:00Z',
        analisis: { motor: 'ia', modelo: 'qa-gemini', riesgo: 'bajo', resumen: `Avisar a ${DESTINATARIO}.`, hallazgos: [], recomendaciones: [], decision: 'Avisar.', aviso: null, cacheado: false, generadoEn: null },
      };
      const { proveedor, peticiones } = proveedorGuion([{
        texto: '{"riesgo":"bajo","resumen":"Solo sensor.","hallazgos":[],"recomendaciones":[{"prioridad":"baja","titulo":"Informar","detalle":"Informar."}],"decision":"Informar."}',
        llamadas: [], crudo: null,
      }]);
      const { analisisDatos } = asistente(proveedor);
      const db = {
        select: (columnas?: unknown) => ({ from: () => ({ where: () => ({ limit: () => Promise.resolve(columnas ? [{ iaHabilitada: true }] : [fila]) }) }) }),
      };
      const svc = new AnalisisDatosAsistenteService(analisisDatos as never, db as never, proveedor);
      const admin = await svc.analizar({ equipo: EQUIPO, gas: 'SO2' }, { actor: actorSeguridad });
      expect(admin.cacheado).toBe(true);
      expect(peticiones).toHaveLength(0);
      const lector = await svc.analizar({ equipo: EQUIPO, gas: 'SO2' }, {
        actor: { rolNombre: 'gabinete', permisos: ['campo:fichas_revisar'] },
      });
      expect(lector.cacheado).toBe(false);
      expect(JSON.stringify(lector)).not.toContain(DESTINATARIO);
      expect(peticiones).toHaveLength(1);
    });

    it('un lector tampoco consulta jornadas en el chat ni en la caída a reglas', async () => {
      const { proveedor, peticiones } = proveedorGuion([
        { texto: '', llamadas: [{ id: 'c1', nombre: 'resumen_exposicion', argumentos: { gas: 'SO2' } }], crudo: null },
        { texto: 'El pico se midió.', llamadas: [], crudo: null },
      ]);
      const actor = { rolNombre: 'gabinete', permisos: ['campo:fichas_revisar'] };
      const { svc, analisisDatos } = asistente(proveedor);
      await svc.conversar({ equipo: EQUIPO, gas: 'SO2' }, [{ rol: 'usuario', texto: '¿Pico?' }], actor);
      expect(analisisDatos.seguridad).not.toHaveBeenCalled();
      expect(JSON.stringify(peticiones)).toContain('contextoSeguridad');
      expect(JSON.stringify(peticiones)).not.toContain(DESTINATARIO);

      const sinIa = asistente(null);
      const respuesta = await sinIa.svc.conversar({ equipo: EQUIPO, gas: 'SO2' }, [{ rol: 'usuario', texto: '¿Pico?' }], actor);
      expect(respuesta.motor).toBe('reglas');
      expect(JSON.stringify(respuesta)).not.toContain(DESTINATARIO);
      expect(sinIa.analisisDatos.seguridad).not.toHaveBeenCalled();
    });

    it('un programa deshabilitado usa reglas y no consulta al proveedor ni la caché', async () => {
      const { proveedor, peticiones } = proveedorGuion([]);
      const { svc } = asistente(proveedor, false);
      const estado = await svc.estadoPrograma();
      expect(estado.activo).toBeNull();
      expect(estado.modelos).toEqual([]);
      const analisis = await svc.analizar({ equipo: EQUIPO, gas: 'SO2' });
      const chat = await svc.conversar({ equipo: EQUIPO, gas: 'SO2' }, [{ rol: 'usuario', texto: '¿Y el pico?' }]);
      expect(analisis.motor).toBe('reglas');
      expect(chat.motor).toBe('reglas');
      expect(chat.ia.activo).toBeNull();
      expect(peticiones).toHaveLength(0);
    });

    it('si no puede verificar el interruptor del programa, cierra el acceso a IA', async () => {
      const { proveedor, peticiones } = proveedorGuion([]);
      const { analisisDatos } = asistente(proveedor);
      const svc = new AnalisisDatosAsistenteService(
        analisisDatos as never,
        { select: () => { throw new Error('base no disponible'); } } as never,
        proveedor,
      );
      const respuesta = await svc.analizar({ equipo: EQUIPO, gas: 'SO2' });
      expect(respuesta.motor).toBe('reglas');
      expect((await svc.estadoPrograma()).activo).toBeNull();
      expect(peticiones).toHaveLength(0);
    });

    it('el chat elimina nombres desconocidos escritos por la persona', async () => {
      const { proveedor, peticiones } = proveedorGuion([{ texto: 'Respuesta.', llamadas: [], crudo: null }]);
      await asistente(proveedor).svc.conversar({ equipo: EQUIPO, gas: 'SO2' }, [
        { rol: 'usuario', texto: 'María Quispe y José Torres: ¿cuál fue el pico?' },
      ]);
      const enviado = JSON.stringify(peticiones);
      expect(enviado).not.toContain('María Quispe');
      expect(enviado).not.toContain('José Torres');
      expect(enviado).toContain('pico');
    });

    it('el análisis viaja con seudónimos y vuelve con los nombres reales', async () => {
      const { proveedor, peticiones } = proveedorGuion([
        {
          texto: JSON.stringify({
            riesgo: 'alto',
            resumen: 'EQUIPO-1 cruzó la alarma alta y se avisó a PERSONA-1.',
            hallazgos: ['Pico de 6,6 ppm.'],
            recomendaciones: [
              {
                prioridad: 'alta',
                titulo: 'Avisar',
                detalle: 'Confirmar con PERSONA-1.',
              },
            ],
            decision: 'Comunicar a PERSONA-1.',
          }),
          llamadas: [],
          crudo: null,
        },
      ]);
      const a = await asistente(proveedor).svc.analizar(
        { equipo: EQUIPO, gas: 'SO2' },
        { refrescar: true, actor: actorSeguridad },
      );

      const enviado = JSON.stringify(peticiones[0]);
      expect(enviado).not.toContain(EQUIPO);
      expect(enviado).not.toContain(DESTINATARIO);
      expect(enviado).not.toContain(MONITORISTA);
      expect(enviado).toContain('PERSONA-1');
      expect(a.motor).toBe('ia');
      expect(a.resumen).toBe(
        `${EQUIPO} cruzó la alarma alta y se avisó a ${DESTINATARIO}.`,
      );
      expect(a.decision).toBe(`Comunicar a ${DESTINATARIO}.`);
      // Nivel gratuito: la pantalla lo advierte.
      expect(a.privacidad).toMatch(/solo con datos de prueba/);
    });

    it('ninguna justificación libre sale al proveedor, incluso con nombres desconocidos', () => {
      const s = new Seudonimos();
      const original = construirHechos(serie, jornadas);
      original.justificaciones.push({ hora: '2026-08-24T06:39:00', texto: 'María Quispe llamó a José Torres' });
      const h = seudonimizarHechos(original, s);
      expect(JSON.stringify(h)).not.toContain(DESTINATARIO);
      expect(JSON.stringify(h)).not.toContain('María Quispe');
      expect(h.justificaciones).toEqual([]);
      expect(h.detalleFuera.every((d) => d.justificacion === null)).toBe(true);
    });

    it('también elimina texto sensible de etiquetas importadas y errores de herramientas', async () => {
      const contaminada = {
        ...serie,
        gas: 'María Quispe',
        unidad: 'José Torres',
        eventos: [{ t: '2026-08-24T06:39:14', evento: 'High threshold detected María Quispe', valor: 6.6, esPrueba: false }],
      } as unknown as Serie;
      const limpio = seudonimizarHechos(construirHechos(contaminada), new Seudonimos());
      expect(JSON.stringify(limpio)).not.toMatch(/María Quispe|José Torres/);
      expect(limpio.gas).toBe('GAS');
      expect(limpio.unidad).toBe('unidad');
      const error = await ejecutarHerramienta('resumen_exposicion', { gas: 'María Quispe' }, {
        equipo: EQUIPO,
        desde: null,
        hasta: null,
        gases,
        seudonimos: new Seudonimos(),
        resumenExposicion: () => Promise.resolve(null),
      });
      expect(JSON.stringify(error)).not.toContain('María Quispe');
    });

    it('ninguna herramienta entrega coordenadas: el recorrido GPS ya no sale del servidor', async () => {
      // Con el motor estadístico retirado (2026-10-21) no queda la herramienta
      // de puntos calientes, que era la única que tocaba el GPS.
      expect(NOMBRES_HERRAMIENTAS).not.toContain('puntos_calientes');
      const inv = await ejecutarHerramienta(
        'inventario',
        {},
        {
          equipo: EQUIPO,
          desde: null,
          hasta: null,
          gases,
          seudonimos: new Seudonimos(),
          resumenExposicion: () => Promise.resolve(null),
        },
      );
      const texto = JSON.stringify(inv);
      expect(texto).not.toMatch(/lat|lon/i);
      expect(texto).not.toContain(EQUIPO);
    });

    it('con un proveedor de pago no se muestra la advertencia de privacidad', async () => {
      const { proveedor } = proveedorGuion(
        [{ texto: 'Respuesta.', llamadas: [], crudo: null }],
        false,
      );
      const r = await asistente(proveedor).svc.conversar({ equipo: EQUIPO }, [
        { rol: 'usuario', texto: 'Hola' },
      ]);
      expect(r.privacidad).toBeNull();
    });
  });

  describe('CP-064 · el chat pide las cifras de la pantalla y no sale del equipo', () => {
    it('ejecuta la herramienta, le devuelve el resultado al modelo y responde con los nombres reales', async () => {
      const { proveedor, peticiones } = proveedorGuion([
        {
          texto: '',
          // Aunque el modelo pida otro equipo, la herramienta no tiene ese parámetro.
          llamadas: [
            {
              id: 'c1',
              nombre: 'resumen_exposicion',
              argumentos: { gas: 'SO2', equipo: 'OTRO' },
            },
          ],
          crudo: { role: 'model', parts: [] },
        },
        {
          texto: 'En EQUIPO-1 el pico fue de 6,6 ppm a las 06:39.',
          llamadas: [],
          crudo: null,
        },
      ]);
      const { svc, analisisDatos } = asistente(proveedor);
      const r = await svc.conversar({ equipo: EQUIPO, gas: 'SO2' }, [
        { rol: 'usuario', texto: `¿Cuál fue el pico del ${EQUIPO}?` },
      ]);

      expect(r).toMatchObject({
        motor: 'ia',
        modelo: 'qa-gemini',
        herramientas: ['resumen_exposicion'],
      });
      expect(r.texto).toBe(`En ${EQUIPO} el pico fue de 6,6 ppm a las 06:39.`);
      // Los gases salen del resultado por gas de la pantalla, del mismo
      // equipo y rango de la petición.
      expect(analisisDatos.estadoGases).toHaveBeenCalledTimes(1);
      expect(analisisDatos.estadoGases).toHaveBeenCalledWith({
        equipo: EQUIPO,
        desde: undefined,
        hasta: undefined,
      });

      // La pregunta salió sin el número de serie que escribió la persona.
      const pregunta = peticiones[0].turnos[0] as { texto: string };
      expect(pregunta.texto).not.toContain(EQUIPO);
      expect(pregunta.texto).toContain('EQUIPO-1');
      // La segunda vuelta lleva los hechos de exposición del gas, con seudónimo.
      const resultado = peticiones[1].turnos[2] as {
        rol: string;
        resultados: Array<{ resultado: { equipo: string; gas: string } }>;
      };
      expect(resultado.rol).toBe('herramientas');
      expect(resultado.resultados[0].resultado.gas).toBe('SO2');
      expect(resultado.resultados[0].resultado.equipo).toBe('EQUIPO-1');
      expect(JSON.stringify(peticiones)).not.toContain(DESTINATARIO);
      expect(JSON.stringify(peticiones)).not.toContain(MONITORISTA);
      expect(JSON.stringify(peticiones)).not.toContain('Fuga en la línea');
    });

    it('solo ofrece las herramientas de lo que está en pantalla', () => {
      expect(declararHerramientas(['SO2']).map((h) => h.nombre)).toEqual([
        'inventario',
        'resumen_exposicion',
      ]);
    });

    it('un gas sin lecturas o una herramienta inexistente vuelven como error para que el modelo lo explique', async () => {
      const ctx = {
        equipo: EQUIPO,
        desde: null,
        hasta: null,
        gases,
        seudonimos: new Seudonimos(),
        resumenExposicion: () => Promise.resolve(null),
      };
      const sinGas = (await ejecutarHerramienta(
        'resumen_exposicion',
        { gas: 'CO' },
        ctx,
      )) as { error: string };
      expect(sinGas.error).toMatch(/No hay lecturas/);
      // Una herramienta del motor retirado ya no existe.
      for (const nombre of ['perfil_horario', 'borrar_lecturas']) {
        const r = (await ejecutarHerramienta(nombre, {}, ctx)) as {
          error: string;
        };
        expect(r.error).toMatch(/no está disponible/);
      }
    });

    it('si el modelo no deja de pedir herramientas, se corta a las 5 vueltas', async () => {
      const { proveedor, peticiones } = proveedorGuion([
        {
          texto: '',
          llamadas: [{ nombre: 'inventario', argumentos: {} }],
          crudo: null,
        },
      ]);
      const r = await asistente(proveedor).svc.conversar({ equipo: EQUIPO }, [
        { rol: 'usuario', texto: '¿Todo?' },
      ]);
      expect(peticiones).toHaveLength(5);
      expect(r.texto).toMatch(/más consultas de las permitidas/);
    });

    it('un 429 a mitad de la conversación responde el motor de reglas y lo avisa', async () => {
      const { proveedor } = proveedorGuion([
        new ErrorProveedorIA('Gemini 429', 'limite', null),
      ]);
      const r = await asistente(proveedor).svc.conversar(
        { equipo: EQUIPO, gas: 'SO2' },
        [{ rol: 'usuario', texto: '¿Y el pico?' }],
      );
      expect(r.motor).toBe('reglas');
      expect(r.aviso).toMatch(/muchas consultas/);
      expect(r.texto).toMatch(/^No puedo responder esa pregunta sin la IA/);
      // El límite por minuto pasa: la pantalla ofrece volver a preguntar.
      expect(r.reintentable).toBe(true);
    });

    it('una clave inválida no se ofrece reintentar: esperar no la arregla', async () => {
      const { proveedor } = proveedorGuion([
        new ErrorProveedorIA('Gemini 403', 'autenticacion'),
      ]);
      const r = await asistente(proveedor).svc.conversar(
        { equipo: EQUIPO, gas: 'SO2' },
        [{ rol: 'usuario', texto: '¿Y el pico?' }],
      );
      expect(r.motor).toBe('reglas');
      expect(r.reintentable).toBe(false);
    });
  });

  describe('Chat conversacional · respuestas rápidas que propone la IA', () => {
    it('la línea SUGERENCIAS sale del texto y llega como atajos, con los nombres reales', async () => {
      const { proveedor } = proveedorGuion([
        {
          texto:
            'Sí, EQUIPO-1 se mantuvo estable.\nSUGERENCIAS: ¿Y el pico? | Redacta el aviso para PERSONA-1 | ¿Y el pico?',
          llamadas: [],
          crudo: null,
        },
      ]);
      const r = await asistente(proveedor).svc.conversar(
        { equipo: EQUIPO, gas: 'SO2' },
        [{ rol: 'usuario', texto: '¿el equipo es estable?' }],
        actorSeguridad,
      );
      expect(r.texto).toBe(`Sí, ${EQUIPO} se mantuvo estable.`);
      expect(r.sugerencias).toEqual([
        '¿Y el pico?',
        `Redacta el aviso para ${DESTINATARIO}`,
      ]);
      expect(r.reintentable).toBe(false);
    });

    it('sin la línea la respuesta sale igual, sin atajos; con markdown también se reconoce', () => {
      expect(separarSugerencias('Hola.')).toEqual({
        texto: 'Hola.',
        sugerencias: [],
      });
      expect(
        separarSugerencias('Listo.\n\n**Sugerencias:** a | b | c | d'),
      ).toEqual({ texto: 'Listo.', sugerencias: ['a', 'b', 'c'] });
    });

    it('la etiqueta sola y las sugerencias debajo, o en lista, también son atajos', () => {
      // Lo que devolvió Gemini el 2026-10-16.
      expect(
        separarSugerencias(
          'El O2 registró un pico máximo de 20.8 %vol.\n\nSUGERENCIAS:\n¿Cuál fue el promedio del O2? | ¿Hubo alguna alarma por O2? | ¿En qué zona ocurrió el mínimo de O2?',
        ),
      ).toEqual({
        texto: 'El O2 registró un pico máximo de 20.8 %vol.',
        sugerencias: [
          '¿Cuál fue el promedio del O2?',
          '¿Hubo alguna alarma por O2?',
          '¿En qué zona ocurrió el mínimo de O2?',
        ],
      });
      expect(
        separarSugerencias(
          'Listo.\nSugerencias:\n- ¿Y el CO?\n2. Hubo 5 alarmas?\n',
        ),
      ).toEqual({
        texto: 'Listo.',
        sugerencias: ['¿Y el CO?', 'Hubo 5 alarmas?'],
      });
    });

    it.each([
      'quien es matias leon pastuzo',
      'Hola, dame una receta de ceviche',
      '¿Quién es Máximo Torres?',
      '¿Y?',
    ])('responde localmente si la última pregunta carece de un tema del monitoreo: %s', async (texto) => {
      const { proveedor, peticiones } = proveedorGuion([]);
      const { svc, analisisDatos } = asistente(proveedor);
      const r = await svc.conversar({ equipo: EQUIPO, gas: 'SO2' }, [
        { rol: 'usuario', texto: '¿El equipo es estable?' },
        { rol: 'asistente', texto: 'Sí.' },
        { rol: 'usuario', texto },
      ], actorSeguridad);

      expect(r).toMatchObject({
        motor: 'reglas',
        texto: expect.stringContaining('monitoreo de gases de este equipo'),
        herramientas: [],
        reintentable: false,
      });
      expect(peticiones).toHaveLength(0);
      expect(analisisDatos.estadoGases).not.toHaveBeenCalled();
      expect(analisisDatos.seguridad).not.toHaveBeenCalled();
    });

    it('envía solo el tema reconocido y el gas pedido, aunque esté abierto otro gas', async () => {
      const { proveedor, peticiones } = proveedorGuion([
        {
          texto: 'Solo veo los datos de este equipo.',
          llamadas: [],
          crudo: null,
        },
      ]);
      await asistente(proveedor).svc.conversar({ equipo: EQUIPO, gas: 'SO2' }, [
        { rol: 'usuario', texto: '¿El equipo es estable?' },
        { rol: 'asistente', texto: 'Sí.' },
        { rol: 'usuario', texto: '¿Cómo salió el H2S frente a la norma?' },
      ]);
      expect(peticiones[0].sistema).toMatch(/FUERA DE TEMA/);
      expect(peticiones[0].sistema).toMatch(/No recibes texto libre ni historial/);
      // El texto libre y las respuestas anteriores nunca viajan al proveedor.
      expect(peticiones[0].turnos).toHaveLength(1);
      expect(peticiones[0].turnos[0]).toMatchObject({
        texto: expect.stringContaining('Tema solicitado: límites, gas solicitado: H2S.'),
      });
      expect(JSON.stringify(peticiones[0])).not.toContain('Cómo salió');
      expect(JSON.stringify(peticiones[0])).not.toContain('Sí.');
    });
  });

  describe('Gemini saturado (503) · reintenta y pasa al modelo de respaldo', () => {
    const r503 = { status: 503, body: { error: { status: 'UNAVAILABLE' } } };
    const ok = (texto: string) => ({
      body: {
        candidates: [
          {
            content: { role: 'model', parts: [{ text: texto }] },
            finishReason: 'STOP',
          },
        ],
      },
    });
    const sinEspera = () => Promise.resolve();

    it('un 503 pasajero se reintenta en el mismo modelo', async () => {
      const { fn, pedidos } = fetchFalso([r503, ok('hola')]);
      const r = await new ProveedorGemini('k', 'm', true, fn, {
        reintentos: 1,
        esperar: sinEspera,
      }).generar({ sistema: 's', turnos: [] });
      expect(r.texto).toBe('hola');
      expect(pedidos.map((p) => p.url)).toEqual([
        expect.stringContaining('/m:generateContent'),
        expect.stringContaining('/m:generateContent'),
      ]);
    });

    it('si el principal sigue saturado responde el de respaldo, y se queda en él un rato', async () => {
      const { fn, pedidos } = fetchFalso([
        r503,
        r503,
        ok('desde respaldo'),
        ok('otra vez'),
      ]);
      const g = new ProveedorGemini('k', 'm', true, fn, {
        reintentos: 1,
        respaldo: ['r'],
        esperar: sinEspera,
      });
      const r = await g.generar({ sistema: 's', turnos: [] });
      expect(r).toMatchObject({ texto: 'desde respaldo', modelo: 'r' });
      await g.generar({ sistema: 's', turnos: [] });
      expect(pedidos[3].url).toContain('/r:generateContent');
    });

    it('sin tiempo antes del plazo no reintenta: el asistente cae a reglas antes de que corte el proxy', async () => {
      const { fn, pedidos } = fetchFalso([r503, ok('tarde')]);
      await expect(
        new ProveedorGemini('k', 'm', true, fn, {
          reintentos: 1,
          respaldo: ['r'],
          esperar: sinEspera,
        }).generar({ sistema: 's', turnos: [], plazo: Date.now() + 1_000 }),
      ).rejects.toMatchObject({ tipo: 'servicio' });
      expect(pedidos).toHaveLength(1);
    });

    it('una clave mala no se reintenta ni cambia de modelo', async () => {
      const { fn, pedidos } = fetchFalso([
        { status: 403, body: { error: { status: 'PERMISSION_DENIED' } } },
      ]);
      await expect(
        new ProveedorGemini('k', 'm', true, fn, {
          reintentos: 2,
          respaldo: ['r'],
          esperar: sinEspera,
        }).generar({ sistema: 's', turnos: [] }),
      ).rejects.toMatchObject({ tipo: 'autenticacion' });
      expect(pedidos).toHaveLength(1);
    });

    it('el entorno arma el respaldo por defecto, uno propio o ninguno', () => {
      const entorno = (v: Record<string, string>) => (k: string) => v[k];
      const respaldo = (v: Record<string, string>) =>
        (
          crearProveedorIA(
            entorno({ GEMINI_API_KEY: 'k', ...v }),
          ) as unknown as {
            opciones: { respaldo: string[] };
          }
        ).opciones.respaldo;
      expect(respaldo({})).toEqual([
        'gemini-3.5-flash',
        'gemini-flash-lite-latest',
      ]);
      expect(respaldo({ GEMINI_MODELOS_RESPALDO: 'a, b' })).toEqual(['a', 'b']);
      expect(respaldo({ GEMINI_MODELOS_RESPALDO: 'ninguno' })).toEqual([]);
    });

    it('sin proveedor el chat no llama a nadie y dice que falta la clave', async () => {
      const spy = jest.spyOn(globalThis, 'fetch');
      const r = await asistente(null).svc.conversar(
        { equipo: EQUIPO, gas: 'SO2' },
        [{ rol: 'usuario', texto: '¿Y el pico?' }],
      );
      expect(r.motor).toBe('reglas');
      expect(r.aviso).toMatch(/GEMINI_API_KEY/);
      expect(spy).not.toHaveBeenCalled();
      spy.mockRestore();
    });
  });

  describe('Respaldo con Groq · otra IA responde cuando Gemini llega a su límite', () => {
    const groq = (fn: FetchIA) =>
      new ProveedorOpenAI(
        'groq',
        'https://groq.test/v1',
        'gk',
        'gpt-oss',
        true,
        fn,
      );

    it('Groq recibe el historial en formato OpenAI y devuelve las llamadas a herramientas', async () => {
      const { fn, pedidos } = fetchFalso([
        {
          body: {
            choices: [
              {
                message: {
                  content: null,
                  tool_calls: [
                    {
                      id: 't1',
                      type: 'function',
                      function: {
                        name: 'resumen_exposicion',
                        arguments: '{"gas":"SO2"}',
                      },
                    },
                  ],
                },
                finish_reason: 'tool_calls',
              },
            ],
          },
        },
      ]);
      const r = await groq(fn).generar({
        sistema: 'sis',
        turnos: [{ rol: 'usuario', texto: 'hola' }],
        herramientas: [
          {
            nombre: 'resumen_exposicion',
            descripcion: 'd',
            parametros: { type: 'object' },
          },
        ],
      });
      expect(r.llamadas).toEqual([
        { id: 't1', nombre: 'resumen_exposicion', argumentos: { gas: 'SO2' } },
      ]);
      expect(r.modelo).toBe('gpt-oss');
      expect(pedidos[0].url).toBe('https://groq.test/v1/chat/completions');
      expect(pedidos[0].headers.authorization).toBe('Bearer gk');
    });

    it('las llamadas sin id (como las deja Gemini) se emparejan con su resultado por posición', () => {
      const m = mensajesOpenAI('s', [
        { rol: 'usuario', texto: 'q' },
        {
          rol: 'modelo',
          texto: '',
          llamadas: [{ nombre: 'inventario', argumentos: {} }],
          crudo: { role: 'model' },
        },
        {
          rol: 'herramientas',
          resultados: [{ nombre: 'inventario', resultado: { gases: [] } }],
        },
      ]);
      expect(m[2]).toMatchObject({
        role: 'assistant',
        tool_calls: [{ id: 'llamada-1-0' }],
      });
      expect(m[3]).toEqual({
        role: 'tool',
        tool_call_id: 'llamada-1-0',
        content: '{"gases":[]}',
      });
    });

    it.each([
      [429, 'limite'],
      [401, 'autenticacion'],
      [503, 'servicio'],
      [400, 'respuesta'],
    ])('Groq %i → %s', async (status, tipo) => {
      const { fn } = fetchFalso([{ status, body: { error: {} } }]);
      await expect(
        groq(fn).generar({ sistema: 's', turnos: [] }),
      ).rejects.toMatchObject({ tipo });
    });

    it('un 429 por tokens por minuto que pide esperar pocos segundos se espera y se reintenta', async () => {
      const esperas: number[] = [];
      const { fn, pedidos } = fetchFalso([
        {
          status: 429,
          body: {
            error: {
              message: 'Rate limit reached (TPM). Please try again in 4.74s.',
            },
          },
        },
        {
          body: {
            choices: [{ message: { content: 'Ya.' }, finish_reason: 'stop' }],
          },
        },
      ]);
      const r = await new ProveedorOpenAI(
        'groq',
        'https://groq.test/v1',
        'gk',
        'gpt-oss',
        true,
        fn,
        (ms) => {
          esperas.push(ms);
          return Promise.resolve();
        },
      ).generar({ sistema: 's', turnos: [], plazo: Date.now() + 40_000 });
      expect(r.texto).toBe('Ya.');
      expect(esperas).toEqual([5000]);
      expect(pedidos).toHaveLength(2);
    });

    it('si el modelo nombra mal una herramienta (tool_use_failed) se vuelve a generar', async () => {
      const malNombre = {
        status: 400,
        body: {
          error: {
            code: 'tool_use_failed',
            message: "attempted to call tool 'quality_sensor'",
          },
        },
      };
      const { fn, pedidos } = fetchFalso([
        malNombre,
        {
          body: {
            choices: [
              { message: { content: 'Estable.' }, finish_reason: 'stop' },
            ],
          },
        },
      ]);
      const r = await groq(fn).generar({ sistema: 's', turnos: [] });
      expect(r.texto).toBe('Estable.');
      expect(pedidos).toHaveLength(2);
    });

    const fijo = (
      nombre: 'gemini' | 'groq',
      guion: Array<RespuestaIA | Error>,
    ) => {
      const recibidos: PeticionIA[] = [];
      const p: ProveedorIA = {
        nombre,
        modelo: `${nombre}-m`,
        usaDatosParaMejorar: nombre === 'gemini',
        generar: (pet) => {
          recibidos.push(pet);
          const r = guion.shift()!;
          return r instanceof Error ? Promise.reject(r) : Promise.resolve(r);
        },
      };
      return { p, recibidos };
    };

    it('si Gemini da 429 responde Groq, y la siguiente vuelta va directo a Groq', async () => {
      const gemini = fijo('gemini', [
        new ErrorProveedorIA('429', 'limite', 30),
      ]);
      const groqP = fijo('groq', [
        {
          texto: '',
          llamadas: [{ id: 'a', nombre: 'inventario', argumentos: {} }],
          crudo: null,
        },
        { texto: 'listo', llamadas: [], crudo: null },
      ]);
      const cadena = new ProveedorEnCadena([gemini.p, groqP.p]);
      const r1 = await cadena.generar({ sistema: 's', turnos: [] });
      expect(r1.modelo).toBe('groq-m');
      const r2 = await cadena.generar({
        sistema: 's',
        turnos: [
          { rol: 'modelo', texto: '', llamadas: r1.llamadas, crudo: r1.crudo },
        ],
      });
      expect(r2.texto).toBe('listo');
      expect(gemini.recibidos).toHaveLength(1);
      expect(cadena.nombre).toBe('gemini');
      expect(cadena.usaDatosParaMejorar).toBe(true);
    });

    it('el turno nativo de Gemini no le llega a Groq', async () => {
      const gemini = fijo('gemini', [
        {
          texto: '',
          llamadas: [],
          crudo: { role: 'model', parts: [{ thoughtSignature: 'x' }] },
        },
        new ErrorProveedorIA('503', 'servicio'),
      ]);
      const groqP = fijo('groq', [{ texto: 'ok', llamadas: [], crudo: null }]);
      const cadena = new ProveedorEnCadena([gemini.p, groqP.p]);
      const r1 = await cadena.generar({ sistema: 's', turnos: [] });
      await cadena.generar({
        sistema: 's',
        turnos: [{ rol: 'modelo', texto: 'a', crudo: r1.crudo }],
      });
      // Gemini recibió su propio crudo; Groq, el turno sin él.
      expect(
        (gemini.recibidos[1].turnos[0] as { crudo: unknown }).crudo,
      ).toEqual({
        role: 'model',
        parts: [{ thoughtSignature: 'x' }],
      });
      expect(
        (groqP.recibidos[0].turnos[0] as { crudo: unknown }).crudo,
      ).toBeUndefined();
    });

    it('si fallan todos sale el último error y el chat responde por reglas, con reintento', async () => {
      const cadena = new ProveedorEnCadena([
        fijo('gemini', [new ErrorProveedorIA('503', 'servicio')]).p,
        fijo('groq', [new ErrorProveedorIA('429', 'limite', null)]).p,
      ]);
      const r = await asistente(cadena).svc.conversar(
        { equipo: EQUIPO, gas: 'SO2' },
        [{ rol: 'usuario', texto: '¿Y el pico?' }],
      );
      expect(r.motor).toBe('reglas');
      expect(r.aviso).toMatch(/muchas consultas/);
      expect(r.reintentable).toBe(true);
    });

    it('el entorno arma la cadena: Gemini principal y Groq de respaldo si tiene clave', () => {
      const entorno = (v: Record<string, string>) => (k: string) => v[k];
      const p = crearProveedorIA(
        entorno({ GEMINI_API_KEY: 'g', GROQ_API_KEY: 'q' }),
      )!;
      expect(p).toBeInstanceOf(ProveedorEnCadena);
      expect((p as ProveedorEnCadena).describir()).toBe(
        'gemini (gemini-3.5-flash-lite) → groq (openai/gpt-oss-120b)',
      );
      expect(
        crearProveedorIA(
          entorno({
            GEMINI_API_KEY: 'g',
            GROQ_API_KEY: 'q',
            IA_RESPALDO: 'ninguno',
          }),
        ),
      ).toBeInstanceOf(ProveedorGemini);
      expect(crearProveedorIA(entorno({ GROQ_API_KEY: 'q' }))!.nombre).toBe(
        'groq',
      );
      // En producción el plan gratuito de Groq tampoco entra sin aceptarlo.
      expect(
        crearProveedorIA(
          entorno({
            GEMINI_API_KEY: 'g',
            GEMINI_NIVEL_PAGO: 'true',
            GROQ_API_KEY: 'q',
            NODE_ENV: 'production',
          }),
        ),
      ).toBeInstanceOf(ProveedorGemini);
    });
  });

  describe('Límite agotado · la persona entiende qué pasó y cuándo vuelve la IA', () => {
    it('distingue el límite por minuto del límite por día en lo que dicen Gemini y Groq', () => {
      expect(
        alcanceDelLimite(
          '{"quotaId":"GenerateRequestsPerDayPerProjectPerModel-FreeTier"}',
        ),
      ).toBe('dia');
      expect(
        alcanceDelLimite(
          '{"quotaId":"GenerateRequestsPerMinutePerProjectPerModel-FreeTier"}',
        ),
      ).toBe('minuto');
      expect(
        alcanceDelLimite(
          'Rate limit reached on tokens per day (TPD): Limit 200000',
        ),
      ).toBe('dia');
      expect(
        alcanceDelLimite(
          'Rate limit reached on tokens per minute (TPM): Limit 8000',
        ),
      ).toBe('minuto');
      expect(alcanceDelLimite('Quota exceeded')).toBeNull();
    });

    it('Gemini guarda el alcance que trae el 429', async () => {
      const { fn } = fetchFalso([
        {
          status: 429,
          body: {
            error: {
              status: 'RESOURCE_EXHAUSTED',
              details: [
                {
                  '@type': 'type.googleapis.com/google.rpc.QuotaFailure',
                  violations: [
                    {
                      quotaId:
                        'GenerateRequestsPerDayPerProjectPerModel-FreeTier',
                    },
                  ],
                },
              ],
            },
          },
        },
      ]);
      await expect(
        new ProveedorGemini('k', 'm', true, fn).generar({
          sistema: 's',
          turnos: [],
        }),
      ).rejects.toMatchObject({ tipo: 'limite', alcance: 'dia' });
    });

    it('si un modelo de Gemini agotó su cuota pasa directo al siguiente, sin reintentarlo', async () => {
      const { fn, pedidos } = fetchFalso([
        {
          status: 429,
          body: { error: { status: 'RESOURCE_EXHAUSTED', message: 'per day' } },
        },
        {
          body: {
            candidates: [
              {
                content: { role: 'model', parts: [{ text: 'ok' }] },
                finishReason: 'STOP',
              },
            ],
          },
        },
      ]);
      const r = await new ProveedorGemini('k', 'm', true, fn, {
        reintentos: 1,
        respaldo: ['r'],
        esperar: () => Promise.resolve(),
      }).generar({ sistema: 's', turnos: [] });
      expect(r.modelo).toBe('r');
      expect(pedidos).toHaveLength(2);
    });

    it('con la cuota del día agotada en todas: lo dice, avisa que vuelve mañana y no ofrece reintentar', async () => {
      const { proveedor } = proveedorGuion([
        new ErrorProveedorIA('429 TPD', 'limite', null, 'dia'),
      ]);
      const r = await asistente(proveedor).svc.conversar(
        { equipo: EQUIPO, gas: 'SO2' },
        [{ rol: 'usuario', texto: '¿Y el pico?' }],
      );
      expect(r.motor).toBe('reglas');
      expect(r.aviso).toMatch(/Se agotaron las consultas a la IA de hoy/);
      expect(r.aviso).not.toMatch(/proveedor|motor de reglas/);
      expect(r.texto).toMatch(/Mañana podré volver a responder/);
      expect(r.reintentable).toBe(false);
    });

    it('el resumen también lo dice y sale completo, hecho automáticamente', async () => {
      const { proveedor } = proveedorGuion([
        new ErrorProveedorIA('429', 'limite', null, 'dia'),
      ]);
      const a = await asistente(proveedor).svc.analizar(
        { equipo: EQUIPO, gas: 'SO2' },
        { refrescar: true },
      );
      expect(a.motor).toBe('reglas');
      expect(a.aviso).toMatch(
        /Se agotaron las consultas a la IA de hoy.*resumen automático/,
      );
      expect(a.recomendaciones.length).toBeGreaterThan(0);
    });

    it('si Gemini agotó el día pero a Groq solo le falta el minuto, se ofrece reintentar en segundos', async () => {
      const falla = (
        nombre: 'gemini' | 'groq',
        e: ErrorProveedorIA,
      ): ProveedorIA => ({
        nombre,
        modelo: nombre,
        usaDatosParaMejorar: true,
        generar: () => Promise.reject(e),
      });
      const cadena = new ProveedorEnCadena([
        falla('gemini', new ErrorProveedorIA('429 día', 'limite', null, 'dia')),
        falla('groq', new ErrorProveedorIA('429 TPM', 'limite', 8, 'minuto')),
      ]);
      const r = await asistente(cadena).svc.conversar(
        { equipo: EQUIPO, gas: 'SO2' },
        [{ rol: 'usuario', texto: '¿Y el pico?' }],
      );
      expect(r.aviso).toMatch(/muchas consultas.*unos 8 s/);
      expect(r.reintentable).toBe(true);
    });
  });

  /**
   * HT-87 (SIG-731). Blackline no escribe "alarm" en sus eventos: el cruce del
   * O₂ del 3571044063 el 2026-08-24 llega como "High threshold detected" a las
   * 06:39:14 y "Peak reading" a las 06:39:24 y 06:39:28 (las filas del Device
   * Log de `analisis-datos.parser.spec.ts`). Con el filtro `/alarm/i` el
   * asistente decía cero alarmas.
   */
  describe('SIG-754 · el asistente cuenta las alarmas que registró el Blackline', () => {
    const ev = (
      hora: string,
      evento: string,
      valor: number,
      esPrueba = false,
    ) => ({
      t: `2026-08-24T${hora}`,
      evento,
      valor,
      esPrueba,
    });
    const serieO2 = (eventos: Serie['eventos']) =>
      ({
        ...serie,
        gas: 'O2',
        unidad: '%vol',
        umbral: {
          limiteInferior: 19.5,
          limiteSuperior: 23.5,
          stel: null,
          twa: null,
        },
        exposicion: {
          ...serie.exposicion,
          stel: null,
          twa: null,
          aplicaExposicion: false,
        },
        eventos,
      }) as unknown as Serie;
    const MUESTRA = [
      ev('05:57:10', 'Secondary mode peak reading', 20.8),
      ev('05:59:06', 'Gas bump', 18.9, true),
      ev('06:39:14', 'High threshold detected', 19.5),
      ev('06:39:24', 'Peak reading', 19.5),
      ev('06:39:28', 'Peak reading', 19.6),
    ];

    it('con la muestra 3571044063, cuenta la alarma de O₂ de las 06:39:14', () => {
      const h = construirHechos(serieO2(MUESTRA));
      expect(h.alarmas.total).toBe(1);
      expect(h.alarmas.detalle).toEqual([
        {
          hora: '2026-08-24T06:39:14',
          evento: 'High threshold detected',
          valor: 19.5,
          sentido: 'bajo el limite inferior',
        },
      ]);
      // El bump es prueba del equipo: se cuenta aparte, no como alarma.
      expect(h.alarmas.pruebas).toBe(1);
    });

    it('el detectado y sus picos son un solo episodio; dos cruces separados son dos', () => {
      const h = construirHechos(
        serieO2([
          ...MUESTRA,
          ev('06:39:30', 'High threshold ended', 19.6),
          ev('07:10:02', 'Low threshold detected', 19.4),
        ]),
      );
      expect(h.alarmas.total).toBe(2);
      expect(h.alarmas.detalle.map((a) => a.hora)).toEqual([
        '2026-08-24T06:39:14',
        '2026-08-24T07:10:02',
      ]);
    });

    it('un "Peak reading" solo también es alarma; el fin del umbral y el estado del equipo no', () => {
      const soloPico = construirHechos(
        serieO2([ev('06:39:24', 'Peak reading', 19.5)]),
      );
      expect(soloPico.alarmas.total).toBe(1);
      const ruido = construirHechos(
        serieO2([
          ev('06:39:28', 'High threshold ended', 19.6),
          ev('06:40:00', 'Device status', 20.8),
        ]),
      );
      expect(ruido.alarmas.total).toBe(0);
    });

    it('el evento que Blackline repite en los otros sensores no es alarma de esos gases', () => {
      // La misma jornada importada: a las 06:39:14 el H₂S trae el evento del O₂ con 0 ppm.
      const h2s = construirHechos({
        ...serie,
        gas: 'H2S',
        umbral: { limiteInferior: null, limiteSuperior: 10, stel: 15, twa: 10 },
        eventos: [
          ev('05:57:10', 'Secondary mode peak reading', 0),
          ev('06:39:14', 'High threshold detected', 0),
          ev('06:39:28', 'Peak reading', 0),
        ],
      } as unknown as Serie);
      expect(h2s.alarmas.total).toBe(0);
    });
  });
});
