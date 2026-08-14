'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { IconCircleCheck, IconClipboardCheck } from '@tabler/icons-react';
import { apiFetch, ApiError, getErrorMessage } from '@/lib/api';
import { getEstadoFichaBadge } from '@/modules/informes/ficha-estado.util';
import { fmtFechaCv, rutaFichaCv } from '@/modules/monitoreo/cerro-verde-cadenas.util';
import { CV_ACCENT, CvError, CvEsqueleto, CvPanelHero, CvSeccion, CvVacio } from './CvPanelUi';
import { CvBotonesExport } from './CvBotonesExport';
import { CvRevisionFichaModal } from './CvRevisionFichaModal';

/**
 * Bandeja de gabinete, en dos vistas que antes eran dos pestañas sueltas de
 * primer nivel con el mismo esqueleto:
 *
 *  - **Pendientes** (`fichas/pendientes-revision`): cadenas reportadas que
 *    esperan que gabinete las apruebe o las observe.
 *  - **Aprobadas** (`fichas/aprobadas-por-mi`): lo que este gabinetista ya
 *    aprobó, con export en el formato oficial.
 *
 * Las dos exigen el permiso `campo:fichas_revisar`; un 403 se muestra como
 * mensaje explicativo, no como error rojo.
 */
export type VistaRevisionPanel = 'pendientes' | 'aprobadas';

interface FichaRevision {
  fichaId: string;
  estado: string;
  fechaCampo: string;
  dniEvaluado: string | null;
  nombreEvaluado: string | null;
  codigoCadena?: string | null;
  proyectoId: string;
  proyectoCodigo: string | null;
  proyectoNombre: string;
  agenteNombre: string;
  /** Monitorista que llenó la cadena en campo. */
  creadoPorNombre: string | null;
  /** Quien pulsó "Generar reporte". El backend lo manda en `null` cuando es la
   *  misma persona que la creó, para no repetir el nombre dos veces. */
  completadoPorNombre: string | null;
}

/**
 * Quiénes tocaron la cadena. Una sola persona (lo habitual) se muestra como
 * nombre suelto; cuando campo y oficina son distintos se etiquetan ambos, que
 * es la información que le falta a gabinete para saber a quién preguntarle por
 * qué parte de la cadena.
 */
function Monitoristas({ ficha }: { ficha: FichaRevision }) {
  const { creadoPorNombre, completadoPorNombre } = ficha;
  if (!creadoPorNombre && !completadoPorNombre) {
    return <span className="text-[var(--lg-on-surface-variant)]">—</span>;
  }
  if (!completadoPorNombre) {
    return <span className="text-[var(--lg-on-surface-variant)]">{creadoPorNombre}</span>;
  }
  const chip = (texto: string) => (
    <span
      className="inline-flex shrink-0 items-center rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-[var(--lg-on-surface-variant)]"
      style={{ background: 'var(--lg-overlay-medium)' }}
    >
      {texto}
    </span>
  );
  return (
    <div className="flex flex-col gap-1 text-[var(--lg-on-surface-variant)]">
      <span className="inline-flex items-center gap-1.5">
        {chip('Campo')} {creadoPorNombre}
      </span>
      <span className="inline-flex items-center gap-1.5">
        {chip('Oficina')} {completadoPorNombre}
      </span>
    </div>
  );
}

const COPY: Record<
  VistaRevisionPanel,
  { endpoint: string; icon: React.ReactNode; titulo: string; descripcion: string; rotulo: string; vacio: string; sinPermiso: string }
> = {
  pendientes: {
    endpoint: '/monitoreo/fichas/pendientes-revision?programa=CV',
    icon: <IconClipboardCheck size={26} />,
    titulo: 'Revisión',
    descripcion: 'Cadenas de Cerro Verde enviadas a revisión: apruébalas u obsérvalas con un motivo.',
    rotulo: 'Pendientes de aprobar u observar',
    vacio: 'No hay cadenas pendientes de revisión por ahora.',
    sinPermiso:
      'No tienes permiso para revisar cadenas. Solo el rol Analista de Gabinete (u otro revisor asignado) puede acceder a esta bandeja.',
  },
  aprobadas: {
    endpoint: '/monitoreo/fichas/aprobadas-por-mi',
    icon: <IconCircleCheck size={26} />,
    titulo: 'Aprobadas',
    descripcion: 'Cadenas que aprobaste y confirmaste como correctas.',
    rotulo: 'Aprobadas por mí',
    vacio: 'Aún no has aprobado ninguna cadena.',
    sinPermiso:
      'No tienes permiso para ver cadenas aprobadas. Solo el rol Analista de Gabinete (u otro revisor asignado) puede acceder a esta sección.',
  },
};

