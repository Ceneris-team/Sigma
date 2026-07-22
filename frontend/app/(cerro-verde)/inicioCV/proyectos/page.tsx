'use client';

import { useEffect, useState } from 'react';
import { IconFolderPlus, IconPencil, IconPlus, IconTrash, IconUsers, IconX } from '@tabler/icons-react';
import {
  actualizarProyectoBasico,
  crearProyectoPrograma,
  eliminarProyectoPrograma,
  listarProyectosPrograma,
  type GuardarProyectoProgramaInput,
  type ProyectoPrograma,
} from '@/modules/proyectos/programa.api';
import {
  asignarPersonalCerroVerde,
  desasignarPersonalCerroVerde,
  listarPersonalCerroVerde,
  type PersonalCerroVerde,
} from '@/modules/proyectos/personal-cerro-verde.api';

const CV_ACCENT = 'rgb(255, 225, 108)';
const PROGRAMA_CODIGO = 'CV';

const ESTADO_LABEL: Record<string, string> = {
  en_planificacion: 'En planificación',
  activo: 'Activo',
  reprogramado: 'Reprogramado',
  completado: 'Completado',
  cerrado: 'Cerrado',
};

interface FormState {
  nombre: string;
  sedeNombre: string;
  fechaInicio: string;
  fechaFin: string;
}

const FORM_VACIO: FormState = { nombre: '', sedeNombre: '', fechaInicio: '', fechaFin: '' };

