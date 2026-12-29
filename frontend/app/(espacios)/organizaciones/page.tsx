'use client';

// HU-46 (SIG-594): panel de superadministración de Ceneris. El owner consulta
// todas las organizaciones (tenants) con su plan, estado y uso, y las filtra.
// SIG-595: cambia el plan, suspende o reactiva, y ve el historial auditado.
// SIG-596: indicadores de MRR, churn y tenants activos sobre el listado.
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { DialogoOperacion, type Operacion } from './DialogoOperacion';
import { HistorialAuditoria } from './HistorialAuditoria';
import { IndicadoresNegocio } from './IndicadoresNegocio';
import { WorkspaceHeader } from '@/components/espacios/selector/WorkspaceHeader';
import shared from '@/components/espacios/selector/Projects.module.css';
import styles from './Organizations.module.css';
import { IconArrowUpRight, IconBuilding, IconSearch } from '@tabler/icons-react';
import { getErrorMessage } from '@/lib/api';
import { setProgramaActivo } from '@/lib/programa-activo';
import { rutaPanelEspacio } from '@/lib/rutas-espacio';
import { rutaInicioParaUsuario, useAuth } from '@/modules/auth/hooks/useAuth';
import { ROL_OWNER } from '@/modules/auth/monitorista-access';
import { useDebounce } from '@/lib/use-debounce';
import {
  ETIQUETA_ESTADO,
  etiquetaPlan,
  fetchOrganizaciones,
  type FiltrosOrganizaciones,
  type ListadoOrganizaciones,
  type OrganizacionListado,
  type TipoOrganizacion,
} from '@/modules/organizaciones/api';

const CLASE_ACCION =
  'rounded-md px-2 py-1 text-xs whitespace-nowrap hover:bg-[var(--lg-primary)]/10 text-[var(--lg-primary)]';

const CLASE_CAMPO =
  'h-10 rounded-lg border border-[var(--lg-outline-variant)] bg-[var(--lg-surface-container)] px-3 text-sm text-[var(--lg-on-surface)] focus:outline-none focus:border-[var(--lg-primary)]';

// En celular cada celda muestra su título (data-etiqueta) a la izquierda y el valor a la derecha.
const CELDA_MOVIL =
  'max-md:flex max-md:items-center max-md:justify-between max-md:gap-3 max-md:py-2 max-md:before:content-[attr(data-etiqueta)] max-md:before:text-xs max-md:before:uppercase max-md:before:tracking-wider max-md:before:text-[var(--lg-on-surface-variant)]';

const COLOR_ESTADO: Record<string, string> = {
  activo: 'text-emerald-500 border-emerald-500/40 bg-emerald-500/10',
  en_construccion: 'text-amber-500 border-amber-500/40 bg-amber-500/10',
  completado: 'text-sky-500 border-sky-500/40 bg-sky-500/10',
  inactivo: 'text-[var(--lg-on-surface-variant)] border-[var(--lg-outline-variant)] bg-transparent',
  suspendido: 'text-[var(--lg-error)] border-[var(--lg-error)]/40 bg-[var(--lg-error)]/10',
};

function fecha(iso: string | null): string {
  if (!iso) return 'Sin accesos';
  return new Date(iso).toLocaleDateString('es-PE', { day: '2-digit', month: 'short', year: 'numeric' });
}

// SS-278 (OBS-105): el panel es solo del owner. Quien tenga otro rol sale a su
// espacio sin ver el título, los filtros ni avisos de «Acceso denegado» (los
// datos ya los protege el backend). Hasta saber el rol no se pide nada.
export default function OrganizacionesPage() {
  const router = useRouter();
  const { usuario } = useAuth();
  const esOwner = usuario?.rol?.nombre?.toLowerCase() === ROL_OWNER;

  useEffect(() => {
    if (usuario && !esOwner) router.replace(rutaInicioParaUsuario(usuario));
  }, [usuario, esOwner, router]);

  if (!esOwner) {
    return (
      <div className="min-h-screen w-full flex items-center justify-center text-sm text-[var(--lg-on-surface-variant)]">
        <span role="status">Cargando…</span>
      </div>
    );
  }
  return <PanelOrganizaciones />;
}