export function RevisionPanel({ vista }: { vista: VistaRevisionPanel }) {
  const copy = COPY[vista];
  const [items, setItems] = useState<FichaRevision[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sinPermiso, setSinPermiso] = useState(false);
  const [fichaAbierta, setFichaAbierta] = useState<string | null>(null);

  const traer = useCallback(
    () =>
      apiFetch<FichaRevision[]>(copy.endpoint)
        .then((data) => {
          setItems(data);
          setError(null);
        })
        .catch((e) => {
          if (e instanceof ApiError && e.status === 403) setSinPermiso(true);
          else setError(getErrorMessage(e, 'No se pudo cargar la bandeja.'));
        })
        .finally(() => setCargando(false)),
    [copy.endpoint],
  );

  // Carga inicial: `cargando` ya arranca en true, así que el efecto no necesita
  // ningún setState síncrono (que dispararía renders en cascada).
  useEffect(() => {
    void traer();
  }, [traer]);

  /** Refresco tras aprobar/observar desde la modal: vuelve a mostrar el esqueleto. */
  const recargar = () => {
    setCargando(true);
    void traer();
  };

  return (
    <div className="flex flex-col gap-6">
      <CvPanelHero icon={copy.icon} titulo={copy.titulo} descripcion={copy.descripcion} />

      {sinPermiso ? (
        <CvVacio>{copy.sinPermiso}</CvVacio>
      ) : (
        <CvSeccion titulo={copy.rotulo}>
          {error && (
            <div className="mb-4">
              <CvError>{error}</CvError>
            </div>
          )}

          {cargando ? (
            <CvEsqueleto />
          ) : items.length === 0 ? (
            <CvVacio>{copy.vacio}</CvVacio>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-[11px] font-semibold uppercase tracking-[0.1em] text-[var(--lg-on-surface-variant)]">
                    <th className="pb-3 pr-3">Agente</th>
                    <th className="pb-3 pr-3">Ficha</th>
                    <th className="pb-3 pr-3">
                      {vista === 'aprobadas' ? 'Código de cadena' : 'Estado'}
                    </th>
                    <th className="pb-3 pr-3">Monitoristas</th>
                    <th className="pb-3" />
                  </tr>
                </thead>
                <tbody>
                  {items.map((f) => {
                    const ruta = rutaFichaCv(f, 'revision');
                    return (
                      <tr key={f.fichaId} className="border-t border-[var(--lg-overlay-border)]">
                        <td className="py-3 pr-3 text-[var(--lg-on-surface)]">{f.agenteNombre}</td>
                        <td className="py-3 pr-3 text-[var(--lg-on-surface-variant)]">
                          {fmtFechaCv(f.fechaCampo)} — {f.nombreEvaluado || 'Sin colaborador asignado'}
                        </td>
                        <td className="py-3 pr-3">
                          {vista === 'aprobadas' ? (
                            <span className="text-[var(--lg-on-surface-variant)] font-mono text-[12px]">
                              {f.codigoCadena || '—'}
                            </span>
                          ) : (
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] ${getEstadoFichaBadge(f.estado).className}`}
                            >
                              {getEstadoFichaBadge(f.estado).label}
                            </span>
                          )}
                        </td>
                        <td className="py-3 pr-3 text-[12px] leading-snug">
                          <Monitoristas ficha={f} />
                        </td>
                        <td className="py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            {ruta && (
                              <Link
                                href={ruta}
                                className="text-xs font-semibold px-3 py-1.5 rounded-full border border-[var(--lg-overlay-border-strong)] text-[var(--lg-on-surface-variant)] hover:text-[var(--lg-on-surface)] transition-colors"
                              >
                                Ver ficha
                              </Link>
                            )}
                            <button
                              type="button"
                              onClick={() => setFichaAbierta(f.fichaId)}
                              className="text-xs font-semibold px-3 py-1.5 rounded-full"
                              style={{
                                color: CV_ACCENT,
                                background: 'rgba(255, 225, 108, 0.10)',
                                border: '1px solid rgba(255, 225, 108, 0.30)',
                              }}
                            >
                              {vista === 'aprobadas' ? 'Visualizar' : 'Revisar'}
                            </button>
                            {vista === 'aprobadas' && (
                              <CvBotonesExport
                                fichaId={f.fichaId}
                                agenteNombre={f.agenteNombre}
                                onError={setError}
                              />
                            )}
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
      )}

      <CvRevisionFichaModal
        fichaId={fichaAbierta}
        onClose={() => setFichaAbierta(null)}
        onActualizado={recargar}
      />
    </div>
  );
}