export default function ProyectosCerroVerdePage() {
  const [proyectos, setProyectos] = useState<ProyectoPrograma[]>([]);
  const [personal, setPersonal] = useState<PersonalCerroVerde[]>([]);
  const [cargando, setCargando] = useState(true);
  const [modalAbierto, setModalAbierto] = useState(false);
  const [proyectoEditando, setProyectoEditando] = useState<ProyectoPrograma | null>(null);
  const [proyectoExpandidoId, setProyectoExpandidoId] = useState<string | null>(null);
  const [eliminandoId, setEliminandoId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // allSettled: si una de las cargas falla (backend reiniciándose, red…), la
  // otra igual se muestra.
  // No hace setCargando(true) síncrono: en el montaje `cargando` ya inicia en
  // true, y en las recargas lo activa `recargarDatos`.
  const cargarDatos = async (sigueActivo: () => boolean = () => true) => {
    const [proyectosRes, personalRes] = await Promise.allSettled([
      listarProyectosPrograma(PROGRAMA_CODIGO),
      listarPersonalCerroVerde(),
    ]);
    if (!sigueActivo()) return;
    setProyectos(proyectosRes.status === 'fulfilled' ? proyectosRes.value : []);
    setPersonal(personalRes.status === 'fulfilled' ? personalRes.value : []);
    setCargando(false);
  };

  useEffect(() => {
    let activo = true;
    void (async () => {
      await cargarDatos(() => activo);
    })();
    return () => {
      activo = false;
    };
  }, []);

  const abrirCrear = () => {
    setProyectoEditando(null);
    setModalAbierto(true);
  };

  const abrirEditar = (p: ProyectoPrograma) => {
    setProyectoEditando(p);
    setModalAbierto(true);
  };

  const recargarDatos = async () => {
    setCargando(true);
    await cargarDatos();
  };

  const alGuardar = async () => {
    setModalAbierto(false);
    setProyectoEditando(null);
    await recargarDatos();
  };

  const eliminar = async (p: ProyectoPrograma) => {
    if (!window.confirm(`¿Eliminar el proyecto "${p.nombre}"? No se borran sus fichas, personal ni equipos asociados, pero dejará de aparecer en los listados.`)) return;
    setEliminandoId(p.id);
    setError(null);
    try {
      await eliminarProyectoPrograma(p.id);
      setProyectos((prev) => prev.filter((x) => x.id !== p.id));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo eliminar el proyecto.');
    } finally {
      setEliminandoId(null);
    }
  };

  return (
    <div className="mx-auto w-full max-w-4xl flex flex-col gap-8">
      {/* Hero */}
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-start gap-4">
          <div
            className="w-14 h-14 rounded-2xl flex items-center justify-center shrink-0"
            style={{
              border: `1px solid rgba(255, 225, 108, 0.45)`,
              color: CV_ACCENT,
              boxShadow: `0 0 24px rgba(255, 225, 108, 0.25)`,
              background: 'rgba(255, 225, 108, 0.06)',
            }}
          >
            <IconFolderPlus size={26} />
          </div>
          <div>
            <h1 className="text-2xl md:text-3xl font-semibold text-[var(--lg-on-surface)] leading-tight">
              Crear proyectos para comenzar a modelar
            </h1>
            <p className="text-sm text-[var(--lg-on-surface-variant)] mt-1">
              Registra los proyectos de Cerro Verde y quedarán disponibles en Fichas de campo.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={abrirCrear}
          className="flex shrink-0 items-center gap-1.5 rounded-xl px-4 h-11 text-sm font-semibold text-black transition-transform hover:-translate-y-0.5"
          style={{ background: CV_ACCENT }}
        >
          <IconPlus size={18} />
          Nuevo proyecto
        </button>
      </div>

      {/* Listado */}
      <section className="glass-card rounded-2xl p-6">
        <label className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--lg-on-surface-variant)] mb-4">
          Proyectos registrados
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
        ) : proyectos.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[var(--lg-overlay-border-strong)] bg-[var(--lg-overlay-soft)] px-4 py-3 text-sm text-[var(--lg-on-surface-variant)]">
            Aún no hay proyectos registrados. Crea el primero con el botón «Nuevo proyecto».
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            {proyectos.map((p) => {
              const expandido = proyectoExpandidoId === p.id;
              return (
                <div
                  key={p.id}
                  className="rounded-xl border border-[var(--lg-overlay-border)] bg-[var(--lg-overlay-soft)] overflow-hidden"
                >
                  <div className="flex items-center justify-between gap-3 px-4 py-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[var(--lg-on-surface)] truncate">{p.nombre}</p>
                      <p className="text-[12px] text-[var(--lg-on-surface-variant)] mt-0.5">
                        {p.sedeNombre} · {p.fechaInicio} → {p.fechaFin} · {ESTADO_LABEL[p.estado] ?? p.estado}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setProyectoExpandidoId(expandido ? null : p.id)}
                        className="flex items-center gap-1.5 rounded-lg border px-3 h-9 text-[12.5px] font-medium transition-colors"
                        style={
                          expandido
                            ? { borderColor: 'rgba(255,225,108,0.5)', color: CV_ACCENT, background: 'rgba(255,225,108,0.08)' }
                            : { borderColor: 'var(--lg-overlay-border)', color: 'var(--lg-on-surface-variant)' }
                        }
                      >
                        <IconUsers size={14} />
                        Personal
                      </button>
                      <button
                        type="button"
                        onClick={() => abrirEditar(p)}
                        className="flex items-center gap-1.5 rounded-lg border border-[var(--lg-overlay-border)] px-3 h-9 text-[12.5px] font-medium text-[var(--lg-on-surface-variant)] hover:text-[var(--lg-on-surface)] hover:border-[rgba(255,225,108,0.4)] transition-colors"
                      >
                        <IconPencil size={14} />
                        Editar
                      </button>
                      <button
                        type="button"
                        onClick={() => void eliminar(p)}
                        disabled={eliminandoId === p.id}
                        className="flex items-center justify-center rounded-lg border border-[var(--lg-overlay-border)] w-9 h-9 text-[var(--lg-on-surface-variant)] hover:text-red-400 hover:border-red-400/40 transition-colors disabled:opacity-50"
                        aria-label="Eliminar proyecto"
                        title="Eliminar"
                      >
                        <IconTrash size={14} />
                      </button>
                    </div>
                  </div>

                  {expandido && (
                    <PersonalProyectoPanel
                      proyectoId={p.id}
                      personal={personal}
                      onCambio={recargarDatos}
                    />
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {modalAbierto && (
        <ProyectoFormModal
          proyecto={proyectoEditando}
          onCerrar={() => {
            setModalAbierto(false);
            setProyectoEditando(null);
          }}
          onGuardado={alGuardar}
        />
      )}
    </div>
  );
}

function ProyectoFormModal({
  proyecto,
  onCerrar,
  onGuardado,
}: {
  proyecto: ProyectoPrograma | null;
  onCerrar: () => void;
  onGuardado: () => void | Promise<void>;
}) {
  const [form, setForm] = useState<FormState>(
    proyecto
      ? {
          nombre: proyecto.nombre,
          sedeNombre: proyecto.sedeNombre,
          fechaInicio: proyecto.fechaInicio,
          fechaFin: proyecto.fechaFin,
        }
      : FORM_VACIO,
  );
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  const esEdicion = proyecto !== null;

  const validar = (): string | null => {
    if (form.nombre.trim().length < 3) return 'El nombre debe tener al menos 3 caracteres.';
    if (form.sedeNombre.trim().length < 2) return 'Escribe la sede (mínimo 2 caracteres).';
    if (!form.fechaInicio) return 'Selecciona la fecha de inicio.';
    if (!form.fechaFin) return 'Selecciona la fecha de cierre.';
    if (form.fechaFin < form.fechaInicio) return 'La fecha de cierre no puede ser anterior a la de inicio.';
    return null;
  };

  const guardar = async () => {
    const mensajeError = validar();
    if (mensajeError) {
      setError(mensajeError);
      return;
    }

    const payload: GuardarProyectoProgramaInput = {
      nombre: form.nombre.trim(),
      sedeNombre: form.sedeNombre.trim(),
      fechaInicio: form.fechaInicio,
      fechaFin: form.fechaFin,
    };

    setGuardando(true);
    setError(null);
    try {
      if (esEdicion && proyecto) {
        await actualizarProyectoBasico(proyecto.id, payload);
      } else {
        await crearProyectoPrograma(PROGRAMA_CODIGO, payload);
      }
      await onGuardado();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar el proyecto.');
    } finally {
      setGuardando(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div
        className="relative z-10 w-full max-w-md rounded-2xl border border-[var(--lg-overlay-border)] p-6"
        style={{
          background: 'var(--lg-surface-container, #1c2426)',
          boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.65)',
        }}
      >
        <h2 className="text-lg font-semibold text-[var(--lg-on-surface)]">
          {esEdicion ? 'Editar proyecto' : 'Nuevo proyecto'}
        </h2>
        <p className="text-[12.5px] text-[var(--lg-on-surface-variant)] mt-1 mb-5">
          {esEdicion
            ? 'Actualiza los datos básicos del proyecto.'
            : 'Se registrará dentro del programa Cerro Verde.'}
        </p>

        <div className="flex flex-col gap-4">
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--lg-on-surface-variant)] mb-1.5">
              Nombre del proyecto
            </label>
            <input
              type="text"
              value={form.nombre}
              onChange={(e) => setForm((f) => ({ ...f, nombre: e.target.value }))}
              placeholder="Ej. Monitoreo Tajo Norte"
              className="w-full rounded-xl bg-[var(--lg-surface-container)] border border-[var(--lg-overlay-border)] px-4 h-11 text-sm text-[var(--lg-on-surface)] outline-none focus:border-[rgba(255,225,108,0.6)] transition-colors"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--lg-on-surface-variant)] mb-1.5">
              Sede
            </label>
            <input
              type="text"
              value={form.sedeNombre}
              onChange={(e) => setForm((f) => ({ ...f, sedeNombre: e.target.value }))}
              placeholder="Ej. Atocongo"
              className="w-full rounded-xl bg-[var(--lg-surface-container)] border border-[var(--lg-overlay-border)] px-4 h-11 text-sm text-[var(--lg-on-surface)] outline-none focus:border-[rgba(255,225,108,0.6)] transition-colors"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--lg-on-surface-variant)] mb-1.5">
                Fecha de inicio
              </label>
              <input
                type="date"
                value={form.fechaInicio}
                onChange={(e) => setForm((f) => ({ ...f, fechaInicio: e.target.value }))}
                className="w-full rounded-xl bg-[var(--lg-surface-container)] border border-[var(--lg-overlay-border)] px-3 h-11 text-sm text-[var(--lg-on-surface)] outline-none focus:border-[rgba(255,225,108,0.6)] transition-colors"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--lg-on-surface-variant)] mb-1.5">
                Fecha de cierre
              </label>
              <input
                type="date"
                value={form.fechaFin}
                onChange={(e) => setForm((f) => ({ ...f, fechaFin: e.target.value }))}
                className="w-full rounded-xl bg-[var(--lg-surface-container)] border border-[var(--lg-overlay-border)] px-3 h-11 text-sm text-[var(--lg-on-surface)] outline-none focus:border-[rgba(255,225,108,0.6)] transition-colors"
              />
            </div>
          </div>

          {error && (
            <p className="text-[12.5px] text-red-400 bg-red-400/10 border border-red-400/20 rounded-lg px-3 py-2">
              {error}
            </p>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 mt-6">
          <button
            type="button"
            onClick={onCerrar}
            disabled={guardando}
            className="rounded-xl px-4 h-10 text-sm font-medium text-[var(--lg-on-surface-variant)] hover:text-[var(--lg-on-surface)] transition-colors disabled:opacity-50"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={() => void guardar()}
            disabled={guardando}
            className="rounded-xl px-4 h-10 text-sm font-semibold text-black transition-opacity disabled:opacity-60"
            style={{ background: CV_ACCENT }}
          >
            {guardando ? 'Guardando…' : esEdicion ? 'Guardar cambios' : 'Crear proyecto'}
          </button>
        </div>
      </div>
    </div>
  );
}

