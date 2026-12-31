'use client';

import type { ReactNode } from 'react';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  IconAlertTriangle,
  IconBan,
  IconBuildingSkyscraper,
  IconChevronRight,
  IconCircleCheck,
  IconEdit,
  IconFileCheck,
  IconSend2,
  IconUser,
  IconUserEdit,
  IconX,
} from '@tabler/icons-react';
import { apiFetch, ApiError } from '@/lib/api';
import { slugAgentePlantilla } from '@/modules/monitoreo/cadenas-plantilla.util';
import { enEspacio } from '@/modules/espacios/useRutaEspacio';

const PLANTILLA_ACCENT = 'var(--lg-primary)';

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
   *  del iframe — `useCargarBorradorPlantilla` (12 pantallas) y `useCargarBorrador`
   *  (las 2 que aún usan el hook de San Martín) intercambian `datosAgente`
   *  por el snapshot pedido en `?version=`—, no este modal. */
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
  aprobada: 'Aprobada',
  observada: 'Observada',
  anulada: 'Anulada',
  enviada: 'Enviada a revisión',
  editada: 'Editada por gabinete',
};

const ACCION_ESTILO: Record<HistorialItem['accion'], { icon: ReactNode; color: string; bg: string }> = {
  aprobada: { icon: <IconCircleCheck size={14} />, color: '#16a34a', bg: 'rgba(22,163,74,0.12)' },
  observada: { icon: <IconAlertTriangle size={14} />, color: '#d97706', bg: 'rgba(217,119,6,0.12)' },
  anulada: { icon: <IconBan size={14} />, color: '#dc2626', bg: 'rgba(220,38,38,0.12)' },
  enviada: { icon: <IconSend2 size={14} />, color: '#2563eb', bg: 'rgba(37,99,235,0.12)' },
  editada: { icon: <IconEdit size={14} />, color: '#7c3aed', bg: 'rgba(124,58,237,0.12)' },
};

function fmtFechaHistorial(iso: string): string {
  return new Date(iso).toLocaleString('es-PE', { dateStyle: 'medium', timeStyle: 'short' });
}

/** Ruta de la pantalla real del agente, en modo revisión y de solo lectura
 *  para una etapa (`version`): la misma pantalla que llenó el monitorista,
 *  no un facsímil — el hook de carga hace el intercambio de `datosAgente` por
 *  el snapshot de esa etapa y cada página bloquea Guardar/Editar/Aprobar
 *  cuando `?version` viene en la URL (ver `versionHistorica` en cada
 *  `page.tsx` de agente). */
function urlVersion(
  ficha: FichaDetalle,
  version: 'campo' | 'oficina' | 'gabinete',
  autor: string | null,
  fecha: string | null,
): string | null {
  const slug = slugAgentePlantilla(ficha.agenteNombre);
  if (!slug) return null;
  const params = new URLSearchParams({
    proyectoId: ficha.proyectoId,
    ficha_id: ficha.id,
    modo: 'revision',
    version,
    // Marca que la pantalla se abre DENTRO de la ventana superpuesta: oculta su
    // botón REGRESAR, que ahí navegaría al panel dentro del propio iframe
    // (la app anidada dentro de sí misma). La salida es el botón "Cerrar" de
    // la ventana. Ver `incrustado` en cada `page.tsx` de agente.
    incrustado: '1',
  });
  if (autor) params.set('versionAutor', autor);
  if (fecha) params.set('versionFecha', fecha);
  return enEspacio(`/campo/${slug}?${params.toString()}`);
}

/** Fila clicable de la sección "Versiones" — icono + etiqueta + autor/fecha,
 *  en vez del grupo de píldoras de antes (poco legible con nombres largos de
 *  gabinetista/monitorista). Deshabilitada cuando esa etapa no dejó snapshot. */
function VersionRow({
  icon,
  titulo,
  autor,
  fecha,
  onClick,
  disabled,
  destacado,
}: {
  icon: ReactNode;
  titulo: string;
  autor: string | null;
  fecha: string | null;
  onClick: () => void;
  disabled?: boolean;
  destacado?: boolean;
}) {
  const detalle = [autor, fecha].filter(Boolean).join(' · ');
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
        destacado
          ? 'border-project/35 bg-project/8 hover:bg-project/14'
          : 'border-gray-100 dark:border-white/10 hover:bg-gray-50 dark:hover:bg-white/5'
      }`}
    >
      <span
        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
          destacado ? '' : 'bg-gray-100 text-gray-500 dark:bg-white/10 dark:text-gray-400'
        }`}
        style={destacado ? { color: PLANTILLA_ACCENT, background: 'color-mix(in srgb, var(--lg-primary) 16%, transparent)' } : undefined}
      >
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-xs font-semibold text-gray-700 dark:text-gray-200">{titulo}</span>
        <span className="block text-[11px] text-gray-400 dark:text-gray-500 truncate">
          {detalle || (disabled ? 'Sin registro para esta etapa' : ' ')}
        </span>
      </span>
      {!disabled && <IconChevronRight size={14} className="shrink-0 text-gray-300 dark:text-gray-600" />}
    </button>
  );
}

/** "Ventana superpuesta" (segundo nivel de modal) con la ficha real, tal como
 *  quedó en esa etapa — reutiliza la pantalla completa del agente en un
 *  iframe en vez de un facsímil, para que se vea exactamente como la llenó
 *  quien la llenó.
 *
 *  Cerrar esta ventana es la ÚNICA salida: la pantalla de dentro oculta su
 *  REGRESAR cuando viene con `?incrustado=1` (si no, navegaría al panel dentro
 *  del iframe y dejaría la app anidada dentro de sí misma). Por eso el botón
 *  de cerrar es explícito y visible —no una "×" gris de 24px— y además
 *  responde a Escape. */
