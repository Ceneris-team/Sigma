'use client';

import { useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  IconArrowRight,
  IconCircleCheck,
  IconEdit,
  IconFileText,
  IconLoader2,
  IconProgressCheck,
  IconTrash,
} from '@tabler/icons-react';
import { apiFetch, getErrorMessage } from '@/lib/api';
import { getEstadoFichaBadge } from '@/modules/informes/ficha-estado.util';
import { esAgentePlantilla, fmtFechaPlantilla, rutaFichaPlantilla } from '@/modules/monitoreo/cadenas-plantilla.util';
import { PARAM_BORRADOR_NUEVO } from './FichasCampoTabs';
import { PLANTILLA_ACCENT, PlantillaError, PlantillaEsqueleto, PlantillaPanelHero, PlantillaSeccion, PlantillaVacio } from './PlantillaPanelUi';
import { programaParam } from '@/lib/programa-activo';

/**
 * Bandeja de cadenas en curso. Cubre las dos vistas que antes vivían en dos
 * componentes con la misma tabla copiada (`BorradoresTabContent` y
 * `PorCompletarTabContent`):
 *
 *  - **Borradores** (`GET /monitoreo/fichas/borradores`): cadenas que todavía
 *    no salieron a revisión. En CV son compartidas entre monitoristas.
 *  - **Por completar** (`GET /monitoreo/fichas/pendientes-oficina`): cadenas
 *    que un monitorista de campo entregó con "Pasar a revisión" y que un
 *    monitorista de oficina termina y reporta.
 *
 * La diferencia real entre ambas es el endpoint, el copy y las acciones por
 * fila; todo lo demás era idéntico. El filtro por agente ya no compara nombres
 * exactos: usa `esAgentePlantilla()`, que normaliza tildes — con la comparación
 * anterior, Polvo y Neblina Ácida (cuyos nombres reales en BD son
 * "Polvo Respirable y Sílice" y "Ácido Sulfúrico (Neblinas Ácidas)"), más
 * Sonometría e Iluminación, quedaban fuera de ambas bandejas.
 */
export type ModoCadenasEnProceso = 'borradores' | 'por-completar';

interface CadenaEnProceso {
  /** HT-43-T04: se llena en la ficha única (formulario diseñado). */
  formularioDisenado?: boolean;
  id: string;
  proyectoId: string;
  estado: string;
  fechaCampo: string;
  dniEvaluado: string | null;
  nombreEvaluado: string | null;
  proyectoCodigo: string | null;
  proyectoNombre: string;
  agenteNombre: string;
  codigoCadena: string | null;
  nombreMonitorista: string | null;
  ultimaObservacion?: string | null;
}

const COPY: Record<
  ModoCadenasEnProceso,
  {
    endpoint: string;
    icon: React.ReactNode;
    titulo: string;
    descripcion: string;
    rotulo: string;
    vacio: string;
    columnaAutor: string;
  }
> = {
  borradores: {
    endpoint: '/monitoreo/fichas/borradores',
    icon: <IconFileText size={26} />,
    titulo: 'Borradores',
    descripcion:
      'Cadenas de custodia que aún no están completas. Continúalas cuando quieras y pásalas a revisión desde la propia ficha.',
    rotulo: 'Cadenas sin completar',
    vacio:
      'No hay borradores guardados. Al pulsar «Guardar borrador» en cualquier ficha, aparecerá aquí.',
    columnaAutor: 'Guardado por',
  },
  'por-completar': {
    endpoint: '/monitoreo/fichas/pendientes-oficina',
    icon: <IconProgressCheck size={26} />,
    titulo: 'Por completar',
    descripcion:
      'Cadenas que un monitorista de campo pasó a revisión. Complétalas y genera el reporte para que gabinete pueda revisarlas.',
    rotulo: 'Cadenas pasadas a revisión, pendientes de completar',
    vacio:
      'No hay cadenas por completar. Cuando un monitorista de campo pulse «Pasar a revisión», aparecerá aquí.',
    columnaAutor: 'Iniciada por',
  },
};

