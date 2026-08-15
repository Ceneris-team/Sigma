'use client';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { apiFetch, ApiError } from '@/lib/api';
import { slugAgenteCv } from '@/modules/monitoreo/cerro-verde-cadenas.util';

const CV_ACCENT = 'rgb(255, 225, 108)';

interface FichaDetalle {
  id: string;
  proyectoId: string;
  fechaCampo: string;
  dniEvaluado: string | null;
  nombreEvaluado: string | null;
  puestoEvaluado: string | null;
  codigoCadena: string | null;
  estado: string;
  agenteNombre: string;
  proyectoCodigo: string | null;
  proyectoNombre: string;
  createdAt: string;
  fechaCompletado: string | null;
  creadoPorNombre: string | null;
  completadoPorNombre: string | null;
  /** Solo se usan para saber si existe el snapshot (habilitar/deshabilitar el
   *  botón): el contenido en sí lo carga la pantalla real del agente dentro
   *  del iframe (`useCargarBorrador` intercambia `datosAgente` por el
   *  snapshot pedido en `?version=`), no este modal. */
  datosAgenteCampo: Record<string, unknown> | null;
  datosAgenteOficina: Record<string, unknown> | null;
}

interface HistorialItem {
  id: string;
  accion: 'aprobada' | 'observada' | 'anulada' | 'enviada' | 'editada';
  usuarioId: string | null;
  usuarioNombre: string | null;
  comentario: string | null;
  fecha: string;
}

interface DetalleResponse {
  ficha: FichaDetalle;
  historial: HistorialItem[];
}

const ACCION_LABEL: Record<HistorialItem['accion'], string> = {
  aprobada: '✓ Aprobada',
  observada: '✎ Observada',
  anulada: '✕ Anulada',
  enviada: '↗ Enviada a revisión',
  editada: '✎ Editada por gabinete',
};

function fmtFechaHistorial(iso: string): string {
  return new Date(iso).toLocaleString('es-PE', { dateStyle: 'medium', timeStyle: 'short' });
}

/** Ruta de la pantalla real del agente, en modo revisión y de solo lectura
 *  para una etapa (`version`): la misma pantalla que llenó el monitorista,
 *  no un facsímil — `useCargarBorrador` hace el intercambio de `datosAgente`
 *  y cada página bloquea Guardar/Editar/Aprobar cuando `?version` viene en la
 *  URL (ver `versionHistorica` en cada `page.tsx` de agente). */
function urlVersion(
  ficha: FichaDetalle,
  version: 'campo' | 'oficina' | 'gabinete',
  autor: string | null,
  fecha: string | null,
): string | null {
  const slug = slugAgenteCv(ficha.agenteNombre);
  if (!slug) return null;
  const params = new URLSearchParams({
    proyectoId: ficha.proyectoId,
    ficha_id: ficha.id,
    modo: 'revision',
    version,
  });
  if (autor) params.set('versionAutor', autor);
  if (fecha) params.set('versionFecha', fecha);
  return `/inicioCV/${slug}?${params.toString()}`;
}

/** "Ventana superpuesta" (segundo nivel de modal) con la ficha real, tal como
 *  quedó en esa etapa — reutiliza la pantalla completa del agente en un
 *  iframe en vez de un facsímil, para que se vea exactamente como la llenó
 *  quien la llenó. */
function VersionOverlay({ titulo, url, onClose }: { titulo: string; url: string; onClose: () => void }) {
  if (typeof document === 'undefined') return null;
  return createPortal(
    <div className="fixed inset-0 z-[60] bg-black/70 flex items-center justify-center p-3 sm:p-6">
      <div className="bg-white dark:bg-[#0e1c2f] rounded-2xl w-full h-full max-w-[1400px] flex flex-col shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between gap-3 px-4 py-2.5 border-b border-gray-100 dark:border-white/10 shrink-0">
          <h3 className="text-sm font-bold text-[#0B2341] dark:text-white">{titulo}</h3>
          <button
            type="button"
            onClick={onClose}
            className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 text-2xl leading-none px-2"
          >
            ×
          </button>
        </div>
        <iframe src={url} title={titulo} className="w-full flex-1 border-0" />
      </div>
    </div>,
    document.body,
  );
}

