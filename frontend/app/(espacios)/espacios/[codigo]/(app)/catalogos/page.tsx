'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  IconCheck,
  IconChevronDown,
  IconEdit,
  IconListDetails,
  IconPlus,
  IconTrash,
  IconX,
} from '@tabler/icons-react';
import { useAuth } from '@/modules/auth/hooks/useAuth';
import { ROLES_GESTION_CATALOGOS } from '@/modules/auth/roles.generated';
import { ExcelMaestros } from '@/components/campo/ExcelMaestros';
import { rolesEfectivosDeUsuario } from '@/modules/roles/hibrido';
import { getErrorMessage } from '@/lib/api';
import {
  actualizarOpcionCatalogo,
  crearOpcionCatalogo,
  eliminarOpcionCatalogo,
  listarTodosCatalogos,
  type OpcionCatalogo,
} from '@/modules/catalogos/api';
import {
  CADENAS_CATALOGO,
  CAMPOS_GENERALES,
  type CampoCatalogo,
} from '@/modules/catalogos/campos-catalogo';

const PLANTILLA_ACCENT = 'var(--lg-primary)';

const ROLES_PERMITIDOS = ROLES_GESTION_CATALOGOS;

const inputCls =
  'rounded-xl bg-[var(--lg-surface-container)] border border-[var(--lg-overlay-border)] px-4 h-11 text-sm text-[var(--lg-on-surface)] outline-none focus:border-project/60 transition-colors';

/** Pestaña "General" + una por cadena. */
const GRUPO_GENERAL_ID = '__general__';

interface CampoEnVista extends CampoCatalogo {
  /** true si el campo se comparte con otras cadenas (se edita una vez para todas). */
  esGeneral: boolean;
}

/** Campos que se muestran para un grupo (la pestaña "General" o una cadena). */
function camposDeGrupo(grupoId: string): CampoEnVista[] {
  if (grupoId === GRUPO_GENERAL_ID) {
    return CAMPOS_GENERALES.map((c) => ({ ...c, esGeneral: true }));
  }
  const cadena = CADENAS_CATALOGO.find((c) => c.id === grupoId);
  if (!cadena) return [];
  const generales = cadena.generales
    .map((campo) => CAMPOS_GENERALES.find((c) => c.campo === campo))
    .filter((c): c is CampoCatalogo => !!c)
    .map((c) => ({ ...c, esGeneral: true }));
  // Primero lo propio de la cadena, que es lo que el supervisor viene a
  // buscar cuando entra por una cadena concreta; los compartidos después.
  return [...cadena.propios.map((c) => ({ ...c, esGeneral: false })), ...generales];
}

/** Campo que queda abierto al entrar a un grupo, para que el panel nunca arranque vacío. */
function primerCampoDe(grupoId: string): string | null {
  return camposDeGrupo(grupoId)[0]?.campo ?? null;
}

