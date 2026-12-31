'use client';

import { useEffect, useState, useMemo, useCallback, useRef } from 'react';
import { useRouter } from 'next/navigation';
import {
  IconArrowLeft,
  IconLoader2,
  IconAlertTriangle,
  IconCalendar,
  IconBuilding,
  IconMapPin,
} from '@tabler/icons-react';
import {
  fetchVistaGeneralCronograma,
  colorClasesTipo,
  parseFecha,
  diffDias,
  type VistaGeneralResponse,
  type ProyectoConsolidado,
  type BloqueConsolidado,
  type DiaConsolidado,
} from '@/modules/cronograma/cronograma.api';
import { fetchSedesCatalogo, type SedeMineraAdmin } from '@/modules/sedes/sedes.api';
import { enEspacio } from '@/modules/espacios/useRutaEspacio';

const TIPO_ORDEN: Array<'traslado' | 'induccion' | 'campo' | 'gabinete' | 'descanso'> = [
  'traslado', 'induccion', 'campo', 'gabinete', 'descanso',
];

type Escala = 'mes' | 'quincena' | 'semana';

export default function VistaGeneralCronogramaPage() {
  const router = useRouter();
  const [data, setData] = useState<VistaGeneralResponse | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');
  const [sedeId, setSedeId] = useState('');
  const [escala, setEscala] = useState<Escala>('mes');
  const [mostrarSolapamientos, setMostrarSolapamientos] = useState(true);
  const [sedesCatalogo, setSedesCatalogo] = useState<SedeMineraAdmin[]>([]);

  const cargar = useCallback(async () => {
    setCargando(true);
    setError('');
    try {
      const result = await fetchVistaGeneralCronograma({
        sedeId: sedeId || undefined,
      });
      setData(result);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error al cargar la vista general');
    } finally {
      setCargando(false);
    }
  }, [sedeId]);

  useEffect(() => {
    void fetchSedesCatalogo()
      .then(setSedesCatalogo)
      .catch(() => setSedesCatalogo([]));
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void cargar();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [cargar]);

  // Refrescar al volver al tab (sin WebSocket, esto es la "tiempo real" básica)
  useEffect(() => {
    const onFocus = () => void cargar();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [cargar]);

  // Calcular rango y escala
  const { fechaMin, totalDias, columnas } = useMemo(() => {
    if (!data || data.proyectos.length === 0) {
      return { fechaMin: '', fechaMax: '', totalDias: 0, columnas: [] as { fecha: string; label: string; pos: number }[] };
    }
    const min = data.rango.fecha_min;
    const max = data.rango.fecha_max;
    const total = diffDias(min, max);
    const cols: { fecha: string; label: string; pos: number }[] = [];

    if (escala === 'mes') {
      const minDate = parseFecha(min);
      let cursor = new Date(minDate.getFullYear(), minDate.getMonth(), 1);
      let i = 0;
      while (cursor <= parseFecha(max)) {
        cols.push({
          fecha: cursor.toISOString().slice(0, 10),
          label: cursor.toLocaleDateString('es-PE', { month: 'short', year: '2-digit' }),
          pos: i++,
        });
        cursor = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1);
      }
    } else if (escala === 'quincena') {
      const minDate = parseFecha(min);
      let cursor = new Date(minDate.getFullYear(), minDate.getMonth(), 1);
      let i = 0;
      while (cursor <= parseFecha(max)) {
        cols.push({
          fecha: cursor.toISOString().slice(0, 10),
          label: `Q${i % 2 === 0 ? '1' : '2'} ${cursor.toLocaleDateString('es-PE', { month: 'short' })}`,
          pos: i++,
        });
        cursor = new Date(cursor.getFullYear(), cursor.getMonth(), 16);
        if (cursor > parseFecha(max)) break;
        cols.push({
          fecha: cursor.toISOString().slice(0, 10),
          label: `Q${i % 2 === 0 ? '1' : '2'} ${cursor.toLocaleDateString('es-PE', { month: 'short' })}`,
          pos: i++,
        });
        cursor = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1);
      }
    } else {
      // semana
      const minDate = parseFecha(min);
      const cursor = new Date(minDate);
      cursor.setDate(cursor.getDate() - cursor.getDay()); // domingo
      let i = 0;
      while (cursor <= parseFecha(max)) {
        cols.push({
          fecha: cursor.toISOString().slice(0, 10),
          label: cursor.toLocaleDateString('es-PE', { day: '2-digit', month: 'short' }),
          pos: i++,
        });
        cursor.setDate(cursor.getDate() + 7);
      }
    }

    return { fechaMin: min, fechaMax: max, totalDias: total, columnas: cols };
  }, [data, escala]);

  const proyectosConSolapamiento = useMemo(() => {
    if (!data) return new Set<string>();
    const set = new Set<string>();
    for (const s of data.solapamientos) {
      for (const id of s.proyectos_involucrados) set.add(id);
    }
    return set;
  }, [data]);

  return (
    <div className="max-w-7xl mx-auto px-4 py-6 space-y-5">
      {/* Header */}
      <header className="space-y-1">
        <button
          onClick={() => router.push(enEspacio('/cronograma'))}
          className="flex items-center gap-1.5 text-[12px] text-project hover:underline"
        >
          <IconArrowLeft size={13} /> Cronograma
        </button>
        <h1 className="text-[18px] font-semibold text-gray-800 dark:text-project-label">
          Vista general del cronograma
        </h1>
        <p className="text-[12px] text-gray-500 dark:text-project-muted">
          Línea de tiempo de todos los proyectos activos y en reprogramación.
          Los colores representan los tipos de día (traslado, inducción, campo, gabinete, descanso).
        </p>
      </header>

      {/* Filtros */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1.5">
          <IconMapPin size={13} className="text-gray-400" />
          <select
            value={sedeId}
            onChange={(e) => setSedeId(e.target.value)}
            className="px-3 py-1.5 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-project-input text-gray-700 dark:text-project-muted outline-none focus:border-project"
          >
            <option value="">Todas las sedes</option>
            {sedesCatalogo.map((s) => (
              <option key={s.id} value={s.id}>{s.nombre}</option>
            ))}
          </select>
        </div>
        <div className="flex items-center gap-1.5">
          <IconCalendar size={13} className="text-gray-400" />
          <select
            value={escala}
            onChange={(e) => setEscala(e.target.value as Escala)}
            className="px-3 py-1.5 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-project-input text-gray-700 dark:text-project-muted outline-none focus:border-project"
          >
            <option value="mes">Por mes</option>
            <option value="quincena">Por quincena</option>
            <option value="semana">Por semana</option>
          </select>
        </div>
        {data && data.solapamientos.length > 0 && (
          <label className="flex items-center gap-2 text-[12px] text-gray-600 dark:text-gray-400 ml-auto">
            <input
              type="checkbox"
              checked={mostrarSolapamientos}
              onChange={(e) => setMostrarSolapamientos(e.target.checked)}
              className="rounded"
            />
            <span>Resaltar solapamientos ({data.solapamientos.length})</span>
          </label>
        )}
      </div>

      {error && (
        <div className="px-3 py-2 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 text-[12px] text-red-600 dark:text-red-400">
          {error}
        </div>
      )}

      {/* Resumen del rango */}
      {data && data.proyectos.length > 0 && (
        <div className="flex items-center gap-4 text-[11.5px] text-gray-500 dark:text-project-muted">
          <span>
            <strong className="text-gray-700 dark:text-project-label">{data.total_proyectos}</strong> proyecto(s) activo(s)
          </span>
          <span>·</span>
          <span>
            Rango: <strong className="text-gray-700 dark:text-project-label">{data.rango.fecha_min}</strong> →{' '}
            <strong className="text-gray-700 dark:text-project-label">{data.rango.fecha_max}</strong>
          </span>
          {data.solapamientos.length > 0 && (
            <>
              <span>·</span>
              <span className="flex items-center gap-1 text-amber-600 dark:text-amber-400">
                <IconAlertTriangle size={12} />
                <strong>{data.solapamientos.length}</strong> solapamiento(s)
              </span>
            </>
          )}
        </div>
      )}

      {/* Gantt */}
      {cargando ? (
        <div className="flex items-center justify-center py-10 text-gray-400 text-[12px]">
          <IconLoader2 size={14} className="animate-spin mr-2" /> Cargando vista general…
        </div>
      ) : !data || data.proyectos.length === 0 ? (
        <div className="bg-white dark:bg-project-panel rounded-xl border border-black/[0.07] dark:border-white/[0.07] p-10 text-center">
          <IconCalendar size={32} className="mx-auto text-gray-300 dark:text-project-muted mb-3" />
          <p className="text-[13px] text-gray-600 dark:text-project-muted">
            No hay proyectos activos en el cronograma
          </p>
        </div>
      ) : (
        <div className="bg-white dark:bg-project-panel rounded-xl border border-black/[0.07] dark:border-white/[0.07] overflow-hidden">
          {/* Header del timeline */}
          <div className="grid border-b border-black/[0.06] dark:border-white/[0.06]" style={{ gridTemplateColumns: '200px 1fr' }}>
            <div className="px-3 py-2 text-[10.5px] font-semibold uppercase tracking-wide text-gray-500 dark:text-project-muted border-r border-black/[0.06] dark:border-white/[0.06]">
              Proyecto
            </div>
            <div className="overflow-x-auto">
              <div
                className="grid"
                style={{
                  gridTemplateColumns: `repeat(${columnas.length}, minmax(80px, 1fr))`,
                  minWidth: columnas.length * 80,
                }}
              >
                {columnas.map((c) => (
                  <div
                    key={c.fecha}
                    className="px-2 py-2 text-center text-[10.5px] font-semibold uppercase tracking-wide text-gray-500 dark:text-project-muted border-l border-black/[0.04] dark:border-white/[0.04] first:border-l-0"
                  >
                    {c.label}
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Filas por proyecto */}
          {data.proyectos.map((p) => (
            <FilaProyecto
              key={p.id}
              proyecto={p}
              fechaMin={fechaMin}
              totalDias={totalDias}
              columnas={columnas}
              escala={escala}
              resaltarSolapamiento={mostrarSolapamientos && proyectosConSolapamiento.has(p.id)}
            />
          ))}

          {/* Leyenda */}
          <div className="px-3 py-2.5 flex flex-wrap items-center gap-3 text-[10.5px] text-gray-500 dark:text-project-muted border-t border-black/[0.06] dark:border-white/[0.06] bg-gray-50/30 dark:bg-project-input/30">
            {TIPO_ORDEN.map((t) => {
              const c = colorClasesTipo(t);
              return (
                <span key={t} className="flex items-center gap-1.5">
                  <span className={`inline-block w-3 h-3 rounded ${c.bg}`} />
                  <span className="text-gray-600 dark:text-project-muted">{c.label}</span>
                </span>
              );
            })}
          </div>
        </div>
      )}

      {/* Detalle de solapamientos */}
      {data && data.solapamientos.length > 0 && (
        <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/50 rounded-xl p-4 space-y-2">
          <h3 className="text-[12.5px] font-semibold text-amber-700 dark:text-amber-400 flex items-center gap-2">
            <IconAlertTriangle size={14} />
            Solapamientos detectados ({data.solapamientos.length})
          </h3>
          <ul className="space-y-1">
            {data.solapamientos.map((s, i) => (
              <li
                key={i}
                className="text-[11.5px] text-amber-800 dark:text-amber-300"
              >
                <strong>{s.proyecto_a_nombre}</strong> y <strong>{s.proyecto_b_nombre}</strong>:
                se solapan <strong>{s.dias_solapados} día(s)</strong> ({s.fecha_inicio} → {s.fecha_fin})
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

// ────────────────────────────────────────────────────────────────────────
// FILA DE PROYECTO EN EL GANTT
// ────────────────────────────────────────────────────────────────────────

function FilaProyecto({
  proyecto,
  fechaMin,
  totalDias,
  columnas,
  escala,
  resaltarSolapamiento,
}: {
  proyecto: ProyectoConsolidado;
  fechaMin: string;
  totalDias: number;
  columnas: { fecha: string; label: string; pos: number }[];
  escala: Escala;
  resaltarSolapamiento: boolean;
}) {
  const router = useRouter();
  const containerRef = useRef<HTMLDivElement>(null);

  // Para la escala por mes, el ancho de cada celda es proporcional
  const cellWidth = escala === 'mes' ? 'minmax(80px, 1fr)' :
                    escala === 'quincena' ? 'minmax(60px, 1fr)' :
                    'minmax(40px, 1fr)';

  return (
    <div
      className={`grid border-b border-black/[0.04] dark:border-white/[0.04] last:border-b-0 ${
        resaltarSolapamiento ? 'bg-amber-50/40 dark:bg-amber-950/20' : ''
      }`}
      style={{ gridTemplateColumns: '200px 1fr' }}
    >
      {/* Columna izquierda: nombre del proyecto */}
      <button
        type="button"
        onClick={() => router.push(enEspacio(`/cronograma/${proyecto.id}`))}
        className="px-3 py-3 text-left border-r border-black/[0.06] dark:border-white/[0.06] hover:bg-gray-50/50 dark:hover:bg-white/[0.03] transition-colors"
      >
        <div className="flex items-center gap-1.5">
          {proyecto.codigo && (
            <span className="text-[10px] font-mono text-gray-400 dark:text-project-muted bg-gray-100 dark:bg-white/[0.05] px-1.5 py-0.5 rounded">
              {proyecto.codigo}
            </span>
          )}
          <span className="text-[12px] font-medium text-gray-700 dark:text-project-label truncate">
            {proyecto.nombre}
          </span>
        </div>
        <div className="flex items-center gap-2 mt-1 text-[10px] text-gray-400 dark:text-project-muted">
          {proyecto.cliente && (
            <span className="flex items-center gap-0.5 truncate">
              <IconBuilding size={9} /> {proyecto.cliente.razon_social}
            </span>
          )}
          {proyecto.sede && (
            <span className="flex items-center gap-0.5 truncate">
              <IconMapPin size={9} /> {proyecto.sede.nombre}
            </span>
          )}
        </div>
        <div className="flex items-center gap-1.5 mt-1.5">
          {TIPO_ORDEN.map((t) => {
            const n = proyecto.resumen_dias[t];
            if (!n) return null;
            const c = colorClasesTipo(t);
            return (
              <span
                key={t}
                className={`text-[9px] font-semibold px-1.5 py-0.5 rounded ${c.text} bg-white/60 dark:bg-white/[0.04]`}
                title={`${n} día(s) de ${c.label}`}
              >
                {n}
              </span>
            );
          })}
        </div>
      </button>

      {/* Columna derecha: timeline con bloques y días */}
      <div className="overflow-x-auto relative" ref={containerRef}>
        <div
          className="relative grid h-full"
          style={{
            gridTemplateColumns: `repeat(${columnas.length}, ${cellWidth})`,
            minWidth: columnas.length * (escala === 'mes' ? 80 : escala === 'quincena' ? 60 : 40),
            minHeight: '60px',
          }}
        >
          {/* Grid lines de fondo */}
          {columnas.map((c) => (
            <div
              key={`grid-${c.fecha}`}
              className="border-l border-black/[0.04] dark:border-white/[0.04] first:border-l-0"
            />
          ))}

          {/* Bloques del proyecto */}
          {proyecto.bloques.map((b) => (
            <BarraBloque
              key={`b-${b.id}`}
              bloque={b}
              fechaMin={fechaMin}
              totalDias={totalDias}
            />
          ))}

          {/* Días individuales del proyecto */}
          {proyecto.dias.map((d) => (
            <BarraDia
              key={`d-${d.id}`}
              dia={d}
              fechaMin={fechaMin}
              totalDias={totalDias}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

// ────────────────────────────────────────────────────────────────────────
// BARRA DE BLOQUE
// ────────────────────────────────────────────────────────────────────────

function BarraBloque({
  bloque,
  fechaMin,
  totalDias,
}: {
  bloque: BloqueConsolidado;
  fechaMin: string;
  totalDias: number;
}) {
  const offsetDias = diffDias(fechaMin, bloque.fecha_inicio) - 1;
  const duracion = bloque.duracion_dias;
  const leftPct = (offsetDias / totalDias) * 100;
  const widthPct = (duracion / totalDias) * 100;
  const c = colorClasesTipo(bloque.tipo_bloque);

  return (
    <div
      className={`absolute top-1.5 h-6 rounded ${c.bg} flex items-center px-2 text-[10px] font-semibold text-white shadow-sm overflow-hidden`}
      style={{
        left: `${leftPct}%`,
        width: `${widthPct}%`,
        minWidth: '40px',
      }}
      title={`${c.label}: ${bloque.fecha_inicio} → ${bloque.fecha_fin} (${duracion} día(s))`}
    >
      <span className="truncate">{c.label}</span>
    </div>
  );
}

// ────────────────────────────────────────────────────────────────────────
// BARRA DE DÍA INDIVIDUAL
// ────────────────────────────────────────────────────────────────────────

function BarraDia({
  dia,
  fechaMin,
  totalDias,
}: {
  dia: DiaConsolidado;
  fechaMin: string;
  totalDias: number;
}) {
  const offsetDias = diffDias(fechaMin, dia.fecha) - 1;
  const leftPct = (offsetDias / totalDias) * 100;
  const c = colorClasesTipo(dia.tipo_dia);

  return (
    <div
      className={`absolute bottom-1.5 h-3 w-2 rounded ${c.bg} border ${c.border} shadow-sm`}
      style={{
        left: `${leftPct}%`,
        minWidth: '8px',
        maxWidth: '12px',
      }}
      title={`${c.label}: ${dia.fecha}${dia.regimen ? ` (${dia.regimen.codigo})` : ''}`}
    />
  );
}
