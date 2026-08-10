'use client';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { apiFetch, ApiError } from '@/lib/api';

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

/**
 * Vista de solo lectura de una cadena de Cerro Verde ya aprobada — usada desde
 * la pestaña "Aprobadas" para ver el detalle + historial sin abrir el
 * formulario completo del agente. La edición y aprobación se hacen ahora
 * directamente en la ficha completa (`?modo=revision` en la pantalla del
 * agente, ver `RevisionTabContent.tsx`), así que este modal ya no tiene
 * botones de acción, solo el detalle general y el historial.
 */
export function CvRevisionFichaModal({
  fichaId,
  onClose,
}: {
  fichaId: string | null;
  onClose: () => void;
}) {
  const [data, setData] = useState<DetalleResponse | null>(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
            <section className="mb-5">
              <h3 className="text-sm font-bold text-gray-700 dark:text-gray-300 mb-2">Datos de la cadena</h3>
              <div className="grid grid-cols-2 gap-3 text-sm">
                <CampoValor label="Evaluado" value={data.ficha.nombreEvaluado} />
                <CampoValor label="Registro / DNI" value={data.ficha.dniEvaluado} />
                <CampoValor label="Puesto de trabajo" value={data.ficha.puestoEvaluado} />
                <CampoValor label="Fecha de campo" value={data.ficha.fechaCampo} />
                <CampoValor label={`Valor mín. (${data.ficha.unidad})`} value={data.ficha.valorMin} />
                <CampoValor label={`Valor máx. (${data.ficha.unidad})`} value={data.ficha.valorMax} />
                <CampoValor label={`Valor pico (${data.ficha.unidad})`} value={data.ficha.valorPico} />
                <CampoValor label={`Valor TWA (${data.ficha.unidad})`} value={data.ficha.valorTwa} />
                <CampoValor label="Límite permisible" value={data.ficha.limitePermisible} />
                <div className="col-span-2">
                  <label className="block text-xs text-gray-500 dark:text-gray-400">
                    Notas de campo
                    <p className="mt-1 text-sm text-gray-800 dark:text-white min-h-[1.5em]">
                      {data.ficha.notasCampo || '—'}
                    </p>
                  </label>
                </div>
              </div>
            </section>

            {data.historial.length > 0 && (
              <section>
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
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}

function CampoValor({ label, value }: { label: string; value: string | null }) {
  return (
    <label className="block text-xs text-gray-500 dark:text-gray-400">
      {label}
      <p className="mt-1 text-sm text-gray-800 dark:text-white min-h-[1.5em]">{value || '—'}</p>
    </label>
  );
}
