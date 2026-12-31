'use client';

import { useCallback, useEffect, useState } from 'react';
import { IconCircleCheck } from '@tabler/icons-react';
import { ApiError, getErrorMessage } from '@/lib/api';
import { fmtFechaPlantilla } from '@/modules/monitoreo/cadenas-plantilla.util';
import { PlantillaBotonesExport } from '@/components/fichas-plantilla/PlantillaBotonesExport';
import {
  listarFichasAprobadasParaFirmar,
  firmarFinal,
  quitarFirmaFinal,
  type FichaAprobadaParaFirmar,
} from '@/modules/monitoreo/firma-final.api';

const PLANTILLA_ACCENT = 'var(--lg-primary)';

export default function FirmarCadenasPage() {
  const [items, setItems] = useState<FichaAprobadaParaFirmar[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sinPermiso, setSinPermiso] = useState(false);
  const [firmandoId, setFirmandoId] = useState<string | null>(null);

  const traerDatos = useCallback(
    () =>
      listarFichasAprobadasParaFirmar()
        .then((data) => {
          setItems(data);
          setError(null);
        })
        .catch((e) => {
          if (e instanceof ApiError && e.status === 403) setSinPermiso(true);
          else setError(getErrorMessage(e, 'No se pudo cargar la bandeja de cadenas aprobadas.'));
        })
        .finally(() => setCargando(false)),
    [],
  );

  /** Refresco manual (tras firmar o quitar la firma): vuelve a mostrar el spinner. */
  const cargar = () => {
    setCargando(true);
    void traerDatos();
  };

  // Carga inicial. `cargando` ya arranca en true, así que el efecto no necesita
  // ningún setState síncrono (que dispararía renders en cascada).
  useEffect(() => {
    void traerDatos();
  }, [traerDatos]);

  const alternarFirma = async (f: FichaAprobadaParaFirmar) => {
    setFirmandoId(f.fichaId);
    setError(null);
    try {
      if (f.firmada) await quitarFirmaFinal(f.fichaId);
      else await firmarFinal(f.fichaId);
      cargar();
    } catch (e) {
      setError(getErrorMessage(e, 'No se pudo actualizar la firma.'));
    } finally {
      setFirmandoId(null);
    }
  };

  return (
    <div className="mx-auto w-full max-w-5xl flex flex-col gap-8">
      <div className="flex items-start gap-4">
        <div
          className="w-14 h-14 rounded-2xl flex items-center justify-center shrink-0"
          style={{
            border: '1px solid color-mix(in srgb, var(--lg-primary) 45%, transparent)',
            color: PLANTILLA_ACCENT,
            boxShadow: '0 0 24px color-mix(in srgb, var(--lg-primary) 25%, transparent)',
            background: 'color-mix(in srgb, var(--lg-primary) 6%, transparent)',
          }}
        >
          <IconCircleCheck size={26} />
        </div>
        <div>
          <h1 className="text-2xl md:text-3xl font-semibold text-[var(--lg-on-surface)] leading-tight">
            Cadenas por firmar
          </h1>
          <p className="text-sm text-[var(--lg-on-surface-variant)] mt-1">
            Cadenas del programa ya aprobadas por gabinete. Marca &quot;Firmar&quot; en las que verificaste — el PDF que
            exportes de esas llevará también tu firma bajo &quot;Responsable de la revisión&quot;.
          </p>
        </div>
      </div>

      {sinPermiso ? (
        <div className="rounded-xl border border-dashed border-[var(--lg-overlay-border-strong)] bg-[var(--lg-overlay-soft)] px-4 py-3 text-sm text-[var(--lg-on-surface-variant)]">
          No tienes permiso para ver esta bandeja. Solo el rol Aprobador / Firmante puede acceder aquí.
        </div>
      ) : (
        <section className="glass-card rounded-2xl p-6">
          <label className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--lg-on-surface-variant)] mb-4">
            Aprobadas por gabinete
          </label>

          {error && (
            <div className="mb-4 rounded-xl border border-red-400/40 bg-red-400/10 px-4 py-3 text-sm text-red-300">
              {error}
            </div>
          )}

          {cargando ? (
            <div className="flex flex-col gap-2">
              <div className="h-14 rounded-xl animate-pulse" style={{ background: 'var(--lg-skeleton)' }} />
              <div className="h-14 rounded-xl animate-pulse" style={{ background: 'var(--lg-skeleton)' }} />
            </div>
          ) : items.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[var(--lg-overlay-border-strong)] bg-[var(--lg-overlay-soft)] px-4 py-3 text-sm text-[var(--lg-on-surface-variant)]">
              Aún no hay cadenas aprobadas por gabinete.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-[11px] font-semibold uppercase tracking-[0.1em] text-[var(--lg-on-surface-variant)]">
                    <th className="pb-3 pr-3">Código de cadena</th>
                    <th className="pb-3 pr-3">Agente</th>
                    <th className="pb-3 pr-3">Evaluado</th>
                    <th className="pb-3 pr-3">Aprobada por</th>
                    <th className="pb-3 pr-3">Estado</th>
                    <th className="pb-3" />
                  </tr>
                </thead>
                <tbody>
                  {items.map((f) => (
                    <tr key={f.fichaId} className="border-t border-[var(--lg-overlay-border)]">
                      <td className="py-3 pr-3 text-[var(--lg-on-surface)] font-mono text-[12px]">
                        {f.codigoCadena || '—'}
                      </td>
                      <td className="py-3 pr-3 text-[var(--lg-on-surface-variant)]">{f.agenteNombre}</td>
                      <td className="py-3 pr-3 text-[var(--lg-on-surface-variant)]">
                        {f.fechaCampo && `${fmtFechaPlantilla(f.fechaCampo)} — `}
                        {f.nombreEvaluado || 'Sin colaborador asignado'}
                      </td>
                      <td className="py-3 pr-3 text-[var(--lg-on-surface-variant)]">{f.aprobadaPorNombre || '—'}</td>
                      <td className="py-3 pr-3">
                        {f.firmada ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400">
                            Firmada por ti
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] bg-gray-100 text-gray-500 dark:bg-white/10 dark:text-gray-400">
                            Sin firmar
                          </span>
                        )}
                      </td>
                      <td className="py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => void alternarFirma(f)}
                            disabled={firmandoId === f.fichaId}
                            className="text-xs font-semibold px-3 py-1.5 rounded-full disabled:opacity-50"
                            style={
                              f.firmada
                                ? { border: '1px solid rgba(239, 68, 68, 0.4)', color: 'rgb(248, 113, 113)' }
                                : { background: PLANTILLA_ACCENT, color: 'var(--lg-on-primary)' }
                            }
                          >
                            {firmandoId === f.fichaId ? '…' : f.firmada ? 'Quitar firma' : 'Firmar'}
                          </button>
                          <PlantillaBotonesExport
                            fichaId={f.fichaId}
                            agenteNombre={f.agenteNombre}
                            formularioDisenado={f.formularioDisenado}
                            onError={setError}
                          />
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
