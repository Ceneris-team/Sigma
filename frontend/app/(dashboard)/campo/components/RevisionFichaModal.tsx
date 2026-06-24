'use client';

import { useEffect, useState } from 'react';
import { apiFetch, ApiError } from '@/lib/api';

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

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
  accion: 'aprobada' | 'observada' | 'anulada';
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
};

function fmtFechaHistorial(iso: string): string {
  return new Date(iso).toLocaleString('es-PE', { dateStyle: 'medium', timeStyle: 'short' });
}

const ROL_LABEL: Record<string, string> = {
  trabajador_evaluado: 'Colaborador',
  monitorista: 'Monitorista',
  cliente: 'Jefe SSOMAC / Supervisor',
  soma: 'SOMA',
};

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

  if (!fichaId) return null;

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

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
      <div className="bg-white dark:bg-[#0e1c2f] rounded-2xl max-w-3xl w-full max-h-[90vh] overflow-y-auto p-6 shadow-xl">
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
                <h3 className="text-sm font-bold text-gray-700 dark:text-gray-300">Campos llenados</h3>
                {!editando && !['aprobada', 'anulado'].includes(data.ficha.estado) && (
                  <button
                    type="button"
                    onClick={() => setEditando(true)}
                    className="text-xs font-medium px-3 py-1.5 rounded-full border border-gray-200 dark:border-white/10 text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-white/5"
                  >
                    ✎ Editar
                  </button>
                )}
              </div>

              {!editando ? (
                <div className="grid grid-cols-2 gap-3 text-sm">
                  <Campo label="Fecha campo" valor={data.ficha.fechaCampo} />
                  <Campo label="Horario" valor={`${data.ficha.horaInicio} – ${data.ficha.horaFin}`} />
                  <Campo label="Evaluado" valor={data.ficha.nombreEvaluado} />
                  <Campo label="DNI" valor={data.ficha.dniEvaluado} />
                  <Campo label="Puesto" valor={data.ficha.puestoEvaluado} />
                  <Campo label="Área" valor={data.ficha.areaEvaluado} />
                  <Campo label="Punto de monitoreo" valor={data.ficha.puntoMonitoreo} />
                  <Campo label="Unidad" valor={data.ficha.unidad} />
                  <Campo label="Valor mín." valor={data.ficha.valorMin} />
                  <Campo label="Valor máx." valor={data.ficha.valorMax} />
                  <Campo label="Valor pico" valor={data.ficha.valorPico} />
                  <Campo label="Valor TWA" valor={data.ficha.valorTwa} />
                  <Campo label="Límite permisible" valor={data.ficha.limitePermisible} />
                  <Campo label="¿Supera límite?" valor={data.ficha.superaLimite ? 'Sí' : 'No'} />
                  <div className="col-span-2">
                    <Campo label="Notas de campo" valor={data.ficha.notasCampo} />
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
                      className="text-xs font-semibold px-3 py-1.5 rounded-full bg-blue-600 text-white disabled:opacity-50"
                    >
                      {guardando ? 'Guardando…' : 'Guardar cambios'}
                    </button>
                  </div>
                </div>
              )}
            </section>

            <section className="mb-5">
              <h3 className="text-sm font-bold text-gray-700 dark:text-gray-300 mb-2">Firmas</h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {data.firmas.map((f) => (
                  <div
                    key={f.id}
                    className="rounded-xl border border-green-200 dark:border-green-700/40 bg-green-50/40 dark:bg-green-900/10 p-3"
                  >
                    <p className="text-xs font-semibold text-green-800 dark:text-green-400 mb-1">
                      {ROL_LABEL[f.rolFirmante] ?? f.rolFirmante}
                    </p>
                    {f.firmaImagenUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={urlFirma(f.firmaImagenUrl) ?? ''}
                        alt={`Firma ${f.rolFirmante}`}
                        className="max-h-24 mx-auto border border-gray-200 rounded bg-white object-contain"
                      />
                    ) : (
                      <p className="text-[11px] text-gray-400">Sin imagen</p>
                    )}
                    <p className="text-[10px] text-gray-500 mt-1">{f.nombreFirmante ?? '—'}</p>
                  </div>
                ))}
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

            {!editando && !accionAbierta && (
              <div className="flex justify-end gap-2 pt-2 border-t border-gray-100 dark:border-white/10">
                <button
                  type="button"
                  onClick={onClose}
                  className="text-xs font-medium px-4 py-2 rounded-full border border-gray-200 dark:border-white/10 text-gray-600 dark:text-gray-300"
                >
                  Cerrar
                </button>
                {!['aprobada', 'anulado'].includes(data.ficha.estado) && (
                  <>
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
                  </>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function Campo({ label, valor }: { label: string; valor: string | null }) {
  return (
    <div>
      <p className="text-[10px] text-gray-400">{label}</p>
      <p className="text-gray-800 dark:text-gray-200">{valor ?? '—'}</p>
    </div>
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
