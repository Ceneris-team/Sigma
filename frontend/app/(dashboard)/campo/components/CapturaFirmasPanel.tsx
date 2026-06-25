'use client';

import { useCallback, useEffect, useState } from 'react';
import { apiFetch, ApiError } from '@/lib/api';
import { FirmaImagenUpload } from './FirmaImagenUpload';
import { SignaturePad } from './SignaturePad';
import { SelectorMetodoFirma, EspaciadorMetodoFirma } from './SelectorMetodoFirma';
import {
  MONITORISTAS_PREDEFINIDOS,
  buscarMonitoristaPredefinido,
  cargarFirmaMonitoristaPredefinido,
} from '../firmas-predefinidas';

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

export interface FirmaRolContexto {
  rolFirmante: string;
  estadoFirma: string;
  nombreFirmante: string | null;
  dniFirmante: string | null;
  firmaImagenUrl: string | null;
  firmadoEn: string | null;
}

export interface ContextoFirmas {
  ficha: {
    id: string;
    fechaCampo: string;
    horaInicio: string;
    horaFin: string;
    dniEvaluado: string;
    nombreEvaluado: string;
    codigoCadena?: string | null;
    agenteNombre: string;
    proyectoCodigo: string | null;
    proyectoNombre: string;
    cadenaPdfUrl?: string | null;
    cadenaPdfUpdatedAt?: string | null;
    plantillaFichaCampo?: 'dosimetria' | 'agentes_quimicos' | 'humos_metalicos' | 'gases' | 'biologicos' | 'estres_termico_calor' | 'sonometria' | 'iluminacion' | 'radiacion_uv' | 'factores_disergonomicos' | 'factores_psicosociales' | 'vibracion_mano_brazo' | 'vibracion_cuerpo_completo' | null;
    requiereFirmaMonitorista?: boolean;
    colaboradorNoAplica?: boolean;
    monitoristaNombre?: string | null;
    monitoristaPersonalId?: string | null;
    tipoDisergonomico?: 'general' | 'pantallas' | null;
  };
  monitoristasProyecto?: Array<{
    personalId: string;
    nombres: string;
    apellidos: string;
    dni: string | null;
    nombreCompleto: string;
  }>;
  firmas: FirmaRolContexto[];
}

function urlFirma(path: string | null | undefined): string | null {
  if (!path) return null;
  if (path.startsWith('http')) return path;
  return `${API_URL}${path}`;
}

interface CapturaFirmasPanelProps {
  fichaId: string;
  onActualizado?: () => void;
  onCompletado?: () => void;
  compact?: boolean;
}

