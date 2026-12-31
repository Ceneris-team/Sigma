'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { IconChartLine, IconLoader2 } from '@tabler/icons-react';
import { apiFetch, getErrorMessage } from '@/lib/api';

interface ArchivoEquipoResumen {
  id: string;
  archivoNombre: string;
  extraccionOk: boolean;
  graficaUrl: string | null;
  incluirGraficaInforme: boolean;
  createdAt: string;
}

interface PuntoExposicion {
  minuto: number;
  nivel: number;
}

interface SerieArchivoEquipo {
  serieTemporal: PuntoExposicion[];
  unidad: string;
  limitePermisible: number | null;
  valorMin: number | null;
  valorMax: number | null;
  valorPico: number | null;
  valorTwa: number | null;
}

interface AnalisisGraficoCsvPanelProps {
  /** Ficha ya guardada. Si es `undefined`, el panel queda deshabilitado. */
  fichaId: string | undefined;
  /**
   * Cambiar este valor (p. ej. incrementando un contador) fuerza una
   * recarga de la lista de archivos — útil cuando el propio formulario
   * sube un archivo de equipo (p. ej. import de CSV de COV/Gases) y se
   * necesita que el gráfico recién generado aparezca sin recargar la página.
   */
  refreshSignal?: number;
}

function construirHistograma(serie: PuntoExposicion[], buckets = 8): { rango: string; cantidad: number }[] {
  if (serie.length === 0) return [];
  const niveles = serie.map((p) => p.nivel);
  const min = Math.min(...niveles);
  const max = Math.max(...niveles);
  if (max === min) return [{ rango: min.toFixed(1), cantidad: niveles.length }];
  const ancho = (max - min) / buckets;
  const conteos = new Array(buckets).fill(0);
  niveles.forEach((n) => {
    const idx = Math.min(buckets - 1, Math.floor((n - min) / ancho));
    conteos[idx] += 1;
  });
  return conteos.map((cantidad, i) => ({
    rango: `${(min + i * ancho).toFixed(1)}–${(min + (i + 1) * ancho).toFixed(1)}`,
    cantidad,
  }));
}

/**
 * Bloque opcional "Análisis gráfico (CSV)" — solo para Agentes de Higiene.
 * Re-lee (solo lectura, vía API) la serie temporal ya extraída de un archivo
 * de equipo que el usuario subió previamente desde "Carga de data". No
 * modifica el flujo de importación ni los cálculos ya guardados en la
 * ficha: es exclusivamente una capa de visualización opcional.
 */
