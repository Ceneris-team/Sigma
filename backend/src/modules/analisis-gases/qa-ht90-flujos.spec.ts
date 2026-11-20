/* eslint-disable @typescript-eslint/unbound-method -- se leen los métodos del controlador solo para sus metadatos */
import { ExecutionContext, ForbiddenException, Logger } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AnalisisDatosController } from './analisis-datos.controller';
import { PermisosGuard } from '../../common/guards/permisos.guard';
import { AnalisisDatosAsistenteService } from './asistente/analisis-datos-asistente.service';
import type { PeticionIA, ProveedorIA, RespuestaIA } from './asistente/ia/proveedor-ia';

beforeAll(() => {
  Logger.overrideLogger(['error']);
});
const EQ = '3571044063',
  DEST = 'Juan Pérez',
  MON = 'Ana Quispe';
const dbPrograma = { select: () => ({ from: () => ({ where: () => ({ limit: () => Promise.resolve([{ iaHabilitada: true }]) }) }) }) };
const actorSeguridad = { rolNombre: 'administrador', permisos: ['campo:gases_configurar'] };
function prov(guion: RespuestaIA[]) {
  const pet: PeticionIA[] = [];
  const p: ProveedorIA = {
    nombre: 'gemini',
    modelo: 'm',
    usaDatosParaMejorar: true,
    generar: (x) => {
      pet.push(JSON.parse(JSON.stringify(x)));
      return Promise.resolve(guion.length > 1 ? guion.shift()! : guion[0]);
    },
  };
  return { p, pet };
}
const serie: any = {
  equipo: EQ,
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
      justificacion: null,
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
};
const jor = (alJust: string | null): any => [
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
        justificacion: alJust,
      },
    ],
    registro: {
      horaInicio: '06:00',
      horaFin: '07:00',
      monitorista: MON,
      acompanante: null,
      evacuacion: true,
      evacuacionHora: '06:40',
      comunicadoA: DEST,
      comunicacionHora: '06:45',
      observaciones: `de ${MON}`,
      actualizadoEn: 'x',
    },
  },
];
const gases: any = [
  {
    gas: 'SO2',
    unidad: 'ppm',
    horasConDatos: 1,
    horasFuera: 1,
    pico: { valor: 6.6, hora: 'h' },
    minimo: { valor: 1, hora: 'h' },
  },
];
function svc(
  p: ProveedorIA,
  opts: {
    seguridad?: () => Promise<any>;
    gases?: any;
    alJust?: string | null;
    registrarConsultaIa?: (programaId: string) => Promise<void>;
  } = {},
) {
  return new AnalisisDatosAsistenteService(
    {
      serie: () => Promise.resolve(serie),
      seguridad:
        opts.seguridad ?? (() => Promise.resolve(jor(opts.alJust ?? null))),
      estadoGases: () => Promise.resolve(opts.gases ?? gases),
      programaId: () => Promise.resolve('p'),
    } as never,
    dbPrograma as never,
    p,
    opts.registrarConsultaIa
      ? ({ registrarConsultaIa: opts.registrarConsultaIa } as never)
      : undefined,
  );
}
const todo = (pet: PeticionIA[]) => JSON.stringify(pet);
describe('QA · HT-90 flujos del chat y permisos', () => {
  it('mide una consulta de IA por espacio aunque el chat pida varias vueltas de herramientas', async () => {
    const { p, pet } = prov([
      {
        texto: '',
        llamadas: [{ id: '1', nombre: 'resumen_exposicion', argumentos: { gas: 'SO2' } }],
        crudo: null,
      },
      { texto: 'ok', llamadas: [], crudo: null },
    ]);
    const registrarConsultaIa = jest.fn().mockResolvedValue(undefined);
    const servicio = svc(p, { registrarConsultaIa });

    await servicio.conversar({ equipo: EQ, gas: 'SO2' }, [
      { rol: 'usuario', texto: '¿Hubo alarmas?' },
    ]);
    expect(pet).toHaveLength(2);
    expect(registrarConsultaIa).toHaveBeenCalledTimes(1);
    expect(registrarConsultaIa).toHaveBeenCalledWith('p');

    await servicio.conversar({ equipo: EQ }, [
      { rol: 'usuario', texto: '¿Quién es esa persona?' },
    ]);
    expect(registrarConsultaIa).toHaveBeenCalledTimes(1);
  });

  it('historial con respuesta previa del asistente con nombre real', async () => {
    const { p, pet } = prov([{ texto: 'ok', llamadas: [], crudo: null }]);
    await svc(p).conversar({ equipo: EQ, gas: 'SO2' }, [
      { rol: 'usuario', texto: 'a quién avisaron' },
      { rol: 'asistente', texto: `Se avisó a ${DEST} del equipo ${EQ}.` },
      { rol: 'usuario', texto: `¿cuándo avisaron a ${DEST}?` },
    ], actorSeguridad);
    expect(pet).toHaveLength(1);
    expect(todo(pet)).not.toContain(DEST);
    expect(todo(pet)).not.toContain(EQ);
  });
  it(
    'si falla seguridad, el historial con nombres no llega al proveedor',
    async () => {
      const { p, pet } = prov([{ texto: 'ok', llamadas: [], crudo: null }]);
      const seguridad = jest.fn(() => Promise.reject(new Error('bd')));
      await svc(p, {
        seguridad,
      }).conversar({ equipo: EQ, gas: 'SO2' }, [
        { rol: 'usuario', texto: 'x' },
        { rol: 'asistente', texto: `Se avisó a ${DEST}.` },
        { rol: 'usuario', texto: '¿Cuándo se avisó?' },
      ], actorSeguridad);
      expect(seguridad).toHaveBeenCalled();
      expect(pet).toHaveLength(0);
    },
  );
  it('sin lecturas en pantalla: historial con nombres', async () => {
    const { p, pet } = prov([{ texto: 'ok', llamadas: [], crudo: null }]);
    await svc(p, { gases: [] }).conversar({ equipo: EQ }, [
      { rol: 'usuario', texto: 'x' },
      { rol: 'asistente', texto: `Se avisó a ${DEST}.` },
      { rol: 'usuario', texto: '¿Hubo alarmas?' },
    ], actorSeguridad);
    expect(pet).toHaveLength(1);
    expect(todo(pet)).not.toContain(DEST);
  });
  it('justificación de la alarma (otra tabla) no viaja', async () => {
    const { p, pet } = prov([
      {
        texto: JSON.stringify({
          riesgo: 'alto',
          resumen: 'r',
          hallazgos: [],
          recomendaciones: [{ prioridad: 'alta', titulo: 't', detalle: 'd' }],
          decision: 'd',
        }),
        llamadas: [],
        crudo: null,
      },
    ]);
    await svc(p, { alJust: `la causó ${MON} y ${DEST}` }).analizar(
      { equipo: EQ, gas: 'SO2' },
      { refrescar: true },
    );
    expect(todo(pet)).not.toContain('la causó');
  });
  it('pregunta con el número de equipo y el chat con equipo en minúsculas', async () => {
    const { p, pet } = prov([{ texto: 'ok', llamadas: [], crudo: null }]);
    await svc(p).conversar({ equipo: EQ, gas: 'SO2' }, [
      { rol: 'usuario', texto: `¿Cuál fue el pico del equipo ${EQ.toLowerCase()} y ${EQ.slice(0, 5)}?` },
    ]);
    expect(pet).toHaveLength(1);
    expect(todo(pet).toLowerCase()).not.toContain(EQ.toLowerCase());
    expect(todo(pet)).not.toContain(EQ.slice(0, 5));
  });
  it('el modelo no elige el equipo: un argumento equipo en la herramienta se ignora', async () => {
    const { p } = prov([
      {
        texto: '',
        llamadas: [
          {
            id: '1',
            nombre: 'resumen_exposicion',
            argumentos: { gas: 'SO2', equipo: 'OTRO-EQUIPO' },
          },
        ],
        crudo: null,
      },
      { texto: 'ok', llamadas: [], crudo: null },
    ]);
    const serieMock = jest.fn(() => Promise.resolve(serie));
    const s = new AnalisisDatosAsistenteService(
      {
        serie: serieMock,
        seguridad: () => Promise.resolve(jor(null)),
        estadoGases: () => Promise.resolve(gases),
        programaId: () => Promise.resolve('p'),
      } as never,
      dbPrograma as never,
      p,
    );
    await s.conversar({ equipo: EQ, gas: 'SO2' }, [
      { rol: 'usuario', texto: '¿Cuál fue el pico?' },
    ]);
    expect(serieMock).toHaveBeenCalled();
    for (const [a] of serieMock.mock.calls as unknown as Array<
      [{ equipo: string }]
    >)
      expect(a.equipo).toBe(EQ);
  });

  describe('permisos del usuario sobre el asistente (SIG-761)', () => {
    const guard = new PermisosGuard(new Reflector());
    const ctx = (handler: (...args: never[]) => unknown, user: unknown) =>
      ({
        getHandler: () => handler,
        getClass: () => AnalisisDatosController,
        switchToHttp: () => ({ getRequest: () => ({ user }) }),
      }) as unknown as ExecutionContext;
    const proto = AnalisisDatosController.prototype;
    for (const [nombre, h] of [
      ['analisis', proto.asistenteIa],
      ['chat', proto.conversar],
      ['estado', proto.estadoAsistente],
    ] as const) {
      it(`${nombre}: sin campo:fichas_revisar responde 403`, async () => {
        await expect(
          guard.canActivate(
            ctx(h, {
              rolNombre: 'higienista',
              permisos: ['proyectos:ver'],
              sub: 'u',
            }),
          ),
        ).rejects.toBeInstanceOf(ForbiddenException);
      });
      it(`${nombre}: con campo:fichas_revisar pasa`, async () => {
        await expect(
          guard.canActivate(
            ctx(h, {
              rolNombre: 'higienista',
              permisos: ['campo:fichas_revisar'],
              sub: 'u',
            }),
          ),
        ).resolves.toBe(true);
      });
    }
    it('sin sesión responde 403', async () => {
      await expect(
        guard.canActivate(ctx(proto.conversar, undefined)),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });
  });
});
