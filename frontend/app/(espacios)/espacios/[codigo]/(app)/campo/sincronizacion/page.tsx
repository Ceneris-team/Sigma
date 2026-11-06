'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  IconAlertTriangle,
  IconBolt,
  IconCloudCheck,
  IconCloudUpload,
  IconEye,
  IconLoader2,
  IconRefresh,
  IconTrash,
  IconWifiOff,
} from '@tabler/icons-react';
import { CampoInformesTabs } from '@/components/campo/CampoInformesTabs';
import { PrevisionOfflineModal } from '../components/PrevisionOfflineModal';
import {
  eliminarFichaPendientePorId,
  EVENTO_FICHAS_SINCRONIZADAS,
  marcarFichaParaEnvio,
  obtenerResumenFichasPendientes,
  sincronizarFichasPendientes,
  subscribeConnectivity,
  suscribirFichasPendientes,
  type ResumenFichaPendiente,
} from '../campo-offline';

/**
 * Sincronización Offline — única función del módulo: mostrar las fichas de
 * campo que se llenaron sin conexión y viven en el almacenamiento local del
 * dispositivo, y subirlas al servidor cuando vuelve el internet.
 *
 * Tras sincronizar, la ficha queda en Borradores: el monitorista la revisa y
 * la envía manualmente a Informes desde ahí.
 *
 * HU-27 (opción B): cada ficha está "en revisión" (se sube a mano, desde aquí)
 * o "lista" (revisada: se sube SOLA al volver la conexión, desde cualquier
 * pantalla). Las fichas viven cifradas en IndexedDB.
 */
