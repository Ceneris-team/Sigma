'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { IconArrowsLeftRight, IconRefresh, IconSearch, IconX } from '@tabler/icons-react';

import { getErrorMessage } from '@/lib/api';
import { HibridoDuracionModal } from './HibridoDuracionModal';
import {
  cambiarHibrido,
  fetchEquipoTrabajo,
  formatearAsignacionHibrido,
  formatearDuracionHibrido,
  type MiembroEquipo,
  type UnidadDuracionHibrido,
} from '@/modules/fichas-plantilla/equipo-trabajo.api';
import { rolComplementario } from '@/modules/roles/hibrido';
import {
  HIBRIDO_VISUAL,
  ROLES_VISUAL,
  colorDeRol,
  estiloBadgeRol,
  visualDeRol,
} from '@/modules/roles/roles-colores';

const ROL_MONITORISTA = 'monitorista';
const ROL_GABINETE = 'gabinete';

/** Columna en la que se muestra ahora mismo: el rol complementario mientras el
 *  híbrido está activo (está trabajando ahí, no en el suyo), o el propio si no. */
function rolEfectivoColumna(m: MiembroEquipo): string {
  return m.hibrido ? (rolComplementario(m.rolDb) ?? m.rolDb) : m.rolDb;
}

/** Roles que NO son de las dos columnas: líder, supervisor, administradores. */
const ROLES_COLUMNAS = [ROL_MONITORISTA, ROL_GABINETE];

function iniciales(m: MiembroEquipo): string {
  return `${m.nombres[0] ?? ''}${m.apellidos[0] ?? ''}`.toUpperCase() || '?';
}

/** Tarjeta de una persona dentro de una de las dos columnas. */
function MiembroCard({
  miembro,
  rolColumna,
  modoHibridos,
  guardando,
  onToggleHibrido,
}: {
  miembro: MiembroEquipo;
  rolColumna: string;
  modoHibridos: boolean;
  guardando: boolean;
  onToggleHibrido: (m: MiembroEquipo) => void;
}) {
  const color = colorDeRol(rolColumna);

  return (
    <div
      className="flex items-center gap-3 rounded-xl border p-3 transition-all duration-300"
      style={{
        borderColor: miembro.hibrido ? `${HIBRIDO_VISUAL.color}66` : `${color}33`,
        background: miembro.hibrido
          ? `linear-gradient(120deg, ${color}14, ${HIBRIDO_VISUAL.color}14)`
          : `${color}0D`,
        opacity: miembro.activo ? 1 : 0.55,
      }}
    >
      <span
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[12px] font-bold"
        style={{ background: `${color}26`, color, border: `1px solid ${color}59` }}
      >
        {iniciales(miembro)}
      </span>

      <div className="min-w-0 flex-1">
        <p className="truncate text-[13px] font-medium text-[var(--lg-on-surface)]">{miembro.nombre}</p>
        <p className="truncate text-[11px] text-[var(--lg-on-surface-variant)]">{miembro.email}</p>
        {/* La condición de híbrido se lee bajo el nombre, en verde pasto: la
            persona se movió a ESTA columna porque está prestada — la marca
            dice de dónde viene, para no perder de vista su rol de siempre. */}
        {miembro.hibrido && (
          <span
            className="mt-1 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide"
            style={{
              color: HIBRIDO_VISUAL.color,
              background: `${HIBRIDO_VISUAL.color}1F`,
              border: `1px solid ${HIBRIDO_VISUAL.color}59`,
            }}
            title={`Antes: ${visualDeRol(miembro.rolDb).etiqueta} — trabaja aquí temporalmente`}
          >
            <span className="material-symbols-outlined text-[13px]">{HIBRIDO_VISUAL.icono}</span>
            Antes {visualDeRol(miembro.rolDb).etiqueta}
          </span>
        )}
      </div>

      {modoHibridos && miembro.puedeSerHibrido && (
        <button
          type="button"
          role="switch"
          aria-checked={miembro.hibrido}
          aria-label={`Reasignación temporal de ${miembro.nombre}`}
          disabled={guardando}
          onClick={() => onToggleHibrido(miembro)}
          className="relative h-6 w-11 shrink-0 rounded-full transition-colors duration-300 disabled:opacity-50"
          style={{
            background: miembro.hibrido ? HIBRIDO_VISUAL.color : 'var(--lg-overlay-medium)',
            boxShadow: miembro.hibrido ? `0 0 12px ${HIBRIDO_VISUAL.color}66` : undefined,
          }}
        >
          <span
            className="absolute top-0.5 h-5 w-5 rounded-full bg-white transition-all duration-300"
            style={{ left: miembro.hibrido ? '1.375rem' : '0.125rem' }}
          />
        </button>
      )}
    </div>
  );
}

