/**
 * QA de HT-90 · Privacidad en el asistente IA (2026-10-23).
 *
 * Criterios de aceptación:
 *   CA1  Ningún nombre de persona se envía al proveedor de IA.
 *   CA2  Un programa con la IA deshabilitada usa solo el motor de reglas.
 * Procedimiento:
 *   P1   Reemplazar acompañantes y destinatarios por roles o identificadores.
 *   P2   Filtrar o recortar las justificaciones libres.
 *   P3   Configuración por programa para habilitar o deshabilitar la IA.
 *
 * Sin red ni clave: un proveedor guionizado guarda cada petición y la prueba
 * busca los nombres en todo lo que el servicio le entregó (sistema, turnos y
 * resultados de herramientas). Va sin `CP-nnn` en los títulos a propósito: no
 * firma ningún caso del libro hasta que se registren.
 */
import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';
import { Logger } from '@nestjs/common';
import {
  AnalisisDatosAsistenteService,
  construirHechos,
  seudonimizarHechos,
} from './asistente/analisis-datos-asistente.service';
import type {
  EstadoGas,
  JornadaSeguridad,
  Serie,
} from './analisis-datos.service';
import type { PeticionIA, ProveedorIA, RespuestaIA } from './asistente/ia/proveedor-ia';
import { Seudonimos } from './asistente/ia/seudonimos';

beforeAll(() => {
  Logger.overrideLogger(['error']);
});

const EQUIPO = '3571044063';
const DESTINATARIO = 'Juan Pérez';
const MONITORISTA = 'Ana Quispe';
const ACOMPANANTE = 'Luis Mamani';
const actorSeguridad = { rolNombre: 'administrador', permisos: ['campo:gases_configurar'] };
const dbPrograma = (iaHabilitada: boolean) => ({
  select: () => ({ from: () => ({ where: () => ({ limit: () => Promise.resolve([{ iaHabilitada }]) }) }) }),
});

function proveedorGuion(guion: Array<RespuestaIA | Error>) {
  const peticiones: PeticionIA[] = [];
  const proveedor: ProveedorIA = {
    nombre: 'gemini',
    modelo: 'qa-gemini',
    usaDatosParaMejorar: true,
    generar: (p) => {
      peticiones.push(JSON.parse(JSON.stringify(p)) as PeticionIA);
      const r = guion.length > 1 ? guion.shift()! : guion[0];
      return r instanceof Error ? Promise.reject(r) : Promise.resolve(r);
    },
  };
  return { proveedor, peticiones };
}

const analisisJson = JSON.stringify({
  riesgo: 'alto',
  resumen: 'EQUIPO-1 cruzó la alarma alta.',
  hallazgos: ['Pico de 6,6 ppm.'],
  recomendaciones: [
    { prioridad: 'alta', titulo: 'Avisar', detalle: 'Avisar a PERSONA-1.' },
  ],
  decision: 'Comunicar a PERSONA-1.',
});
const respuestaAnalisis = (): RespuestaIA => ({
  texto: analisisJson,
  llamadas: [],
  crudo: null,
});

function serieCon(justificacion: string | null): Serie {
  return {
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
        justificacion,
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
}

function jornadasCon(
  registro: Partial<Record<string, unknown>> = {},
): JornadaSeguridad[] {
  return [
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
        horaInicio: '06:00',
        horaFin: '07:00',
        monitorista: MONITORISTA,
        acompanante: ACOMPANANTE,
        evacuacion: true,
        evacuacionHora: '06:40',
        comunicadoA: DESTINATARIO,
        comunicacionHora: '06:45',
        observaciones: `Observación de ${MONITORISTA}`,
        actualizadoEn: '2026-08-24T08:00:00Z',
        ...registro,
      },
    },
  ] as unknown as JornadaSeguridad[];
}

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

function asistente(
  proveedor: ProveedorIA | null,
  justificacion: string | null = null,
  registro = {},
) {
  const analisisDatos = {
    serie: () => Promise.resolve(serieCon(justificacion)),
    seguridad: () => Promise.resolve(jornadasCon(registro)),
    estadoGases: jest.fn(() => Promise.resolve(gases)),
    programaId: () => Promise.resolve('programa-qa'),
  };
  return new AnalisisDatosAsistenteService(
    analisisDatos as never,
    dbPrograma(true) as never,
    proveedor,
  );
}

/** Todo lo que el servicio le entregó al proveedor, como un solo texto. */
const enviado = (peticiones: PeticionIA[]) => JSON.stringify(peticiones);

async function analizarYMirar(justificacion: string | null, registro = {}) {
  const { proveedor, peticiones } = proveedorGuion([respuestaAnalisis()]);
  await asistente(proveedor, justificacion, registro).analizar(
    { equipo: EQUIPO, gas: 'SO2' },
    { refrescar: true, actor: actorSeguridad },
  );
  return enviado(peticiones);
}

