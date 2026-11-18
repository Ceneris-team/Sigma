'use client';

// HU-46 (SIG-594): panel de superadministración de Ceneris. El owner consulta
// todas las organizaciones (tenants) con su plan, estado y uso, y las filtra.
// Cambiar plan, suspender o reactivar llega en SIG-595; MRR y churn en SIG-596.
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { AppHeader } from '@/components/layout/AppHeader';
import { getErrorMessage } from '@/lib/api';
import { setProgramaActivo } from '@/lib/programa-activo';
import { rutaPanelEspacio } from '@/lib/rutas-espacio';
import { useDebounce } from '@/lib/use-debounce';
import {
  ETIQUETA_ESTADO,
  etiquetaPlan,
  fetchOrganizaciones,
  type FiltrosOrganizaciones,
  type ListadoOrganizaciones,
  type TipoOrganizacion,
} from '@/modules/organizaciones/api';

const CLASE_CAMPO =
  'h-10 rounded-lg border border-[var(--lg-outline-variant)] bg-[var(--lg-surface-container)] px-3 text-sm text-[var(--lg-on-surface)] focus:outline-none focus:border-[var(--lg-primary)]';

const COLOR_ESTADO: Record<string, string> = {
  activo: 'text-emerald-500 border-emerald-500/40 bg-emerald-500/10',
  en_construccion: 'text-amber-500 border-amber-500/40 bg-amber-500/10',
  completado: 'text-sky-500 border-sky-500/40 bg-sky-500/10',
  inactivo: 'text-[var(--lg-error)] border-[var(--lg-error)]/40 bg-[var(--lg-error)]/10',
};

function fecha(iso: string | null): string {
  if (!iso) return 'Sin accesos';
  return new Date(iso).toLocaleDateString('es-PE', { day: '2-digit', month: 'short', year: 'numeric' });
}

export default function OrganizacionesPage() {
  const [texto, setTexto] = useState('');
  const [plan, setPlan] = useState('');
  const [estado, setEstado] = useState('');
  const [tipo, setTipo] = useState<'' | TipoOrganizacion>('');
  const q = useDebounce(texto, 300);

  const [datos, setDatos] = useState<ListadoOrganizaciones | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [intento, setIntento] = useState(0);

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
    <div className="min-h-screen w-full flex flex-col">
      <AppHeader />

      <main className="flex-1 w-full max-w-7xl mx-auto px-6 pt-24 pb-12 text-[var(--lg-on-surface)]">
        <div className="flex flex-wrap items-end justify-between gap-4 mb-6">
          <div>
            <Link
              href="/seleccionar-espacio"
              className="inline-flex items-center gap-1 text-sm text-[var(--lg-on-surface-variant)] hover:text-[var(--lg-primary)]"
            >
              <span className="material-symbols-outlined" style={{ fontSize: 18 }}>arrow_back</span>
              Proyectos
            </Link>
            <h1 className="text-3xl font-semibold mt-2">Organizaciones</h1>
            <p className="text-sm text-[var(--lg-on-surface-variant)] mt-1">
              Panel de Ceneris: todos los clientes de la plataforma con su plan, estado y uso.
            </p>
          </div>
          {datos && (
            <p className="text-sm text-[var(--lg-on-surface-variant)]" aria-live="polite">
              {hayFiltros
                ? `${datos.items.length} de ${datos.total} organizaciones`
                : `${datos.total} organizaciones`}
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
            <span
              className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-[var(--lg-on-surface-variant)]"
              style={{ fontSize: 18 }}
            >
              search
            </span>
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

        {error && (
          <div role="alert" className="rounded-xl border border-[var(--lg-error)]/40 bg-[var(--lg-error)]/10 p-4 text-sm mb-4">
            <p>{error}</p>
            <button type="button" onClick={() => setIntento((n) => n + 1)} className="mt-2 underline">
              Reintentar
            </button>
          </div>
        )}

        <div className="overflow-x-auto rounded-xl border border-[var(--lg-outline-variant)] bg-[var(--lg-surface-container-low,transparent)]">
          <table className="w-full text-sm" aria-busy={cargando}>
            <thead>
              <tr className="text-left text-xs uppercase tracking-wider text-[var(--lg-on-surface-variant)] border-b border-[var(--lg-outline-variant)]">
                <th scope="col" className="px-4 py-3 font-medium">Organización</th>
                <th scope="col" className="px-4 py-3 font-medium">Plan</th>
                <th scope="col" className="px-4 py-3 font-medium">Estado</th>
                <th scope="col" className="px-4 py-3 font-medium text-right">Usuarios</th>
                <th scope="col" className="px-4 py-3 font-medium text-right">Subproyectos</th>
                <th scope="col" className="px-4 py-3 font-medium">Último acceso</th>
                <th scope="col" className="px-4 py-3 font-medium"><span className="sr-only">Acciones</span></th>
              </tr>
            </thead>
            <tbody>
              {datos?.items.map((o) => {
                const lleno = o.uso.cupoUsuarios !== null && o.uso.usuarios >= o.uso.cupoUsuarios;
                return (
                  <tr key={o.id} className="border-b border-[var(--lg-outline-variant)]/50 last:border-0">
                    <td className="px-4 py-3">
                      <div className="font-medium flex items-center gap-2">
                        {o.nombre}
                        {o.tipo === 'demo' && (
                          <span className="rounded-full border border-[var(--lg-secondary)]/40 px-2 py-0.5 text-[10px] uppercase tracking-wider text-[var(--lg-secondary)]">
                            Demo
                          </span>
                        )}
                      </div>
                      <div className="font-mono text-xs text-[var(--lg-on-surface-variant)]">{o.codigo}</div>
                    </td>
                    <td className="px-4 py-3">{etiquetaPlan(o.plan)}</td>
                    <td className="px-4 py-3">
                      <span className={`inline-block rounded-full border px-2 py-0.5 text-xs ${COLOR_ESTADO[o.estado] ?? ''}`}>
                        {ETIQUETA_ESTADO[o.estado] ?? o.estado}
                      </span>
                    </td>
                    <td className={`px-4 py-3 text-right tabular-nums ${lleno ? 'text-[var(--lg-error)] font-medium' : ''}`}>
                      {o.uso.usuarios}
                      <span className="text-[var(--lg-on-surface-variant)] font-normal">
                        {o.uso.cupoUsuarios !== null ? ` / ${o.uso.cupoUsuarios}` : ' / sin límite'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">{o.uso.proyectos}</td>
                    <td className="px-4 py-3 text-[var(--lg-on-surface-variant)]">{fecha(o.uso.ultimoAcceso)}</td>
                    <td className="px-4 py-3 text-right">
                      <Link
                        href={rutaPanelEspacio(o.codigo)}
                        className="text-[var(--lg-primary)] hover:underline whitespace-nowrap"
                      >
                        Abrir panel
                      </Link>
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
    </div>
  );
}