/**
 * Ficha de un híbrido en la lista del centro: además del nombre lleva la
 * trazabilidad de la asignación — quién lo puso en híbrido y cuándo —, que es
 * lo que permite reclamar una decisión que cambia en qué bandejas trabaja la
 * persona. Los datos vienen de la BD (`usuarios.hibrido_asignado_por/_en`), así
 * que sobreviven al refresco y a cerrar sesión.
 */
function HibridoCard({ miembro }: { miembro: MiembroEquipo }) {
  const rolActual = rolEfectivoColumna(miembro);
  const color = colorDeRol(rolActual);
  const fecha = formatearAsignacionHibrido(miembro.hibridoAsignadoEn);
  const vencimiento = formatearAsignacionHibrido(miembro.hibridoExpiraEn);
  const duracion = formatearDuracionHibrido(miembro.hibridoDuracionCantidad, miembro.hibridoDuracionUnidad);

  return (
    <li
      className="flex flex-col gap-1.5 rounded-xl border p-2.5"
      style={{
        borderColor: `${HIBRIDO_VISUAL.color}40`,
        background: `linear-gradient(120deg, ${color}12, ${HIBRIDO_VISUAL.color}12)`,
      }}
    >
      <div className="flex items-center gap-2">
        <span
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[10px] font-bold"
          style={{ background: `${color}26`, color, border: `1px solid ${color}59` }}
        >
          {iniciales(miembro)}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[12px] font-medium text-[var(--lg-on-surface)]">{miembro.nombre}</p>
          <p className="flex items-center gap-1 truncate text-[10px]">
            <span className="text-[var(--lg-on-surface-variant)] line-through decoration-1">
              {visualDeRol(miembro.rolDb).etiqueta}
            </span>
            <span style={{ color }}>→ {visualDeRol(rolActual).etiqueta}</span>
          </p>
        </div>
      </div>

      <div
        className="flex flex-col gap-0.5 border-t pt-1.5"
        style={{ borderColor: `${HIBRIDO_VISUAL.color}26` }}
      >
        <span className="flex items-start gap-1 text-[10px] leading-snug text-[var(--lg-on-surface-variant)]">
          <span className="material-symbols-outlined shrink-0 text-[12px]">person_check</span>
          {/* Sin nombre = la cuenta que lo asignó se eliminó (la FK es ON DELETE
              SET NULL); sin fecha = quedó marcado antes de que se registrara. */}
          <span className="min-w-0 break-words">
            {miembro.hibridoAsignadoPorNombre ?? 'Asignación anterior al registro'}
          </span>
        </span>
        {fecha && (
          <span className="flex items-center gap-1 text-[10px] text-[var(--lg-on-surface-variant)]">
            <span className="material-symbols-outlined shrink-0 text-[12px]">schedule</span>
            {fecha}
            {duracion && <span className="opacity-70">· {duracion}</span>}
          </span>
        )}
        {vencimiento && (
          <span
            className="flex items-center gap-1 text-[10px] font-medium"
            style={{ color: HIBRIDO_VISUAL.color }}
          >
            <span className="material-symbols-outlined shrink-0 text-[12px]">event_upcoming</span>
            Vence {vencimiento}
          </span>
        )}
      </div>
    </li>
  );
}

