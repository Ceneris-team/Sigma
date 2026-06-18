'use client';

import { useCallback, useEffect, useState } from 'react';
import { apiFetch, ApiError } from '@/lib/api';
import { SignaturePad } from './SignaturePad';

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
  const [firmaSoma, setFirmaSoma] = useState<string | null>(null);
  const [firmaCliente, setFirmaCliente] = useState<string | null>(null);
  const [nombreSoma, setNombreSoma] = useState('');
  const [nombreMonitorista, setNombreMonitorista] = useState('');
  const [nombreCliente, setNombreCliente] = useState('');
  const [monitoristaPersonalId, setMonitoristaPersonalId] = useState('');

  const cargar = useCallback(async () => {
    setCargando(true);
    setError(null);
    try {
      const data = await apiFetch<ContextoFirmas>(`/monitoreo/fichas/${fichaId}/firmas/contexto`);
      setContexto(data);
      const soma = data.firmas.find((f) => f.rolFirmante === 'soma');
      const mon = data.firmas.find((f) => f.rolFirmante === 'monitorista');
      const cliente = data.firmas.find((f) => f.rolFirmante === 'cliente');
      const somaOk = soma?.estadoFirma === 'capturada' && !!soma?.firmaImagenUrl;
      const monOk = mon?.estadoFirma === 'capturada' && !!mon?.firmaImagenUrl;
      const clienteOk = cliente?.estadoFirma === 'capturada' && !!cliente?.firmaImagenUrl;
      setNombreSoma(somaOk ? (soma?.nombreFirmante ?? '') : '');
      setNombreCliente(clienteOk ? (cliente?.nombreFirmante ?? '') : '');

      const listaMon = data.monitoristasProyecto ?? [];
      let pid = data.ficha.monitoristaPersonalId ?? '';
      if (!pid && data.ficha.dniEvaluado) {
        const evaluadoMon = listaMon.find((m) => m.dni === data.ficha.dniEvaluado);
        if (evaluadoMon) pid = evaluadoMon.personalId;
      }
      if (!pid && listaMon.length === 1) pid = listaMon[0].personalId;
      const seleccionado = listaMon.find((m) => m.personalId === pid);
      setMonitoristaPersonalId(pid);
      setNombreMonitorista(
        monOk
          ? (mon?.nombreFirmante ?? '')
          : (seleccionado?.nombreCompleto ?? data.ficha.monitoristaNombre ?? ''),
      );
      setFirmaTrabajador(null);
      setFirmaMonitorista(null);
      setFirmaSoma(null);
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

  const requiereMonitorista = contexto?.ficha.requiereFirmaMonitorista ?? false;
  const esColaboradorNoAplica =
    contexto?.ficha.plantillaFichaCampo === 'sonometria' ||
    Boolean(contexto?.ficha.colaboradorNoAplica);

  const trabajador = contexto?.firmas.find((f) => f.rolFirmante === 'trabajador_evaluado');
  const monitorista = contexto?.firmas.find((f) => f.rolFirmante === 'monitorista');
  const soma = contexto?.firmas.find((f) => f.rolFirmante === 'soma');
  const cliente = contexto?.firmas.find((f) => f.rolFirmante === 'cliente');

  const trabajadorCapturada =
    trabajador?.estadoFirma === 'capturada' && !!trabajador.firmaImagenUrl;
  const monitoristaCapturada =
    monitorista?.estadoFirma === 'capturada' && !!monitorista.firmaImagenUrl;
  const somaCapturada = soma?.estadoFirma === 'capturada' && !!soma.firmaImagenUrl;
  const clienteCapturada = cliente?.estadoFirma === 'capturada' && !!cliente.firmaImagenUrl;

  const necesitaTrabajador = !esColaboradorNoAplica && !trabajadorCapturada;
  const necesitaMonitorista = requiereMonitorista && !monitoristaCapturada;
  const necesitaSoma = !somaCapturada;
  const necesitaCliente = !clienteCapturada;

  const puedeGuardar =
    (necesitaTrabajador ? !!firmaTrabajador : true) &&
    (necesitaMonitorista ? !!firmaMonitorista : true) &&
    (necesitaSoma ? !!firmaSoma : true) &&
    (necesitaCliente ? !!firmaCliente : true) &&
    (necesitaTrabajador || necesitaMonitorista || necesitaSoma || necesitaCliente);

  const firmasCompletas = (data: ContextoFirmas) => {
    const tOk =
      data.firmas.find((f) => f.rolFirmante === 'trabajador_evaluado')?.estadoFirma === 'capturada' &&
      !!data.firmas.find((f) => f.rolFirmante === 'trabajador_evaluado')?.firmaImagenUrl;
    const sOk =
      data.firmas.find((f) => f.rolFirmante === 'soma')?.estadoFirma === 'capturada' &&
      !!data.firmas.find((f) => f.rolFirmante === 'soma')?.firmaImagenUrl;
    const cOk =
      data.firmas.find((f) => f.rolFirmante === 'cliente')?.estadoFirma === 'capturada' &&
      !!data.firmas.find((f) => f.rolFirmante === 'cliente')?.firmaImagenUrl;
    const mOk = !data.ficha.requiereFirmaMonitorista
      ? true
      : data.firmas.find((f) => f.rolFirmante === 'monitorista')?.estadoFirma === 'capturada' &&
        !!data.firmas.find((f) => f.rolFirmante === 'monitorista')?.firmaImagenUrl;
    const sinColaborador =
      data.ficha.plantillaFichaCampo === 'sonometria' || Boolean(data.ficha.colaboradorNoAplica);
    if (sinColaborador) return sOk && mOk && cOk;
    return tOk && sOk && mOk && cOk;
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
    if (necesitaSoma && firmaSoma) {
      firmas.push({
        rolFirmante: 'soma',
        imagenBase64: firmaSoma,
        nombreFirmante: nombreSoma.trim() || undefined,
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
      setFirmaSoma(null);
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
          nombreSoma: nombreSoma.trim() || undefined,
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

  const gridCols = 'md:grid-cols-3';
  const todasCapturadas =
    (esColaboradorNoAplica || trabajadorCapturada) &&
    somaCapturada &&
    clienteCapturada &&
    (!requiereMonitorista || monitoristaCapturada);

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
      {requiereMonitorista &&
        (contexto.monitoristasProyecto?.length ?? 0) > 0 &&
        !monitoristaCapturada && (
          <label className="block text-xs text-gray-500 dark:text-gray-400 mb-3 max-w-md">
            Monitorista del proyecto (Reportes de Campo)
            <select
              value={monitoristaPersonalId}
              onChange={(e) => {
                const id = e.target.value;
                setMonitoristaPersonalId(id);
                const m = contexto.monitoristasProyecto?.find((x) => x.personalId === id);
                if (m) setNombreMonitorista(m.nombreCompleto);
              }}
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
      <div className={`grid grid-cols-1 ${gridCols} gap-5 mb-6`}>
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
              <div className="flex-1">
                <SignaturePad
                  label="Firma: Colaborador"
                  value={firmaTrabajador}
                  onChange={setFirmaTrabajador}
                  disabled={guardando}
                />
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

        {requiereMonitorista && (
          <div className="flex flex-col h-full min-h-[320px]">
            {monitoristaCapturada && monitorista?.firmaImagenUrl ? (
              <div className="flex flex-col flex-1 rounded-2xl border border-green-200 dark:border-green-700/40 bg-green-50/50 dark:bg-green-900/10 p-4 min-h-[320px]">
                <p className="text-sm font-semibold text-green-800 dark:text-green-400 mb-2">
                  ✓ Monitorista — Capturada
                </p>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={urlFirma(monitorista.firmaImagenUrl) ?? ''}
                  alt="Firma monitorista"
                  className="max-h-32 mx-auto border border-gray-200 rounded bg-white flex-1 object-contain"
                />
                <p className={`text-[10px] text-gray-500 ${pieFirmaCls}`}>
                  Apellidos y nombres: {monitorista.nombreFirmante || '—'}
                </p>
              </div>
            ) : (
              <>
                <div className="flex-1">
                  <SignaturePad
                    label="Firma: Monitorista"
                    value={firmaMonitorista}
                    onChange={setFirmaMonitorista}
                    disabled={guardando}
                  />
                </div>
                <label className={`block text-xs text-gray-500 dark:text-gray-400 ${pieFirmaCls}`}>
                  Apellidos y nombres:
                  <input
                    type="text"
                    value={nombreMonitorista}
                    onChange={(e) => setNombreMonitorista(e.target.value)}
                    placeholder="Responsable Monitorista"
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
        )}

        <div className="flex flex-col h-full min-h-[320px]">
          {clienteCapturada && cliente?.firmaImagenUrl ? (
            <div className="flex flex-col flex-1 rounded-2xl border border-green-200 dark:border-green-700/40 bg-green-50/50 dark:bg-green-900/10 p-4 min-h-[320px]">
              <p className="text-sm font-semibold text-green-800 dark:text-green-400 mb-2">
                ✓ Cliente — Capturada
              </p>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={urlFirma(cliente.firmaImagenUrl) ?? ''}
                alt="Firma cliente"
                className="max-h-32 mx-auto border border-gray-200 rounded bg-white flex-1 object-contain"
              />
              <p className={`text-[10px] text-gray-500 ${pieFirmaCls}`}>
                Apellidos y nombres: {cliente.nombreFirmante || '—'}
              </p>
            </div>
          ) : (
            <>
              <div className="flex-1">
                <SignaturePad
                  label="Firma: Cliente"
                  value={firmaCliente}
                  onChange={setFirmaCliente}
                  disabled={guardando}
                />
              </div>
              <label className={`block text-xs text-gray-500 dark:text-gray-400 ${pieFirmaCls}`}>
                Apellidos y nombres:
                <input
                  type="text"
                  value={nombreCliente}
                  onChange={(e) => setNombreCliente(e.target.value)}
                  placeholder="Responsable Cliente"
                  className={inputNombreCls}
                />
              </label>
            </>
          )}
        </div>

        <div className="flex flex-col h-full min-h-[320px]">
          {somaCapturada && soma?.firmaImagenUrl ? (
            <div className="flex flex-col flex-1 rounded-2xl border border-green-200 dark:border-green-700/40 bg-green-50/50 dark:bg-green-900/10 p-4 min-h-[320px]">
              <p className="text-sm font-semibold text-green-800 dark:text-green-400 mb-2">
                ✓ Jefe SSOMAC / Supervisor — Capturada
              </p>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={urlFirma(soma.firmaImagenUrl) ?? ''}
                alt="Firma SOMA"
                className="max-h-32 mx-auto border border-gray-200 rounded bg-white flex-1 object-contain"
              />
              <p className={`text-[10px] text-gray-500 ${pieFirmaCls}`}>
                Apellidos y nombres: {soma.nombreFirmante ?? '—'}
              </p>
            </div>
          ) : (
            <>
              <div className="flex-1">
                <SignaturePad
                  label="Firma: Jefe SSOMAC / Supervisor"
                  value={firmaSoma}
                  onChange={setFirmaSoma}
                  disabled={guardando}
                />
              </div>
              <label className={`block text-xs text-gray-500 dark:text-gray-400 ${pieFirmaCls}`}>
                Apellidos y nombres:
                <input
                  type="text"
                  value={nombreSoma}
                  onChange={(e) => setNombreSoma(e.target.value)}
                  placeholder="Responsable SOMA"
                  className={inputNombreCls}
                />
              </label>
            </>
          )}
        </div>
      </div>
      <div className="space-y-3 max-w-2xl mx-auto">
        {(necesitaTrabajador || necesitaMonitorista || necesitaSoma || necesitaCliente) && (
          <button
            type="button"
            onClick={() => void guardarFirmas()}
            disabled={guardando || !puedeGuardar}
            className="w-full py-3 rounded-xl bg-blue-600 text-white font-bold text-sm disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer hover:bg-blue-700"
          >
            {guardando ? 'Guardando…' : 'Guardar firmas'}
          </button>
        )}
        {!compact && (necesitaTrabajador || necesitaMonitorista || necesitaSoma || necesitaCliente) && (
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