export function AnalisisGraficoCsvPanel({ fichaId, refreshSignal }: AnalisisGraficoCsvPanelProps) {
  const [archivos, setArchivos] = useState<ArchivoEquipoResumen[]>([]);
  const [archivoId, setArchivoId] = useState('');
  const [serie, setSerie] = useState<SerieArchivoEquipo | null>(null);
  const [cargandoLista, setCargandoLista] = useState(false);
  const [cargandoSerie, setCargandoSerie] = useState(false);
  const [guardandoToggle, setGuardandoToggle] = useState(false);
  const [error, setError] = useState('');

  const cargarLista = useCallback(async (id: string, forzarUltimo: boolean) => {
    setCargandoLista(true);
    try {
      const lista = await apiFetch<ArchivoEquipoResumen[]>(`/monitoreo/fichas/${id}/archivos-equipo`);
      const procesados = lista.filter((a) => a.extraccionOk);
      setArchivos(procesados);
      if (procesados.length > 0) {
        if (forzarUltimo) {
          setArchivoId(procesados[0].id);
          setSerie(null);
        } else {
          setArchivoId((prev) => prev || procesados[0].id);
        }
      }
    } catch {
      // si la ficha aún no tiene archivos, se deja la lista vacía
    } finally {
      setCargandoLista(false);
    }
  }, []);

  const refreshSignalPrevRef = useRef(refreshSignal);

  useEffect(() => {
    if (!fichaId) return;
    const forzarUltimo = refreshSignal !== undefined && refreshSignal !== refreshSignalPrevRef.current;
    refreshSignalPrevRef.current = refreshSignal;
     
    void cargarLista(fichaId, forzarUltimo);
  }, [fichaId, cargarLista, refreshSignal]);

  const generarAnalisis = useCallback(async () => {
    if (!fichaId || !archivoId) return;
    setError('');
    setCargandoSerie(true);
    try {
      const datos = await apiFetch<SerieArchivoEquipo>(
        `/monitoreo/fichas/${fichaId}/archivos-equipo/${archivoId}/serie`,
      );
      setSerie(datos);
    } catch (e) {
      setError(getErrorMessage(e, 'No se pudo generar el análisis gráfico.'));
      setSerie(null);
    } finally {
      setCargandoSerie(false);
    }
  }, [fichaId, archivoId]);

  useEffect(() => {
    // El gráfico se muestra automáticamente al tener un archivo procesado;
    // no requiere acción manual del usuario.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (fichaId && archivoId) void generarAnalisis();
  }, [fichaId, archivoId, generarAnalisis]);

  const archivoSeleccionado = archivos.find((a) => a.id === archivoId) ?? null;

  const alternarIncluirEnPdf = async () => {
    if (!fichaId || !archivoSeleccionado) return;
    const nuevoValor = !archivoSeleccionado.incluirGraficaInforme;
    setGuardandoToggle(true);
    try {
      await apiFetch(`/monitoreo/fichas/${fichaId}/archivos-equipo/${archivoSeleccionado.id}`, {
        method: 'PATCH',
        body: { incluirGraficaInforme: nuevoValor },
      });
      setArchivos((prev) =>
        prev.map((a) => (a.id === archivoSeleccionado.id ? { ...a, incluirGraficaInforme: nuevoValor } : a)),
      );
    } catch (e) {
      setError(getErrorMessage(e, 'No se pudo actualizar la visibilidad en el PDF.'));
    } finally {
      setGuardandoToggle(false);
    }
  };

  const histograma = useMemo(() => construirHistograma(serie?.serieTemporal ?? []), [serie]);

  const resumen = useMemo(() => {
    if (!serie) return [];
    return [
      { nombre: 'Mín', valor: serie.valorMin },
      { nombre: 'Máx', valor: serie.valorMax },
      { nombre: 'Pico', valor: serie.valorPico },
      { nombre: 'TWA', valor: serie.valorTwa },
      { nombre: 'Límite', valor: serie.limitePermisible },
    ].filter((r) => r.valor !== null) as { nombre: string; valor: number }[];
  }, [serie]);

  const valorComparar = serie?.valorTwa ?? serie?.valorMax ?? null;
  const superaLimite =
    serie?.limitePermisible != null && valorComparar != null && valorComparar > serie.limitePermisible;

  return (
    <section className="bg-white dark:bg-project-panel border border-black/[0.07] rounded-xl p-5 space-y-3">
      <h2 className="text-[13px] font-semibold uppercase text-gray-500">Análisis gráfico (CSV)</h2>
      <p className="text-[11px] text-gray-500">
        Se genera automáticamente a partir del archivo del equipo ya cargado en{' '}
        <span className="font-medium">Carga de data</span> para esta ficha. No reemplaza ni
        modifica los valores ya extraídos y guardados. Marque la casilla si desea que este
        gráfico se incluya también en el PDF exportado, junto a la evidencia visual.
      </p>

      {!fichaId && (
        <p className="text-[11px] text-amber-600 bg-amber-50 dark:bg-amber-900/20 rounded-lg px-3 py-2">
          Guarde la ficha como borrador para habilitar el análisis gráfico.
        </p>
      )}

      {fichaId && cargandoLista && (
        <p className="text-[10px] text-gray-400 flex items-center gap-1">
          <IconLoader2 size={13} className="animate-spin" /> Buscando archivos cargados…
        </p>
      )}

      {fichaId && !cargandoLista && archivos.length === 0 && (
        <p className="text-[10px] text-gray-400">
          No hay archivos de equipo procesados para esta ficha. Cárguelos primero en{' '}
          <span className="font-medium">Campo → Carga de data</span>.
        </p>
      )}

      {archivos.length > 0 && (
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-[220px]">
            <label className="text-[10.5px] text-gray-500 block mb-1">Archivo cargado</label>
            <select
              value={archivoId}
              onChange={(e) => {
                setArchivoId(e.target.value);
                setSerie(null);
              }}
              className="w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-project-input text-gray-900 dark:text-gray-100"
            >
              {archivos.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.archivoNombre}
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            disabled={cargandoSerie || !archivoId}
            onClick={() => void generarAnalisis()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-[12px] font-medium bg-project text-on-project hover:bg-project-hover disabled:opacity-50"
          >
            {cargandoSerie ? (
              <IconLoader2 size={14} className="animate-spin" />
            ) : (
              <IconChartLine size={14} />
            )}
            Actualizar gráfico
          </button>
        </div>
      )}

      {fichaId && cargandoSerie && !serie && (
        <p className="text-[10px] text-gray-400 flex items-center gap-1">
          <IconLoader2 size={13} className="animate-spin" /> Generando análisis gráfico…
        </p>
      )}

      {archivoSeleccionado?.graficaUrl && (
        <label className="flex items-center gap-2 text-[11px] text-gray-600 dark:text-gray-300 cursor-pointer w-fit">
          <input
            type="checkbox"
            checked={archivoSeleccionado.incluirGraficaInforme}
            disabled={guardandoToggle}
            onChange={() => void alternarIncluirEnPdf()}
            className="h-3.5 w-3.5 rounded border-gray-300"
          />
          Mostrar este gráfico en el PDF exportado
          {guardandoToggle && <IconLoader2 size={12} className="animate-spin" />}
        </label>
      )}

      {error && <p className="text-[10px] text-red-600">{error}</p>}

      {serie && (
        <div className="space-y-5 pt-2">
          {superaLimite && (
            <p className="text-[11px] text-red-600 bg-red-50 dark:bg-red-900/20 rounded-lg px-3 py-2">
              El valor registrado supera el límite permisible ({serie.limitePermisible} {serie.unidad}).
            </p>
          )}

          {serie.serieTemporal.length > 1 && (
            <div>
              <p className="text-[11px] font-semibold text-gray-600 dark:text-gray-300 mb-1">
                Evolución temporal
              </p>
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={serie.serieTemporal}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                    <XAxis dataKey="minuto" tick={{ fontSize: 10 }} label={{ value: 'min', position: 'insideBottomRight', fontSize: 10 }} />
                    <YAxis tick={{ fontSize: 10 }} unit={` ${serie.unidad}`} width={60} />
                    <Tooltip formatter={(v) => `${v} ${serie.unidad}`} labelFormatter={(m) => `Minuto ${m}`} />
                    {serie.limitePermisible != null && (
                      <ReferenceLine
                        y={serie.limitePermisible}
                        stroke="#ef4444"
                        strokeDasharray="6 4"
                        label={{ value: `Límite ${serie.limitePermisible}`, fontSize: 10, fill: '#ef4444' }}
                      />
                    )}
                    <Line type="monotone" dataKey="nivel" stroke="var(--lg-primary)" strokeWidth={2} dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          {resumen.length > 0 && (
            <div>
              <p className="text-[11px] font-semibold text-gray-600 dark:text-gray-300 mb-1">
                Resumen vs. límite permisible
              </p>
              <div className="h-44">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={resumen}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                    <XAxis dataKey="nombre" tick={{ fontSize: 10 }} />
                    <YAxis tick={{ fontSize: 10 }} width={50} />
                    <Tooltip formatter={(v) => `${v} ${serie.unidad}`} />
                    <Bar dataKey="valor" fill="var(--lg-primary)" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          {histograma.length > 0 && (
            <div>
              <p className="text-[11px] font-semibold text-gray-600 dark:text-gray-300 mb-1">
                Distribución de valores
              </p>
              <div className="h-44">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={histograma}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                    <XAxis dataKey="rango" tick={{ fontSize: 9 }} />
                    <YAxis tick={{ fontSize: 10 }} width={30} allowDecimals={false} />
                    <Tooltip />
                    <Bar dataKey="cantidad" fill="#22d3ee" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
