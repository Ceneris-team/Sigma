'use client';

import { useEffect, useState } from 'react';
import { IconCloudUpload, IconEdit, IconLoader2, IconSignature, IconX } from '@tabler/icons-react';
import { apiFetch, getErrorMessage } from '@/lib/api';

export interface CampoCompletitud {
  clave: string;
  etiqueta: string;
  valor: string | null;
  completo: boolean;
  obligatorio: boolean;
}

export interface FirmaCompletitud {
  rol: string;
  etiqueta: string;
  completa: boolean;
  obligatoria: boolean;
}

export interface CompletitudFicha {
  fichaId: string;
  estado: string;
  agenteNombre: string | null;
  proyectoNombre: string | null;
  proyectoCodigo: string | null;
  campos: CampoCompletitud[];
  firmas: FirmaCompletitud[];
  camposCompletos: boolean;
  firmasCompletas: boolean;
  /** Etiquetas de los campos obligatorios sin completar. */
  camposFaltantes: string[];
  /** Etiquetas de las firmas obligatorias sin capturar. */
  firmasFaltantes: string[];
  listaParaPendiente: boolean;
}

function Marca({ ok }: { ok: boolean }) {
  return (
    <span className={ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-500 dark:text-red-400'}>
      {ok ? '✅' : '❌'}
    </span>
  );
}

/**
 * Ventana emergente que se abre al entrar a una ficha desde Borradores: a la
 * izquierda el resumen de campos (✅ con el valor ingresado / ❌ pendiente) y a
 * la derecha el estado de firmas. Desde aquí el monitorista revisa la ficha,
 * la corrige si hace falta y —cuando está completa— la envía a Informes.
 */
export function ResumenBorradorModal({
  fichaId,
  titulo,
  onEditar,
  onCompletarFirmas,
  onCerrar,
  onEnviadoAInformes,
}: {
  fichaId: string;
  /** Nombre del evaluado o punto de monitoreo, para encabezar el resumen. */
  titulo: string;
  onEditar: () => void;
  /** Lleva al apartado de firmas de esta misma ficha (solo si falta alguna). */
  onCompletarFirmas: () => void;
  onCerrar: () => void;
  /** La ficha pasó a Informes: el listado la quita de Borradores. */
  onEnviadoAInformes: (mensaje: string) => void;
}) {
  const [datos, setDatos] = useState<CompletitudFicha | null>(null);
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);

  // El modal se monta por ficha (`key={fichaId}` en el llamador), así que el
  // estado arranca limpio en cada apertura y el efecto solo carga los datos.
  useEffect(() => {
    let cancelled = false;
    apiFetch<CompletitudFicha>(`/monitoreo/fichas/${fichaId}/completitud`)
      .then((d) => { if (!cancelled) setDatos(d); })
      .catch((e) => { if (!cancelled) setError(getErrorMessage(e, 'No se pudo cargar el resumen de la ficha')); });
    return () => { cancelled = true; };
  }, [fichaId]);

  const camposPendientes = datos?.campos.filter((c) => c.obligatorio && !c.completo).length ?? 0;

  const enviarAInformes = async () => {
    if (!datos) return;
    setEnviando(true);
    setError('');
    try {
      const res = await apiFetch<{ proyectoNombre: string | null }>(
        `/monitoreo/fichas/${fichaId}/enviar-a-informes`,
        { method: 'POST' },
      );
      const proyecto = res.proyectoNombre ?? datos.proyectoNombre ?? 'el proyecto';
      onEnviadoAInformes(`Llevado a Informes exitosamente del proyecto ${proyecto}`);
    } catch (e) {
      setError(getErrorMessage(e, 'No se pudo llevar la ficha a Informes'));
      setEnviando(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <button
        type="button"
        onClick={onCerrar}
        className="absolute inset-0 bg-black/40 dark:bg-black/60 backdrop-blur-sm"
        aria-hidden="true"
      />

      <div
        role="dialog"
        aria-modal="true"
        className="relative w-full max-w-3xl max-h-[88vh] flex flex-col rounded-2xl bg-white dark:bg-project-panel border border-gray-200 dark:border-white/10 shadow-xl overflow-hidden"
      >
        <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-black/[0.06] dark:border-white/[0.06] bg-white dark:bg-project-panel shrink-0">
          <div className="min-w-0">
            <h2 className="text-[14px] font-semibold text-[#0B2341] dark:text-white truncate">
              Resumen del borrador — {titulo}
            </h2>
            <p className="text-[11px] text-gray-400 dark:text-project-muted truncate">
              {datos?.agenteNombre ?? '—'}
              {datos?.proyectoNombre ? ` · ${datos.proyectoCodigo ?? ''} ${datos.proyectoNombre}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onCerrar}
            className="p-1.5 rounded-md text-gray-400 hover:text-gray-600 dark:hover:text-gray-200"
            title="Cerrar"
          >
            <IconX size={16} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto min-h-0">
        {error && (
          <p className="m-5 text-[12px] text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-900/20 px-3 py-2 rounded-lg">
            {error}
          </p>
        )}

        {!datos && !error && (
          <div className="flex items-center justify-center gap-2 py-16 text-gray-400 text-[12px]">
            <IconLoader2 size={16} className="animate-spin" /> Cargando resumen...
          </div>
        )}

        {datos && (
          <>
            {/* Todos los campos de la ficha son obligatorios: si falta alguno,
                la ficha no puede pasar a Informes y se listan aquí. */}
            {!datos.listaParaPendiente && (
              <div className="mx-5 mt-5 rounded-xl border border-amber-200 dark:border-amber-700/40 bg-amber-50 dark:bg-amber-900/15 px-4 py-3">
                <p className="text-[12px] font-semibold text-amber-800 dark:text-amber-400">
                  Falta completar {camposPendientes > 0 && `${camposPendientes} campo${camposPendientes !== 1 ? 's' : ''}`}
                  {camposPendientes > 0 && datos.firmasFaltantes.length > 0 ? ' y ' : ''}
                  {datos.firmasFaltantes.length > 0 &&
                    `${datos.firmasFaltantes.length} firma${datos.firmasFaltantes.length !== 1 ? 's' : ''}`}
                  . La ficha permanece en Borradores.
                </p>
                {datos.camposFaltantes.length > 0 && (
                  <p className="mt-1 text-[11px] text-amber-700 dark:text-amber-300/90 leading-relaxed">
                    <span className="font-medium">Campos por rellenar:</span>{' '}
                    {datos.camposFaltantes.join(' · ')}
                  </p>
                )}
                {datos.firmasFaltantes.length > 0 && (
                  <p className="mt-1 text-[11px] text-amber-700 dark:text-amber-300/90 leading-relaxed">
                    <span className="font-medium">Firmas por capturar:</span>{' '}
                    {datos.firmasFaltantes.join(' · ')}
                  </p>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-black/[0.06] dark:divide-white/[0.06]">
              {/* Izquierda — campos de la ficha */}
              <div className="p-5 space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-[12px] font-semibold text-gray-700 dark:text-project-label">
                    Campos de la ficha
                  </h3>
                  <span className="text-[10.5px] text-gray-400 dark:text-project-muted">
                    {camposPendientes === 0
                      ? 'Sin campos pendientes'
                      : `${camposPendientes} pendiente${camposPendientes !== 1 ? 's' : ''}`}
                  </span>
                </div>

                <ul className="space-y-1.5">
                  {datos.campos.map((c) => (
                    <li key={c.clave} className="flex items-start gap-2 text-[11.5px]">
                      <Marca ok={c.completo} />
                      <span className="min-w-0">
                        <span className="text-gray-600 dark:text-project-muted">{c.etiqueta}</span>
                        {!c.obligatorio && (
                          <span className="ml-1 text-[9.5px] uppercase tracking-wide text-gray-400 dark:text-[#4d6b83]">
                            opcional
                          </span>
                        )}
                        <span className="block break-words text-gray-800 dark:text-gray-200">
                          {c.completo ? c.valor : <em className="text-gray-400">Pendiente</em>}
                        </span>
                      </span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Derecha — estado de firmas */}
              <div className="p-5 space-y-3">
                <h3 className="text-[12px] font-semibold text-gray-700 dark:text-project-label">
                  Estado de firmas
                </h3>

                <span
                  className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1 rounded-full ${
                    datos.firmasCompletas
                      ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400'
                      : 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400'
                  }`}
                >
                  {datos.firmasCompletas ? 'Firmas completas ✅' : 'Firmas pendientes ❌'}
                </span>

                <ul className="space-y-1.5">
                  {datos.firmas.map((f) => (
                    <li key={f.rol} className="flex items-center gap-2 text-[11.5px]">
                      <Marca ok={f.completa} />
                      <span className="text-gray-700 dark:text-gray-200">{f.etiqueta}</span>
                      <span className="text-gray-400 dark:text-project-muted">
                        {f.completa ? 'sí' : 'no'}
                      </span>
                    </li>
                  ))}
                </ul>

                <p className="text-[10.5px] text-gray-400 dark:text-project-muted leading-relaxed">
                  {datos.listaParaPendiente
                    ? 'La ficha está completa: revísela y use "Sincronizar ficha a Informes" para enviarla al líder del proyecto.'
                    : 'La ficha seguirá en Borrador hasta que se completen todos los campos y la firma del monitorista.'}
                </p>
              </div>
            </div>
        </>
        )}
        </div>

        {datos && (
            <div className="flex flex-wrap items-center justify-end gap-2 px-5 py-4 border-t border-black/[0.06] dark:border-white/[0.06] bg-white dark:bg-project-panel shrink-0">
              <button
                type="button"
                onClick={onCerrar}
                className="px-3.5 py-2 text-[12px] font-medium rounded-lg border border-gray-200 dark:border-white/10 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-white/5"
              >
                Cerrar
              </button>
              {/* Basta que falte cualquier firma (monitorista o jefe SSOMAC),
                  aunque no sea de las que bloquean el paso a Pendiente. */}
              {datos.firmas.some((f) => !f.completa) && (
                <button
                  type="button"
                  onClick={onCompletarFirmas}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-[12px] font-medium rounded-lg bg-amber-600 text-white hover:bg-amber-700"
                >
                  <IconSignature size={14} />
                  Completar firmas
                </button>
              )}
              <button
                type="button"
                onClick={onEditar}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-[12px] font-medium rounded-lg bg-project text-on-project hover:bg-project-hover"
              >
                <IconEdit size={14} />
                Editar ficha
              </button>
              {/* Checkpoint manual: solo aparece con la ficha 100% completa. */}
              {datos.listaParaPendiente && (
                <button
                  type="button"
                  onClick={() => void enviarAInformes()}
                  disabled={enviando}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-[12px] font-semibold rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  {enviando ? (
                    <IconLoader2 size={14} className="animate-spin" />
                  ) : (
                    <IconCloudUpload size={14} />
                  )}
                  Sincronizar ficha a Informes
                </button>
              )}
            </div>
        )}
      </div>
    </div>
  );
}