/** Columna de un rol (monitoristas a la izquierda, gabinetistas a la derecha). */
function ColumnaRol({
  rol,
  titulo,
  miembros,
  modoHibridos,
  guardandoId,
  onToggleHibrido,
}: {
  rol: string;
  titulo: string;
  miembros: MiembroEquipo[];
  modoHibridos: boolean;
  guardandoId: string | null;
  onToggleHibrido: (m: MiembroEquipo) => void;
}) {
  const color = colorDeRol(rol);
  const visual = visualDeRol(rol);

  return (
    <section
      className="flex min-w-0 flex-1 flex-col gap-3 rounded-2xl border p-4"
      style={{ borderColor: `${color}40`, background: `${color}08` }}
    >
      <header className="flex items-center gap-3">
        <span
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
          style={{ background: `${color}1F`, color, border: `1px solid ${color}59` }}
        >
          <span className="material-symbols-outlined text-[20px]">{visual.icono}</span>
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-semibold" style={{ color }}>
            {titulo}
          </h3>
          <p className="text-[11px] text-[var(--lg-on-surface-variant)]">
            {miembros.length} {miembros.length === 1 ? 'persona' : 'personas'}
          </p>
        </div>
      </header>

      <div className="flex flex-col gap-2">
        {miembros.length === 0 ? (
          <p className="rounded-xl border border-dashed border-[var(--lg-overlay-border-strong)] px-3 py-6 text-center text-[12px] text-[var(--lg-on-surface-variant)]">
            Nadie con este rol todavía.
          </p>
        ) : (
          miembros.map((m) => (
            <MiembroCard
              key={`${rol}-${m.id}`}
              miembro={m}
              rolColumna={rol}
              modoHibridos={modoHibridos}
              guardando={guardandoId === m.id}
              onToggleHibrido={onToggleHibrido}
            />
          ))
        )}
      </div>
    </section>
  );
}

