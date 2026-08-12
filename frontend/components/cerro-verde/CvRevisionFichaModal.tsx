'use client';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { apiFetch, ApiError } from '@/lib/api';

const CV_ACCENT = 'rgb(255, 225, 108)';

interface FichaDetalle {
  id: string;
  fechaCampo: string;
  dniEvaluado: string | null;
  nombreEvaluado: string | null;
  puestoEvaluado: string | null;
  valorMin: string | null;
  valorMax: string | null;
  valorPico: string | null;
  valorTwa: string | null;
  unidad: string;
  limitePermisible: string | null;
  codigoCadena: string | null;
  estado: string;
  notasCampo: string | null;
  agenteNombre: string;
  proyectoCodigo: string | null;
  proyectoNombre: string;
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

type CamposEditables = {
  nombreEvaluado: string;
  dniEvaluado: string;
  puestoEvaluado: string;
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

/**
 * Modal de revisión de cadenas de Cerro Verde. A diferencia de
 * `RevisionFichaModal` (San Martín, aún en uso por sus propias pantallas), NO
 * muestra la ficha de campo genérica en PDF (esa plantilla es de SM, no
 * aplica a CV) ni la sección de Firmas (Colaborador/Monitorista/Jefe SSOMAC,
 * tampoco es el modelo de CV).
 *
 * Acciones: **Aprobar**, **Editar** los campos generales y **Observar** con un
 * motivo. "Observar" había quedado fuera en el rediseño del 2026-08-05 (solo
 * Aprobar / Editar→Aprobar), pero se reincorporó el 2026-08-10 a pedido del
 * usuario: sin ella, "Revisadas → Devueltas para corregir" no podía llenarse
 * nunca y el monitorista no tenía forma de enterarse de un error. "Anular"
 * sigue fuera del flujo de CV.
 */
export function CvRevisionFichaModal({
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
  // Observación: el motivo es obligatorio, así que el formulario se abre aparte
  // en vez de pedirlo con un `prompt()`.
  const [observando, setObservando] = useState(false);
  const [motivo, setMotivo] = useState('');

  // Abrir otra cadena tiene que dejar el modal en su estado de partida (ni
  // editando, ni con un motivo de observación a medio escribir). El reinicio va
  // durante el render y no en un efecto: es estado derivado de `fichaId`, y así
  // no hay un render intermedio mostrando el formulario de la cadena anterior
  // (mismo patrón que `mi-firma/page.tsx`, recomendado por React).
  const [fichaPrevia, setFichaPrevia] = useState(fichaId);
  if (fichaId !== fichaPrevia) {
    setFichaPrevia(fichaId);
    setEditando(false);
    setObservando(false);
    setMotivo('');
  }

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

  const handleObservar = async () => {
    const comentario = motivo.trim();
    if (!comentario) return;
    setGuardando(true);
    setError(null);
    try {
      await apiFetch(`/monitoreo/fichas/${fichaId}/observar`, {
        method: 'PATCH',
        body: { comentario },
      });
      onActualizado();
      onClose();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Error al observar la cadena');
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

  return createPortal(
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
      <div className="bg-white dark:bg-[#0e1c2f] rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 shadow-xl">
        <div className="flex items-start justify-between gap-3 mb-4">
          <div>
            <h2 className="text-lg font-bold text-[#0B2341] dark:text-white">
              {data ? `${data.ficha.agenteNombre} — ${data.ficha.proyectoNombre}` : 'Cargando ficha…'}
            </h2>
            {data && (
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                {data.ficha.proyectoCodigo ? `${data.ficha.proyectoCodigo} · ` : ''}
                {data.ficha.codigoCadena ? `${data.ficha.codigoCadena} · ` : ''}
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
                <h3 className="text-sm font-bold text-gray-700 dark:text-gray-300">Datos de la cadena</h3>
                {!editando && !['aprobada', 'anulado'].includes(data.ficha.estado) && (
                  <button
                    type="button"
                    onClick={() => setEditando(true)}
                    className="text-sm font-bold px-5 py-2.5 rounded-full bg-[#185FA5] text-white shadow-sm hover:bg-[#134a82] transition-colors"
                  >
                    ✎ Editar
                  </button>
                )}
              </div>

              {campos && (
                <div className="grid grid-cols-2 gap-3 text-sm">
                  <CampoValor label="Evaluado" value={campos.nombreEvaluado} editable={editando} onChange={(v) => setCampos({ ...campos, nombreEvaluado: v })} />
                  <CampoValor label="Registro / DNI" value={campos.dniEvaluado} editable={editando} onChange={(v) => setCampos({ ...campos, dniEvaluado: v })} />
                  <CampoValor label="Puesto de trabajo" value={campos.puestoEvaluado} editable={editando} onChange={(v) => setCampos({ ...campos, puestoEvaluado: v })} />
                  <CampoValor label={`Fecha de campo`} value={data.ficha.fechaCampo} editable={false} onChange={() => {}} />
                  <CampoValor label={`Valor mín. (${data.ficha.unidad})`} value={campos.valorMin} editable={editando} onChange={(v) => setCampos({ ...campos, valorMin: v })} />
                  <CampoValor label={`Valor máx. (${data.ficha.unidad})`} value={campos.valorMax} editable={editando} onChange={(v) => setCampos({ ...campos, valorMax: v })} />
                  <CampoValor label={`Valor pico (${data.ficha.unidad})`} value={campos.valorPico} editable={editando} onChange={(v) => setCampos({ ...campos, valorPico: v })} />
                  <CampoValor label={`Valor TWA (${data.ficha.unidad})`} value={campos.valorTwa} editable={editando} onChange={(v) => setCampos({ ...campos, valorTwa: v })} />
                  <CampoValor label="Límite permisible" value={campos.limitePermisible} editable={editando} onChange={(v) => setCampos({ ...campos, limitePermisible: v })} />
                  <div className="col-span-2">
                    <label className="block text-xs text-gray-500 dark:text-gray-400">
                      Notas de campo
                      {editando ? (
                        <textarea
                          value={campos.notasCampo}
                          onChange={(e) => setCampos({ ...campos, notasCampo: e.target.value })}
                          className={`${campoCls} min-h-[70px]`}
                        />
                      ) : (
                        <p className="mt-1 text-sm text-gray-800 dark:text-white min-h-[1.5em]">
                          {campos.notasCampo || '—'}
                        </p>
                      )}
                    </label>
                  </div>
                  {editando && (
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
                        className="text-xs font-semibold px-3 py-1.5 rounded-full bg-blue-600 text-white disabled:opacity-50"
                      >
                        {guardando ? 'Guardando…' : 'Guardar cambios'}
                      </button>
                    </div>
                  )}
                </div>
              )}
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
                          {ACCION_LABEL[h.accion] ?? h.accion}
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

            {!editando && !['aprobada', 'anulado'].includes(data.ficha.estado) && (
              <div className="pt-2 border-t border-gray-100 dark:border-white/10">
                {observando ? (
                  <div className="rounded-lg border border-amber-300/60 dark:border-amber-700/40 bg-amber-50 dark:bg-amber-900/10 p-3">
                    <label className="block text-xs font-semibold text-amber-800 dark:text-amber-400">
                      Motivo de la observación
                      <textarea
                        value={motivo}
                        onChange={(e) => setMotivo(e.target.value)}
                        autoFocus
                        placeholder="Explica qué debe corregir el monitorista. Lo verá tal cual en «Revisadas»."
                        className={`${campoCls} min-h-[80px] font-normal`}
                      />
                    </label>
                    <div className="flex justify-end gap-2 mt-2">
                      <button
                        type="button"
                        onClick={() => {
                          setObservando(false);
                          setMotivo('');
                        }}
                        className="text-xs font-medium px-3 py-1.5 rounded-full border border-gray-200 dark:border-white/10 text-gray-600 dark:text-gray-300"
                      >
                        Cancelar
                      </button>
                      <button
                        type="button"
                        disabled={guardando || !motivo.trim()}
                        onClick={() => void handleObservar()}
                        className="text-xs font-semibold px-4 py-1.5 rounded-full bg-amber-500 text-white disabled:opacity-50"
                      >
                        {guardando ? 'Devolviendo…' : 'Devolver para corregir'}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      disabled={guardando}
                      onClick={() => setObservando(true)}
                      className="text-xs font-semibold px-4 py-2 rounded-full border border-amber-500/50 text-amber-600 dark:text-amber-400 hover:bg-amber-500/10 transition-colors disabled:opacity-50"
                    >
                      ✎ Observar
                    </button>
                    <button
                      type="button"
                      disabled={guardando}
                      onClick={() => void handleAprobar()}
                      className="text-xs font-semibold px-4 py-2 rounded-full text-black disabled:opacity-50"
                      style={{ background: CV_ACCENT }}
                    >
                      {guardando ? 'Aprobando…' : '✓ Aprobar cadena'}
                    </button>
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}

function CampoValor({
  label,
  value,
  editable,
  onChange,
}: {
  label: string;
  value: string;
  editable: boolean;
  onChange: (v: string) => void;
}) {
  return (
    <label className="block text-xs text-gray-500 dark:text-gray-400">
      {label}
      {editable ? (
        <input type="text" value={value} onChange={(e) => onChange(e.target.value)} className={campoCls} />
      ) : (
        <p className="mt-1 text-sm text-gray-800 dark:text-white min-h-[1.5em]">{value || '—'}</p>
      )}
    </label>
  );
}