/**
 * Modal "Visualizar" de una cadena ya aprobada de Cerro Verde. Solo lectura:
 * la aprobación/edición real vive en la pantalla completa del agente
 * (`?modo=revision`, ver `RevisionPanel` → "Revisar" en Pendientes). Muestra
 * el historial de revisión y, por cada etapa que haya dejado un snapshot
 * congelado, un botón para ver esa versión — primero la del monitorista de
 * campo, luego la de oficina (al generar el reporte) y, solo si gabinete la
 * editó después, esa versión también (si no la tocó, el historial de abajo
 * ya deja ver quién la aprobó).
 */
export function CvRevisionFichaModal({
  fichaId,
  onClose,
  onActualizado: _onActualizado,
}: {
  fichaId: string | null;
  onClose: () => void;
  /** Ya no se usa (el modal no vuelve a escribir nada), se mantiene en la
   *  firma para no tocar a los 3 lugares que lo invocan. */
  onActualizado?: () => void;
}) {
  const [data, setData] = useState<DetalleResponse | null>(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState<'campo' | 'oficina' | 'gabinete' | null>(null);

  // Al abrir OTRA ficha, la versión elegida en la anterior no aplica. El reseteo
  // va durante el render (patrón "adjusting state during rendering" de React) y
  // no dentro del efecto, que dispara `react-hooks/set-state-in-effect`.
  const [versionFichaId, setVersionFichaId] = useState<string | null>(fichaId);
  if (versionFichaId !== fichaId) {
    setVersionFichaId(fichaId);
    setVersion(null);
  }

  useEffect(() => {
    if (!fichaId) return;
    let cancelled = false;

    (async () => {
      setCargando(true);
      setError(null);
      try {
        const res = await apiFetch<DetalleResponse>(`/monitoreo/fichas/${fichaId}/revision`);
        if (!cancelled) setData(res);
      } catch (e) {
        if (!cancelled) setError(e instanceof ApiError ? e.message : 'Error al cargar la ficha');
      } finally {
        if (!cancelled) setCargando(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [fichaId]);

  if (!fichaId || typeof document === 'undefined') return null;

  const ficha = data?.ficha;
  const historial = data?.historial ?? [];
  // Si hay una acción "editada" en el historial, la versión actual
  // (`datosAgente`) ya no es igual a la que oficina reportó — es la de
  // gabinete. Si no hay ninguna, no tiene sentido ofrecer una tercera
  // versión: sería idéntica a la de oficina.
  const edicionGabinete = historial.find((h) => h.accion === 'editada') ?? null;

  const urlCampo = ficha && ficha.datosAgenteCampo
    ? urlVersion(ficha, 'campo', ficha.creadoPorNombre, fmtFechaHistorial(ficha.createdAt))
    : null;
  const urlOficina = ficha && ficha.datosAgenteOficina
    ? urlVersion(
        ficha,
        'oficina',
        ficha.completadoPorNombre ?? ficha.creadoPorNombre,
        ficha.fechaCompletado ? fmtFechaHistorial(ficha.fechaCompletado) : null,
      )
    : null;
  const urlGabinete = ficha && edicionGabinete
    ? urlVersion(ficha, 'gabinete', edicionGabinete.usuarioNombre, fmtFechaHistorial(edicionGabinete.fecha))
    : null;

  return (
    <>
      {createPortal(
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#0e1c2f] rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 shadow-xl">
            <div className="flex items-start justify-between gap-3 mb-4">
              <div>
                <h2 className="text-lg font-bold text-[#0B2341] dark:text-white">
                  {ficha ? `${ficha.agenteNombre} — ${ficha.proyectoNombre}` : 'Cargando ficha…'}
                </h2>
                {ficha && (
                  <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                    {ficha.proyectoCodigo ? `${ficha.proyectoCodigo} · ` : ''}
                    {ficha.codigoCadena ? `${ficha.codigoCadena} · ` : ''}
                    {fmtFechaHistorial(ficha.fechaCampo)} — {ficha.nombreEvaluado || 'Sin colaborador asignado'}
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

            {ficha && !cargando && (
              <>
                <section className="mb-5">
                  <h3 className="text-sm font-bold text-gray-700 dark:text-gray-300 mb-2">Versiones</h3>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={!urlCampo}
                      onClick={() => setVersion('campo')}
                      className="text-xs font-semibold px-3 py-1.5 rounded-full border border-[var(--lg-overlay-border-strong,#e5e7eb)] text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-white/5 disabled:opacity-40 transition-colors"
                    >
                      Versión de campo {ficha.creadoPorNombre ? `(${ficha.creadoPorNombre})` : ''}
                    </button>
                    <button
                      type="button"
                      disabled={!urlOficina}
                      onClick={() => setVersion('oficina')}
                      className="text-xs font-semibold px-3 py-1.5 rounded-full border border-[var(--lg-overlay-border-strong,#e5e7eb)] text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-white/5 disabled:opacity-40 transition-colors"
                    >
                      Versión de oficina {ficha.completadoPorNombre ? `(${ficha.completadoPorNombre})` : ''}
                    </button>
                    {urlGabinete && (
                      <button
                        type="button"
                        onClick={() => setVersion('gabinete')}
                        className="text-xs font-semibold px-3 py-1.5 rounded-full"
                        style={{ color: CV_ACCENT, background: 'rgba(255, 225, 108, 0.10)', border: '1px solid rgba(255, 225, 108, 0.30)' }}
                      >
                        Versión editada por gabinete
                        {edicionGabinete?.usuarioNombre ? ` (${edicionGabinete.usuarioNombre})` : ''}
                      </button>
                    )}
                  </div>
                  {!edicionGabinete && (
                    <p className="text-xs text-gray-400 dark:text-gray-500 mt-2">
                      Gabinete no editó esta cadena — quién la aprobó queda en el historial de abajo.
                    </p>
                  )}
                </section>

                {historial.length > 0 && (
                  <section>
                    <h3 className="text-sm font-bold text-gray-700 dark:text-gray-300 mb-2">
                      Historial de revisión
                    </h3>
                    <div className="space-y-2">
                      {historial.map((h) => (
                        <div
                          key={h.id}
                          className="rounded-lg border border-gray-100 dark:border-white/10 px-3 py-2 text-xs"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-gray-700 dark:text-gray-300">
                              {ACCION_LABEL[h.accion] ?? h.accion}
                            </span>
                            <span className="text-gray-400">{fmtFechaHistorial(h.fecha)}</span>
                          </div>
                          {h.usuarioNombre && <p className="text-gray-500 mt-0.5">Por: {h.usuarioNombre}</p>}
                          {h.comentario && <p className="text-gray-600 dark:text-gray-400 mt-0.5">{h.comentario}</p>}
                        </div>
                      ))}
                    </div>
                  </section>
                )}
              </>
            )}
          </div>
        </div>,
        document.body,
      )}

      {version === 'campo' && urlCampo && (
        <VersionOverlay titulo="Versión de campo" url={urlCampo} onClose={() => setVersion(null)} />
      )}
      {version === 'oficina' && urlOficina && (
        <VersionOverlay titulo="Versión de oficina" url={urlOficina} onClose={() => setVersion(null)} />
      )}
      {version === 'gabinete' && urlGabinete && (
        <VersionOverlay titulo="Versión editada por gabinete" url={urlGabinete} onClose={() => setVersion(null)} />
      )}
    </>
  );
}