function VersionOverlay({ titulo, url, onClose }: { titulo: string; url: string; onClose: () => void }) {
  useEffect(() => {
    const alPulsar = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', alPulsar);
    return () => window.removeEventListener('keydown', alPulsar);
  }, [onClose]);

  if (typeof document === 'undefined') return null;
  return createPortal(
    <div className="fixed inset-0 z-[60] bg-black/70 flex items-center justify-center p-3 sm:p-6">
      <div className="bg-white dark:bg-project-panel rounded-2xl w-full h-full max-w-[1400px] flex flex-col shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between gap-3 px-4 py-2.5 border-b border-gray-100 dark:border-white/10 shrink-0">
          <h3 className="text-sm font-bold text-[#0B2341] dark:text-white truncate">{titulo}</h3>
          <button
            type="button"
            onClick={onClose}
            autoFocus
            title="Cerrar esta versión (Esc)"
            aria-label="Cerrar esta versión"
            className="shrink-0 inline-flex items-center gap-1.5 rounded-full px-3.5 h-9 text-xs font-bold text-black shadow-sm transition-transform duration-150 hover:scale-[1.03] focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-project/90"
            style={{ background: PLANTILLA_ACCENT, color: 'var(--lg-on-primary)' }}
          >
            <IconX size={15} stroke={2.5} />
            CERRAR
          </button>
        </div>
        <iframe src={url} title={titulo} className="w-full flex-1 border-0" />
      </div>
    </div>,
    document.getElementById('operacion-portales') ?? document.body,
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
export function PlantillaRevisionFichaModal({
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
          <div className="bg-white dark:bg-project-panel rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 shadow-xl">
            <div className="flex items-start justify-between gap-3 mb-5">
              <div className="flex items-start gap-3 min-w-0">
                <span
                  className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
                  style={{
                    color: PLANTILLA_ACCENT,
                    background: 'color-mix(in srgb, var(--lg-primary) 12%, transparent)',
                    border: '1px solid color-mix(in srgb, var(--lg-primary) 30%, transparent)',
                  }}
                >
                  <IconFileCheck size={19} />
                </span>
                <div className="min-w-0">
                  <h2 className="text-base font-bold text-[#0B2341] dark:text-white truncate">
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
              </div>
              <button
                type="button"
                onClick={onClose}
                className="shrink-0 flex h-8 w-8 items-center justify-center rounded-full text-gray-400 hover:text-gray-600 hover:bg-gray-100 dark:hover:bg-white/10 dark:hover:text-gray-200 text-xl leading-none transition-colors"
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
                <section className="mb-6">
                  <h3 className="text-[11px] font-bold uppercase tracking-[0.08em] text-gray-400 dark:text-gray-500 mb-2.5">
                    Versiones
                  </h3>
                  <div className="flex flex-col gap-2">
                    <VersionRow
                      icon={<IconUser size={16} />}
                      titulo="Versión de campo"
                      autor={ficha.creadoPorNombre}
                      fecha={ficha.createdAt ? fmtFechaHistorial(ficha.createdAt) : null}
                      disabled={!urlCampo}
                      onClick={() => setVersion('campo')}
                    />
                    <VersionRow
                      icon={<IconBuildingSkyscraper size={16} />}
                      titulo="Versión de oficina"
                      autor={ficha.completadoPorNombre ?? ficha.creadoPorNombre}
                      fecha={ficha.fechaCompletado ? fmtFechaHistorial(ficha.fechaCompletado) : null}
                      disabled={!urlOficina}
                      onClick={() => setVersion('oficina')}
                    />
                    {urlGabinete && (
                      <VersionRow
                        destacado
                        icon={<IconUserEdit size={16} />}
                        titulo="Versión editada por gabinete"
                        autor={edicionGabinete?.usuarioNombre ?? null}
                        fecha={edicionGabinete ? fmtFechaHistorial(edicionGabinete.fecha) : null}
                        onClick={() => setVersion('gabinete')}
                      />
                    )}
                  </div>
                  {!edicionGabinete && (
                    <p className="text-xs text-gray-400 dark:text-gray-500 mt-2.5">
                      Gabinete no editó esta cadena — quién la aprobó queda en el historial de abajo.
                    </p>
                  )}
                </section>

                {historial.length > 0 && (
                  <section>
                    <h3 className="text-[11px] font-bold uppercase tracking-[0.08em] text-gray-400 dark:text-gray-500 mb-2.5">
                      Historial de revisión
                    </h3>
                    <div className="flex flex-col gap-2">
                      {historial.map((h) => {
                        const estilo = ACCION_ESTILO[h.accion];
                        return (
                          <div
                            key={h.id}
                            className="flex gap-2.5 rounded-xl border border-gray-100 dark:border-white/10 px-3 py-2.5 text-xs"
                          >
                            <span
                              className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full"
                              style={estilo ? { color: estilo.color, background: estilo.bg } : undefined}
                            >
                              {estilo?.icon}
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-semibold text-gray-700 dark:text-gray-300">
                                  {ACCION_LABEL[h.accion] ?? h.accion}
                                </span>
                                <span className="text-gray-400 shrink-0">{fmtFechaHistorial(h.fecha)}</span>
                              </div>
                              {h.usuarioNombre && <p className="text-gray-500 mt-0.5">Por: {h.usuarioNombre}</p>}
                              {h.comentario && <p className="text-gray-600 dark:text-gray-400 mt-0.5">{h.comentario}</p>}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                )}
              </>
            )}
          </div>
        </div>,
        document.getElementById('operacion-portales') ?? document.body,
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