export default function CatalogosPage() {
  const { usuario } = useAuth();
  const rolesUsuario = rolesEfectivosDeUsuario(usuario);
  const puedeGestionar =
    !!usuario && ROLES_PERMITIDOS.some((rol) => rolesUsuario.includes(rol));

  const [opciones, setOpciones] = useState<OpcionCatalogo[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [grupoActivo, setGrupoActivo] = useState<string>(GRUPO_GENERAL_ID);
  const [campoAbierto, setCampoAbierto] = useState<string | null>(() =>
    primerCampoDe(GRUPO_GENERAL_ID),
  );

  const [nuevoValor, setNuevoValor] = useState('');
  const [guardandoNuevo, setGuardandoNuevo] = useState(false);
  const [editandoId, setEditandoId] = useState<string | null>(null);
  const [valorEditado, setValorEditado] = useState('');
  const [guardandoId, setGuardandoId] = useState<string | null>(null);
  const [eliminandoId, setEliminandoId] = useState<string | null>(null);

  useEffect(() => {
    let activo = true;
    void (async () => {
      if (usuario && !puedeGestionar) {
        if (activo) setCargando(false);
        return;
      }
      setCargando(true);
      setError(null);
      try {
        const data = await listarTodosCatalogos();
        if (!activo) return;
        setOpciones(data);
      } catch (e) {
        if (!activo) return;
        setError(getErrorMessage(e, 'No se pudieron cargar los catálogos.'));
      } finally {
        if (activo) setCargando(false);
      }
    })();
    return () => {
      activo = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [usuario?.id, puedeGestionar]);

  /** Campos que se muestran para el grupo elegido. */
  const camposDelGrupo = useMemo<CampoEnVista[]>(() => camposDeGrupo(grupoActivo), [grupoActivo]);

  // Al cambiar de cadena se abre su primer campo y se descarta cualquier
  // edición a medias. Va en el handler y no en un efecto: derivarlo del grupo
  // con setState dentro de useEffect encadena un render extra por cada cambio
  // de pestaña (react-hooks/set-state-in-effect).
  const cambiarGrupo = (grupoId: string) => {
    setGrupoActivo(grupoId);
    setCampoAbierto(primerCampoDe(grupoId));
    setEditandoId(null);
    setNuevoValor('');
  };

  const opcionesDe = (campo: string) =>
    opciones
      .filter((o) => o.campo === campo)
      .sort((a, b) => a.orden - b.orden || a.valor.localeCompare(b.valor));

  const agregar = async (campo: string) => {
    const valor = nuevoValor.trim();
    if (!valor) return;
    setGuardandoNuevo(true);
    setError(null);
    try {
      const creado = await crearOpcionCatalogo(campo, valor);
      setOpciones((prev) => [...prev, creado]);
      setNuevoValor('');
    } catch (e) {
      setError(getErrorMessage(e, 'No se pudo agregar la opción.'));
    } finally {
      setGuardandoNuevo(false);
    }
  };

  const guardarEdicion = async (id: string) => {
    const valor = valorEditado.trim();
    if (!valor) return;
    setGuardandoId(id);
    setError(null);
    try {
      const actualizado = await actualizarOpcionCatalogo(id, { valor });
      setOpciones((prev) => prev.map((o) => (o.id === id ? actualizado : o)));
      setEditandoId(null);
    } catch (e) {
      setError(getErrorMessage(e, 'No se pudo actualizar la opción.'));
    } finally {
      setGuardandoId(null);
    }
  };

  const eliminar = async (o: OpcionCatalogo, esGeneral: boolean) => {
    if (o.activo && !window.confirm(esGeneral
      ? `¿Desactivar "${o.valor}" en todas las cadenas que lo usan?`
      : `¿Desactivar "${o.valor}" para las nuevas fichas?`)) return;
    setEliminandoId(o.id);
    setError(null);
    try {
      if (o.activo) await eliminarOpcionCatalogo(o.id);
      else await actualizarOpcionCatalogo(o.id, { activo: true });
      setOpciones((prev) => prev.map((x) => x.id === o.id ? { ...x, activo: !o.activo } : x));
    } catch (e) {
      setError(getErrorMessage(e, 'No se pudo actualizar el estado de la opción.'));
    } finally {
      setEliminandoId(null);
    }
  };

  if (usuario && !puedeGestionar) {
    return (
      <div className="mx-auto w-full max-w-4xl">
        <div className="rounded-xl border border-dashed border-[var(--lg-overlay-border-strong)] bg-[var(--lg-overlay-soft)] px-4 py-3 text-sm text-[var(--lg-on-surface-variant)]">
          Los catálogos los gestionan el administrador y el supervisor de la organización.
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-6xl flex flex-col gap-8">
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
          <IconListDetails size={26} />
        </div>
        <div>
          <h1 className="text-2xl md:text-3xl font-semibold text-[var(--lg-on-surface)] leading-tight">
            Catálogos
          </h1>
          <p className="text-sm text-[var(--lg-on-surface-variant)] mt-1">
          Opciones de las fichas de la organización. Los campos marcados como{' '}
            <span className="font-semibold" style={{ color: PLANTILLA_ACCENT }}>
              General
            </span>{' '}
            se comparten entre varias cadenas: al editarlos cambian en todas.
          </p>
        </div>
      </div>

      <ExcelMaestros ruta="/catalogos" nombre="catalogos-maestros.xlsx"
        onImportar={async () => setOpciones(await listarTodosCatalogos())}
        ayuda="Exporta el Excel para usar las claves e IDs actuales. Edita las filas o agrega nuevas sin ID. Para desactivar una opción, marca No en Activo." />

      {error && (
        <div className="rounded-xl border border-red-400/40 bg-red-400/10 px-4 py-3 text-sm text-red-300">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-[260px_1fr] gap-6 items-start">
        {/* Selector de cadena */}
        <section className="glass-card rounded-2xl p-3 flex flex-col gap-1 h-fit">
          <BotonGrupo
            activo={grupoActivo === GRUPO_GENERAL_ID}
            onClick={() => cambiarGrupo(GRUPO_GENERAL_ID)}
            etiqueta="General (todas las cadenas)"
            cantidad={CAMPOS_GENERALES.length}
          />
          <div className="my-2 h-px bg-[var(--lg-overlay-border)]" />
          <p className="px-3.5 pb-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--lg-on-surface-variant)]">
            Cadenas
          </p>
          {CADENAS_CATALOGO.map((c) => (
            <BotonGrupo
              key={c.id}
              activo={grupoActivo === c.id}
              onClick={() => cambiarGrupo(c.id)}
              etiqueta={c.nombre}
              cantidad={c.propios.length + c.generales.length}
            />
          ))}
        </section>

        {/* Campos del grupo elegido */}
        <section className="flex flex-col gap-3">
          {cargando ? (
            <>
              <div className="h-14 rounded-2xl animate-pulse" style={{ background: 'var(--lg-skeleton)' }} />
              <div className="h-14 rounded-2xl animate-pulse" style={{ background: 'var(--lg-skeleton)' }} />
              <div className="h-14 rounded-2xl animate-pulse" style={{ background: 'var(--lg-skeleton)' }} />
            </>
          ) : camposDelGrupo.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[var(--lg-overlay-border-strong)] bg-[var(--lg-overlay-soft)] px-4 py-3 text-sm text-[var(--lg-on-surface-variant)]">
              Esta cadena no tiene campos de selección administrables.
            </div>
          ) : (
            camposDelGrupo.map((c) => {
              const abierto = campoAbierto === c.campo;
              const items = opcionesDe(c.campo);
              return (
                <div key={c.campo} className="glass-card rounded-2xl overflow-hidden">
                  <button
                    type="button"
                    onClick={() => {
                      setCampoAbierto(abierto ? null : c.campo);
                      setEditandoId(null);
                      setNuevoValor('');
                    }}
                    className="w-full flex items-center gap-3 px-5 py-4 text-left transition-colors"
                  >
                    <IconChevronDown
                      size={16}
                      className="shrink-0 transition-transform"
                      style={{
                        transform: abierto ? 'rotate(0deg)' : 'rotate(-90deg)',
                        color: 'var(--lg-on-surface-variant)',
                      }}
                    />
                    <span className="flex-1 min-w-0">
                      <span className="block text-sm font-medium text-[var(--lg-on-surface)] truncate">
                        {c.etiqueta}
                      </span>
                      {c.seccion && (
                        <span className="block text-[11px] text-[var(--lg-on-surface-variant)] mt-0.5">
                          {c.seccion}
                        </span>
                      )}
                    </span>
                    {c.esGeneral && (
                      <span
                        className="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide"
                        style={{ background: 'color-mix(in srgb, var(--lg-primary) 12%, transparent)', color: PLANTILLA_ACCENT }}
                        title="Campo compartido: al editarlo cambia en todas las cadenas que lo usan."
                      >
                        General
                      </span>
                    )}
                    <span
                      className="shrink-0 rounded-full px-2 py-0.5 text-[11px]"
                      style={{ background: 'var(--lg-overlay-soft)', color: 'var(--lg-on-surface-variant)' }}
                    >
                      {items.length}
                    </span>
                  </button>

                  {abierto && (
                    <div className="px-5 pb-5 flex flex-col gap-3">
                      <p className="text-xs text-[var(--lg-on-surface-variant)]">
                        Código para la columna Campo del Excel <code>{c.campo}</code>
                      </p>
                      {c.esGeneral && (
                        <p className="text-[11px] text-[var(--lg-on-surface-variant)]">
                          Este campo se comparte entre varias cadenas.
                        </p>
                      )}

                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={nuevoValor}
                          onChange={(e) => setNuevoValor(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') void agregar(c.campo);
                          }}
                          placeholder="Nueva opción..."
                          className={`flex-1 ${inputCls}`}
                        />
                        <button
                          type="button"
                          onClick={() => void agregar(c.campo)}
                          disabled={guardandoNuevo || !nuevoValor.trim()}
                          className="shrink-0 inline-flex items-center gap-1.5 rounded-xl px-4 h-11 text-sm font-semibold text-black transition-opacity disabled:opacity-50"
                          style={{ background: PLANTILLA_ACCENT, color: 'var(--lg-on-primary)' }}
                        >
                          <IconPlus size={16} />
                          Añadir
                        </button>
                      </div>

                      {items.length === 0 ? (
                        <div className="rounded-xl border border-dashed border-[var(--lg-overlay-border-strong)] bg-[var(--lg-overlay-soft)] px-4 py-3 text-sm text-[var(--lg-on-surface-variant)]">
                          Aún no hay opciones en este catálogo. Agrega la primera arriba — mientras
                          esté vacío, el formulario sigue mostrando su lista original.
                        </div>
                      ) : (
                        <div className="flex flex-col gap-2">
                          {items.map((o) => (
                            <div
                              key={o.id}
                              className="flex items-center gap-2 rounded-xl border border-[var(--lg-overlay-border)] px-3.5 py-2.5"
                            >
                              {editandoId === o.id ? (
                                <>
                                  <input
                                    type="text"
                                    value={valorEditado}
                                    onChange={(e) => setValorEditado(e.target.value)}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') void guardarEdicion(o.id);
                                      if (e.key === 'Escape') setEditandoId(null);
                                    }}
                                    autoFocus
                                    className={`flex-1 h-9 px-3 ${inputCls}`}
                                  />
                                  <button
                                    type="button"
                                    onClick={() => void guardarEdicion(o.id)}
                                    disabled={guardandoId === o.id}
                                    className="shrink-0 text-green-400 hover:text-green-300 transition-colors disabled:opacity-50"
                                    aria-label="Guardar"
                                    title="Guardar"
                                  >
                                    <IconCheck size={18} />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setEditandoId(null)}
                                    className="shrink-0 text-[var(--lg-on-surface-variant)] hover:text-[var(--lg-on-surface)] transition-colors"
                                    aria-label="Cancelar"
                                    title="Cancelar"
                                  >
                                    <IconX size={18} />
                                  </button>
                                </>
                              ) : (
                                <>
                                  <span className="flex-1 text-sm text-[var(--lg-on-surface)]">
                                    {o.valor}
                                    {!o.activo && <span className="ml-2 text-xs text-[var(--lg-on-surface-variant)]">Inactiva</span>}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditandoId(o.id);
                                      setValorEditado(o.valor);
                                    }}
                                    className="shrink-0 text-[var(--lg-on-surface-variant)] hover:text-[var(--lg-on-surface)] transition-colors"
                                    aria-label="Editar"
                                    title="Editar"
                                  >
                                    <IconEdit size={16} />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void eliminar(o, c.esGeneral)}
                                    disabled={eliminandoId === o.id}
                                    className="shrink-0 text-[var(--lg-on-surface-variant)] hover:text-red-400 transition-colors disabled:opacity-50"
                                    aria-label={o.activo ? 'Desactivar' : 'Reactivar'}
                                    title={o.activo ? 'Desactivar' : 'Reactivar'}
                                  >
                                    {o.activo ? <IconTrash size={16} /> : <IconCheck size={16} />}
                                  </button>
                                </>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </section>
      </div>
    </div>
  );
}

function BotonGrupo({
  activo,
  onClick,
  etiqueta,
  cantidad,
}: {
  activo: boolean;
  onClick: () => void;
  etiqueta: string;
  cantidad: number;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex items-center justify-between gap-2 rounded-xl px-3.5 py-2.5 text-left text-[13px] font-medium transition-colors"
      style={
        activo
          ? { background: 'color-mix(in srgb, var(--lg-primary) 12%, transparent)', color: PLANTILLA_ACCENT }
          : { color: 'var(--lg-on-surface-variant)' }
      }
    >
      <span className="min-w-0 truncate">{etiqueta}</span>
      <span
        className="shrink-0 rounded-full px-2 py-0.5 text-[11px]"
        style={{ background: 'var(--lg-overlay-soft)', color: 'var(--lg-on-surface-variant)' }}
      >
        {cantidad}
      </span>
    </button>
  );
}
