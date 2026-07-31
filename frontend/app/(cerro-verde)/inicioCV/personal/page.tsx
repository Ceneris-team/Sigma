'use client';

import { useEffect, useState } from 'react';
import { IconTrash, IconUserPlus, IconUsers } from '@tabler/icons-react';
import {
  listarProyectosPrograma,
  type ProyectoPrograma,
} from '@/modules/proyectos/programa.api';
import {
  crearPersonalCerroVerde,
  eliminarPersonalCerroVerde,
  listarPersonalCerroVerde,
  type CrearPersonalCerroVerdeInput,
  type PersonalCerroVerde,
} from '@/modules/proyectos/personal-cerro-verde.api';

const CV_ACCENT = 'rgb(255, 225, 108)';
const PROGRAMA_CODIGO = 'CV';

const FORM_VACIO: CrearPersonalCerroVerdeInput = {
  dni: '',
  nombres: '',
  apellidos: '',
  cargo: '',
  areaNombre: '',
  codSap: '',
  proyectoId: '',
};

export default function PersonalCerroVerdePage() {
  const [personal, setPersonal] = useState<PersonalCerroVerde[]>([]);
  const [proyectos, setProyectos] = useState<ProyectoPrograma[]>([]);
  const [cargando, setCargando] = useState(true);
  const [modalAbierto, setModalAbierto] = useState(false);
  const [eliminandoId, setEliminandoId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const cargarDatos = async () => {
    setCargando(true);
    try {
      const [personalData, proyectosData] = await Promise.all([
        listarPersonalCerroVerde(),
        listarProyectosPrograma(PROGRAMA_CODIGO),
      ]);
      setPersonal(personalData);
      setProyectos(proyectosData);
    } catch {
      setPersonal([]);
      setProyectos([]);
    } finally {
      setCargando(false);
    }
  };

  useEffect(() => {
    let activo = true;
    void (async () => {
      setCargando(true);
      try {
        const [personalData, proyectosData] = await Promise.all([
          listarPersonalCerroVerde(),
          listarProyectosPrograma(PROGRAMA_CODIGO),
        ]);
        if (!activo) return;
        setPersonal(personalData);
        setProyectos(proyectosData);
      } catch {
        if (!activo) return;
        setPersonal([]);
        setProyectos([]);
      } finally {
        if (activo) setCargando(false);
      }
    })();
    return () => {
      activo = false;
    };
  }, []);

  const eliminar = async (p: PersonalCerroVerde) => {
    if (!window.confirm(`¿Eliminar a ${p.nombres} ${p.apellidos}? Podrás volver a registrarlo con el mismo DNI si te equivocas.`)) return;
    setEliminandoId(p.id);
    setError(null);
    try {
      await eliminarPersonalCerroVerde(p.id);
      setPersonal((prev) => prev.filter((x) => x.id !== p.id));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo eliminar el personal.');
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
            <IconUsers size={26} />
          </div>
          <div>
            <h1 className="text-2xl md:text-3xl font-semibold text-[var(--lg-on-surface)] leading-tight">
              Personal
            </h1>
            <p className="text-sm text-[var(--lg-on-surface-variant)] mt-1">
              Registra trabajadores (DNI, puesto, área) y asígnalos a un proyecto de Cerro Verde.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setModalAbierto(true)}
          className="flex shrink-0 items-center gap-1.5 rounded-xl px-4 h-11 text-sm font-semibold text-black transition-transform hover:-translate-y-0.5"
          style={{ background: CV_ACCENT }}
        >
          <IconUserPlus size={18} />
          Nuevo personal
        </button>
      </div>

      {/* Listado */}
      <section className="glass-card rounded-2xl p-6">
        <label className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--lg-on-surface-variant)] mb-4">
          Personal registrado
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
        ) : personal.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[var(--lg-overlay-border-strong)] bg-[var(--lg-overlay-soft)] px-4 py-3 text-sm text-[var(--lg-on-surface-variant)]">
            Aún no hay personal registrado. Crea el primero con el botón «Nuevo personal».
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-[11px] font-semibold uppercase tracking-[0.1em] text-[var(--lg-on-surface-variant)]">
                  <th className="pb-3 pr-3">DNI</th>
                  <th className="pb-3 pr-3">Nombre</th>
                  <th className="pb-3 pr-3">Puesto</th>
                  <th className="pb-3 pr-3">Área</th>
                  <th className="pb-3 pr-3">Código SAP</th>
                  <th className="pb-3 pr-3">Proyecto</th>
                  <th className="pb-3" />
                </tr>
              </thead>
              <tbody>
                {personal.map((p) => (
                  <tr key={p.id} className="border-t border-[var(--lg-overlay-border)]">
                    <td className="py-3 pr-3 text-[var(--lg-on-surface)]">{p.dni}</td>
                    <td className="py-3 pr-3 text-[var(--lg-on-surface)]">
                      {p.nombres} {p.apellidos}
                    </td>
                    <td className="py-3 pr-3 text-[var(--lg-on-surface-variant)]">{p.cargo || '—'}</td>
                    <td className="py-3 pr-3 text-[var(--lg-on-surface-variant)]">{p.areaNombre || '—'}</td>
                    <td className="py-3 pr-3 text-[var(--lg-on-surface-variant)]">{p.codSap || '—'}</td>
                    <td className="py-3 pr-3">
                      {p.proyectoNombre ? (
                        <span
                          className="inline-flex items-center rounded-full px-2.5 py-1 text-[11.5px] font-medium"
                          style={{ background: 'rgba(255, 225, 108, 0.12)', color: CV_ACCENT }}
                        >
                          {p.proyectoNombre}
                        </span>
                      ) : (
                        <span className="text-[var(--lg-on-surface-variant)]">Sin asignar</span>
                      )}
                    </td>
                    <td className="py-3 text-right">
                      <button
                        type="button"
                        onClick={() => void eliminar(p)}
                        disabled={eliminandoId === p.id}
                        className="shrink-0 text-[var(--lg-on-surface-variant)] hover:text-red-400 transition-colors disabled:opacity-50"
                        aria-label="Eliminar personal"
                        title="Eliminar"
                      >
                        <IconTrash size={16} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {modalAbierto && (
        <PersonalFormModal
          proyectos={proyectos}
          onCerrar={() => setModalAbierto(false)}
          onGuardado={async () => {
            setModalAbierto(false);
            await cargarDatos();
          }}
        />
      )}
    </div>
  );
}

function PersonalFormModal({
  proyectos,
  onCerrar,
  onGuardado,
}: {
  proyectos: ProyectoPrograma[];
  onCerrar: () => void;
  onGuardado: () => void | Promise<void>;
}) {
  const [form, setForm] = useState<CrearPersonalCerroVerdeInput>(FORM_VACIO);
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  const validar = (): string | null => {
    if (!/^\d{1,15}$/.test(form.dni.trim())) return 'El DNI debe ser numérico.';
    if (form.nombres.trim().length < 2) return 'Ingresa los nombres.';
    if (form.apellidos.trim().length < 2) return 'Ingresa los apellidos.';
    return null;
  };

  const guardar = async () => {
    const mensajeError = validar();
    if (mensajeError) {
      setError(mensajeError);
      return;
    }

    setGuardando(true);
    setError(null);
    try {
      await crearPersonalCerroVerde({
        dni: form.dni.trim(),
        nombres: form.nombres.trim(),
        apellidos: form.apellidos.trim(),
        cargo: form.cargo?.trim() || undefined,
        areaNombre: form.areaNombre?.trim() || undefined,
        codSap: form.codSap?.trim() || undefined,
        proyectoId: form.proyectoId || undefined,
      });
      await onGuardado();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar el personal.');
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
        <h2 className="text-lg font-semibold text-[var(--lg-on-surface)]">Nuevo personal</h2>
        <p className="text-[12.5px] text-[var(--lg-on-surface-variant)] mt-1 mb-5">
          Si el DNI ya existe, se actualizan sus datos en vez de duplicarlo.
        </p>

        <div className="flex flex-col gap-4">
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--lg-on-surface-variant)] mb-1.5">
              DNI
            </label>
            <input
              type="text"
              inputMode="numeric"
              value={form.dni}
              onChange={(e) => setForm((f) => ({ ...f, dni: e.target.value }))}
              placeholder="Ej. 45678912"
              maxLength={15}
              className="w-full rounded-xl bg-[var(--lg-surface-container)] border border-[var(--lg-overlay-border)] px-4 h-11 text-sm text-[var(--lg-on-surface)] outline-none focus:border-[rgba(255,225,108,0.6)] transition-colors"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--lg-on-surface-variant)] mb-1.5">
                Nombres
              </label>
              <input
                type="text"
                value={form.nombres}
                onChange={(e) => setForm((f) => ({ ...f, nombres: e.target.value }))}
                className="w-full rounded-xl bg-[var(--lg-surface-container)] border border-[var(--lg-overlay-border)] px-3 h-11 text-sm text-[var(--lg-on-surface)] outline-none focus:border-[rgba(255,225,108,0.6)] transition-colors"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--lg-on-surface-variant)] mb-1.5">
                Apellidos
              </label>
              <input
                type="text"
                value={form.apellidos}
                onChange={(e) => setForm((f) => ({ ...f, apellidos: e.target.value }))}
                className="w-full rounded-xl bg-[var(--lg-surface-container)] border border-[var(--lg-overlay-border)] px-3 h-11 text-sm text-[var(--lg-on-surface)] outline-none focus:border-[rgba(255,225,108,0.6)] transition-colors"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--lg-on-surface-variant)] mb-1.5">
                Puesto
              </label>
              <input
                type="text"
                value={form.cargo}
                onChange={(e) => setForm((f) => ({ ...f, cargo: e.target.value }))}
                placeholder="Ej. Monitorista"
                className="w-full rounded-xl bg-[var(--lg-surface-container)] border border-[var(--lg-overlay-border)] px-3 h-11 text-sm text-[var(--lg-on-surface)] outline-none focus:border-[rgba(255,225,108,0.6)] transition-colors"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--lg-on-surface-variant)] mb-1.5">
                Área
              </label>
              <input
                type="text"
                value={form.areaNombre}
                onChange={(e) => setForm((f) => ({ ...f, areaNombre: e.target.value }))}
                placeholder="Ej. Higiene Ocupacional"
                className="w-full rounded-xl bg-[var(--lg-surface-container)] border border-[var(--lg-overlay-border)] px-3 h-11 text-sm text-[var(--lg-on-surface)] outline-none focus:border-[rgba(255,225,108,0.6)] transition-colors"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--lg-on-surface-variant)] mb-1.5">
              Código SAP
            </label>
            <input
              type="text"
              value={form.codSap}
              onChange={(e) => setForm((f) => ({ ...f, codSap: e.target.value }))}
              placeholder="Ej. 67306"
              className="w-full rounded-xl bg-[var(--lg-surface-container)] border border-[var(--lg-overlay-border)] px-3 h-11 text-sm text-[var(--lg-on-surface)] outline-none focus:border-[rgba(255,225,108,0.6)] transition-colors"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--lg-on-surface-variant)] mb-1.5">
              Proyecto (opcional)
            </label>
            <div className="relative">
              <select
                value={form.proyectoId}
                onChange={(e) => setForm((f) => ({ ...f, proyectoId: e.target.value }))}
                className="w-full appearance-none rounded-xl bg-[var(--lg-surface-container)] border border-[var(--lg-overlay-border)] px-4 h-11 text-sm text-[var(--lg-on-surface)] outline-none focus:border-[rgba(255,225,108,0.6)] transition-colors"
              >
                <option value="">— Sin asignar —</option>
                {proyectos.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nombre}
                  </option>
                ))}
              </select>
              <span className="material-symbols-outlined pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[var(--lg-on-surface-variant)]">
                expand_more
              </span>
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
            {guardando ? 'Guardando…' : 'Crear personal'}
          </button>
        </div>
      </div>
    </div>
  );
}