export default function SincronizacionOfflinePage() {
  const [pendientes, setPendientes] = useState<ResumenFichaPendiente[]>([]);
  const [sincronizadas, setSincronizadas] = useState<ResumenFichaPendiente[]>([]);
  const [apiOnline, setApiOnline] = useState(true);
  const [sincronizando, setSincronizando] = useState(false);
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [previsionFichaId, setPrevisionFichaId] = useState<string | null>(null);
  const [eliminandoId, setEliminandoId] = useState<string | null>(null);
  const [cambiandoEnvioId, setCambiandoEnvioId] = useState<string | null>(null);
  // Para distinguir una ficha que desapareció porque se subió (también por la
  // subida automática) de una que el usuario eliminó.
  const anterioresRef = useRef<ResumenFichaPendiente[]>([]);
  const eliminadasRef = useRef(new Set<string>());

  const refrescar = useCallback(async () => {
    let actuales: ResumenFichaPendiente[];
    try {
      actuales = await obtenerResumenFichasPendientes();
    } catch {
      setError('No se pudo leer el almacenamiento de este dispositivo.');
      return;
    }
    const ids = new Set(actuales.map((f) => f.id));
    const subidas = anterioresRef.current.filter((f) => !ids.has(f.id) && !eliminadasRef.current.has(f.id));
    if (subidas.length > 0) {
      setSincronizadas((prev) => [...subidas.filter((f) => !prev.some((p) => p.id === f.id)), ...prev]);
    }
    anterioresRef.current = actuales;
    setPendientes(actuales);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => void refrescar(), 0);
    const alCambiar = () => void refrescar();
    window.addEventListener(EVENTO_FICHAS_SINCRONIZADAS, alCambiar);
    const desuscribir = suscribirFichasPendientes(alCambiar);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener(EVENTO_FICHAS_SINCRONIZADAS, alCambiar);
      desuscribir();
    };
  }, [refrescar]);

  useEffect(() => subscribeConnectivity(setApiOnline), []);

  const sincronizarTodas = async () => {
    if (pendientes.length === 0) return;
    setSincronizando(true);
    setError(null);
    setMensaje(null);
    try {
      const { sincronizadas: ok, fallidas } = await sincronizarFichasPendientes();
      await refrescar();
      if (ok > 0) {
        setMensaje(
          `${ok} ficha${ok !== 1 ? 's' : ''} sincronizada${ok !== 1 ? 's' : ''}. ` +
            'Revísela(s) en Borradores y envíela(s) a Informes cuando esté(n) conforme(s).',
        );
      }
      if (fallidas > 0) {
        setError(
          `${fallidas} ficha${fallidas !== 1 ? 's' : ''} no se pudo sincronizar. Revísela e intente de nuevo.`,
        );
      }
    } catch {
      setError('No se pudo sincronizar. Verifique su conexión e intente de nuevo.');
    } finally {
      setSincronizando(false);
    }
  };

  const handleFichaSincronizada = () => {
    setPrevisionFichaId(null);
    void refrescar();
    setMensaje(
      'Ficha sincronizada. La encontrará en Borradores para revisarla y enviarla a Informes.',
    );
  };

  const cambiarEnvio = async (item: ResumenFichaPendiente) => {
    setCambiandoEnvioId(item.id);
    setError(null);
    try {
      const ok = await marcarFichaParaEnvio(item.id, item.envio !== 'lista');
      if (!ok) setError('No se pudo actualizar la ficha en este dispositivo.');
      await refrescar();
    } finally {
      setCambiandoEnvioId(null);
    }
  };

  const eliminarLocal = async (id: string) => {
    if (
      !window.confirm(
        '¿Eliminar esta ficha guardada en este dispositivo? Esta acción no se puede deshacer.',
      )
    ) {
      return;
    }
    setEliminandoId(id);
    eliminadasRef.current.add(id);
    try {
      await eliminarFichaPendientePorId(id);
      await refrescar();
    } finally {
      setEliminandoId(null);
    }
  };

  return (
    <>
      <CampoInformesTabs pendientesSyncCount={pendientes.length} />
      <div className="max-w-4xl mx-auto pb-10">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-500/10 text-amber-600 dark:bg-amber-400/15 dark:text-amber-400">
              <IconCloudUpload size={22} stroke={2} />
            </span>
            <div>
              <h1 className="text-xl font-bold text-[#0B2341] dark:text-white tracking-tight">
                Sincronización Offline
              </h1>
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                Fichas llenadas sin conexión, guardadas cifradas en este dispositivo.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void refrescar()}
              className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-2 rounded-lg border border-gray-200 dark:border-white/10 text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-white/5"
            >
              <IconRefresh size={14} /> Actualizar
            </button>
            <button
              type="button"
              onClick={() => void sincronizarTodas()}
              disabled={sincronizando || pendientes.length === 0 || !apiOnline}
              className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-2 rounded-lg bg-[#185FA5] text-white hover:bg-[#134a82] disabled:opacity-50"
            >
              {sincronizando ? (
                <IconLoader2 size={14} className="animate-spin" />
              ) : (
                <IconCloudUpload size={14} />
              )}
              Sincronizar todas ({pendientes.length})
            </button>
          </div>
        </div>

        {!apiOnline && (
          <div className="mb-4 flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-700 dark:border-amber-700/40 dark:bg-amber-900/10 dark:text-amber-400">
            <IconWifiOff size={16} />
            Sin conexión: las fichas quedan guardadas aquí y podrá sincronizarlas cuando
            vuelva el internet.
          </div>
        )}

        {mensaje && (
          <div className="mb-4 rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-800 dark:border-green-700/40 dark:bg-green-900/20 dark:text-green-400">
            {mensaje}
          </div>
        )}

        {error && (
          <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-700/40 dark:bg-red-900/20 dark:text-red-400">
            {error}
          </div>
        )}

        {pendientes.length === 0 && sincronizadas.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-gray-200 dark:border-white/10 p-10 text-center">
            <IconCloudCheck size={34} className="text-gray-300 dark:text-[#3d5a72]" stroke={1.6} />
            <p className="text-sm text-gray-500 dark:text-gray-400">
              No hay fichas pendientes de sincronizar.
            </p>
            <p className="text-xs text-gray-400 dark:text-[#5b7a8e]">
              Aquí aparecerán las fichas que guarde sin conexión desde cualquier formulario
              de campo.
            </p>
          </div>
        ) : (
          <>
            {pendientes.length > 0 && (
              <p className="text-xs text-gray-500 dark:text-gray-400 mb-3">
                Toque una ficha para revisar sus campos y firmas. Las marcadas con{' '}
                <strong>envío automático</strong> se suben solas al volver la conexión; las que están{' '}
                <strong>en revisión</strong> esperan a que usted las sincronice.
              </p>
            )}
            <div className="space-y-2">
              {pendientes.map((item) => (
                <div
                  key={item.id}
                  className="group relative rounded-2xl border border-amber-200 dark:border-amber-700/40 bg-amber-50/60 dark:bg-amber-900/10 overflow-hidden transition-all duration-200 hover:shadow-[0_8px_24px_rgba(15,23,42,0.08)] hover:bg-amber-50 dark:hover:bg-amber-900/20 before:absolute before:inset-y-0 before:left-0 before:w-1 before:bg-amber-400"
                >
                  <button
                    type="button"
                    onClick={() => void eliminarLocal(item.id)}
                    disabled={eliminandoId === item.id}
                    title="Eliminar ficha de este dispositivo"
                    className="absolute right-3 top-3 z-10 p-1.5 rounded-md text-red-500 hover:bg-red-100 dark:hover:bg-red-900/20 disabled:opacity-50"
                  >
                    {eliminandoId === item.id ? (
                      <IconLoader2 size={14} className="animate-spin" />
                    ) : (
                      <IconTrash size={14} />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPrevisionFichaId(item.id)}
                    className="w-full text-left p-4 pl-5 pr-11 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-[#0B2341] dark:text-white text-sm">
                        {item.tipoAgente}
                      </p>
                      <p className="text-xs text-gray-600 dark:text-gray-400">{item.resumen}</p>
                      {item.fechaCampo && (
                        <p className="text-[10px] text-gray-400 mt-0.5">
                          Fecha campo: {item.fechaCampo}
                        </p>
                      )}
                      {item.ultimoError && (
                        <p className="mt-1 flex items-start gap-1 text-[11px] text-red-600 dark:text-red-400">
                          <IconAlertTriangle size={12} className="mt-0.5 shrink-0" />
                          <span>
                            {item.creadaEnServidor ? 'Subida incompleta: ' : 'No se pudo subir: '}
                            {item.ultimoError}
                          </span>
                        </p>
                      )}
                    </div>
                    <span className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1.5 rounded-lg bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-400 shrink-0 ring-1 ring-inset ring-amber-600/15 group-hover:bg-amber-200/80 transition-colors">
                      <IconEye size={14} stroke={2.2} /> Ver y sincronizar
                    </span>
                  </button>
                  <div className="flex flex-wrap items-center gap-2 px-5 pb-3 -mt-1">
                    <span
                      className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-1 rounded-md ${
                        item.envio === 'lista'
                          ? 'bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-300'
                          : 'bg-white/70 text-amber-800 ring-1 ring-inset ring-amber-300 dark:bg-transparent dark:text-amber-300'
                      }`}
                    >
                      {item.envio === 'lista' ? (
                        <>
                          <IconBolt size={12} /> Envío automático al volver la conexión
                        </>
                      ) : (
                        'En revisión: se sincroniza a mano'
                      )}
                    </span>
                    <button
                      type="button"
                      onClick={() => void cambiarEnvio(item)}
                      disabled={cambiandoEnvioId === item.id}
                      className="text-[11px] font-semibold text-[#185FA5] dark:text-sky-400 hover:underline disabled:opacity-50"
                    >
                      {item.envio === 'lista' ? 'Volver a revisión' : 'Ya la revisé: enviar sola'}
                    </button>
                  </div>
                </div>
              ))}

              {sincronizadas.map((item) => (
                <div
                  key={item.id}
                  className="relative rounded-2xl border border-emerald-200 dark:border-emerald-700/40 bg-emerald-50/40 dark:bg-emerald-900/10 p-4 pl-5 flex flex-wrap items-center justify-between gap-3 overflow-hidden before:absolute before:inset-y-0 before:left-0 before:w-1 before:bg-emerald-400"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-[#0B2341] dark:text-white text-sm">
                      {item.tipoAgente}
                    </p>
                    <p className="text-xs text-gray-600 dark:text-gray-400">{item.resumen}</p>
                  </div>
                  <span className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1.5 rounded-lg bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-400 shrink-0 ring-1 ring-inset ring-emerald-600/15">
                    <IconCloudCheck size={14} stroke={2.2} /> Sincronizada
                  </span>
                </div>
              ))}
            </div>
          </>
        )}

        <PrevisionOfflineModal
          fichaId={previsionFichaId}
          onClose={() => setPrevisionFichaId(null)}
          onSincronizado={handleFichaSincronizada}
        />
      </div>
    </>
  );
}
