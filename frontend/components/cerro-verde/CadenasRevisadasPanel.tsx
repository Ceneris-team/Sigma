'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { IconAlertTriangle, IconChecklist, IconCircleCheck } from '@tabler/icons-react';
import { apiFetch, getErrorMessage } from '@/lib/api';
import { fmtFechaCv, fmtFechaHoraCv, rutaFichaCv } from '@/modules/monitoreo/cerro-verde-cadenas.util';
import { CV_ACCENT, CvError, CvEsqueleto, CvPanelHero, CvSeccion, CvVacio } from './CvPanelUi';
import { CvBotonesExport } from './CvBotonesExport';

/**
 * "Revisadas": lo que gabinete ya resolvió sobre **mis** cadenas. Dos bloques,
 * y el que exige acción va primero:
 *
 *  - **Devueltas para corregir** (`estado = 'observado'`): gabinete las observó
 *    con un motivo; hay que corregirlas y volverlas a pasar a revisión.
 *  - **Autorizadas** (`estado = 'aprobada'`): quedaron aprobadas y ya se pueden
 *    exportar en el formato oficial.
 *
 * Antes esta vista estaba oculta para el rol `monitorista` —justo el rol que la
 * necesita—, así que las cadenas devueltas no las veía nadie; ahora vive dentro
 * de "Seguimiento", que sí es suya.
 */
interface FichaRevisada {
  fichaId: string;
  estado: string;
  fechaCampo: string;
  nombreEvaluado: string | null;
  codigoCadena: string | null;
  proyectoId: string;
  proyectoCodigo: string | null;
  proyectoNombre: string;
  agenteNombre: string;
  motivoObservacion: string | null;
  revisadaPor: string | null;
  revisadaEn: string | null;
}

export function CadenasRevisadasPanel() {
  const [items, setItems] = useState<FichaRevisada[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let vivo = true;
    apiFetch<FichaRevisada[]>('/monitoreo/fichas/revisadas-mias')
      .then((data) => {
        if (vivo) setItems(data);
      })
      .catch((e) => {
        if (vivo) setError(getErrorMessage(e, 'No se pudo cargar las cadenas revisadas.'));
      })
      .finally(() => {
        if (vivo) setCargando(false);
      });
    return () => {
      vivo = false;
    };
  }, []);

  const porCorregir = items.filter((f) => f.estado === 'observado');
  const autorizadas = items.filter((f) => f.estado === 'aprobada');

  return (
    <div className="flex flex-col gap-6">
      <CvPanelHero
        icon={<IconChecklist size={26} />}
        titulo="Revisadas"
        descripcion="Tus cadenas ya revisadas por gabinete: las autorizadas y las que te devolvieron para corregir."
      />

      {error && <CvError>{error}</CvError>}

      {cargando ? (
        <CvEsqueleto filas={2} alto="h-24" />
      ) : (
        <>
          <CvSeccion
            titulo="Devueltas para corregir"
            icon={<IconAlertTriangle size={14} className="text-red-400" />}
            extra={
              porCorregir.length > 0 ? (
                <span
                  className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-full px-1.5 text-[11px] font-bold text-white"
                  style={{ background: '#e5484d' }}
                >
                  {porCorregir.length}
                </span>
              ) : undefined
            }
          >
            {porCorregir.length === 0 ? (
              <CvVacio>No tienes cadenas pendientes de corregir.</CvVacio>
            ) : (
              <div className="flex flex-col gap-3">
                {porCorregir.map((f) => {
                  const ruta = rutaFichaCv(f);
                  return (
                    <div
                      key={f.fichaId}
                      className="rounded-xl border border-red-400/30 bg-red-400/5 px-4 py-3 flex flex-col gap-2"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-sm text-[var(--lg-on-surface)]">
                            {f.agenteNombre} — {fmtFechaCv(f.fechaCampo)} — {f.nombreEvaluado || 'Sin colaborador'}
                          </p>
                          <p className="text-[11.5px] text-[var(--lg-on-surface-variant)] mt-0.5 font-mono break-all">
                            {f.codigoCadena || '—'}
                          </p>
                        </div>
                        {ruta && (
                          <Link
                            href={ruta}
                            className="shrink-0 text-xs font-semibold px-3 py-1.5 rounded-full"
                            style={{
                              color: CV_ACCENT,
                              background: 'rgba(255, 225, 108, 0.10)',
                              border: '1px solid rgba(255, 225, 108, 0.30)',
                            }}
                          >
                            Corregir
                          </Link>
                        )}
                      </div>
                      <div className="rounded-lg bg-[var(--lg-overlay-soft)] px-3 py-2">
                        <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[var(--lg-on-surface-variant)] mb-1">
                          Motivo de la observación
                        </p>
                        <p className="text-[13px] text-[var(--lg-on-surface)]">
                          {f.motivoObservacion || 'Sin comentario registrado.'}
                        </p>
                        <p className="text-[11px] text-[var(--lg-on-surface-variant)] mt-1.5">
                          {f.revisadaPor ? `Revisó: ${f.revisadaPor}` : 'Revisor no registrado'} ·{' '}
                          {fmtFechaHoraCv(f.revisadaEn)}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </CvSeccion>

          <CvSeccion titulo="Autorizadas" icon={<IconCircleCheck size={14} className="text-green-400" />}>
            {autorizadas.length === 0 ? (
              <CvVacio>Aún no tienes cadenas autorizadas.</CvVacio>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-[11px] font-semibold uppercase tracking-[0.1em] text-[var(--lg-on-surface-variant)]">
                      <th className="pb-3 pr-3">Agente</th>
                      <th className="pb-3 pr-3">Ficha</th>
                      <th className="pb-3 pr-3">Código de cadena</th>
                      <th className="pb-3 pr-3">Autorizó</th>
                      <th className="pb-3" />
                    </tr>
                  </thead>
                  <tbody>
                    {autorizadas.map((f) => {
                      const ruta = rutaFichaCv(f, 'revision');
                      return (
                        <tr key={f.fichaId} className="border-t border-[var(--lg-overlay-border)]">
                          <td className="py-3 pr-3 text-[var(--lg-on-surface)]">{f.agenteNombre}</td>
                          <td className="py-3 pr-3 text-[var(--lg-on-surface-variant)]">
                            {fmtFechaCv(f.fechaCampo)} — {f.nombreEvaluado || 'Sin colaborador'}
                          </td>
                          <td className="py-3 pr-3 text-[var(--lg-on-surface-variant)] font-mono text-[12px] break-all">
                            {f.codigoCadena || '—'}
                          </td>
                          <td className="py-3 pr-3 text-[var(--lg-on-surface-variant)]">{f.revisadaPor || '—'}</td>
                          <td className="py-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              {ruta && (
                                <Link
                                  href={ruta}
                                  className="text-xs font-semibold px-3 py-1.5 rounded-full border border-[var(--lg-overlay-border-strong)] text-[var(--lg-on-surface-variant)] hover:text-[var(--lg-on-surface)] transition-colors"
                                >
                                  Ver
                                </Link>
                              )}
                              <CvBotonesExport
                                fichaId={f.fichaId}
                                agenteNombre={f.agenteNombre}
                                onError={setError}
                              />
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </CvSeccion>
        </>
      )}
    </div>
  );
}