function PanelOrganizaciones() {
  const [texto, setTexto] = useState('');
  const [plan, setPlan] = useState('');
  const [estado, setEstado] = useState('');
  const [tipo, setTipo] = useState<'' | TipoOrganizacion>('');
  const q = useDebounce(texto, 300);

  const [datos, setDatos] = useState<ListadoOrganizaciones | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [intento, setIntento] = useState(0);

  // SIG-595: operación en curso, historial abierto y aviso tras guardar.
  const [operacion, setOperacion] = useState<{ tipo: Operacion; org: OrganizacionListado } | null>(null);
  const [historial, setHistorial] = useState<OrganizacionListado | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  function terminarOperacion(texto: string) {
    setOperacion(null);
    setAviso(texto);
    setIntento((n) => n + 1);
  }

  // El panel no es de ningún espacio: como en el selector, sin espacio activo.
  useEffect(() => {
    setProgramaActivo(null);
  }, []);

  useEffect(() => {
    let vigente = true;
    const filtros: FiltrosOrganizaciones = { q, plan, estado, tipo: tipo || undefined };
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setCargando(true);
    fetchOrganizaciones(filtros)
      .then((r) => {
        if (!vigente) return;
        setDatos(r);
        setError(null);
      })
      .catch((err: unknown) => {
        if (vigente) setError(getErrorMessage(err, 'No se pudieron cargar las organizaciones.'));
      })
      .finally(() => {
        if (vigente) setCargando(false);
      });
    return () => {
      vigente = false;
    };
  }, [q, plan, estado, tipo, intento]);

  const hayFiltros = !!(texto.trim() || plan || estado || tipo);

  function limpiar() {
    setTexto('');
    setPlan('');
    setEstado('');
    setTipo('');
  }

  return (
    <div className={shared.projects}>
      <WorkspaceHeader current="organizations" />
      <main className={`${shared.container} ${styles.dashboard}`}>
        <div className={shared.heading}>
          <div>
            <h1>Organizaciones</h1>
            <p>Gestiona los planes, el acceso y el uso de cada organización.</p>
          </div>
        </div>

        {/* Se recargan tras cada operación: suspender o cambiar el plan mueve el MRR. */}
        <IndicadoresNegocio version={intento} />

        <div className={styles.directory}>
          <h2>Directorio</h2>
          {datos && (
            <p aria-live="polite">
              {hayFiltros ? `${datos.items.length} de ${datos.total}` : datos.total}
              {datos.total === 1 ? ' organización' : ' organizaciones'}
            </p>
          )}
        </div>
        <form
          role="search"
          aria-label="Filtrar organizaciones"
          className="flex flex-wrap items-center gap-3 mb-4"
          onSubmit={(e) => e.preventDefault()}
        >
          <label className="relative flex-1 min-w-[220px]">
            <span className="sr-only">Buscar por nombre o código</span>
            <IconSearch size={18} aria-hidden="true" className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)]" />
            <input
              type="search"
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              placeholder="Buscar por nombre o código"
              className={`${CLASE_CAMPO} w-full pl-9`}
            />
          </label>

          <label>
            <span className="sr-only">Plan</span>
            <select value={plan} onChange={(e) => setPlan(e.target.value)} className={CLASE_CAMPO}>
              <option value="">Todos los planes</option>
              {datos?.opciones.planes.map((p) => (
                <option key={p} value={p}>{etiquetaPlan(p)}</option>
              ))}
            </select>
          </label>

          <label>
            <span className="sr-only">Estado</span>
            <select value={estado} onChange={(e) => setEstado(e.target.value)} className={CLASE_CAMPO}>
              <option value="">Todos los estados</option>
              {datos?.opciones.estados.map((e) => (
                <option key={e} value={e}>{ETIQUETA_ESTADO[e] ?? e}</option>
              ))}
            </select>
          </label>

          <label>
            <span className="sr-only">Tipo</span>
            <select
              value={tipo}
              onChange={(e) => setTipo(e.target.value as '' | TipoOrganizacion)}
              className={CLASE_CAMPO}
            >
              <option value="">Reales y demos</option>
              <option value="real">Solo reales</option>
              <option value="demo">Solo demos</option>
            </select>
          </label>

          {hayFiltros && (
            <button
              type="button"
              onClick={limpiar}
              className="h-10 px-3 text-sm text-[var(--lg-primary)] hover:underline"
            >
              Limpiar filtros
            </button>
          )}
        </form>

        {aviso && (
          <div
            role="status"
            className="flex items-center justify-between gap-3 rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3 text-sm mb-4"
          >
            <span>{aviso}</span>
            <button type="button" onClick={() => setAviso(null)} aria-label="Cerrar aviso">
              <span className="material-symbols-outlined" style={{ fontSize: 18 }}>close</span>
            </button>
          </div>
        )}

        {error && (
          <div role="alert" className="rounded-xl border border-[var(--lg-error)]/40 bg-[var(--lg-error)]/10 p-4 text-sm mb-4">
            <p>{error}</p>
            <button type="button" onClick={() => setIntento((n) => n + 1)} className="mt-2 underline">
              Reintentar
            </button>
          </div>
        )}

        {/* SS-278 (OBS-106): `relative` hace que el contenedor recorte también los
            textos ocultos (sr-only, absolutos); sin él ensanchaban la página.
            En celular cada fila se vuelve una tarjeta, sin desplazamiento lateral. */}
        <div className={`${styles.directoryTable} relative overflow-x-auto rounded-xl border border-[var(--lg-outline-variant)] bg-[var(--lg-surface-container-low,transparent)] max-md:overflow-visible max-md:border-0 max-md:bg-transparent`}>
          <table className="w-full text-sm max-md:block" aria-busy={cargando}>
            <thead className="max-md:hidden">
              <tr className="text-left text-xs uppercase tracking-wider text-[var(--lg-on-surface-variant)] border-b border-[var(--lg-outline-variant)]">
                <th scope="col" className="px-4 py-3 font-medium">Organización</th>
                <th scope="col" className="px-4 py-3 font-medium">Plan</th>
                <th scope="col" className="px-4 py-3 font-medium">Estado</th>
                <th scope="col" className="px-4 py-3 font-medium text-right">Usuarios</th>
                <th scope="col" className="px-4 py-3 font-medium text-right">Subproyectos</th>
                <th scope="col" className="px-4 py-3 font-medium">Último acceso</th>
                <th scope="col" className="px-4 py-3 font-medium text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="max-md:block">
              {datos?.items.map((o) => {
                const lleno = o.uso.cupoUsuarios !== null && o.uso.usuarios >= o.uso.cupoUsuarios;
                return (
                  <tr
                    key={o.id}
                    className="border-b border-[var(--lg-outline-variant)]/50 last:border-0 max-md:mb-3 max-md:block max-md:rounded-xl max-md:border max-md:border-[var(--lg-outline-variant)] max-md:p-2 max-md:last:mb-0"
                  >
                    <td className="px-4 py-3 max-md:block">
                      <div className="font-medium flex items-center gap-2">
                        <IconBuilding size={19} className="shrink-0 text-[var(--lg-primary)]" aria-hidden="true" />
                        {o.nombre}
                        {o.tipo === 'demo' && (
                          <span className="rounded-full border border-[var(--lg-secondary)]/40 px-2 py-0.5 text-[10px] uppercase tracking-wider text-[var(--lg-secondary)]">
                            Demo
                          </span>
                        )}
                      </div>
                      <div className="font-mono text-xs text-[var(--lg-on-surface-variant)]">{o.codigo}</div>
                    </td>
                    <td data-etiqueta="Plan" className={`px-4 py-3 ${CELDA_MOVIL}`}>{etiquetaPlan(o.plan)}</td>
                    <td data-etiqueta="Estado" className={`px-4 py-3 ${CELDA_MOVIL}`}>
                      <span className={`inline-block rounded-full border px-2 py-0.5 text-xs ${COLOR_ESTADO[o.estado] ?? ''}`}>
                        {ETIQUETA_ESTADO[o.estado] ?? o.estado}
                      </span>
                      {o.suspension && (
                        <div
                          className="mt-1 max-w-[16rem] truncate text-xs text-[var(--lg-on-surface-variant)]"
                          title={o.suspension.motivo}
                        >
                          {o.suspension.motivo}
                        </div>
                      )}
                    </td>
                    <td data-etiqueta="Usuarios" className={`px-4 py-3 text-right tabular-nums ${CELDA_MOVIL} ${lleno ? 'text-[var(--lg-error)] font-medium' : ''}`}>
                      <span>
                        {o.uso.usuarios}
                        <span className="text-[var(--lg-on-surface-variant)] font-normal">
                          {o.uso.cupoUsuarios !== null ? ` / ${o.uso.cupoUsuarios}` : ' / sin límite'}
                        </span>
                      </span>
                    </td>
                    <td data-etiqueta="Subproyectos" className={`px-4 py-3 text-right tabular-nums ${CELDA_MOVIL}`}>{o.uso.proyectos}</td>
                    <td data-etiqueta="Último acceso" className={`px-4 py-3 text-[var(--lg-on-surface-variant)] ${CELDA_MOVIL}`}>{fecha(o.uso.ultimoAcceso)}</td>
                    <td className="px-4 py-3 max-md:block">
                      <div className={styles.actions} aria-label={`Acciones de ${o.nombre}`}>
                        <details
                          className={styles.manage}
                          onKeyDown={event => {
                            if (event.key === 'Escape') {
                              event.currentTarget.open = false;
                              event.currentTarget.querySelector('summary')?.focus();
                            }
                          }}
                        >
                          <summary>Gestionar<span className="sr-only"> {o.nombre}</span></summary>
                          <div>
                            <button
                              type="button"
                              className={CLASE_ACCION}
                              onClick={() => setOperacion({ tipo: 'plan', org: o })}
                            >
                              Cambiar plan
                            </button>
                            {o.suspension ? (
                              <button
                                type="button"
                                className={CLASE_ACCION}
                                onClick={() => setOperacion({ tipo: 'reactivar', org: o })}
                              >
                                Reactivar
                              </button>
                            ) : (
                              <button
                                type="button"
                                className={`${CLASE_ACCION} !text-[var(--lg-error)] hover:!bg-[var(--lg-error)]/10`}
                                onClick={() => setOperacion({ tipo: 'suspender', org: o })}
                              >
                                Suspender
                              </button>
                            )}
                            <button type="button" className={CLASE_ACCION} onClick={() => setHistorial(o)}>
                              Historial
                            </button>
                          </div>
                        </details>
                        <Link href={rutaPanelEspacio(o.codigo)} className={styles.open}>
                          Abrir panel <IconArrowUpRight size={16} aria-hidden="true" />
                        </Link>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          {!cargando && datos && datos.items.length === 0 && (
            <div className="p-8 text-center text-sm text-[var(--lg-on-surface-variant)]">
              {hayFiltros ? (
                <>
                  Ninguna organización coincide con los filtros.{' '}
                  <button type="button" onClick={limpiar} className="text-[var(--lg-primary)] hover:underline">
                    Limpiar filtros
                  </button>
                </>
              ) : (
                'Todavía no hay organizaciones.'
              )}
            </div>
          )}
          {cargando && !datos && (
            <div className="p-8 text-center text-sm text-[var(--lg-on-surface-variant)]">Cargando organizaciones…</div>
          )}
        </div>
      </main>

      {operacion && datos && (
        <DialogoOperacion
          key={`${operacion.tipo}-${operacion.org.id}`}
          operacion={operacion.tipo}
          organizacion={operacion.org}
          planesDisponibles={datos.opciones.planesDisponibles}
          onCerrar={() => setOperacion(null)}
          onHecho={terminarOperacion}
        />
      )}
      {historial && <HistorialAuditoria organizacion={historial} onCerrar={() => setHistorial(null)} />}
    </div>
  );
}
