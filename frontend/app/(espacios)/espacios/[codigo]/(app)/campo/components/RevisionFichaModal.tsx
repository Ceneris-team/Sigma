'use client';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { apiFetch, ApiError } from '@/lib/api';
import { authService } from '@/modules/auth/services/auth.service';
import { urlFichaCampoPdf, fetchFichaCampoPdfBlob } from '@/lib/ficha-campo-pdf';
import type { PuntoSerieTemporal, PuntoEstadistica, PercentilLn } from '../sonometria-xlsx.parser';
import { getApiUrl } from '@/lib/api-url';

const API_URL = getApiUrl();

interface FirmaDetalle {
  id: string;
  rolFirmante: string;
  nombreFirmante: string | null;
  dniFirmante: string | null;
  firmaImagenUrl: string | null;
  estadoFirma: string;
  firmadoEn: string | null;
}

interface FichaDetalle {
  id: string;
  fechaCampo: string;
  horaInicio: string;
  horaFin: string;
  dniEvaluado: string | null;
  nombreEvaluado: string | null;
  puestoEvaluado: string | null;
  areaEvaluado: string | null;
  valorMin: string | null;
  valorMax: string | null;
  valorPico: string | null;
  valorTwa: string | null;
  unidad: string;
  limitePermisible: string | null;
  superaLimite: boolean;
  puntoMonitoreo: string | null;
  estado: string;
  notasCampo: string | null;
  datosAgente: Record<string, unknown>;
  agenteNombre: string;
  proyectoCodigo: string | null;
  proyectoNombre: string;
}

interface HistorialItem {
  id: string;
  accion: 'aprobada' | 'observada' | 'anulada' | 'enviada';
  usuarioId: string | null;
  usuarioNombre: string | null;
  comentario: string | null;
  fecha: string;
}

interface DetalleResponse {
  ficha: FichaDetalle;
  firmas: FirmaDetalle[];
  historial: HistorialItem[];
}

const ACCION_LABEL: Record<HistorialItem['accion'], string> = {
  aprobada: '✓ Aprobada',
  observada: '✎ Observada',
  anulada: '✕ Anulada',
  enviada: '↗ Enviada a revisión',
};

function fmtFechaHistorial(iso: string): string {
  return new Date(iso).toLocaleString('es-PE', { dateStyle: 'medium', timeStyle: 'short' });
}

const ROL_LABEL: Record<string, string> = {
  trabajador_evaluado: 'Colaborador',
  monitorista: 'Monitorista',
  cliente: 'Jefe SSOMAC / Representante SM',
  soma: 'SOMA',
};

/** La firma del monitorista es la única obligatoria de la ficha de campo. */
function esFirmaObligatoria(rolFirmante: string): boolean {
  return rolFirmante === 'monitorista';
}

function urlFirma(path: string | null): string | null {
  if (!path) return null;
  if (path.startsWith('http')) return path;
  return `${API_URL}${path}`;
}

type CamposEditables = {
  nombreEvaluado: string;
  dniEvaluado: string;
  puestoEvaluado: string;
  areaEvaluado: string;
  puntoMonitoreo: string;
  valorMin: string;
  valorMax: string;
  valorPico: string;
  valorTwa: string;
  limitePermisible: string;
  notasCampo: string;
};

function aCamposEditables(f: FichaDetalle): CamposEditables {
  return {
    nombreEvaluado: f.nombreEvaluado ?? '',
    dniEvaluado: f.dniEvaluado ?? '',
    puestoEvaluado: f.puestoEvaluado ?? '',
    areaEvaluado: f.areaEvaluado ?? '',
    puntoMonitoreo: f.puntoMonitoreo ?? '',
    valorMin: f.valorMin ?? '',
    valorMax: f.valorMax ?? '',
    valorPico: f.valorPico ?? '',
    valorTwa: f.valorTwa ?? '',
    limitePermisible: f.limitePermisible ?? '',
    notasCampo: f.notasCampo ?? '',
  };
}