export function EquipoTrabajoPanel() {
  const [miembros, setMiembros] = useState<MiembroEquipo[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [modoHibridos, setModoHibridos] = useState(false);
  const [guardandoId, setGuardandoId] = useState<string | null>(null);
  const [busqueda, setBusqueda] = useState('');
  // Persona pendiente de confirmar duración en el modal — solo se llena al
  // ENCENDER el interruptor de alguien. Apagarlo no pasa por aquí.
  const [candidatoHibrido, setCandidatoHibrido] = useState<MiembroEquipo | null>(null);

  // `recarga` es el disparador del botón "Actualizar": el fetch vive dentro del
  // efecto (mismo patrón que los demás paneles de CV) para que la carga se
  // cancele sola si el componente se desmonta a mitad.
  const [recarga, setRecarga] = useState(0);

  useEffect(() => {
    let vivo = true;
    fetchEquipoTrabajo()
      .then((data) => {
        if (!vivo) return;
        setMiembros(data);
        setError(null);
        // Si ya hay alguien marcado como híbrido, el modo arranca desplegado:
        // si no, la pantalla escondería un estado que sí está activo en la base.
        setModoHibridos((activo) => activo || data.some((m) => m.hibrido));
      })
      .catch((e) => {
        if (vivo) setError(getErrorMessage(e, 'No se pudo cargar el equipo de trabajo.'));
      })
      .finally(() => {
        if (vivo) setCargando(false);
      });
    return () => {
      vivo = false;
    };
  }, [recarga]);

  const recargar = () => {
    setCargando(true);
    setError(null);
    setRecarga((n) => n + 1);
  };

  const q = busqueda.trim().toLowerCase();
  const coincide = useCallback(
    (m: MiembroEquipo) => !q || m.nombre.toLowerCase().includes(q) || m.email.toLowerCase().includes(q),
    [q],
  );

  // Cada persona aparece UNA sola vez, en la columna del rol con el que
  // trabaja AHORA: la suya, o la del complementario si está prestada en modo
  // híbrido — por eso alguien puede "cruzar" de columna al activarse.
  const porRol = useCallback(
    (rol: string) => miembros.filter((m) => rolEfectivoColumna(m) === rol && coincide(m)),
    [miembros, coincide],
  );

  const monitoristas = useMemo(() => porRol(ROL_MONITORISTA), [porRol]);
  const gabinetistas = useMemo(() => porRol(ROL_GABINETE), [porRol]);
  // La lista del centro NO se filtra con el buscador: es el registro de quién
  // está en híbrido, y esconder filas al escribir haría dudar de si alguien
  // dejó de serlo. El más reciente arriba.
  const hibridos = useMemo(
    () =>
      miembros
        .filter((m) => m.hibrido)
        .sort((a, b) => (b.hibridoAsignadoEn ?? '').localeCompare(a.hibridoAsignadoEn ?? '')),
    [miembros],
  );
  const otros = useMemo(
    () => miembros.filter((m) => !ROLES_COLUMNAS.includes(m.rolDb) && coincide(m)),
    [miembros, coincide],
  );

  // Apagar es inmediato. Encender pide primero la duración: abre el modal en
  // vez de llamar a la API, y es `confirmarActivarHibrido` quien la llama.
  const alternarHibrido = async (m: MiembroEquipo) => {
    if (!m.hibrido) {
      setCandidatoHibrido(m);
      return;
    }
    setGuardandoId(m.id);
    setError(null);
    try {
      const actualizado = await cambiarHibrido(m.id, false);
      setMiembros((prev) => prev.map((x) => (x.id === actualizado.id ? actualizado : x)));
    } catch (e) {
      setError(getErrorMessage(e, 'No se pudo cambiar el modo híbrido.'));
    } finally {
      setGuardandoId(null);
    }
  };

  const confirmarActivarHibrido = async (cantidad: number, unidad: UnidadDuracionHibrido) => {
    const m = candidatoHibrido;
    if (!m) return;
    setGuardandoId(m.id);
    setError(null);
    try {
      const actualizado = await cambiarHibrido(m.id, true, { cantidad, unidad });
      setMiembros((prev) => prev.map((x) => (x.id === actualizado.id ? actualizado : x)));
      setCandidatoHibrido(null);
    } catch (e) {
      setError(getErrorMessage(e, 'No se pudo activar el modo híbrido.'));
    } finally {
      setGuardandoId(null);
    }
  };

  if (cargando) {
    return (
      <div className="h-64 w-full animate-pulse rounded-2xl" style={{ background: 'var(--lg-skeleton)' }} />
    );
  }

  return (
    <div className="flex w-full flex-col gap-5">
      {error && (
        <div className="rounded-xl border border-red-400/40 bg-red-400/10 px-4 py-3 text-sm text-red-300">
          {error}
        </div>
      )}

      {/* Buscador + recarga */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative">
          <IconSearch
            size={15}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--lg-on-surface-variant)]"
          />
          <input
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            placeholder="Buscar persona..."
            className="h-10 w-56 rounded-xl border border-[var(--lg-overlay-border)] bg-[var(--lg-surface-container)] pl-9 pr-8 text-[13px] text-[var(--lg-on-surface)] outline-none placeholder:text-[var(--lg-on-surface-variant)]"
          />
          {busqueda && (
            <button
              type="button"
              onClick={() => setBusqueda('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--lg-on-surface-variant)] hover:text-[var(--lg-on-surface)]"
              aria-label="Limpiar búsqueda"
            >
              <IconX size={14} />
            </button>
          )}
        </div>
        <button
          type="button"
          onClick={recargar}
          className="flex h-10 items-center gap-2 rounded-xl border border-[var(--lg-overlay-border)] px-3 text-[13px] text-[var(--lg-on-surface-variant)] transition-colors hover:text-[var(--lg-on-surface)]"
        >
          <IconRefresh size={15} />
          Actualizar
        </button>
      </div>

      {/* Dos columnas + eje central de híbridos */}
      <div className="flex flex-col items-stretch gap-4 lg:flex-row">
        <ColumnaRol
          rol={ROL_MONITORISTA}
          titulo="Monitoristas"
          miembros={monitoristas}
          modoHibridos={modoHibridos}
          guardandoId={guardandoId}
          onToggleHibrido={(m) => void alternarHibrido(m)}
        />

        {/* Eje central: el modo híbrido y quiénes lo tienen, en un solo bloque */}
        <div className="flex shrink-0 flex-col items-stretch justify-center gap-3 lg:w-[250px]">
          <span
            className="hidden w-px flex-1 lg:block"
            style={{
              background: `linear-gradient(to bottom, transparent, ${HIBRIDO_VISUAL.color}55, transparent)`,
            }}
          />
          {/* Un solo contenedor: el interruptor del modo y la lista de quiénes
              están en híbrido son la misma unidad — el estado y su consecuencia
              se leen sin saltar entre tarjetas. */}
          <div
            className="overflow-hidden rounded-2xl border transition-all duration-300"
            style={{
              borderColor: modoHibridos ? HIBRIDO_VISUAL.color : 'var(--lg-overlay-border-strong)',
              background: modoHibridos ? `${HIBRIDO_VISUAL.color}14` : 'var(--lg-overlay-soft)',
              boxShadow: modoHibridos ? `0 8px 24px ${HIBRIDO_VISUAL.color}26` : undefined,
            }}
          >
            <button
              type="button"
              onClick={() => setModoHibridos((v) => !v)}
              aria-pressed={modoHibridos}
              className="flex w-full flex-col items-center gap-1.5 px-4 py-4 text-center transition-colors duration-300 hover:bg-[var(--lg-overlay-soft)]"
            >
              <span
                className="flex h-10 w-10 items-center justify-center rounded-full"
                style={{
                  background: modoHibridos ? `${HIBRIDO_VISUAL.color}26` : 'var(--lg-overlay-medium)',
                  color: modoHibridos ? HIBRIDO_VISUAL.color : 'var(--lg-on-surface-variant)',
                }}
              >
                <IconArrowsLeftRight size={20} />
              </span>
              <span
                className="text-[13px] font-semibold"
                style={{ color: modoHibridos ? HIBRIDO_VISUAL.color : 'var(--lg-on-surface)' }}
              >
                {modoHibridos ? 'Reasignaciones activas' : 'Reasignar temporalmente'}
              </span>
              <span className="text-[11px] leading-snug text-[var(--lg-on-surface-variant)]">
                {modoHibridos
                  ? 'Enciende a qué monitoristas quieres pasar a gabinete por un tiempo.'
                  : 'Pasa temporalmente a un monitorista a trabajar como gabinetista.'}
              </span>
              {hibridos.length > 0 && (
                <span
                  className="mt-1 rounded-full px-2 py-0.5 text-[11px] font-bold"
                  style={{ background: `${HIBRIDO_VISUAL.color}26`, color: HIBRIDO_VISUAL.color }}
                >
                  {hibridos.length} híbrido{hibridos.length === 1 ? '' : 's'}
                </span>
              )}
            </button>

            {/* Lista de híbridos vigentes con su trazabilidad */}
            {modoHibridos && (
              <section
                className="border-t p-3"
                style={{
                  borderColor: `${HIBRIDO_VISUAL.color}33`,
                  background: `${HIBRIDO_VISUAL.color}0A`,
                }}
              >
                <h3
                  className="mb-2 text-[11px] font-semibold uppercase tracking-wider"
                  style={{ color: HIBRIDO_VISUAL.color }}
                >
                  En híbrido
                </h3>
                {hibridos.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-[var(--lg-overlay-border-strong)] px-2 py-4 text-center text-[11px] leading-snug text-[var(--lg-on-surface-variant)]">
                    Todavía nadie. Activa el interruptor de un monitorista en la columna de la
                    izquierda y aparecerá reasignado aquí.
                  </p>
                ) : (
                  <ul className="flex flex-col gap-2">
                    {hibridos.map((m) => (
                      <HibridoCard key={`hibrido-${m.id}`} miembro={m} />
                    ))}
                  </ul>
                )}
              </section>
            )}
          </div>

          <span
            className="hidden w-px flex-1 lg:block"
            style={{
              background: `linear-gradient(to top, transparent, ${HIBRIDO_VISUAL.color}55, transparent)`,
            }}
          />
        </div>

        <ColumnaRol
          rol={ROL_GABINETE}
          titulo="Gabinetistas"
          miembros={gabinetistas}
          modoHibridos={modoHibridos}
          guardandoId={guardandoId}
          onToggleHibrido={(m) => void alternarHibrido(m)}
        />
      </div>

      {modoHibridos && (
        <p className="rounded-xl border border-[var(--lg-overlay-border)] bg-[var(--lg-overlay-soft)] px-4 py-3 text-[12px] leading-relaxed text-[var(--lg-on-surface-variant)]">
          Al encender a un monitorista, deja en pausa su rol de campo y pasa a trabajar solo con las
          pestañas y bandejas de gabinete hasta que se apague — a mano o porque venció el plazo
          elegido. Los gabinetistas no tienen este interruptor: por ahora la reasignación solo va en
          ese sentido. El cambio se aplica en cuanto la persona recarga su pantalla — no necesita
          volver a iniciar sesión.
        </p>
      )}

      {/* Resto del equipo: los roles que no llenan ni revisan fichas en columnas */}
      {otros.length > 0 && (
        <section className="glass-card rounded-2xl p-5">
          <h3 className="mb-3 text-sm font-semibold text-[var(--lg-on-surface)]">Resto del equipo</h3>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {otros.map((m) => (
              <div
                key={m.id}
                className="flex items-center gap-3 rounded-xl border p-3"
                style={{
                  borderColor: `${colorDeRol(m.rolDb)}33`,
                  background: `${colorDeRol(m.rolDb)}0D`,
                }}
              >
                <span
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[12px] font-bold"
                  style={{
                    background: `${colorDeRol(m.rolDb)}26`,
                    color: colorDeRol(m.rolDb),
                    border: `1px solid ${colorDeRol(m.rolDb)}59`,
                  }}
                >
                  {iniciales(m)}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] font-medium text-[var(--lg-on-surface)]">{m.nombre}</p>
                  <p className="truncate text-[11px] text-[var(--lg-on-surface-variant)]">{m.email}</p>
                </div>
                <span
                  className="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold"
                  style={estiloBadgeRol(m.rolDb)}
                >
                  {visualDeRol(m.rolDb).etiqueta}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Leyenda: todos los roles del sistema con su color */}
      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-[var(--lg-overlay-border)] bg-[var(--lg-overlay-soft)] px-4 py-3">
        <span className="mr-1 text-[11px] font-semibold uppercase tracking-wider text-[var(--lg-on-surface-variant)]">
          Colores por rol
        </span>
        {Object.entries(ROLES_VISUAL).map(([rol, visual]) => (
          <span
            key={rol}
            className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium"
            style={estiloBadgeRol(rol)}
          >
            <span className="h-2 w-2 rounded-full" style={{ background: visual.color }} />
            {visual.etiqueta}
          </span>
        ))}
        <span
          className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium"
          style={{
            color: HIBRIDO_VISUAL.color,
            background: `${HIBRIDO_VISUAL.color}1A`,
            border: `1px solid ${HIBRIDO_VISUAL.color}4D`,
          }}
        >
          <span className="h-2 w-2 rounded-full" style={{ background: HIBRIDO_VISUAL.color }} />
          {HIBRIDO_VISUAL.etiqueta}
        </span>
      </div>

      <HibridoDuracionModal
        abierto={candidatoHibrido !== null}
        nombrePersona={candidatoHibrido?.nombre ?? ''}
        rolDestino={
          candidatoHibrido
            ? visualDeRol(rolComplementario(candidatoHibrido.rolDb) ?? candidatoHibrido.rolDb).etiqueta
            : ''
        }
        guardando={guardandoId === candidatoHibrido?.id}
        onCancelar={() => setCandidatoHibrido(null)}
        onConfirmar={(cantidad, unidad) => void confirmarActivarHibrido(cantidad, unidad)}
      />
    </div>
  );
}