function PersonalProyectoPanel({
  proyectoId,
  personal,
  onCambio,
}: {
  proyectoId: string;
  personal: PersonalCerroVerde[];
  onCambio: () => void | Promise<void>;
}) {
  const [procesandoId, setProcesandoId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const asignados = personal.filter((p) => p.proyectoId === proyectoId);
  const disponibles = personal.filter((p) => !p.proyectoId);

  const asignar = async (personalId: string) => {
    setProcesandoId(personalId);
    setError(null);
    try {
      await asignarPersonalCerroVerde(personalId, proyectoId);
      await onCambio();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo asignar al trabajador.');
    } finally {
      setProcesandoId(null);
    }
  };

  const quitar = async (personalId: string) => {
    setProcesandoId(personalId);
    setError(null);
    try {
      await desasignarPersonalCerroVerde(personalId, proyectoId);
      await onCambio();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo quitar al trabajador.');
    } finally {
      setProcesandoId(null);
    }
  };

  return (
    <div className="border-t border-[var(--lg-overlay-border)] px-4 py-4 flex flex-col gap-4">
      <p className="text-[12px] text-[var(--lg-on-surface-variant)]">
        No todo el personal registrado debe pertenecer a este proyecto — selecciona solo a quienes trabajarán aquí.
      </p>

      <div>
        <label className="block text-[10.5px] font-semibold uppercase tracking-[0.12em] text-[var(--lg-on-surface-variant)] mb-2">
          Asignado ({asignados.length})
        </label>
        {asignados.length === 0 ? (
          <p className="text-[12.5px] text-[var(--lg-on-surface-variant)]">Nadie asignado todavía.</p>
        ) : (
          <div className="flex flex-col gap-1.5">
            {asignados.map((p) => (
              <div
                key={p.id}
                className="flex items-center justify-between gap-2 rounded-lg bg-[var(--lg-overlay-medium)] px-3 py-2"
              >
                <span className="text-[13px] text-[var(--lg-on-surface)] truncate">
                  {p.nombres} {p.apellidos} · <span className="text-[var(--lg-on-surface-variant)]">{p.dni}</span>
                  {p.cargo ? <span className="text-[var(--lg-on-surface-variant)]"> · {p.cargo}</span> : null}
                </span>
                <button
                  type="button"
                  onClick={() => void quitar(p.id)}
                  disabled={procesandoId === p.id}
                  className="shrink-0 text-[var(--lg-on-surface-variant)] hover:text-red-400 transition-colors disabled:opacity-50"
                  aria-label="Quitar del proyecto"
                >
                  <IconX size={16} />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      <div>
        <label className="block text-[10.5px] font-semibold uppercase tracking-[0.12em] text-[var(--lg-on-surface-variant)] mb-2">
          Personal sin proyecto ({disponibles.length})
        </label>
        {disponibles.length === 0 ? (
          <p className="text-[12.5px] text-[var(--lg-on-surface-variant)]">
            No hay personal disponible. Regístralo en la sección «Personal».
          </p>
        ) : (
          <div className="flex flex-col gap-1.5">
            {disponibles.map((p) => (
              <div
                key={p.id}
                className="flex items-center justify-between gap-2 rounded-lg border border-[var(--lg-overlay-border)] px-3 py-2"
              >
                <span className="text-[13px] text-[var(--lg-on-surface)] truncate">
                  {p.nombres} {p.apellidos} · <span className="text-[var(--lg-on-surface-variant)]">{p.dni}</span>
                  {p.cargo ? <span className="text-[var(--lg-on-surface-variant)]"> · {p.cargo}</span> : null}
                </span>
                <button
                  type="button"
                  onClick={() => void asignar(p.id)}
                  disabled={procesandoId === p.id}
                  className="shrink-0 rounded-lg px-2.5 h-7 text-[11.5px] font-semibold text-black disabled:opacity-60"
                  style={{ background: CV_ACCENT }}
                >
                  {procesandoId === p.id ? '…' : 'Asignar'}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {error && (
        <p className="text-[12px] text-red-400 bg-red-400/10 border border-red-400/20 rounded-lg px-3 py-2">
          {error}
        </p>
      )}
    </div>
  );
}