const campoCls =
  'mt-1 w-full border border-gray-300 dark:border-white/10 rounded-lg px-3 py-2 text-sm bg-white dark:bg-slate-900/50 text-gray-800 dark:text-white';

export function RevisionFichaModal({
  fichaId,
  onClose,
  onActualizado,
}: {
  fichaId: string | null;
  onClose: () => void;
  onActualizado: () => void;
}) {
  const [data, setData] = useState<DetalleResponse | null>(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editando, setEditando] = useState(false);
  const [campos, setCampos] = useState<CamposEditables | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [accionAbierta, setAccionAbierta] = useState<'observar' | 'anular' | null>(null);
  const [textoAccion, setTextoAccion] = useState('');
  // El PDF de la ficha se trae una sola vez como blob y se visualiza desde un
  // `blob:` URL estable, para que no se recargue (parpadeo) en cada re-render.
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [pdfError, setPdfError] = useState<string | null>(null);
  // Ficha a la que corresponde el PDF actual; sirve para reiniciar el visor al
  // cambiar de ficha durante el render (ver más abajo).
  const [pdfFichaId, setPdfFichaId] = useState<string | null>(fichaId);

  useEffect(() => {
    if (!fichaId) return;

    let cancelled = false;

    (async () => {
      setCargando(true);
      setError(null);
      try {
        const res = await apiFetch<DetalleResponse>(`/monitoreo/fichas/${fichaId}/revision`);
        if (!cancelled) {
          setData(res);
          setCampos(aCamposEditables(res.ficha));
        }
      } catch (e) {
        if (!cancelled) {
          setError(e instanceof ApiError ? e.message : 'Error al cargar la ficha');
        }
      } finally {
        if (!cancelled) {
          setCargando(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [fichaId]);

  // Trae el PDF una vez por ficha y lo expone como blob URL estable.
  useEffect(() => {
    if (!fichaId) return;

    let objectUrl: string | null = null;
    let cancelled = false;

    (async () => {
      try {
        const blob = await fetchFichaCampoPdfBlob(fichaId);
        if (cancelled) return;
        objectUrl = URL.createObjectURL(blob);
        setPdfUrl(objectUrl);
      } catch (e) {
        if (!cancelled) {
          setPdfError(e instanceof Error ? e.message : 'No se pudo cargar el PDF');
        }
      }
    })();

    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [fichaId]);

  // Al cambiar de ficha se reinicia el visor durante el render (patrón de React
  // para derivar/resetear estado según props), en vez de un setState síncrono
  // dentro del efecto. React re-renderiza de inmediato sin renders en cascada.
  if (pdfFichaId !== fichaId) {
    setPdfFichaId(fichaId);
    setPdfUrl(null);
    setPdfError(null);
  }

  if (!fichaId || typeof document === 'undefined') return null;

  const handleAprobar = async () => {
    setGuardando(true);
    setError(null);
    try {
      await apiFetch(`/monitoreo/fichas/${fichaId}/aprobar`, { method: 'PATCH' });
      onActualizado();
      onClose();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Error al aprobar la ficha');
    } finally {
      setGuardando(false);
    }
  };

  const handleObservarOAnular = async () => {
    if (!accionAbierta) return;
    if (!textoAccion.trim()) {
      setError(
        accionAbierta === 'observar'
          ? 'El comentario de la observación es obligatorio.'
          : 'El motivo de anulación es obligatorio.',
      );
      return;
    }
    setGuardando(true);
    setError(null);
    try {
      const endpoint = accionAbierta === 'observar' ? 'observar' : 'anular';
      const campo = accionAbierta === 'observar' ? 'comentario' : 'motivo';
      await apiFetch(`/monitoreo/fichas/${fichaId}/${endpoint}`, {
        method: 'PATCH',
        body: { [campo]: textoAccion.trim() },
      });
      setAccionAbierta(null);
      setTextoAccion('');
      onActualizado();
      onClose();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Error al procesar la acción');
    } finally {
      setGuardando(false);
    }
  };

  const handleGuardarEdicion = async () => {
    if (!campos) return;
    setGuardando(true);
    setError(null);
    try {
      await apiFetch(`/monitoreo/fichas/${fichaId}/campos-generales`, {
        method: 'PATCH',
        body: {
          ...campos,
          valorMin: campos.valorMin || undefined,
          valorMax: campos.valorMax || undefined,
          valorPico: campos.valorPico || undefined,
          valorTwa: campos.valorTwa || undefined,
          limitePermisible: campos.limitePermisible || undefined,
        },
      });
      setEditando(false);
      onActualizado();
      const actualizado = await apiFetch<DetalleResponse>(`/monitoreo/fichas/${fichaId}/revision`);
      setData(actualizado);
      setCampos(aCamposEditables(actualizado.ficha));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Error al guardar los cambios');
    } finally {
      setGuardando(false);
    }
  };

  // Portal a <body>: el modal se monta dentro de tarjetas con `transform` en
  // hover (p. ej. las tarjetas de agente en Informes). Un ancestro con
  // transform se vuelve el containing block de `position: fixed`, así que al
  // entrar/salir el hover el modal (y el iframe del PDF) se movía y
  // redimensionaba, reiniciando el visor de Chrome (parpadeo). Renderizar en
  // document.body lo aísla de cualquier transform de ancestros.
  return createPortal(
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
      <div className="bg-white dark:bg-project-panel rounded-2xl max-w-4xl w-full max-h-[90vh] overflow-y-auto p-6 shadow-xl">
        <div className="flex items-start justify-between gap-3 mb-4">
          <div>
            <h2 className="text-lg font-bold text-[#0B2341] dark:text-white">
              {data ? `${data.ficha.agenteNombre} — ${data.ficha.proyectoNombre}` : 'Cargando ficha…'}
            </h2>
            {data && (
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                {data.ficha.proyectoCodigo ? `${data.ficha.proyectoCodigo} · ` : ''}
                Estado: <span className="font-semibold">{data.ficha.estado}</span>
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 text-xl leading-none"
          >
            ×
          </button>
        </div>

        {cargando && <p className="text-sm text-gray-500 py-8 text-center">Cargando…</p>}
        {error && (
          <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-700/40 dark:bg-red-900/20 dark:text-red-300">
            {error}
          </div>
        )}

        {data && !cargando && (
          <>
            {(data.ficha.estado === 'aprobada' || data.ficha.estado === 'anulado') && (
              <div
                className={`mb-4 rounded-lg px-3 py-2 text-xs font-semibold ${
                  data.ficha.estado === 'aprobada'
                    ? 'bg-green-50 text-green-800 dark:bg-green-900/20 dark:text-green-400'
                    : 'bg-red-50 text-red-800 dark:bg-red-900/20 dark:text-red-400'
                }`}
              >
                {data.ficha.estado === 'aprobada'
                  ? '✓ Ficha aprobada. Ya no puede editarse.'
                  : '✕ Ficha anulada. Ya no puede editarse ni aprobarse.'}
              </div>
            )}

            <section className="mb-5">
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-sm font-bold text-gray-700 dark:text-gray-300">Ficha de campo</h3>
                {!editando && !['aprobada', 'anulado'].includes(data.ficha.estado) && (
                  <button
                    type="button"
                    onClick={() => setEditando(true)}
                    className="text-sm font-bold px-5 py-2.5 rounded-full bg-project text-on-project shadow-sm hover:bg-project-hover transition-colors"
                  >
                    ✎ Editar
                  </button>
                )}
              </div>

              {!editando ? (
                <div>
                  <div className="rounded-lg overflow-hidden border border-gray-200 dark:border-white/10 bg-gray-100 dark:bg-slate-900/40 h-[70vh] flex items-center justify-center">
                    {pdfError ? (
                      <p className="text-xs text-red-600 dark:text-red-400 px-4 text-center">{pdfError}</p>
                    ) : pdfUrl ? (
                      <iframe
                        src={pdfUrl}
                        title="Ficha de campo (PDF)"
                        className="w-full h-full bg-white"
                      />
                    ) : (
                      <p className="text-sm text-gray-500 dark:text-gray-400">Cargando PDF…</p>
                    )}
                  </div>
                  <div className="mt-2 text-right">
                    <a
                      href={urlFichaCampoPdf(fichaId)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-xs font-medium text-project hover:underline"
                    >
                      Abrir PDF en pestaña nueva ↗
                    </a>
                  </div>
                </div>
              ) : campos && (
                <div className="grid grid-cols-2 gap-3 text-sm">
                  <CampoEditable label="Evaluado" value={campos.nombreEvaluado} onChange={(v) => setCampos({ ...campos, nombreEvaluado: v })} />
                  <CampoEditable label="DNI" value={campos.dniEvaluado} onChange={(v) => setCampos({ ...campos, dniEvaluado: v })} />
                  <CampoEditable label="Puesto" value={campos.puestoEvaluado} onChange={(v) => setCampos({ ...campos, puestoEvaluado: v })} />
                  <CampoEditable label="Área" value={campos.areaEvaluado} onChange={(v) => setCampos({ ...campos, areaEvaluado: v })} />
                  <CampoEditable label="Punto de monitoreo" value={campos.puntoMonitoreo} onChange={(v) => setCampos({ ...campos, puntoMonitoreo: v })} />
                  <CampoEditable label="Valor mín." value={campos.valorMin} onChange={(v) => setCampos({ ...campos, valorMin: v })} />
                  <CampoEditable label="Valor máx." value={campos.valorMax} onChange={(v) => setCampos({ ...campos, valorMax: v })} />
                  <CampoEditable label="Valor pico" value={campos.valorPico} onChange={(v) => setCampos({ ...campos, valorPico: v })} />
                  <CampoEditable label="Valor TWA" value={campos.valorTwa} onChange={(v) => setCampos({ ...campos, valorTwa: v })} />
                  <CampoEditable label="Límite permisible" value={campos.limitePermisible} onChange={(v) => setCampos({ ...campos, limitePermisible: v })} />
                  <div className="col-span-2">
                    <label className="block text-xs text-gray-500 dark:text-gray-400">
                      Notas de campo
                      <textarea
                        value={campos.notasCampo}
                        onChange={(e) => setCampos({ ...campos, notasCampo: e.target.value })}
                        className={`${campoCls} min-h-[70px]`}
                      />
                    </label>
                  </div>
                  <div className="col-span-2 flex gap-2 justify-end pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setEditando(false);
                        setCampos(aCamposEditables(data.ficha));
                      }}
                      className="text-xs font-medium px-3 py-1.5 rounded-full border border-gray-200 dark:border-white/10 text-gray-600 dark:text-gray-300"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      disabled={guardando}
                      onClick={() => void handleGuardarEdicion()}
                      className="text-xs font-semibold px-3 py-1.5 rounded-full bg-project text-on-project disabled:opacity-50"
                    >
                      {guardando ? 'Guardando…' : 'Guardar cambios'}
                    </button>
                  </div>
                </div>
              )}
            </section>

            {esAgenteSonometria(data.ficha.agenteNombre) && <GraficoSonometria ficha={data.ficha} />}

            <section className="mb-5">
              <h3 className="text-sm font-bold text-gray-700 dark:text-gray-300 mb-2">Firmas</h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {data.firmas.map((f) => {
                  const capturada = !!f.firmaImagenUrl;
                  const obligatoria = esFirmaObligatoria(f.rolFirmante);
                  return (
                    <div
                      key={f.id}
                      className={`rounded-xl border p-3 ${
                        capturada
                          ? 'border-green-200 dark:border-green-700/40 bg-green-50/40 dark:bg-green-900/10'
                          : obligatoria
                            ? 'border-amber-300 dark:border-amber-600/50 bg-amber-50/50 dark:bg-amber-900/10'
                            : 'border-gray-200 dark:border-white/10 bg-gray-50/60 dark:bg-white/[0.03]'
                      }`}
                    >
                      <p
                        className={`text-xs font-semibold mb-1 flex items-center gap-1 ${
                          capturada
                            ? 'text-green-800 dark:text-green-400'
                            : obligatoria
                              ? 'text-amber-800 dark:text-amber-400'
                              : 'text-gray-600 dark:text-gray-400'
                        }`}
                      >
                        {ROL_LABEL[f.rolFirmante] ?? f.rolFirmante}
                        {obligatoria && (
                          <span className="text-[9px] font-bold uppercase tracking-wide text-amber-700 dark:text-amber-400">
                            · obligatoria
                          </span>
                        )}
                      </p>
                      {capturada ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={urlFirma(f.firmaImagenUrl) ?? ''}
                          alt={`Firma ${f.rolFirmante}`}
                          className="max-h-24 mx-auto border border-gray-200 rounded bg-white object-contain"
                        />
                      ) : (
                        <p
                          className={`text-[11px] py-6 text-center ${
                            obligatoria ? 'text-amber-700 dark:text-amber-400 font-medium' : 'text-gray-400'
                          }`}
                        >
                          {obligatoria ? 'Pendiente de firma' : 'Sin firma registrada'}
                        </p>
                      )}
                      <p className="text-[10px] text-gray-500 mt-1">{f.nombreFirmante ?? '—'}</p>
                    </div>
                  );
                })}
              </div>
            </section>

            {data.historial.length > 0 && (
              <section className="mb-5">
                <h3 className="text-sm font-bold text-gray-700 dark:text-gray-300 mb-2">
                  Historial de revisión
                </h3>
                <div className="space-y-2">
                  {data.historial.map((h) => (
                    <div
                      key={h.id}
                      className="rounded-lg border border-gray-100 dark:border-white/10 px-3 py-2 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-gray-700 dark:text-gray-300">
                          {ACCION_LABEL[h.accion]}
                        </span>
                        <span className="text-gray-400">{fmtFechaHistorial(h.fecha)}</span>
                      </div>
                      {h.usuarioNombre && (
                        <p className="text-gray-500 mt-0.5">Por: {h.usuarioNombre}</p>
                      )}
                      {h.comentario && (
                        <p className="text-gray-600 dark:text-gray-400 mt-0.5">{h.comentario}</p>
                      )}
                    </div>
                  ))}
                </div>
              </section>
            )}

            {!editando && accionAbierta && (
              <div className="mb-4 rounded-lg border border-gray-200 dark:border-white/10 p-3">
                <label className="block text-xs text-gray-500 dark:text-gray-400">
                  {accionAbierta === 'observar' ? 'Comentario de la observación' : 'Motivo de anulación'}
                  <textarea
                    value={textoAccion}
                    onChange={(e) => setTextoAccion(e.target.value)}
                    className={`${campoCls} min-h-[70px]`}
                    autoFocus
                  />
                </label>
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setAccionAbierta(null);
                      setTextoAccion('');
                    }}
                    className="text-xs font-medium px-3 py-1.5 rounded-full border border-gray-200 dark:border-white/10 text-gray-600 dark:text-gray-300"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    disabled={guardando}
                    onClick={() => void handleObservarOAnular()}
                    className={`text-xs font-semibold px-3 py-1.5 rounded-full text-white disabled:opacity-50 ${
                      accionAbierta === 'observar' ? 'bg-amber-600' : 'bg-red-600'
                    }`}
                  >
                    {guardando
                      ? 'Guardando…'
                      : accionAbierta === 'observar'
                        ? 'Confirmar observación'
                        : 'Confirmar anulación'}
                  </button>
                </div>
              </div>
            )}

            {!editando &&
              !accionAbierta &&
              !['aprobada', 'anulado'].includes(data.ficha.estado) &&
              authService.tienePermiso('campo', 'fichas_revisar') && (
                <div className="flex justify-end gap-2 pt-2 border-t border-gray-100 dark:border-white/10">
                  <button
                    type="button"
                    disabled={guardando}
                    onClick={() => setAccionAbierta('anular')}
                    className="text-xs font-semibold px-4 py-2 rounded-full bg-red-600 text-white disabled:opacity-50"
                  >
                    ✕ Anular
                  </button>
                  <button
                    type="button"
                    disabled={guardando}
                    onClick={() => setAccionAbierta('observar')}
                    className="text-xs font-semibold px-4 py-2 rounded-full bg-amber-600 text-white disabled:opacity-50"
                  >
                    ✎ Observar
                  </button>
                  <button
                    type="button"
                    disabled={guardando}
                    onClick={() => void handleAprobar()}
                    className="text-xs font-semibold px-4 py-2 rounded-full bg-green-600 text-white disabled:opacity-50"
                  >
                    {guardando ? 'Aprobando…' : '✓ Aprobar ficha'}
                  </button>
                </div>
              )}
          </>
        )}
      </div>
    </div>,
    document.getElementById('operacion-portales') ?? document.body,
  );
}

function esAgenteSonometria(agenteNombre: string): boolean {
  return agenteNombre.toLowerCase().includes('sonometr');
}

/** Reconstruye los gráficos de sonometría (serie temporal, percentiles Ln,
 *  resumen vs. límite y distribución) a partir de los datos guardados con la
 *  ficha, para mostrarlos también en la revisión de aprobar/observar/anular. */
function GraficoSonometria({ ficha }: { ficha: FichaDetalle }) {
  const datos = ficha.datosAgente ?? {};
  const serieTemporal = Array.isArray(datos['serieTemporal'])
    ? (datos['serieTemporal'] as PuntoSerieTemporal[])
    : [];
  const estadisticas = Array.isArray(datos['estadisticas'])
    ? (datos['estadisticas'] as PuntoEstadistica[])
    : [];
  const percentiles = Array.isArray(datos['percentiles']) ? (datos['percentiles'] as PercentilLn[]) : [];

  const curvaDistribucion =
    estadisticas.length > 0
      ? [...estadisticas].sort((a, b) => a.nivel - b.nivel).map((s) => ({ nivel: s.nivel, frecuencia: s.conteo }))
      : [];

  const modaNivel =
    estadisticas.length > 0
      ? estadisticas.find((e) => e.conteo === Math.max(...estadisticas.map((x) => x.conteo)))?.nivel ?? null
      : null;

  const barrasResumen = [
    ficha.valorMin ? { nombre: 'Mín', valor: Number(ficha.valorMin) } : null,
    ficha.valorMax ? { nombre: 'Máx', valor: Number(ficha.valorMax) } : null,
    ficha.valorPico ? { nombre: 'Pico', valor: Number(ficha.valorPico) } : null,
    ficha.valorTwa ? { nombre: 'TWA', valor: Number(ficha.valorTwa) } : null,
  ].filter((i): i is { nombre: string; valor: number } => i !== null && Number.isFinite(i.valor));

  if (serieTemporal.length === 0 && percentiles.length === 0 && barrasResumen.length === 0 && curvaDistribucion.length === 0) {
    return null;
  }

  return (
    <section className="mb-5">
      <h3 className="text-sm font-bold text-gray-700 dark:text-gray-300 mb-2">Análisis gráfico</h3>
      <div className="space-y-5">
        {percentiles.length > 0 && (
          <div>
            <p className="text-[11px] font-semibold text-gray-600 dark:text-gray-300 mb-1">Perfil estadístico Ln</p>
            <div className="h-56 bg-[#0e1c2f] rounded-lg p-2">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={percentiles}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e2d40" />
                  <XAxis dataKey="percentil" tick={{ fontSize: 10, fill: '#94a3b8' }} stroke="#1e2d40" />
                  <YAxis tick={{ fontSize: 10, fill: '#94a3b8' }} unit=" dB(A)" width={60} stroke="#1e2d40" />
                  <Tooltip
                    contentStyle={{ backgroundColor: '#0e1c2f', border: '1px solid #1e2d40', borderRadius: 6, fontSize: 11 }}
                    labelStyle={{ color: '#94a3b8' }}
                    formatter={(v) => [`${v} dB(A)`, 'Nivel']}
                    labelFormatter={(p) => `L${p} (excedido ${p}% del tiempo)`}
                  />
                  <Line type="monotone" dataKey="nivel" stroke="#22d3ee" strokeWidth={2} dot={percentiles.length <= 10} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}

        {serieTemporal.length > 0 && (
          <div>
            <p className="text-[11px] font-semibold text-gray-600 dark:text-gray-300 mb-1">Evolución temporal</p>
            <div className="h-56 bg-[#0e1c2f] rounded-lg p-2">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={serieTemporal}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e2d40" />
                  <XAxis dataKey="minuto" tick={{ fontSize: 10, fill: '#94a3b8' }} stroke="#1e2d40" />
                  <YAxis tick={{ fontSize: 10, fill: '#94a3b8' }} unit=" dB(A)" width={60} stroke="#1e2d40" />
                  <Tooltip
                    contentStyle={{ backgroundColor: '#0e1c2f', border: '1px solid #1e2d40', borderRadius: 6, fontSize: 11 }}
                    labelStyle={{ color: '#94a3b8' }}
                    formatter={(v) => [`${v} dB(A)`, 'Nivel']}
                    labelFormatter={(m) => `Minuto ${m}`}
                  />
                  <Line type="monotone" dataKey="nivel" stroke="#22d3ee" strokeWidth={2} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}

        {barrasResumen.length > 0 && (
          <div>
            <p className="text-[11px] font-semibold text-gray-600 dark:text-gray-300 mb-1">
              Resumen vs. límite permisible
            </p>
            <div className="h-44">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={barrasResumen}>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                  <XAxis dataKey="nombre" tick={{ fontSize: 10 }} />
                  <YAxis tick={{ fontSize: 10 }} width={50} />
                  <Tooltip formatter={(v) => `${v} dB(A)`} />
                  <Bar dataKey="valor" fill="var(--lg-primary)" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}

        {curvaDistribucion.length > 0 && (
          <div>
            <p className="text-[11px] font-semibold text-gray-600 dark:text-gray-300 mb-1">Distribución de valores</p>
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={curvaDistribucion}>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                  <XAxis dataKey="nivel" tick={{ fontSize: 10 }} />
                  <YAxis tick={{ fontSize: 10 }} width={50} />
                  <Tooltip
                    formatter={(v) => [`${v} eventos`, 'Frecuencia']}
                    labelFormatter={(n) => `${Number(n).toFixed(1)} dB(A)`}
                    contentStyle={{ backgroundColor: '#f3f4f6', border: '1px solid #d1d5db', borderRadius: 6, fontSize: 11 }}
                  />
                  <Area type="monotone" dataKey="frecuencia" fill="#22d3ee" stroke="#06b6d4" strokeWidth={2} isAnimationActive={false} />
                  {ficha.valorTwa && (
                    <ReferenceLine
                      x={Number(ficha.valorTwa)}
                      stroke="#ef4444"
                      strokeWidth={2}
                      label={{ value: `TWA ${ficha.valorTwa}`, position: 'top', fill: '#ef4444', fontSize: 10 }}
                    />
                  )}
                  {modaNivel !== null && (
                    <ReferenceLine
                      x={modaNivel}
                      stroke="#3b82f6"
                      strokeWidth={2}
                      label={{ value: `Moda ${modaNivel.toFixed(1)}`, position: 'top', fill: '#3b82f6', fontSize: 10 }}
                    />
                  )}
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

function CampoEditable({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <label className="block text-xs text-gray-500 dark:text-gray-400">
      {label}
      <input type="text" value={value} onChange={(e) => onChange(e.target.value)} className={campoCls} />
    </label>
  );
}
