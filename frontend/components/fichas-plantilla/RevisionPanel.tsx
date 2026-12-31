'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { IconCircleCheck, IconClipboardCheck } from '@tabler/icons-react';
import { apiFetch, ApiError, getErrorMessage } from '@/lib/api';
import { getEstadoFichaBadge } from '@/modules/informes/ficha-estado.util';
import { fmtFechaPlantilla, rutaFichaPlantilla } from '@/modules/monitoreo/cadenas-plantilla.util';
import { PLANTILLA_ACCENT, PlantillaError, PlantillaEsqueleto, PlantillaPanelHero, PlantillaSeccion, PlantillaVacio } from './PlantillaPanelUi';
import { PlantillaBotonesExport } from './PlantillaBotonesExport';
import { PlantillaRevisionFichaModal } from './PlantillaRevisionFichaModal';
import { programaParam } from '@/lib/programa-activo';

/**
 * Bandeja de gabinete, en dos vistas que antes eran dos pestañas sueltas de
 * primer nivel con el mismo esqueleto:
 *
 *  - **Pendientes** (`fichas/pendientes-revision`): cadenas reportadas que
 *    esperan que gabinete las apruebe o las observe. El único botón,
 *    "Revisar", lleva a la pantalla completa del agente en `?modo=revision`
 *    (EDITAR/APROBAR CADENA) — ahí vive de verdad la aprobación, con todos
 *    los campos propios del agente. No abre el modal genérico: ese solo
 *    editaba 9 campos comunes, un subconjunto de lo que la pantalla real
 *    permite corregir.
 *  - **Aprobadas** (`fichas/aprobadas`): TODAS las cadenas ya aprobadas, de
 *    cualquier gabinetista (no solo las del usuario logueado — para eso está
 *    `fichas/aprobadas-por-mi`, que usa el módulo de Informes), filtrables
 *    por agente, por quién la aprobó y por fecha.
 *
 * Las dos exigen el permiso `campo:fichas_revisar`; un 403 se muestra como
 * mensaje explicativo, no como error rojo.
 */
export type VistaRevisionPanel = 'pendientes' | 'aprobadas';