export function CapturaFirmasPanel({
  fichaId,
  onActualizado,
  onCompletado,
  compact,
}: CapturaFirmasPanelProps) {
  const [contexto, setContexto] = useState<ContextoFirmas | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [firmaTrabajador, setFirmaTrabajador] = useState<string | null>(null);
  const [firmaMonitorista, setFirmaMonitorista] = useState<string | null>(null);
  const [firmaCliente, setFirmaCliente] = useState<string | null>(null);
  const [nombreMonitorista, setNombreMonitorista] = useState('');
  const [nombreCliente, setNombreCliente] = useState('');
  const [monitoristaPersonalId, setMonitoristaPersonalId] = useState('');
  const [cargandoFirmaPredefinida, setCargandoFirmaPredefinida] = useState(false);
  const [monitoristaPredefinidoSeleccionado, setMonitoristaPredefinidoSeleccionado] = useState<string | null>(null);
  const [metodoTrabajador, setMetodoTrabajador] = useState<'imagen' | 'digital'>('imagen');
  const [metodoCliente, setMetodoCliente] = useState<'imagen' | 'digital'>('imagen');

  const cargar = useCallback(async () => {
    setCargando(true);
    setError(null);
    try {
      const data = await apiFetch<ContextoFirmas>(`/monitoreo/fichas/${fichaId}/firmas/contexto`);
      setContexto(data);
      const mon = data.firmas.find((f) => f.rolFirmante === 'monitorista');
      const clienteFirma = data.firmas.find((f) => f.rolFirmante === 'cliente');
      const monOk = mon?.estadoFirma === 'capturada' && !!mon?.firmaImagenUrl;
      const clienteOk = clienteFirma?.estadoFirma === 'capturada' && !!clienteFirma?.firmaImagenUrl;

      setNombreCliente(clienteOk ? (clienteFirma?.nombreFirmante ?? '') : '');

      // Solo pre-poblar monitorista si ya está asignado en la ficha (no auto-seleccionar)
      const pid = data.ficha.monitoristaPersonalId ?? '';
      const listaMon = data.monitoristasProyecto ?? [];
      const seleccionado = listaMon.find((m) => m.personalId === pid);
      setMonitoristaPersonalId(pid);
      setNombreMonitorista(
        monOk
          ? (mon?.nombreFirmante ?? '')
          : (seleccionado?.nombreCompleto ?? ''),
      );

      setFirmaTrabajador(null);
      setFirmaMonitorista(null);
      setFirmaCliente(null);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'No se pudo cargar la ficha');
    } finally {
      setCargando(false);
    }
  }, [fichaId]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void cargar();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [cargar]);

  const esColaboradorNoAplica =
    contexto?.ficha.plantillaFichaCampo === 'sonometria' ||
    Boolean(contexto?.ficha.colaboradorNoAplica);

  const esDisergonomicoPantallas =
    contexto?.ficha.plantillaFichaCampo === 'factores_disergonomicos' &&
    contexto?.ficha.tipoDisergonomico === 'pantallas';

  const esDosimetria = contexto?.ficha.plantillaFichaCampo === 'dosimetria';

  const labelRolMonitorista = esDisergonomicoPantallas ? 'Proyectista' : 'Monitorista';
  const labelRolCliente = esDisergonomicoPantallas ? 'Cliente' : 'Jefe SSOMAC / Supervisor';

  const trabajador = contexto?.firmas.find((f) => f.rolFirmante === 'trabajador_evaluado');
  const monitorista = contexto?.firmas.find((f) => f.rolFirmante === 'monitorista');
  const clienteFirma = contexto?.firmas.find((f) => f.rolFirmante === 'cliente');

  const trabajadorCapturada =
    trabajador?.estadoFirma === 'capturada' && !!trabajador.firmaImagenUrl;
  const monitoristaCapturada =
    monitorista?.estadoFirma === 'capturada' && !!monitorista.firmaImagenUrl;
  const clienteCapturada =
    clienteFirma?.estadoFirma === 'capturada' && !!clienteFirma.firmaImagenUrl;

  const necesitaTrabajador = !esColaboradorNoAplica && !trabajadorCapturada;
  const necesitaMonitorista = !monitoristaCapturada;
  const necesitaCliente = !clienteCapturada;

  const puedeGuardar =
    (necesitaTrabajador ? !!firmaTrabajador : true) &&
    (necesitaMonitorista ? !!firmaMonitorista : true) &&
    (necesitaCliente ? !!firmaCliente : true) &&
    (necesitaTrabajador || necesitaMonitorista || necesitaCliente);

  const firmasCompletas = (data: ContextoFirmas) => {
    const tOk =
      data.firmas.find((f) => f.rolFirmante === 'trabajador_evaluado')?.estadoFirma === 'capturada' &&
      !!data.firmas.find((f) => f.rolFirmante === 'trabajador_evaluado')?.firmaImagenUrl;
    const mOk =
      data.firmas.find((f) => f.rolFirmante === 'monitorista')?.estadoFirma === 'capturada' &&
      !!data.firmas.find((f) => f.rolFirmante === 'monitorista')?.firmaImagenUrl;
    const cOk =
      data.firmas.find((f) => f.rolFirmante === 'cliente')?.estadoFirma === 'capturada' &&
      !!data.firmas.find((f) => f.rolFirmante === 'cliente')?.firmaImagenUrl;
    const sinColaborador =
      data.ficha.plantillaFichaCampo === 'sonometria' || Boolean(data.ficha.colaboradorNoAplica);
    if (sinColaborador) return mOk && cOk;
    return tOk && mOk && cOk;
  };

  const manejarSeleccionMonitoristaProyecto = (id: string) => {
    setMonitoristaPersonalId(id);
    const m = contexto?.monitoristasProyecto?.find((x) => x.personalId === id);
    const nombreCompleto = m?.nombreCompleto ?? '';
    setNombreMonitorista(nombreCompleto);
    if (id && nombreCompleto) {
      const predefinido = buscarMonitoristaPredefinido(nombreCompleto);
      if (predefinido) {
        void seleccionarMonitoristaPredefinido(predefinido);
      } else {
        setFirmaMonitorista(null);
        setMonitoristaPredefinidoSeleccionado(null);
      }
    } else {
      setFirmaMonitorista(null);
      setMonitoristaPredefinidoSeleccionado(null);
    }
  };

  const seleccionarMonitoristaPredefinido = async (m: typeof MONITORISTAS_PREDEFINIDOS[number]) => {
    setCargandoFirmaPredefinida(true);
    setMonitoristaPredefinidoSeleccionado(m.nombre);
    const base64 = await cargarFirmaMonitoristaPredefinido(m.archivo);
    setCargandoFirmaPredefinida(false);
    if (base64) {
      setFirmaMonitorista(base64);
      setNombreMonitorista(m.nombre);
    } else {
      setError(`No se pudo cargar la firma de ${m.nombre}. Verifique que la imagen existe en el servidor.`);
      setMonitoristaPredefinidoSeleccionado(null);
    }
  };

  const guardarFirmas = async () => {
    if (!contexto || !puedeGuardar) {
      setError('Complete las firmas pendientes antes de guardar.');
      return;
    }
    if (
      necesitaMonitorista &&
      (contexto.monitoristasProyecto?.length ?? 0) > 0 &&
      !monitoristaPersonalId
    ) {
      setError('Seleccione el monitorista del proyecto que realizó la medición.');
      return;
    }
    const firmas: Array<{
      rolFirmante: string;
      imagenBase64: string;
      nombreFirmante?: string;
      dniFirmante?: string;
    }> = [];
    if (necesitaTrabajador && firmaTrabajador) {
      firmas.push({
        rolFirmante: 'trabajador_evaluado',
        imagenBase64: firmaTrabajador,
        nombreFirmante: contexto.ficha.nombreEvaluado,
        dniFirmante: contexto.ficha.dniEvaluado,
      });
    }
    if (necesitaMonitorista && firmaMonitorista) {
      firmas.push({
        rolFirmante: 'monitorista',
        imagenBase64: firmaMonitorista,
        nombreFirmante: nombreMonitorista.trim() || undefined,
      });
    }
    if (necesitaCliente && firmaCliente) {
      firmas.push({
        rolFirmante: 'cliente',
        imagenBase64: firmaCliente,
        nombreFirmante: nombreCliente.trim() || undefined,
      });
    }
    setGuardando(true);
    setError(null);
    try {
      await apiFetch(`/monitoreo/fichas/${fichaId}/firmas`, {
        method: 'POST',
        body: {
          firmas,
          monitoristaPersonalId: monitoristaPersonalId || undefined,
        },
      });
      const actualizado = await apiFetch<ContextoFirmas>(
        `/monitoreo/fichas/${fichaId}/firmas/contexto`,
      );
      setContexto(actualizado);
      setFirmaTrabajador(null);
      setFirmaMonitorista(null);
      setFirmaCliente(null);
      onActualizado?.();
      if (firmasCompletas(actualizado)) onCompletado?.();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Error al guardar las firmas');
    } finally {
      setGuardando(false);
    }
  };

  const guardarPendiente = async () => {
    setGuardando(true);
    setError(null);
    try {
      await apiFetch(`/monitoreo/fichas/${fichaId}/firmas/pendiente`, {
        method: 'POST',
        body: {
          nombreMonitorista: nombreMonitorista.trim() || undefined,
          nombreCliente: nombreCliente.trim() || undefined,
        },
      });
      onCompletado?.();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Error al marcar firmas pendientes');
    } finally {
      setGuardando(false);
    }
  };

  if (cargando) {
    return <p className="text-sm text-gray-500 py-4">Cargando firmas…</p>;
  }
  if (!contexto) {
    return <p className="text-sm text-red-600">{error ?? 'Ficha no encontrada'}</p>;
  }

  const todasCapturadas =
    (esColaboradorNoAplica || trabajadorCapturada) &&
    monitoristaCapturada &&
    clienteCapturada;

  const inputNombreCls =
    'mt-1 w-full border border-gray-300 dark:border-white/10 rounded-lg px-3 py-2 text-sm bg-white dark:bg-slate-900/50 text-gray-800 dark:text-white';
  const inputNombreReadonlyCls = `${inputNombreCls} bg-gray-50 dark:bg-slate-900/30 cursor-default`;
  const pieFirmaCls = 'mt-2 min-h-[68px]';

  return (
    <div className={compact ? 'pt-2' : ''}>
      {error && (
        <div className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-700/40 dark:bg-red-900/20 dark:text-red-300">
          {error}
        </div>
      )}

      {/* Selector de monitorista — visible cuando no está capturada y hay lista.
          Cuando no hay colaborador (sonometría, iluminación, etc.) o en dosimetría,
          se renderiza dentro del cuadrante de Monitorista en vez de aquí, para que
          quede justo arriba de la firma del monitorista. */}
      {!esColaboradorNoAplica && !esDosimetria && (contexto.monitoristasProyecto?.length ?? 0) > 0 && !monitoristaCapturada && (
        <label className="block text-xs text-gray-500 dark:text-gray-400 mb-3 max-w-md">
          {labelRolMonitorista} del proyecto (Reportes de Campo)
          <select
            value={monitoristaPersonalId}
            onChange={(e) => manejarSeleccionMonitoristaProyecto(e.target.value)}
            className={inputNombreCls}
          >
            <option value="">Seleccione monitorista…</option>
            {contexto.monitoristasProyecto!.map((m) => (
              <option key={m.personalId} value={m.personalId}>
                {m.nombreCompleto}
                {m.dni ? ` · DNI ${m.dni}` : ''}
              </option>
            ))}
          </select>
        </label>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-5 mb-6">
        {/* ── 1. COLABORADOR ── */}
        <div className="flex flex-col h-full min-h-[320px]">
          {esColaboradorNoAplica ? (
            <div className="flex flex-col flex-1 rounded-2xl border border-gray-200 dark:border-white/10 bg-gray-50/80 dark:bg-slate-900/30 p-4 min-h-[320px] justify-center">
              <p className="text-sm font-semibold text-gray-600 dark:text-gray-400 text-center">
                Colaborador — NO APLICA
              </p>
              <p className="text-[10px] text-gray-500 text-center mt-2">
                {contexto.ficha.plantillaFichaCampo === 'sonometria'
                  ? 'Sonometría de ruido (evaluación por punto / área)'
                  : contexto.ficha.plantillaFichaCampo === 'iluminacion'
                    ? 'Iluminación (evaluación por área / zona — sin firma del colaborador)'
                    : contexto.ficha.plantillaFichaCampo === 'factores_psicosociales'
                      ? 'Factores psicosociales (cuestionario anónimo — sin firma del evaluado)'
                      : 'Biológicos superficie (muestreo por fuente / área)'}
              </p>
            </div>
          ) : trabajadorCapturada && trabajador?.firmaImagenUrl ? (
            <div className="flex flex-col flex-1 rounded-2xl border border-green-200 dark:border-green-700/40 bg-green-50/50 dark:bg-green-900/10 p-4 min-h-[320px]">
              <p className="text-sm font-semibold text-green-800 dark:text-green-400 mb-2">
                ✓ Colaborador — Capturada
              </p>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={urlFirma(trabajador.firmaImagenUrl) ?? ''}
                alt="Firma colaborador"
                className="max-h-32 mx-auto border border-gray-200 rounded bg-white flex-1 object-contain"
              />
              <p className={`text-[10px] text-gray-500 ${pieFirmaCls}`}>
                Apellidos y nombres: {trabajador.nombreFirmante ?? contexto.ficha.nombreEvaluado ?? '—'}
              </p>
            </div>
          ) : (
            <>
              <SelectorMetodoFirma
                metodo={metodoTrabajador}
                disabled={guardando}
                onChange={(m) => {
                  setMetodoTrabajador(m);
                  setFirmaTrabajador(null);
                }}
              />
              <div className="flex-1">
                {metodoTrabajador === 'imagen' ? (
                  <FirmaImagenUpload
                    label="Firma: Colaborador"
                    value={firmaTrabajador}
                    onChange={setFirmaTrabajador}
                    disabled={guardando}
                  />
                ) : (
                  <SignaturePad
                    label="Firma: Colaborador"
                    value={firmaTrabajador}
                    onChange={setFirmaTrabajador}
                    disabled={guardando}
                    placeholder="Firme aquí con el dedo, mouse o lápiz óptico"
                  />
                )}
              </div>
              <label className={`block text-xs text-gray-500 dark:text-gray-400 ${pieFirmaCls}`}>
                Apellidos y nombres:
                <input
                  type="text"
                  readOnly
                  value={contexto.ficha.nombreEvaluado ?? ''}
                  className={inputNombreReadonlyCls}
                />
              </label>
            </>
          )}
        </div>

        {/* ── 2. MONITORISTA / PROYECTISTA ── */}
        <div className="flex flex-col h-full min-h-[320px]">
          {monitoristaCapturada && monitorista?.firmaImagenUrl ? (
            <div className="flex flex-col flex-1 rounded-2xl border border-green-200 dark:border-green-700/40 bg-green-50/50 dark:bg-green-900/10 p-4 min-h-[320px]">
              <p className="text-sm font-semibold text-green-800 dark:text-green-400 mb-2">
                ✓ {labelRolMonitorista} — Capturada
              </p>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={urlFirma(monitorista.firmaImagenUrl) ?? ''}
                alt={`Firma ${labelRolMonitorista.toLowerCase()}`}
                className="max-h-32 mx-auto border border-gray-200 rounded bg-white flex-1 object-contain"
              />
              <p className={`text-[10px] text-gray-500 ${pieFirmaCls}`}>
                Apellidos y nombres: {monitorista.nombreFirmante || '—'}
              </p>
            </div>
          ) : (
            <>
              {(esColaboradorNoAplica || esDosimetria) && (contexto.monitoristasProyecto?.length ?? 0) > 0 ? (
                <select
                  value={monitoristaPersonalId}
                  onChange={(e) => manejarSeleccionMonitoristaProyecto(e.target.value)}
                  className="w-full text-[11px] font-semibold py-1.5 px-2 mb-2 rounded-lg border border-gray-300 dark:border-white/20 bg-gray-100 dark:bg-white/10 text-gray-700 dark:text-gray-300"
                >
                  <option value="">{labelRolMonitorista} del proyecto: seleccione…</option>
                  {contexto.monitoristasProyecto!.map((m) => (
                    <option key={m.personalId} value={m.personalId}>
                      {m.nombreCompleto}
                      {m.dni ? ` · DNI ${m.dni}` : ''}
                    </option>
                  ))}
                </select>
              ) : (
                <EspaciadorMetodoFirma />
              )}
              <div className="flex-1">
                <FirmaImagenUpload
                  label={`Firma: ${labelRolMonitorista}`}
                  value={firmaMonitorista}
                  onChange={(v) => {
                    setFirmaMonitorista(v);
                    if (!v) setMonitoristaPredefinidoSeleccionado(null);
                  }}
                  disabled={guardando || cargandoFirmaPredefinida}
                />
              </div>
              <label className={`block text-xs text-gray-500 dark:text-gray-400 ${pieFirmaCls}`}>
                Apellidos y nombres:
                <input
                  type="text"
                  value={nombreMonitorista}
                  onChange={(e) => setNombreMonitorista(e.target.value)}
                  placeholder="Seleccionar responsable..."
                  readOnly={(contexto.monitoristasProyecto?.length ?? 0) > 0}
                  className={
                    (contexto.monitoristasProyecto?.length ?? 0) > 0
                      ? inputNombreReadonlyCls
                      : inputNombreCls
                  }
                />
              </label>
            </>
          )}
        </div>

        {/* ── 3. JEFE SSOMAC / SUPERVISOR / CLIENTE ── */}
        <div className="flex flex-col h-full min-h-[320px]">
          {clienteCapturada && clienteFirma?.firmaImagenUrl ? (
            <div className="flex flex-col flex-1 rounded-2xl border border-green-200 dark:border-green-700/40 bg-green-50/50 dark:bg-green-900/10 p-4 min-h-[320px]">
              <p className="text-sm font-semibold text-green-800 dark:text-green-400 mb-2">
                ✓ {labelRolCliente} — Capturada
              </p>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={urlFirma(clienteFirma.firmaImagenUrl) ?? ''}
                alt="Firma cliente"
                className="max-h-32 mx-auto border border-gray-200 rounded bg-white flex-1 object-contain"
              />
              <p className={`text-[10px] text-gray-500 ${pieFirmaCls}`}>
                Apellidos y nombres: {clienteFirma.nombreFirmante || '—'}
              </p>
            </div>
          ) : (
            <>
              <SelectorMetodoFirma
                metodo={metodoCliente}
                disabled={guardando}
                onChange={(m) => {
                  setMetodoCliente(m);
                  setFirmaCliente(null);
                }}
              />
              <div className="flex-1">
                {metodoCliente === 'imagen' ? (
                  <FirmaImagenUpload
                    label={`Firma: ${labelRolCliente}`}
                    value={firmaCliente}
                    onChange={setFirmaCliente}
                    disabled={guardando}
                  />
                ) : (
                  <SignaturePad
                    label={`Firma: ${labelRolCliente}`}
                    value={firmaCliente}
                    onChange={setFirmaCliente}
                    disabled={guardando}
                    placeholder="Firme aquí con el dedo, mouse o lápiz óptico"
                  />
                )}
              </div>
              <label className={`block text-xs text-gray-500 dark:text-gray-400 ${pieFirmaCls}`}>
                Apellidos y nombres:
                <input
                  type="text"
                  value={nombreCliente}
                  onChange={(e) => setNombreCliente(e.target.value)}
                  placeholder={`Nombre del ${labelRolCliente}`}
                  className={inputNombreCls}
                />
              </label>
            </>
          )}
        </div>
      </div>

      <div className="space-y-3 max-w-2xl mx-auto">
        {(necesitaTrabajador || necesitaMonitorista || necesitaCliente) && (
          <button
            type="button"
            onClick={() => void guardarFirmas()}
            disabled={guardando || !puedeGuardar}
            className="w-full py-3 rounded-xl bg-blue-600 text-white font-bold text-sm disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer hover:bg-blue-700"
          >
            {guardando ? 'Guardando…' : 'Guardar firmas'}
          </button>
        )}
        {!compact && (necesitaTrabajador || necesitaMonitorista || necesitaCliente) && (
          <button
            type="button"
            onClick={() => void guardarPendiente()}
            disabled={guardando}
            className="w-full py-3 rounded-xl border-2 border-amber-500 text-amber-700 dark:text-amber-400 font-semibold text-sm disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
          >
            Guardar sin firmas (Marcar como Pendiente)
          </button>
        )}
        {todasCapturadas && (
          <p className="text-sm text-green-600 dark:text-green-400 font-medium text-center py-2">
            ✓ Firmas capturadas
          </p>
        )}
      </div>
    </div>
  );
}