export function CadenasEnProcesoPanel({ modo }: { modo: ModoCadenasEnProceso }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const copy = COPY[modo];
  // Ficha que el monitorista acaba de guardar y que lo trajo hasta aquí (ver
  // `urlBorradoresPlantilla`): se resalta en la tabla para que la reconozca de una.
  const fichaRecien = modo === 'borradores' ? searchParams.get(PARAM_BORRADOR_NUEVO) : null;

  const [items, setItems] = useState<CadenaEnProceso[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [eliminandoId, setEliminandoId] = useState<string | null>(null);

  // No reinicia `cargando`/`error` al entrar: el estado inicial ya es "cargando",
  // y ponerlos aquí obligaría a un setState síncrono dentro del efecto.
  useEffect(() => {
    let vivo = true;
    Promise.all([
      apiFetch<{ id: string; nombre: string }[]>(`/monitoreo/proyectos?programa=${programaParam()}`),
      apiFetch<CadenaEnProceso[]>(copy.endpoint),
    ])
      .then(([proyectosExcel, cadenas]) => {
        if (!vivo) return;
        const nombresExcel = new Set(proyectosExcel.map((p) => p.nombre));
        setItems(cadenas.filter((c) => nombresExcel.has(c.proyectoNombre) && esAgentePlantilla(c.agenteNombre, c.formularioDisenado)));
        setError(null);
      })
      .catch((e) => {
        if (vivo) setError(getErrorMessage(e, `No se pudo cargar el listado de ${copy.titulo.toLowerCase()}.`));
      })
      .finally(() => {
        if (vivo) setCargando(false);
      });
    return () => {
      vivo = false;
    };
  }, [copy.endpoint, copy.titulo]);

  const abrir = (c: CadenaEnProceso) => {
    const ruta = rutaFichaPlantilla({
      agenteNombre: c.agenteNombre,
      proyectoId: c.proyectoId,
      fichaId: c.id,
      formularioDisenado: c.formularioDisenado,
    });
    if (ruta) router.push(ruta);
  };

  const eliminar = async (c: CadenaEnProceso) => {
    if (!window.confirm('¿Eliminar este borrador? Esta acción no se puede deshacer.')) return;
    setEliminandoId(c.id);
    setError(null);
    try {
      await apiFetch(`/monitoreo/fichas/${c.id}`, { method: 'DELETE' });
      setItems((prev) => prev.filter((x) => x.id !== c.id));
    } catch (e) {
      setError(getErrorMessage(e, 'No se pudo eliminar el borrador.'));
    } finally {
      setEliminandoId(null);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <PlantillaPanelHero icon={copy.icon} titulo={copy.titulo} descripcion={copy.descripcion} />

      {error && <PlantillaError>{error}</PlantillaError>}

      {/* Confirmación del guardado. Solo se muestra si la ficha realmente está
        * en la lista: si el listado aún no cargó, o la ficha quedó fuera del
        * filtro, no se afirma algo que la tabla no respalda. */}
      {fichaRecien && items.some((c) => c.id === fichaRecien) && (
        <div
          className="flex items-start gap-3 rounded-xl px-4 py-3 text-sm"
          style={{ border: '1px solid color-mix(in srgb, var(--lg-primary) 45%, transparent)', background: 'color-mix(in srgb, var(--lg-primary) 8%, transparent)' }}
        >
          <IconCircleCheck size={18} className="mt-0.5 shrink-0" style={{ color: PLANTILLA_ACCENT }} />
          <p className="text-[var(--lg-on-surface)]">
            Tu cadena se guardó como borrador y queda resaltada abajo. Puedes continuarla cuando quieras
            con el botón de editar.
          </p>
        </div>
      )}

      <PlantillaSeccion titulo={copy.rotulo}>
        {cargando ? (
          <PlantillaEsqueleto />
        ) : items.length === 0 ? (
          <PlantillaVacio>{copy.vacio}</PlantillaVacio>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm border-separate border-spacing-0">
              <thead>
                <tr className="text-left text-[11px] font-semibold uppercase tracking-[0.1em] text-[var(--lg-on-surface-variant)]">
                  <th className="pb-3 pr-4">Código de cadena</th>
                  <th className="pb-3 pr-4">Agente</th>
                  <th className="pb-3 pr-4">Evaluado</th>
                  <th className="pb-3 pr-4 whitespace-nowrap">Fecha</th>
                  <th className="pb-3 pr-4">{copy.columnaAutor}</th>
                  {modo === 'borradores' && <th className="pb-3 pr-4">Estado</th>}
                  <th className="pb-3" />
                </tr>
              </thead>
              <tbody>
                {items.map((c) => {
                  const recien = c.id === fichaRecien;
                  return (
                    <tr
                      key={c.id}
                      className="[&>td]:border-t [&>td]:border-[var(--lg-overlay-border)] align-top"
                      style={
                        recien
                          ? { background: 'color-mix(in srgb, var(--lg-primary) 10%, transparent)', boxShadow: `inset 3px 0 0 ${PLANTILLA_ACCENT}` }
                          : undefined
                      }
                    >
                      <td className="py-4 pr-4 text-[var(--lg-on-surface)] font-mono text-[12px] leading-relaxed">
                        <span className="block break-words">{c.codigoCadena || '—'}</span>
                        {recien && (
                          <span
                            className="mt-2 inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-black"
                            style={{ background: PLANTILLA_ACCENT, color: 'var(--lg-on-primary)' }}
                          >
                            Recién guardada
                          </span>
                        )}
                      </td>
                      <td className="py-4 pr-4 text-[var(--lg-on-surface-variant)] whitespace-nowrap">{c.agenteNombre}</td>
                      <td className="py-4 pr-4 text-[var(--lg-on-surface-variant)] leading-relaxed">
                        {c.nombreEvaluado || 'Sin colaborador asignado'}
                        {c.dniEvaluado ? ` (${c.dniEvaluado})` : ''}
                      </td>
                      <td className="py-4 pr-4 text-[var(--lg-on-surface-variant)] whitespace-nowrap">{fmtFechaPlantilla(c.fechaCampo)}</td>
                      <td className="py-4 pr-4 text-[var(--lg-on-surface-variant)] leading-relaxed">{c.nombreMonitorista || '—'}</td>
                      {modo === 'borradores' && (
                        <td className="py-4 pr-4">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] ${getEstadoFichaBadge(c.estado).className}`}
                            title={c.estado === 'observado' ? (c.ultimaObservacion ?? undefined) : undefined}
                          >
                            {getEstadoFichaBadge(c.estado).label}
                          </span>
                          {c.estado === 'observado' && c.ultimaObservacion && (
                            <p className="text-amber-500 dark:text-amber-400 text-[11px] mt-1 max-w-xs">
                              ✎ {c.ultimaObservacion}
                            </p>
                          )}
                        </td>
                      )}
                      <td className="py-4 text-right">
                        {modo === 'borradores' ? (
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => abrir(c)}
                              className="flex items-center justify-center rounded-lg border border-[var(--lg-overlay-border)] w-9 h-9 text-[var(--lg-on-surface-variant)] hover:text-[var(--lg-on-surface)] hover:border-project/40 transition-colors"
                              aria-label="Continuar cadena"
                              title="Continuar"
                            >
                              <IconEdit size={14} />
                            </button>
                            <button
                              type="button"
                              onClick={() => void eliminar(c)}
                              disabled={eliminandoId === c.id}
                              className="flex items-center justify-center rounded-lg border border-[var(--lg-overlay-border)] w-9 h-9 text-[var(--lg-on-surface-variant)] hover:text-red-400 hover:border-red-400/40 transition-colors disabled:opacity-50"
                              aria-label="Eliminar borrador"
                              title="Eliminar"
                            >
                              {eliminandoId === c.id ? (
                                <IconLoader2 size={14} className="animate-spin" />
                              ) : (
                                <IconTrash size={14} />
                              )}
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => abrir(c)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--lg-overlay-border)] px-3 h-9 text-[12px] font-semibold text-[var(--lg-on-surface)] hover:border-project/50 hover:bg-project/8 transition-colors"
                          >
                            Completar
                            <IconArrowRight size={14} />
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </PlantillaSeccion>
    </div>
  );
}
