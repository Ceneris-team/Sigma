'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  IconCloudCheck,
  IconCloudUpload,
  IconLoader2,
  IconPhoto,
  IconRefresh,
  IconTrash,
  IconWifi,
  IconWifiOff,
} from '@tabler/icons-react';
import {
  eliminarPendientePlantilla,
  listarPendientesPlantilla,
  resumenPendientePlantilla,
  sincronizarPendientePlantilla,
  sincronizarPendientesPlantilla,
  suscribirPendientesPlantilla,
  type FichaPendientePlantilla,
} from '@/modules/fichas-plantilla/plantilla-offline';
import { fmtFechaHoraPlantilla } from '@/modules/monitoreo/cadenas-plantilla.util';
import { useEstadoConexion } from './EstadoConexionBadge';
import { PLANTILLA_ACCENT, PlantillaError, PlantillaPanelHero, PlantillaSeccion, PlantillaVacio } from './PlantillaPanelUi';

/**
 * Sincronización de fichas de Cerro Verde: qué se llenó sin señal en este
 * dispositivo y qué falta subir al servidor.
 *
 * Lee la misma cola que llenan los formularios de agente y que muestra
 * "Borradores" (`modules/fichas-plantilla/plantilla-offline.ts`), no la de San Martín. Las
 * fichas pertenecen a una sola persona, así que esta vista es siempre "lo mío
 * en este equipo": no hay grid por monitorista como en gabinete.
 */
