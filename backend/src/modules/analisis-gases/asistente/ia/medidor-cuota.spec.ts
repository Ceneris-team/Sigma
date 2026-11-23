import { estadoIA, letraDe } from './estado-ia';
import { MedidorCuota } from './medidor-cuota';
import { ProveedorEnCadena } from './proveedor-en-cadena';
import { ErrorProveedorIA, ProveedorIA, RespuestaIA } from './proveedor-ia';
import { ProveedorGemini } from './proveedor-gemini';
import { ProveedorOpenAI } from './proveedor-openai';

const respuestaGemini = () =>
  new Response(
    JSON.stringify({
      candidates: [{ content: { role: 'model', parts: [{ text: 'ok' }] } }],
    }),
    { status: 200 },
  );

describe('MedidorCuota', () => {
  it('cuenta lo que salió bien y descuenta del límite configurado', () => {
    const m = new MedidorCuota(20);
    m.exito();
    m.exito();
    expect(m.estado()).toMatchObject({
      usadasHoy: 2,
      limiteDiario: 20,
      restantes: 18,
      fuente: 'conteo',
      agotadoHasta: null,
    });
  });

  it('sin límite conocido no inventa cuántas quedan', () => {
    const m = new MedidorCuota(null);
    m.exito();
    expect(m.estado()).toMatchObject({ usadasHoy: 1, restantes: null, fuente: null });
  });

  it('las cabeceras de la API mandan sobre el conteo', () => {
    const m = new MedidorCuota(null, 'UTC');
    m.cabeceras(
      new Headers({
        'x-ratelimit-limit-requests': '1000',
        'x-ratelimit-remaining-requests': '997',
      }),
    );
    expect(m.estado()).toMatchObject({ limiteDiario: 1000, restantes: 997, fuente: 'api' });
  });

  it('el límite del día lo deja agotado hasta la medianoche del Pacífico; el de minuto no', () => {
    // 2026-10-16 15:00 en Los Ángeles (UTC-7): faltan 9 h para la renovación.
    let ahora = Date.parse('2026-10-16T22:00:00Z');
    const m = new MedidorCuota(20, 'America/Los_Angeles', () => ahora);
    m.fallo(new ErrorProveedorIA('429', 'limite', 30, 'minuto'));
    expect(m.agotado).toBe(false);
    m.fallo(new ErrorProveedorIA('429', 'limite', null, 'dia'));
    expect(m.agotado).toBe(true);
    expect(m.estado()).toMatchObject({
      restantes: 0,
      agotadoHasta: '2026-10-17T07:00:00.000Z',
    });
    ahora = Date.parse('2026-10-17T07:00:01Z');
    expect(m.agotado).toBe(false);
  });

  it('el conteo vuelve a cero al cambiar el día en la zona del proveedor', () => {
    let ahora = Date.parse('2026-10-17T06:59:00Z'); // 23:59 en Los Ángeles
    const m = new MedidorCuota(20, 'America/Los_Angeles', () => ahora);
    m.exito();
    expect(m.estado().usadasHoy).toBe(1);
    ahora = Date.parse('2026-10-17T07:01:00Z');
    expect(m.estado()).toMatchObject({ usadasHoy: 0, restantes: 20 });
  });
});

describe('Proveedores con medidor', () => {
  it('Gemini cuenta cada petición que respondió', async () => {
    const g = new ProveedorGemini('k', 'm', true, () => Promise.resolve(respuestaGemini()), {
      limiteDiario: 10,
    });
    await g.generar({ sistema: 's', turnos: [{ rol: 'usuario', texto: 'hola' }] });
    expect(g.medidor.estado()).toMatchObject({ usadasHoy: 1, restantes: 9 });
  });

  it('Groq toma límite y restantes de sus cabeceras', async () => {
    const q = new ProveedorOpenAI('groq', 'u', 'k', 'm', true, () =>
      Promise.resolve(
        new Response(JSON.stringify({ choices: [{ message: { content: 'ok' } }] }), {
          status: 200,
          headers: {
            'x-ratelimit-limit-requests': '1000',
            'x-ratelimit-remaining-requests': '999',
          },
        }),
      ),
    );
    await q.generar({ sistema: 's', turnos: [{ rol: 'usuario', texto: 'hola' }] });
    expect(q.medidor.estado().fuente).toBe('api');
    expect(q.medidor.estado()).toMatchObject({ limiteDiario: 1000, restantes: 999 });
  });

  it('Groq sin respuestas todavía: la cuota queda pendiente, no desconocida', () => {
    const q = new ProveedorOpenAI('groq', 'u', 'k', 'm');
    expect(q.medidor.estado()).toMatchObject({ restantes: null, fuente: 'pendiente' });
  });
});

describe('Cadena y estado de la IA', () => {
  function falso(nombre: 'gemini' | 'groq', fallo?: ErrorProveedorIA) {
    const medidor = new MedidorCuota(nombre === 'gemini' ? 20 : null);
    const llamadas: string[] = [];
    const p: ProveedorIA = {
      nombre,
      modelo: `${nombre}-m`,
      usaDatosParaMejorar: true,
      medidor,
      generar: async (): Promise<RespuestaIA> => {
        llamadas.push(nombre);
        if (fallo) {
          medidor.fallo(fallo);
          throw fallo;
        }
        medidor.exito();
        return { texto: 'ok', llamadas: [], crudo: null };
      },
    };
    return { p, llamadas };
  }

  it('con A en servicio, A atiende y la respuesta dice quién fue', async () => {
    const a = falso('gemini');
    const b = falso('groq');
    const cadena = new ProveedorEnCadena([a.p, b.p]);
    const r = await cadena.generar({ sistema: 's', turnos: [] });
    expect(r.proveedor).toBe('gemini');
    expect(letraDe(cadena, r.proveedor)).toBe('A');
    const e = estadoIA(cadena, 2);
    expect(e.activo).toBe('A');
    expect(e.modelos.map((m) => `${m.letra}:${m.nombre}`)).toEqual(['A:Gemini', 'B:Groq']);
    expect(e.modelos[0]).toMatchObject({ preguntasRestantes: 9 }); // 19 restantes / 2
  });

  it('cuando A agota el día responde B, y la siguiente ya no pasa por A', async () => {
    const a = falso('gemini', new ErrorProveedorIA('429', 'limite', null, 'dia'));
    const b = falso('groq');
    const cadena = new ProveedorEnCadena([a.p, b.p]);
    const r = await cadena.generar({ sistema: 's', turnos: [] });
    expect(letraDe(cadena, r.proveedor)).toBe('B');
    expect(estadoIA(cadena, 2).activo).toBe('B');
    await cadena.generar({ sistema: 's', turnos: [] });
    expect(a.llamadas).toHaveLength(1);
  });

  it('con todos agotados no hay modelo activo: responde el motor de reglas', async () => {
    const dia = new ErrorProveedorIA('429', 'limite', null, 'dia');
    const cadena = new ProveedorEnCadena([falso('gemini', dia).p, falso('groq', dia).p]);
    await expect(cadena.generar({ sistema: 's', turnos: [] })).rejects.toThrow();
    expect(estadoIA(cadena, 2).activo).toBeNull();
  });

  it('sin proveedor el estado está vacío', () => {
    expect(estadoIA(null, 2)).toEqual({ modelos: [], activo: null, llamadasPorPregunta: 2 });
  });
});
