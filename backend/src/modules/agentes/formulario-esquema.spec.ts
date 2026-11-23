import { CATALOGO_AGENTES_HIGIENE } from './agentes-catalogo.constants';
import {
  claveDesdeNombre,
  mismoFormulario,
  plantillaFormulario,
  validarFormulario,
  type FormularioEsquema,
} from './formulario-esquema';

const base = (): FormularioEsquema => ({
  version: 1,
  secciones: [
    {
      id: 's1',
      titulo: 'Datos',
      campos: [
        {
          id: 'c1',
          clave: 'fecha',
          etiqueta: 'Fecha',
          tipo: 'fecha',
          obligatorio: true,
        },
        {
          id: 'c2',
          clave: 'nivel',
          etiqueta: 'Nivel',
          tipo: 'numero',
          obligatorio: true,
          min: 0,
          max: 140,
          unidad: 'dB(A)',
          decimales: 1,
        },
        {
          id: 'c3',
          clave: 'turno',
          etiqueta: 'Turno',
          tipo: 'lista',
          obligatorio: false,
          opciones: ['Día', 'Noche'],
        },
      ],
    },
  ],
});

const rutas = (e: unknown) => {
  const r = validarFormulario(e);
  return r.valido ? [] : r.errores.map((x) => x.ruta);
};

describe('HU-28 · validarFormulario', () => {
  it('acepta un formulario correcto y lo normaliza', () => {
    const f = base() as unknown as Record<string, unknown>;
    (f.secciones as { titulo: string }[])[0].titulo = '  Datos  ';
    const r = validarFormulario(f);
    expect(r.valido).toBe(true);
    expect(r.esquema?.secciones[0].titulo).toBe('Datos');
  });

  it('rechaza lo que no es objeto o no trae secciones', () => {
    expect(rutas(null)).toEqual(['']);
    expect(rutas([])).toEqual(['']);
    expect(rutas({ version: 1 })).toEqual(['secciones']);
    expect(rutas({ version: 2, secciones: base().secciones })).toEqual([
      'version',
    ]);
    expect(rutas({ version: 1, secciones: [] })).toEqual(['secciones']);
  });

  it('exige título y al menos un campo por sección', () => {
    const f = base();
    f.secciones.push({ id: 's2', titulo: ' ', campos: [] });
    expect(rutas(f)).toEqual(['secciones[1].titulo', 'secciones[1].campos']);
  });

  it('detecta claves repetidas e inválidas', () => {
    const f = base();
    f.secciones[0].campos[1].clave = 'fecha';
    f.secciones[0].campos[2].clave = 'Turno 1';
    expect(rutas(f)).toEqual([
      'secciones[0].campos[1].clave',
      'secciones[0].campos[2].clave',
    ]);
  });

  it('detecta ids repetidos entre secciones y campos', () => {
    const f = base();
    f.secciones[0].campos[0].id = 's1';
    expect(rutas(f)).toEqual(['secciones[0].campos[0].id']);
  });

  it('valida el rango y los decimales de un número', () => {
    const f = base();
    Object.assign(f.secciones[0].campos[1], { min: 10, max: 5, decimales: 9 });
    expect(rutas(f)).toEqual([
      'secciones[0].campos[1].min',
      'secciones[0].campos[1].decimales',
    ]);
  });

  it('valida las opciones de una lista', () => {
    const f = base();
    f.secciones[0].campos[2].opciones = ['Día'];
    expect(rutas(f)).toEqual(['secciones[0].campos[2].opciones']);
    f.secciones[0].campos[2].opciones = ['Día', 'día'];
    expect(rutas(f)).toEqual(['secciones[0].campos[2].opciones']);
    f.secciones[0].campos[2].opciones = ['Día', ''];
    expect(rutas(f)).toEqual(['secciones[0].campos[2].opciones']);
  });

  it('rechaza propiedades que no aplican al tipo, tipos desconocidos y extras', () => {
    const f = base() as unknown as {
      secciones: { campos: Record<string, unknown>[] }[];
    };
    f.secciones[0].campos[0].unidad = 'x';
    f.secciones[0].campos[2].tipo = 'firma';
    f.secciones[0].campos[1].script = 'alert(1)';
    expect(rutas(f)).toEqual([
      'secciones[0].campos[0].unidad',
      'secciones[0].campos[1]',
      'secciones[0].campos[2].tipo',
    ]);
  });

  it('exige el indicador obligatorio booleano', () => {
    const f = base() as unknown as {
      secciones: { campos: Record<string, unknown>[] }[];
    };
    f.secciones[0].campos[0].obligatorio = 'si';
    expect(rutas(f)).toEqual(['secciones[0].campos[0].obligatorio']);
  });

  it('limita el total de campos', () => {
    const campos = Array.from({ length: 50 }, (_, i) => ({
      id: `c${i}`,
      clave: `campo_${i}`,
      etiqueta: `Campo ${i}`,
      tipo: 'texto',
      obligatorio: false,
    }));
    const secciones = Array.from({ length: 5 }, (_, s) => ({
      id: `s${s}`,
      titulo: `S${s}`,
      campos: campos.map((c) => ({
        ...c,
        id: `${c.id}_${s}`,
        clave: `${c.clave}_${s}`,
      })),
    }));
    expect(rutas({ version: 1, secciones })).toEqual(['secciones']);
  });
});

describe('HU-28 · biblioteca global', () => {
  it.each(CATALOGO_AGENTES_HIGIENE.map((a) => [a.clave, a]))(
    'la plantilla de %s es válida',
    (_clave, agente) => {
      const r = validarFormulario(plantillaFormulario(agente));
      expect(r.errores).toEqual([]);
    },
  );

  // HT-43-T04: la cabecera de la ficha única ya pide fecha, horario, equipo y
  // a quién o qué se evalúa; la plantilla no debe repetirlos.
  it('la plantilla no repite lo que pide la cabecera de la ficha', () => {
    const repetidas = [
      'fecha',
      'hora_inicio',
      'hora_fin',
      'puesto',
      'trabajador',
      'area',
      'fuente',
      'equipo',
      'serie',
    ];
    for (const t of ['puesto', 'area', 'fuente'] as const) {
      const claves = plantillaFormulario({ clave: 'x', tipoReferencia: t })
        .secciones.flatMap((s) => s.campos)
        .map((c) => c.clave);
      expect(claves).toContain('resultado');
      expect(claves.filter((c) => repetidas.includes(c))).toEqual([]);
    }
  });

  it('deriva claves de agente', () => {
    expect(claveDesdeNombre('Dosimetría – Planta Óxidos')).toBe(
      'dosimetria-planta-oxidos',
    );
    expect(claveDesdeNombre('  ')).toBe('');
  });

  it('compara formularios respetando el orden', () => {
    const a = base();
    const b = base();
    expect(mismoFormulario(a, b)).toBe(true);
    b.secciones[0].campos.reverse();
    expect(mismoFormulario(a, b)).toBe(false);
  });

  it('ignora el orden de las claves (jsonb las reordena al guardar)', () => {
    const a = base();
    const reordenado = JSON.parse(
      JSON.stringify(a, (_k, v: unknown) =>
        v && typeof v === 'object' && !Array.isArray(v)
          ? Object.fromEntries(Object.entries(v).reverse())
          : v,
      ),
    ) as unknown;
    expect(JSON.stringify(reordenado)).not.toBe(JSON.stringify(a));
    expect(mismoFormulario(a, reordenado)).toBe(true);
  });
});
