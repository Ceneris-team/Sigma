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
  };
  firmas: FirmaRolContexto[];
}

function fmtFechaHora(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return `${d.toLocaleDateString('es-PE')} | ${d.toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' })}`;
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
  const [firmaSoma, setFirmaSoma] = useState<string | null>(null);
  const [nombreSoma, setNombreSoma] = useState('');

  const cargar = useCallback(async () => {
    setCargando(true);
    setError(null);
    try {
      const data = await apiFetch<ContextoFirmas>(`/monitoreo/fichas/${fichaId}/firmas/contexto`);
      setContexto(data);
      const soma = data.firmas.find((f) => f.rolFirmante === 'soma');
      setNombreSoma(soma?.nombreFirmante ?? '');
      setFirmaTrabajador(null);
      setFirmaSoma(null);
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

  const trabajador = contexto?.firmas.find((f) => f.rolFirmante === 'trabajador_evaluado');
  const soma = contexto?.firmas.find((f) => f.rolFirmante === 'soma');
  const trabajadorCapturada =
    trabajador?.estadoFirma === 'capturada' && !!trabajador.firmaImagenUrl;
  const somaCapturada = soma?.estadoFirma === 'capturada' && !!soma.firmaImagenUrl;
  const necesitaTrabajador = !trabajadorCapturada;
  const necesitaSoma = !somaCapturada;
  const puedeGuardar =
    (necesitaTrabajador ? !!firmaTrabajador : true) &&
    (necesitaSoma ? !!firmaSoma : true) &&
    (necesitaTrabajador || necesitaSoma);

  const guardarFirmas = async () => {
    if (!contexto || !puedeGuardar) {
      setError('Complete las firmas pendientes antes de guardar.');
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
    if (necesitaSoma && firmaSoma) {
      firmas.push({
        rolFirmante: 'soma',
        imagenBase64: firmaSoma,
        nombreFirmante: nombreSoma.trim() || undefined,
      });
    }
    setGuardando(true);
    setError(null);
    try {
      await apiFetch(`/monitoreo/fichas/${fichaId}/firmas`, { method: 'POST', body: { firmas } });
      const actualizado = await apiFetch<ContextoFirmas>(
        `/monitoreo/fichas/${fichaId}/firmas/contexto`,
      );
      setContexto(actualizado);
      setFirmaTrabajador(null);
      setFirmaSoma(null);
      const tOk =
        actualizado.firmas.find((f) => f.rolFirmante === 'trabajador_evaluado')?.estadoFirma ===
          'capturada' &&
        !!actualizado.firmas.find((f) => f.rolFirmante === 'trabajador_evaluado')?.firmaImagenUrl;
      const sOk =
        actualizado.firmas.find((f) => f.rolFirmante === 'soma')?.estadoFirma === 'capturada' &&
        !!actualizado.firmas.find((f) => f.rolFirmante === 'soma')?.firmaImagenUrl;
      onActualizado?.();
      if (tOk && sOk) onCompletado?.();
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
        body: { nombreSoma: nombreSoma.trim() || undefined },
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

  const ahora = fmtFechaHora(new Date().toISOString());
  return (
    <div className={compact ? 'pt-2' : ''}>
      {error && (
        <div className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-700/40 dark:bg-red-900/20 dark:text-red-300">
          {error}
        </div>
      )}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
        <div>
          {trabajadorCapturada && trabajador?.firmaImagenUrl ? (
            <div className="rounded-2xl border border-green-200 dark:border-green-700/40 bg-green-50/50 dark:bg-green-900/10 p-4">
              <p className="text-sm font-semibold text-green-800 dark:text-green-400 mb-2">
                ✓ Trabajador evaluado — Capturada
              </p>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={urlFirma(trabajador.firmaImagenUrl) ?? ''}
                alt="Firma trabajador"
                className="max-h-24 mx-auto border border-gray-200 rounded bg-white"
              />
              <p className="text-[10px] text-gray-500 mt-2 text-right">
                {fmtFechaHora(trabajador.firmadoEn)}
              </p>
            </div>
          ) : (
            <>
              <SignaturePad
                label="Firma: Trabajador Evaluado"
                value={firmaTrabajador}
                onChange={setFirmaTrabajador}
                disabled={guardando}
              />
              <p className="text-[10px] text-gray-400 text-right mt-1">
                Fecha: {firmaTrabajador ? ahora : '—'}
              </p>
            </>
          )}
        </div>
        <div>
          {somaCapturada && soma?.firmaImagenUrl ? (
            <div className="rounded-2xl border border-green-200 dark:border-green-700/40 bg-green-50/50 dark:bg-green-900/10 p-4">
              <p className="text-sm font-semibold text-green-800 dark:text-green-400 mb-2">
                ✓ Responsable SOMA — Capturada
              </p>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={urlFirma(soma.firmaImagenUrl) ?? ''}
                alt="Firma SOMA"
                className="max-h-24 mx-auto border border-gray-200 rounded bg-white"
              />
              <p className="text-[10px] text-gray-500 mt-2 text-right">
                {fmtFechaHora(soma.firmadoEn)}
              </p>
            </div>
          ) : (
            <>
              <SignaturePad
                label="Firma: Responsable SOMA"
                value={firmaSoma}
                onChange={setFirmaSoma}
                disabled={guardando}
              />
              <p className="text-[10px] text-gray-400 text-right mt-1">
                Fecha: {firmaSoma ? ahora : '—'}
              </p>
              <label className="block mt-2 text-xs text-gray-500 dark:text-gray-400">
                Nombre del responsable SOMA (opcional)
                <input
                  type="text"
                  value={nombreSoma}
                  onChange={(e) => setNombreSoma(e.target.value)}
                  className="mt-1 w-full border border-gray-300 dark:border-white/10 rounded-lg px-3 py-2 text-sm bg-white dark:bg-slate-900/50 text-gray-800 dark:text-white"
                />
              </label>
            </>
          )}
        </div>
      </div>
      <div className="space-y-3 max-w-lg mx-auto">
        {(necesitaTrabajador || necesitaSoma) && (
          <button
            type="button"
            onClick={() => void guardarFirmas()}
            disabled={guardando || !puedeGuardar}
            className="w-full py-3 rounded-xl bg-blue-600 text-white font-bold text-sm disabled:opacity-50 hover:bg-blue-700"
          >
            {guardando ? 'Guardando…' : 'Guardar firmas'}
          </button>
        )}
        {!compact && (necesitaTrabajador || necesitaSoma) && (
          <button
            type="button"
            onClick={() => void guardarPendiente()}
            disabled={guardando}
            className="w-full py-3 rounded-xl border-2 border-amber-500 text-amber-700 dark:text-amber-400 font-semibold text-sm disabled:opacity-50"
          >
            Guardar sin firmas (Marcar como Pendiente)
          </button>
        )}
        {trabajadorCapturada && somaCapturada && (
          <p className="text-sm text-green-600 dark:text-green-400 font-medium text-center py-2">
            ✓ Ambas firmas capturadas
          </p>
        )}
      </div>
    </div>
  );
}