export function SincronizacionPanel() {
  const [pendientes, setPendientes] = useState<FichaPendientePlantilla[]>([]);
  const [sincronizadas, setSincronizadas] = useState<FichaPendientePlantilla[]>([]);
  const { online } = useEstadoConexion();
  const [sincronizando, setSincronizando] = useState(false);
  const [subiendoId, setSubiendoId] = useState<string | null>(null);
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // La cola vive cifrada en IndexedDB (HU-27): se lee de forma asíncrona. Las
  // fichas que desaparecen sin que el usuario las descarte se subieron (también
  // por la subida automática en segundo plano) y pasan a "sincronizadas".
  const anterioresRef = useRef<FichaPendientePlantilla[]>([]);
  const descartadasRef = useRef(new Set<string>());
  const refrescar = useCallback(async () => {
    let actuales: FichaPendientePlantilla[];
    try {
      actuales = await listarPendientesPlantilla();
    } catch {
      setError('No se pudo leer el almacenamiento de este dispositivo.');
      return;
    }
    const ids = new Set(actuales.map((f) => f.idLocal));
    const subidas = anterioresRef.current.filter(
      (f) => !ids.has(f.idLocal) && !descartadasRef.current.has(f.idLocal),
    );
    if (subidas.length > 0) {
      setSincronizadas((prev) => [...subidas.filter((f) => !prev.some((p) => p.idLocal === f.idLocal)), ...prev]);
    }
    anterioresRef.current = actuales;
    setPendientes(actuales);
  }, []);

  useEffect(() => {
    const alCambiar = () => void refrescar();
    const timer = window.setTimeout(alCambiar, 0);
    const desuscribir = suscribirPendientesPlantilla(alCambiar);
    return () => {
      window.clearTimeout(timer);
      desuscribir();
    };
  }, [refrescar]);

  const subirTodas = async () => {
    if (pendientes.length === 0) return;
    setSincronizando(true);
    setError(null);
    setMensaje(null);
    try {
      const { subidas, fallidas } = await sincronizarPendientesPlantilla();
      await refrescar();
      if (subidas > 0) {
        setMensaje(
          `${subidas} ficha${subidas === 1 ? '' : 's'} sincronizada${subidas === 1 ? '' : 's'}. ` +
            'Revísala(s) en Borradores y pásala(s) a revisión cuando estés conforme.',
        );
      }
      if (fallidas > 0) {
        setError(
          `${fallidas} ficha${fallidas === 1 ? ' no se pudo' : 's no se pudieron'} sincronizar. Revisa el detalle e inténtalo de nuevo.`,
        );
      }
    } catch {
      setError('No se pudo sincronizar. Verifica tu conexión e inténtalo de nuevo.');
    } finally {
      setSincronizando(false);
    }
  };

  const subirUna = async (item: FichaPendientePlantilla) => {
    setSubiendoId(item.idLocal);
    setError(null);
    setMensaje(null);
    const res = await sincronizarPendientePlantilla(item.idLocal);
    if (res.ok) {
      setMensaje('Ficha sincronizada. La encontrarás en Borradores para revisarla.');
    } else {
      setError(res.error);
    }
    await refrescar();
    setSubiendoId(null);
  };

  const descartar = async (item: FichaPendientePlantilla) => {
    if (
      !window.confirm(
        '¿Eliminar esta ficha guardada en este dispositivo? No está en el servidor todavía: se perderá.',
      )
    ) {
      return;
    }
    descartadasRef.current.add(item.idLocal);
    await eliminarPendientePlantilla(item.idLocal);
    await refrescar();
  };

  return (
    <div className="flex flex-col gap-6">
      <PlantillaPanelHero
        icon={<IconCloudUpload size={26} />}
        titulo="Sincronización"
        descripcion="Fichas que llenaste sin conexión y viven en este dispositivo. Súbelas cuando vuelva el internet."
        acciones={
          <>
            <button
              type="button"
              onClick={refrescar}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--lg-overlay-border)] px-3 h-10 text-[12px] font-semibold text-[var(--lg-on-surface-variant)] hover:text-[var(--lg-on-surface)] transition-colors"
            >
              <IconRefresh size={14} /> Actualizar
            </button>
            <button
              type="button"
              onClick={() => void subirTodas()}
              disabled={sincronizando || pendientes.length === 0 || !online}
              className="inline-flex items-center gap-1.5 rounded-xl px-4 h-10 text-[12px] font-semibold text-black transition-all disabled:opacity-50 disabled:cursor-not-allowed"
              style={{ background: PLANTILLA_ACCENT, color: 'var(--lg-on-primary)' }}
            >
              {sincronizando ? <IconLoader2 size={14} className="animate-spin" /> : <IconCloudUpload size={14} />}
              Sincronizar todas ({pendientes.length})
            </button>
          </>
        }
      />

      {/* Estado de conexión: es el dato que decide si el botón sirve o no. */}
      <div
        className="flex items-center gap-2 rounded-xl px-4 py-3 text-sm"
        style={
          online
            ? { border: '1px solid rgba(16,185,129,0.30)', background: 'rgba(16,185,129,0.08)', color: 'rgb(52,211,153)' }
            : { border: '1px solid rgba(234,179,8,0.35)', background: 'rgba(234,179,8,0.08)', color: 'rgb(234,179,8)' }
        }
      >
        {online ? <IconWifi size={16} /> : <IconWifiOff size={16} />}
        {online
          ? 'Conectado al servidor: puedes sincronizar.'
          : 'Sin conexión con el servidor. Lo que llenes queda guardado aquí y se subirá cuando vuelva el internet.'}
      </div>

      {mensaje && (
        <div className="rounded-xl border border-emerald-400/40 bg-emerald-400/10 px-4 py-3 text-sm text-emerald-300">
          {mensaje}
        </div>
      )}
      {error && <PlantillaError>{error}</PlantillaError>}

      <PlantillaSeccion titulo="Pendientes de subir">
        {pendientes.length === 0 ? (
          <PlantillaVacio>
            No hay fichas pendientes de sincronizar. Aquí aparecerán las que guardes sin conexión desde
            el formulario de cualquier agente.
          </PlantillaVacio>
        ) : (
          <div className="flex flex-col gap-2">
            {pendientes.map((item) => (
              <div
                key={item.idLocal}
                className="relative overflow-hidden rounded-xl border px-4 py-3 pl-5 flex flex-wrap items-center justify-between gap-3"
                style={{ borderColor: 'rgba(234,179,8,0.30)', background: 'rgba(234,179,8,0.06)' }}
              >
                <span className="absolute inset-y-0 left-0 w-1" style={{ background: PLANTILLA_ACCENT, color: 'var(--lg-on-primary)' }} />
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[var(--lg-on-surface)]">{item.agenteNombre}</p>
                  <p className="text-[12px] text-[var(--lg-on-surface-variant)]">{resumenPendientePlantilla(item)}</p>
                  <p className="text-[10.5px] text-[var(--lg-on-surface-variant)] mt-0.5">
                    Guardada en este equipo: {fmtFechaHoraPlantilla(item.actualizadoEn)}
                  </p>
                  {item.fotos.length > 0 && (
                    <p className="inline-flex items-center gap-1 text-[10.5px] text-[var(--lg-on-surface-variant)] mt-0.5">
                      <IconPhoto size={12} /> {item.fotos.length} foto{item.fotos.length === 1 ? '' : 's'} por subir
                    </p>
                  )}
                  {item.ultimoError && (
                    <p className="text-[11px] text-red-400 mt-1">Último intento: {item.ultimoError}</p>
                  )}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => void subirUna(item)}
                    disabled={!online || subiendoId === item.idLocal}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--lg-overlay-border)] px-3 h-9 text-[12px] font-semibold text-[var(--lg-on-surface)] hover:border-project/50 hover:bg-project/8 transition-colors disabled:opacity-50"
                  >
                    {subiendoId === item.idLocal ? (
                      <IconLoader2 size={14} className="animate-spin" />
                    ) : (
                      <IconCloudUpload size={14} />
                    )}
                    Subir
                  </button>
                  <button
                    type="button"
                    onClick={() => void descartar(item)}
                    aria-label="Eliminar de este dispositivo"
                    title="Eliminar de este dispositivo"
                    className="flex items-center justify-center rounded-lg border border-[var(--lg-overlay-border)] w-9 h-9 text-[var(--lg-on-surface-variant)] hover:text-red-400 hover:border-red-400/40 transition-colors"
                  >
                    <IconTrash size={14} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </PlantillaSeccion>

      {sincronizadas.length > 0 && (
        <PlantillaSeccion titulo="Sincronizadas en esta sesión">
          <div className="flex flex-col gap-2">
            {sincronizadas.map((item) => (
              <div
                key={item.idLocal}
                className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 px-4 py-3 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[var(--lg-on-surface)]">{item.agenteNombre}</p>
                  <p className="text-[12px] text-[var(--lg-on-surface-variant)]">{resumenPendientePlantilla(item)}</p>
                </div>
                <span className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-semibold text-emerald-400">
                  <IconCloudCheck size={14} /> Sincronizada
                </span>
              </div>
            ))}
          </div>
        </PlantillaSeccion>
      )}
    </div>
  );
}