interface FichaPendiente {
  /** HT-43-T04: se llena en la ficha única (formulario diseñado). */
  formularioDisenado?: boolean;
  fichaId: string;
  estado: string;
  fechaCampo: string;
  dniEvaluado: string | null;
  nombreEvaluado: string | null;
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

interface FichaAprobada {
  /** HT-43-T04: se llena en la ficha única (formulario diseñado). */
  formularioDisenado?: boolean;
  fichaId: string;
  fechaCampo: string;
  dniEvaluado: string | null;
  nombreEvaluado: string | null;
  proyectoId: string;
  proyectoCodigo: string | null;
  proyectoNombre: string;
  agenteNombre: string;
  codigoCadena: string | null;
  /** `updatedAt` de la ficha en el momento de aprobar. */
  updatedAt: string;
  /** Quién la aprobó (cualquier gabinetista, no solo el usuario logueado). */
  aprobadaPorNombre: string | null;
}

/**
 * Quiénes tocaron la cadena. Una sola persona (lo habitual) se muestra como
 * nombre suelto; cuando campo y oficina son distintos se etiquetan ambos, que
 * es la información que le falta a gabinete para saber a quién preguntarle por
 * qué parte de la cadena.
 */
function Monitoristas({ ficha }: { ficha: FichaPendiente }) {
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

const selectCls =
  'text-xs rounded-full px-3 py-1.5 bg-[var(--lg-overlay-soft)] border border-[var(--lg-overlay-border-strong)] text-[var(--lg-on-surface)]';

function PendientesTabla() {
  const [items, setItems] = useState<FichaPendiente[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sinPermiso, setSinPermiso] = useState(false);

  useEffect(() => {
    let vivo = true;
    apiFetch<FichaPendiente[]>(`/monitoreo/fichas/pendientes-revision?programa=${programaParam()}`)
      .then((data) => {
        if (vivo) setItems(data);
      })
      .catch((e) => {
        if (!vivo) return;
        if (e instanceof ApiError && e.status === 403) setSinPermiso(true);
        else setError(getErrorMessage(e, 'No se pudo cargar la bandeja.'));
      })
      .finally(() => {
        if (vivo) setCargando(false);
      });
    return () => {
      vivo = false;
    };
  }, []);

  if (sinPermiso) {
    return (
      <PlantillaVacio>
        No tienes permiso para revisar cadenas. Solo el rol Analista de Gabinete (u otro revisor
        asignado) puede acceder a esta bandeja.
      </PlantillaVacio>
    );
  }

  return (
    <PlantillaSeccion titulo="Pendientes de aprobar u observar">
      {error && (
        <div className="mb-4">
          <PlantillaError>{error}</PlantillaError>
        </div>
      )}
      {cargando ? (
        <PlantillaEsqueleto />
      ) : items.length === 0 ? (
        <PlantillaVacio>No hay cadenas pendientes de revisión por ahora.</PlantillaVacio>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-[11px] font-semibold uppercase tracking-[0.1em] text-[var(--lg-on-surface-variant)]">
                <th className="pb-3 pr-3">Agente</th>
                <th className="pb-3 pr-3">Ficha</th>
                <th className="pb-3 pr-3">Estado</th>
                <th className="pb-3 pr-3">Monitoristas</th>
                <th className="pb-3" />
              </tr>
            </thead>
            <tbody>
              {items.map((f) => {
                const ruta = rutaFichaPlantilla(f, 'revision');
                return (
                  <tr key={f.fichaId} className="border-t border-[var(--lg-overlay-border)]">
                    <td className="py-3 pr-3 text-[var(--lg-on-surface)]">{f.agenteNombre}</td>
                    <td className="py-3 pr-3 text-[var(--lg-on-surface-variant)]">
                      {fmtFechaPlantilla(f.fechaCampo)} — {f.nombreEvaluado || 'Sin colaborador asignado'}
                    </td>
                    <td className="py-3 pr-3">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] ${getEstadoFichaBadge(f.estado).className}`}
                      >
                        {getEstadoFichaBadge(f.estado).label}
                      </span>
                    </td>
                    <td className="py-3 pr-3 text-[12px] leading-snug">
                      <Monitoristas ficha={f} />
                    </td>
                    <td className="py-3 text-right whitespace-nowrap">
                      {ruta ? (
                        <Link
                          href={ruta}
                          className="text-xs font-semibold px-3 py-1.5 rounded-full"
                          style={{
                            color: PLANTILLA_ACCENT,
                            background: 'color-mix(in srgb, var(--lg-primary) 10%, transparent)',
                            border: '1px solid color-mix(in srgb, var(--lg-primary) 30%, transparent)',
                          }}
                        >
                          Revisar
                        </Link>
                      ) : (
                        <span className="text-xs text-[var(--lg-on-surface-variant)]">
                          Sin pantalla de revisión
                        </span>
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
  );
}

function AprobadasTabla() {
  const [items, setItems] = useState<FichaAprobada[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sinPermiso, setSinPermiso] = useState(false);
  const [fichaAbierta, setFichaAbierta] = useState<string | null>(null);

  // Filtros: sobre la lista ya cargada, no viajan al backend — el volumen de
  // cadenas aprobadas de Cerro Verde no lo amerita todavía.
  const [filtroAgente, setFiltroAgente] = useState('');
  const [filtroAprobador, setFiltroAprobador] = useState('');
  const [filtroFecha, setFiltroFecha] = useState('');

  const traer = useCallback(
    () =>
      apiFetch<FichaAprobada[]>('/monitoreo/fichas/aprobadas')
        .then((data) => {
          setItems(data);
          setError(null);
        })
        .catch((e) => {
          if (e instanceof ApiError && e.status === 403) setSinPermiso(true);
          else setError(getErrorMessage(e, 'No se pudo cargar las cadenas aprobadas.'));
        })
        .finally(() => setCargando(false)),
    [],
  );

  useEffect(() => {
    void traer();
  }, [traer]);

  /** Refresco tras revisar desde la modal: vuelve a mostrar el esqueleto. */
  const recargar = () => {
    setCargando(true);
    void traer();
  };

  const agentesDisponibles = useMemo(
    () => [...new Set(items.map((f) => f.agenteNombre))].sort((a, b) => a.localeCompare(b)),
    [items],
  );
  const aprobadoresDisponibles = useMemo(
    () =>
      [...new Set(items.map((f) => f.aprobadaPorNombre).filter((n): n is string => !!n))].sort(
        (a, b) => a.localeCompare(b),
      ),
    [items],
  );
  const itemsFiltrados = useMemo(
    () =>
      items.filter(
        (f) =>
          (!filtroAgente || f.agenteNombre === filtroAgente) &&
          (!filtroAprobador || f.aprobadaPorNombre === filtroAprobador) &&
          (!filtroFecha || f.updatedAt.slice(0, 10) === filtroFecha),
      ),
    [items, filtroAgente, filtroAprobador, filtroFecha],
  );
  const hayFiltrosActivos = !!(filtroAgente || filtroAprobador || filtroFecha);

  if (sinPermiso) {
    return (
      <PlantillaVacio>
        No tienes permiso para ver cadenas aprobadas. Solo el rol Analista de Gabinete (u otro
        revisor asignado) puede acceder a esta sección.
      </PlantillaVacio>
    );
  }

  return (
    <>
      <PlantillaSeccion
        titulo="Todas las aprobadas"
        extra={
          <div className="flex flex-wrap items-center gap-2 ml-auto">
            <select
              value={filtroAgente}
              onChange={(e) => setFiltroAgente(e.target.value)}
              className={selectCls}
            >
              <option value="">Todos los agentes</option>
              {agentesDisponibles.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
            <select
              value={filtroAprobador}
              onChange={(e) => setFiltroAprobador(e.target.value)}
              className={selectCls}
            >
              <option value="">Todos los gabinetistas</option>
              {aprobadoresDisponibles.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
            <input
              type="date"
              value={filtroFecha}
              onChange={(e) => setFiltroFecha(e.target.value)}
              className={selectCls}
            />
            {hayFiltrosActivos && (
              <button
                type="button"
                onClick={() => {
                  setFiltroAgente('');
                  setFiltroAprobador('');
                  setFiltroFecha('');
                }}
                className="text-xs font-semibold px-3 py-1.5 rounded-full text-[var(--lg-on-surface-variant)] hover:text-[var(--lg-on-surface)] transition-colors"
              >
                Limpiar filtros
              </button>
            )}
          </div>
        }
      >
        {error && (
          <div className="mb-4">
            <PlantillaError>{error}</PlantillaError>
          </div>
        )}
        {cargando ? (
          <PlantillaEsqueleto />
        ) : items.length === 0 ? (
          <PlantillaVacio>Todavía no hay cadenas aprobadas.</PlantillaVacio>
        ) : itemsFiltrados.length === 0 ? (
          <PlantillaVacio>Ninguna cadena aprobada coincide con estos filtros.</PlantillaVacio>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-[11px] font-semibold uppercase tracking-[0.1em] text-[var(--lg-on-surface-variant)]">
                  <th className="pb-3 pr-3">Agente</th>
                  <th className="pb-3 pr-3">Ficha</th>
                  <th className="pb-3 pr-3">Código de cadena</th>
                  <th className="pb-3 pr-3">Aprobó</th>
                  <th className="pb-3 pr-3">Fecha aprobación</th>
                  <th className="pb-3" />
                </tr>
              </thead>
              <tbody>
                {itemsFiltrados.map((f) => {
                  return (
                    <tr key={f.fichaId} className="border-t border-[var(--lg-overlay-border)]">
                      <td className="py-3 pr-3 text-[var(--lg-on-surface)]">{f.agenteNombre}</td>
                      <td className="py-3 pr-3 text-[var(--lg-on-surface-variant)]">
                        {fmtFechaPlantilla(f.fechaCampo)} — {f.nombreEvaluado || 'Sin colaborador asignado'}
                      </td>
                      <td className="py-3 pr-3 text-[var(--lg-on-surface-variant)] font-mono text-[12px]">
                        {f.codigoCadena || '—'}
                      </td>
                      <td className="py-3 pr-3 text-[var(--lg-on-surface-variant)]">
                        {f.aprobadaPorNombre || '—'}
                      </td>
                      <td className="py-3 pr-3 text-[var(--lg-on-surface-variant)]">
                        {f.updatedAt.slice(0, 10)}
                      </td>
                      <td className="py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setFichaAbierta(f.fichaId)}
                            className="text-xs font-semibold px-3 py-1.5 rounded-full"
                            style={{
                              color: PLANTILLA_ACCENT,
                              background: 'color-mix(in srgb, var(--lg-primary) 10%, transparent)',
                              border: '1px solid color-mix(in srgb, var(--lg-primary) 30%, transparent)',
                            }}
                          >
                            Visualizar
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
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </PlantillaSeccion>

      <PlantillaRevisionFichaModal fichaId={fichaAbierta} onClose={() => setFichaAbierta(null)} onActualizado={recargar} />
    </>
  );
}

export function RevisionPanel({ vista }: { vista: VistaRevisionPanel }) {
  return (
    <div className="flex flex-col gap-6">
      <PlantillaPanelHero
        icon={vista === 'aprobadas' ? <IconCircleCheck size={26} /> : <IconClipboardCheck size={26} />}
        titulo={vista === 'aprobadas' ? 'Aprobadas' : 'Revisión'}
        descripcion={
          vista === 'aprobadas'
            ? 'Todas las cadenas del espacio ya aprobadas, de cualquier gabinetista.'
            : 'Cadenas del espacio enviadas a revisión: apruébalas u obsérvalas con un motivo.'
        }
      />
      {vista === 'aprobadas' ? <AprobadasTabla /> : <PendientesTabla />}
    </div>
  );
}