describe('QA · HT-90 privacidad en el asistente IA', () => {
  describe('CA1 · ningún nombre de persona llega al proveedor (flujo normal)', () => {
    it('análisis: destinatario, monitorista, acompañante y observaciones no salen', async () => {
      const texto = await analizarYMirar(null);
      for (const nombre of [
        DESTINATARIO,
        MONITORISTA,
        ACOMPANANTE,
        'Quispe',
        'Mamani',
        'Pérez',
      ]) {
        expect(texto).not.toContain(nombre);
      }
      expect(texto).not.toContain(EQUIPO);
      expect(texto).toContain('PERSONA-1');
    });

    it('el destinatario sale como rol estable: el mismo nombre es siempre la misma PERSONA-n', () => {
      const s = new Seudonimos();
      const h = seudonimizarHechos(
        construirHechos(serieCon(null), jornadasCon()),
        s,
      );
      expect(h.comunicacion.destinatariosUsados).toEqual(['PERSONA-1']);
      expect(h.comunicacion.jornadas[0].comunicadoA).toBe('PERSONA-1');
      expect(h.comunicacion.jornadas[0].monitorista).toBeNull();
      expect(h.comunicacion.jornadas[0].acompanante).toBeNull();
      expect(s.ocultar(`ANA QUISPE, Ana y Luis`)).toBe('PERSONA-2, PERSONA-2 y PERSONA-3');
    });

    it('chat: hechos de la herramienta y contexto salen con seudónimos', async () => {
      const llamada = {
        id: 'c1',
        nombre: 'resumen_exposicion',
        argumentos: { gas: 'SO2' },
      };
      const { proveedor, peticiones } = proveedorGuion([
        { texto: '', llamadas: [llamada], crudo: null },
        { texto: 'Se avisó a PERSONA-1.', llamadas: [], crudo: null },
      ]);
      const r = await asistente(proveedor).conversar(
        { equipo: EQUIPO, gas: 'SO2' },
        [{ rol: 'usuario', texto: '¿A quién se comunicó?' }],
        actorSeguridad,
      );
      const texto = enviado(peticiones);
      for (const nombre of [DESTINATARIO, MONITORISTA, ACOMPANANTE, EQUIPO])
        expect(texto).not.toContain(nombre);
      expect(r.texto).toContain(DESTINATARIO);
    });

    it('chat: la persona escribe en su pregunta el nombre del destinatario → sale como PERSONA-1', async () => {
      const { proveedor, peticiones } = proveedorGuion([
        { texto: 'Sí.', llamadas: [], crudo: null },
      ]);
      await asistente(proveedor).conversar({ equipo: EQUIPO, gas: 'SO2' }, [
        { rol: 'usuario', texto: `¿${DESTINATARIO} recibió el aviso?` },
      ]);
      expect(enviado(peticiones)).not.toContain(DESTINATARIO);
    });
  });

  describe('CA1 · casos límite (errores y bordes)', () => {
    it(
      'justificación con el nombre del monitorista (solo figura en el registro)',
      async () => {
        const texto = await analizarYMirar(
          `La lectura la tomó ${MONITORISTA} junto a la válvula.`,
        );
        expect(texto).not.toContain(MONITORISTA);
      },
    );

    it('justificación con el nombre del acompañante', async () => {
      const texto = await analizarYMirar(
        `Estaba con ${ACOMPANANTE} en el sector 3.`,
      );
      expect(texto).not.toContain(ACOMPANANTE);
    });

    it(
      'justificación con el nombre en minúsculas o mayúsculas',
      async () => {
        const texto = await analizarYMirar(
          `avisó ${DESTINATARIO.toLowerCase()} y ${DESTINATARIO.toUpperCase()}.`,
        );
        expect(texto.toLowerCase()).not.toContain(DESTINATARIO.toLowerCase());
      },
    );

    it(
      'justificación con solo el nombre de pila del destinatario',
      async () => {
        const texto = await analizarYMirar('Se llamó a Juan de inmediato.');
        expect(texto).not.toMatch(/\bJuan\b/);
      },
    );

    it(
      'chat: la pregunta nombra al monitorista, que no se registró como seudónimo',
      async () => {
        const { proveedor, peticiones } = proveedorGuion([
          { texto: 'No tengo ese dato.', llamadas: [], crudo: null },
        ]);
        await asistente(proveedor).conversar({ equipo: EQUIPO, gas: 'SO2' }, [
          {
            rol: 'usuario',
            texto: `¿Cómo estuvo la exposición de ${MONITORISTA}?`,
          },
        ]);
        expect(enviado(peticiones)).not.toContain(MONITORISTA);
      },
    );

    it('destinatario con espacios sobrantes y mayúsculas distintas en la clave sigue siendo un solo seudónimo (control)', () => {
      const s = new Seudonimos();
      const a = s.de('Juan Pérez', 'PERSONA');
      const b = s.de('  juan pérez ', 'PERSONA');
      expect(a).toBe(b);
    });

    it('oculta nombres completos y de pila sin distinguir mayúsculas', () => {
      const s = new Seudonimos();
      s.de(DESTINATARIO, 'PERSONA');
      s.de(MONITORISTA, 'PERSONA');
      s.de(ACOMPANANTE, 'PERSONA');
      expect(s.ocultar('JUAN PÉREZ, juan pérez, Juan; ANA QUISPE, ana; LUIS MAMANI, Luis.'))
        .toBe('PERSONA-1, PERSONA-1, PERSONA-1; PERSONA-2, PERSONA-2; PERSONA-3, PERSONA-3.');
      expect(s.ocultar('Juanita y Análisis')).toBe('Juanita y Análisis');
    });
  });

  describe('P2 · justificaciones libres filtradas o recortadas', () => {
    // 2000 es el máximo que admite el API (GuardarJustificacionGasDto). El
    // filtro de DNI, teléfono o correo no se exige: ningún campo los guarda.
    it(
      'una justificación del largo máximo del API no viaja completa',
      async () => {
        const largo = 'x'.repeat(2000);
        const texto = await analizarYMirar(largo);
        expect(texto).not.toContain(largo);
      },
    );
  });

  describe('CA2 · programa con la IA deshabilitada usa solo reglas', () => {
    it('sin proveedor: no hay llamada saliente y responde el motor de reglas (control)', async () => {
      const a = await asistente(null).analizar(
        { equipo: EQUIPO, gas: 'SO2' },
        { refrescar: true },
      );
      expect(a.motor).toBe('reglas');
      expect(a.privacidad).toBeNull();
    });

    it(
      'existe una configuración por programa para habilitar o deshabilitar la IA',
      () => {
        const raiz = join(__dirname, '..', '..');
        const esquema = ['db/schema/proyectos.ts', 'db/schema/configuracion.ts']
          .map((f) => readFileSync(join(raiz, f), 'utf8'))
          .join('\n');
        expect(esquema).toMatch(
          /ia_habilitada|iaHabilitada|usa_ia|usaIa|ia_activa|iaActiva/,
        );
      },
    );

    it(
      'el asistente consulta esa configuración antes de llamar al proveedor',
      () => {
        const codigo = readFileSync(
          join(__dirname, 'asistente', 'analisis-datos-asistente.service.ts'),
          'utf8',
        );
        expect(codigo).toMatch(/iaHabilitada|ia_habilitada|usaIa|iaActiva/);
      },
    );

    it(
      'apagar la IA de un programa evita la llamada al proveedor',
      async () => {
        const { proveedor, peticiones } = proveedorGuion([respuestaAnalisis()]);
        const analisisDatos = {
          serie: () => Promise.resolve(serieCon(null)),
          seguridad: () => Promise.resolve(jornadasCon()),
          estadoGases: () => Promise.resolve(gases),
          programaId: () => Promise.resolve('programa-sin-ia'),
        };
        const svc = new AnalisisDatosAsistenteService(
          analisisDatos as never,
          dbPrograma(false) as never,
          proveedor,
        );
        const a = await svc.analizar(
          { equipo: EQUIPO, gas: 'SO2' },
          { refrescar: true },
        );
        expect(peticiones).toHaveLength(0);
        expect(a.motor).toBe('reglas');
      },
    );

    it('un programa con IA apagada no lee ni escribe la caché de análisis', async () => {
      const { proveedor, peticiones } = proveedorGuion([respuestaAnalisis()]);
      const select = jest.fn(() => ({ from: () => ({ where: () => ({ limit: () => Promise.resolve([{ iaHabilitada: false }]) }) }) }));
      const insert = jest.fn();
      const servicio = new AnalisisDatosAsistenteService(
        { serie: () => Promise.resolve(serieCon(null)), seguridad: () => Promise.resolve([]), programaId: () => Promise.resolve('programa-sin-ia') } as never,
        { select, insert } as never,
        proveedor,
      );
      const resultado = await servicio.analizar({ equipo: EQUIPO, gas: 'SO2' });
      expect(resultado.motor).toBe('reglas');
      expect(await servicio.analisisGuardado({ equipo: EQUIPO, gas: 'SO2' })).toBeNull();
      expect(select).toHaveBeenCalledTimes(2); // solo lee la configuración del programa
      expect(insert).not.toHaveBeenCalled();
      expect(peticiones).toHaveLength(0);
    });

    it(
      'hay una migración que agrega la configuración de IA por programa',
      () => {
        const dir = join(__dirname, '..', '..', '..', 'drizzle');
        let archivos: string[] = [];
        try {
          archivos = readdirSync(dir);
        } catch {
          /* sin carpeta: cuenta como ausente */
        }
        const conIa = archivos
          .filter((f) => /\.sql$/.test(f))
          .filter((f) =>
            /ia_habilitada|usa_ia|ia_activa/i.test(
              readFileSync(join(dir, f), 'utf8'),
            ),
          );
        expect(conIa.length).toBeGreaterThan(0);
      },
    );
  });
});
