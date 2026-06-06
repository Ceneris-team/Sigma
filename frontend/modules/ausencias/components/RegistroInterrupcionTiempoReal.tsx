'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  IconAlertTriangle,
  IconBell,
  IconCheck,
  IconCloudUpload,
  IconLoader2,
  IconMail,
  IconUserHeart,
} from '@tabler/icons-react';
import { fetchPersonalList, asignarPersonalAProyecto } from '@/modules/personal/api';
import type { PersonalItem } from '@/modules/personal/types';
import { ausenciasService } from '@/modules/ausencias/ausencias.service';
import { PanelImpactoEntrega } from '@/modules/ausencias/components/PanelImpactoEntrega';
import { PanelReemplazos } from '@/modules/ausencias/components/PanelReemplazos';
import type {
  CrearAusenciaUrgenteResponse,
  ImpactoProyecto,
  PreviewAusenciaUrgenteResponse,
  ReemplazoSugerido,
  TipoAusenciaRegistro,
} from '@/modules/ausencias/ausencias.types';
import { useAuth } from '@/modules/auth/hooks/useAuth';

function fechaHoyLocal(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

interface RegistroInterrupcionTiempoRealProps {
  /** Tras registrar con éxito (p. ej. refrescar panel HU-10 en la página padre). */
  onRegistroExitoso?: () => void | Promise<void>;
}

export function RegistroInterrupcionTiempoReal({
  onRegistroExitoso,
}: RegistroInterrupcionTiempoRealProps) {
  const { usuario, tienePermiso } = useAuth();
  const [mounted, setMounted] = useState(false);

  const [trabajadores, setTrabajadores] = useState<PersonalItem[]>([]);
  const [loadingLista, setLoadingLista] = useState(true);
  const [personalId, setPersonalId] = useState('');
  const [tipo, setTipo] = useState<TipoAusenciaRegistro>('enfermedad');
  const [fechaInicio, setFechaInicio] = useState('');
  const [fechaFin, setFechaFin] = useState('');
  const [motivo, setMotivo] = useState('');
  const [archivo, setArchivo] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resultado, setResultado] = useState<CrearAusenciaUrgenteResponse | null>(null);
  const [preview, setPreview] = useState<PreviewAusenciaUrgenteResponse | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previewIntentado, setPreviewIntentado] = useState(false);
  const [asignandoId, setAsignandoId] = useState<string | null>(null);
  const [asignadosOk, setAsignadosOk] = useState<Set<string>>(() => new Set());
  const [mensajeAsignacion, setMensajeAsignacion] = useState<string | null>(null);
  const [toastNotificacion, setToastNotificacion] = useState<'ok' | 'error' | null>(null);

  const puedeRegistrar =
    usuario?.rol?.nombre === 'lider_proyecto' ||
    usuario?.rol?.nombre === 'administrador' ||
    tienePermiso('ausencias', 'registrar') ||
    tienePermiso('ausencias', 'aprobar');

  useEffect(() => {
    const hoy = fechaHoyLocal();
    queueMicrotask(() => {
      setMounted(true);
      setFechaInicio(hoy);
      setFechaFin(hoy);
    });
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoadingLista(true);
      try {
        const lista = await fetchPersonalList();
        if (!cancelled) setTrabajadores(lista);
      } catch {
        if (!cancelled) setError('No se pudo cargar el personal de campo.');
      } finally {
        if (!cancelled) setLoadingLista(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const monitoristasCampo = useMemo(() => {
    const vistos = new Set<string>();
    return trabajadores.filter((t) => {
      if (t.disponibilidad === 'inactivo' || vistos.has(t.id)) return false;
      vistos.add(t.id);
      return true;
    });
  }, [trabajadores]);

  const personalNombre = useMemo(() => {
    if (preview?.trabajador.nombre) return preview.trabajador.nombre;
    if (resultado?.trabajador.nombre) return resultado.trabajador.nombre;
    const t = trabajadores.find((x) => x.id === personalId);
    return t ? `${t.nombres} ${t.apellidos}` : undefined;
  }, [preview, resultado, trabajadores, personalId]);

  const previewListo = !!personalId && !!fechaInicio && !!fechaFin && fechaFin >= fechaInicio;

  const requiereEvidencia = tipo === 'enfermedad' || tipo === 'emergencia';
  const muestraImpactoYReemplazo = requiereEvidencia;

  const proyectosVista: ImpactoProyecto[] = !muestraImpactoYReemplazo
    ? []
    : resultado
      ? (resultado.proyectosAfectados ?? [])
      : previewListo
        ? (preview?.proyectosAfectados ?? [])
        : [];

  const reemplazosVista: ReemplazoSugerido[] = !muestraImpactoYReemplazo
    ? []
    : resultado
      ? (resultado.reemplazosSugeridos ?? [])
      : previewListo
        ? (preview?.reemplazosSugeridos ?? [])
        : [];

  const previewIntentadoVista =
    muestraImpactoYReemplazo &&
    (!!resultado || (previewListo && previewIntentado && !loading));

  const panelListoVista =
    muestraImpactoYReemplazo && (previewListo || !!resultado) && !loading;

  const panelLoadingVista =
    muestraImpactoYReemplazo && loadingPreview && !resultado && !loading;

  const motivoBotonDeshabilitado = !previewListo
    ? 'Seleccione monitorista y fechas válidas'
    : mounted && !puedeRegistrar
      ? 'Sin permiso para registrar ausencias (inicie sesión como Líder o Administrador)'
      : null;

  useEffect(() => {
    if (!mounted || resultado || !previewListo || !muestraImpactoYReemplazo) {
      return;
    }

    let cancelled = false;
    const timer = setTimeout(() => {
      (async () => {
        setLoadingPreview(true);
        setPreviewError(null);
        try {
          const data = await ausenciasService.previewUrgente({
            personalId,
            fechaInicio,
            fechaFin,
          });
          if (!cancelled) setPreview(data);
        } catch (err: unknown) {
          if (!cancelled) {
            setPreview(null);
            setPreviewError(
              err instanceof Error ? err.message : 'No se pudo calcular la vista previa',
            );
          }
        } finally {
          if (!cancelled) {
            setLoadingPreview(false);
            setPreviewIntentado(true);
          }
        }
      })();
    }, 450);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [
    mounted,
    personalId,
    fechaInicio,
    fechaFin,
    previewListo,
    resultado,
    muestraImpactoYReemplazo,
  ]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!personalId) {
      setError('Seleccione al monitorista afectado.');
      return;
    }

    setLoading(true);
    try {
      const res = await ausenciasService.crearUrgente({
        personalId,
        tipo,
        fechaInicio,
        fechaFin,
        motivo: motivo.trim() || undefined,
      });

      if (requiereEvidencia && archivo) {
        await ausenciasService.adjuntarRespaldo(res.id, archivo);
      }

      setResultado(res);
      setPreview(null);
      await onRegistroExitoso?.();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Error al registrar la ausencia');
    } finally {
      setLoading(false);
    }
  };

  const handleAsignar = useCallback(async (r: ReemplazoSugerido) => {
    const key = `${r.proyectoId}:${r.personalId}`;
    setAsignandoId(key);
    setError(null);
    setMensajeAsignacion(null);
    try {
      const res = await asignarPersonalAProyecto(r.proyectoId, [r.personalId]);
      const nombre = `${r.nombres} ${r.apellidos}`.trim();
      if (res.asignados > 0) {
        setAsignadosOk((prev) => new Set(prev).add(key));
        setMensajeAsignacion(
          `${nombre} asignada correctamente al proyecto «${r.proyectoNombre}».`,
        );
      } else {
        setAsignadosOk((prev) => new Set(prev).add(key));
        setMensajeAsignacion(
          `${nombre} ya figuraba en el equipo del proyecto «${r.proyectoNombre}» (sin cambios en BD).`,
        );
      }
      if (res.advertencias?.length) {
        setMensajeAsignacion(
          (prev) =>
            `${prev ?? ''} ${res.advertencias.join(' ')}`.trim(),
        );
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'No se pudo asignar el reemplazo');
    } finally {
      setAsignandoId(null);
    }
  }, []);

  useEffect(() => {
    if (!resultado) {
      queueMicrotask(() => {
        setToastNotificacion(null);
      });
      return;
    }
    queueMicrotask(() => {
      setToastNotificacion(resultado.notificacionEnviada ? 'ok' : 'error');
    });
    const timer = window.setTimeout(() => setToastNotificacion(null), 4000);
    return () => window.clearTimeout(timer);
  }, [resultado]);

  const resetFormulario = () => {
    setResultado(null);
    setPreview(null);
    setArchivo(null);
    setMotivo('');
    setPreviewError(null);
    setPreviewIntentado(false);
    setAsignadosOk(new Set());
    setMensajeAsignacion(null);
    setToastNotificacion(null);
  };

  return (
    <>
      {toastNotificacion && (
        <div
          role="status"
          aria-live="polite"
          className={`
            fixed bottom-6 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2
            rounded-xl border px-4 py-2.5 text-[13px] font-medium shadow-lg
            pointer-events-none animate-in fade-in slide-in-from-bottom-2 duration-200
            ${toastNotificacion === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800/50 dark:bg-emerald-950/90 dark:text-emerald-300'
              : 'border-red-200 bg-red-50 text-red-800 dark:border-red-800/50 dark:bg-red-950/90 dark:text-red-300'
            }
          `}
        >
          {toastNotificacion === 'ok' ? (
            <>
              <IconCheck size={16} className="shrink-0 text-emerald-600 dark:text-emerald-400" />
              Notificación enviada
            </>
          ) : (
            <>
              <IconAlertTriangle size={16} className="shrink-0 text-red-600 dark:text-red-400" />
              Fallo al enviar notificación
            </>
          )}
        </div>
      )}

      {mounted && !puedeRegistrar && (
        <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-[13px] text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-200">
          Su rol ({usuario?.rol?.etiqueta ?? 'sin rol'}) no puede registrar ausencias urgentes.
          Inicie sesión como <strong>Líder de Proyecto</strong> o <strong>Administrador</strong>.
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-5">
        <div className="space-y-4 lg:col-span-3">
          <form
            onSubmit={handleSubmit}
            className={`space-y-4 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm dark:border-white/[0.08] dark:bg-[#0e1c2f] ${mounted && !puedeRegistrar ? 'pointer-events-none opacity-60' : ''}`}
          >
            <h2 className="flex items-center gap-2 text-[15px] font-semibold text-slate-800 dark:text-[#8ab4cc]">
              <IconAlertTriangle size={18} className="text-red-500" />
              Registro de interrupción en tiempo real
            </h2>

            {(error || previewError) && (
              <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[12px] text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
                {error ?? previewError}
              </p>
            )}

            <div>
              <label className="mb-1 block text-[12px] font-medium text-slate-600 dark:text-[#7a9ab5]">
                Monitorista afectado
              </label>
              <select
                value={personalId}
                onChange={(e) => {
                  setPersonalId(e.target.value);
                  setResultado(null);
                }}
                disabled={loadingLista || !!resultado}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-[13px] outline-none focus:border-[#185FA5]/40 focus:ring-2 focus:ring-[#185FA5]/15 dark:border-white/10 dark:bg-white/[0.04] dark:text-[#8ab4cc]"
              >
                <option value="">
                  {loadingLista ? 'Cargando personal…' : 'Seleccione personal en campo…'}
                </option>
                {monitoristasCampo.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.nombres} {t.apellidos} — DNI {t.dni}
                    {t.cargo ? ` (${t.cargo})` : ''}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-[12px] font-medium text-slate-600 dark:text-[#7a9ab5]">
                Categoría de ausencia
              </label>
              <select
                value={tipo}
                onChange={(e) => {
                  const nuevo = e.target.value as TipoAusenciaRegistro;
                  setTipo(nuevo);
                  if (nuevo !== 'enfermedad' && nuevo !== 'emergencia') {
                    setPreview(null);
                    setPreviewIntentado(false);
                    setLoadingPreview(false);
                    setPreviewError(null);
                  }
                }}
                disabled={!!resultado}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-[13px] dark:border-white/10 dark:bg-white/[0.04] dark:text-[#8ab4cc]"
              >
                <option value="enfermedad">Enfermedad</option>
                <option value="emergencia">Emergencia personal / accidente</option>
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-[12px] font-medium text-slate-600">Fecha inicio</label>
                <input
                  type="date"
                  value={fechaInicio}
                  onChange={(e) => {
                    setFechaInicio(e.target.value);
                    setResultado(null);
                  }}
                  disabled={!!resultado}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-[13px] dark:border-white/10 dark:bg-white/[0.04] dark:text-[#8ab4cc]"
                />
              </div>
              <div>
                <label className="mb-1 block text-[12px] font-medium text-slate-600">Fecha fin</label>
                <input
                  type="date"
                  value={fechaFin}
                  onChange={(e) => {
                    setFechaFin(e.target.value);
                    setResultado(null);
                  }}
                  disabled={!!resultado}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-[13px] dark:border-white/10 dark:bg-white/[0.04] dark:text-[#8ab4cc]"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-[12px] font-medium text-slate-600">
                Descripción del suceso
              </label>
              <textarea
                rows={4}
                value={motivo}
                onChange={(e) => setMotivo(e.target.value)}
                disabled={!!resultado}
                placeholder="Detalle la situación para justificar el retraso ante el cliente…"
                className="w-full resize-none rounded-xl border border-slate-200 px-3 py-2 text-[13px] dark:border-white/10 dark:bg-white/[0.04] dark:text-[#8ab4cc]"
              />
            </div>

            {requiereEvidencia && (
              <div>
                <p className="mb-2 text-[12px] font-medium text-slate-600">Módulo de evidencia digital</p>
                <label
                  className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-8 text-center ${
                    resultado ? 'opacity-60' : 'hover:border-[#185FA5]/40'
                  }`}
                >
                  <IconCloudUpload size={28} className="mb-2 text-slate-400" />
                  <span className="text-[12px] text-slate-500">PDF/JPG, máx. 5 MB</span>
                  <input
                    type="file"
                    accept=".pdf,.jpg,.jpeg,.png,.webp"
                    className="hidden"
                    disabled={!!resultado}
                    onChange={(e) => setArchivo(e.target.files?.[0] ?? null)}
                  />
                  {archivo && (
                    <span className="mt-2 text-[11px] font-medium text-[#185FA5]">{archivo.name}</span>
                  )}
                </label>
              </div>
            )}

            {!requiereEvidencia && !resultado && (
              <p className="rounded-lg border border-blue-100 bg-blue-50 px-3 py-2 text-[11px] text-blue-800 dark:border-blue-900/40 dark:bg-blue-950/30 dark:text-blue-200">
                Permiso y vacaciones quedan en estado Pendiente RRHH hasta aprobación en la app móvil.
              </p>
            )}

            {!resultado && (
              <div className="space-y-2">
                <button
                  type="submit"
                  disabled={
                    loading ||
                    !previewListo ||
                    (mounted && !puedeRegistrar)
                  }
                  title={motivoBotonDeshabilitado ?? undefined}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-red-600 py-3 text-[13px] font-bold uppercase tracking-wide text-white shadow-md hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {loading ? (
                    <>
                      <IconLoader2 size={18} className="animate-spin" />
                      Registrando…
                    </>
                  ) : (
                    'Registrar ausencia y notificar flujo crítico'
                  )}
                </button>
                {motivoBotonDeshabilitado && !loading && (
                  <p className="text-center text-[11px] text-amber-700 dark:text-amber-400">
                    {motivoBotonDeshabilitado}
                  </p>
                )}
              </div>
            )}

            {resultado && (
              <div className="space-y-3">
                <p
                  className={`flex items-center gap-1.5 text-[12px] font-medium ${
                    resultado.notificacionEnviada
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-red-700 dark:text-red-400'
                  }`}
                >
                  {resultado.notificacionEnviada ? (
                    <>
                      <IconCheck size={14} className="shrink-0" />
                      Notificación enviada
                    </>
                  ) : (
                    <>
                      <IconAlertTriangle size={14} className="shrink-0" />
                      Fallo al enviar notificación
                    </>
                  )}
                </p>
                <button
                  type="button"
                  onClick={resetFormulario}
                  className="w-full rounded-xl border border-slate-200 py-2.5 text-[13px] font-medium text-slate-600 hover:bg-slate-50 dark:border-white/10 dark:text-[#8ab4cc]"
                >
                  Registrar otra ausencia
                </button>
              </div>
            )}
          </form>
        </div>

        <aside className="space-y-4 lg:col-span-2">
          {muestraImpactoYReemplazo && (
            <>
              <PanelImpactoEntrega
                proyectos={proyectosVista}
                loading={panelLoadingVista}
                personalNombre={personalNombre}
                listo={panelListoVista}
                intentado={previewIntentadoVista}
              />

              {mensajeAsignacion && (
                <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-[12px] text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-300">
                  {mensajeAsignacion}
                </p>
              )}

              <PanelReemplazos
                reemplazos={reemplazosVista}
                loading={panelLoadingVista}
                listo={panelListoVista}
                intentado={previewIntentadoVista}
                confirmado={!!resultado}
                asignandoId={asignandoId}
                asignadosOk={asignadosOk}
                onAsignar={resultado ? handleAsignar : undefined}
              />
            </>
          )}

          {!muestraImpactoYReemplazo && previewListo && !resultado && (
            <div className="rounded-2xl border border-blue-100 bg-blue-50/80 p-4 text-[12px] text-blue-800 dark:border-blue-900/40 dark:bg-blue-950/30 dark:text-blue-200">
              Permiso y vacaciones no generan impacto operativo inmediato. La solicitud quedará
              pendiente de validación en RRHH.
            </div>
          )}

          <div className="rounded-2xl border border-red-200/60 bg-red-50/50 p-4 dark:border-red-900/40 dark:bg-red-950/20">
            <h3 className="flex items-center gap-2 text-[13px] font-semibold text-red-800 dark:text-red-300">
              <IconBell size={16} />
              Notificación de flujo crítico
            </h3>
            <ul className="mt-2 space-y-1.5 text-[12px] text-red-700 dark:text-red-300/90">
              <li className="flex items-center gap-2">
                <IconMail size={14} /> Líder de Proyecto
              </li>
              <li className="flex items-center gap-2">
                <IconMail size={14} /> Soporte Técnico
              </li>
              <li className="flex items-center gap-2">
                <IconUserHeart size={14} /> RRHH
              </li>
            </ul>
            <p className="mt-2 text-[10px] text-red-600/80 dark:text-red-300/70">
              Al confirmar el registro se envía correo de alta prioridad con trabajador, tipo de
              ausencia y proyecto(s) afectado(s).
            </p>
            {resultado && (
              <p
                className={`mt-3 flex items-center gap-1.5 text-[11px] font-medium ${
                  resultado.notificacionEnviada
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-red-700 dark:text-red-400'
                }`}
              >
                {resultado.notificacionEnviada ? (
                  <>
                    <IconCheck size={14} className="shrink-0" />
                    Notificación enviada
                  </>
                ) : (
                  <>
                    <IconAlertTriangle size={14} className="shrink-0" />
                    Fallo al enviar notificación
                  </>
                )}
              </p>
            )}
          </div>
        </aside>
      </div>
    </>
  );
}
