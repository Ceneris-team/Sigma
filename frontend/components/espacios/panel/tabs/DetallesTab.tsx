'use client';

import { useEffect, useRef, useState } from 'react';
import { getErrorMessage } from '@/lib/api';
import { MODULO_LABEL, MODULOS_DISPONIBLES } from '@/modules/espacios/constants';
import { useEspacioContext } from '@/modules/espacios/EspacioContext';
import { useUsuariosEspacio } from '@/modules/espacios/hooks';
import type { ModuloEspacioId } from '@/modules/espacios/types';
import { GlassButton } from '../../ui/GlassButton';
import { GlassCard } from '../../ui/GlassCard';

const TOAST_DURATION_MS = 3000;

type Toast = { type: 'success' | 'error'; message: string };

export function DetallesTab() {
  const { espacio, actualizar } = useEspacioContext();
  const { usuarios: usuariosEspacio } = useUsuariosEspacio(espacio.id);

  const [nombre, setNombre] = useState(espacio.nombre);
  const [codigo, setCodigo] = useState(espacio.codigo);
  const [editandoNombre, setEditandoNombre] = useState(false);
  const [editandoCodigo, setEditandoCodigo] = useState(false);
  const nombreInputRef = useRef<HTMLInputElement>(null);
  const codigoInputRef = useRef<HTMLInputElement>(null);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<Toast | null>(null);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), TOAST_DURATION_MS);
    return () => clearTimeout(timer);
  }, [toast]);

  const lideres = usuariosEspacio.filter((u) => u.rol === 'lider');
  const modulosActivos = MODULOS_DISPONIBLES.filter((m) => espacio.modulos.includes(m.id));
  const modulosDisponibles = MODULOS_DISPONIBLES.filter((m) => !espacio.modulos.includes(m.id));

  async function toggleModulo(id: ModuloEspacioId) {
    const modulos = espacio.modulos.includes(id)
      ? espacio.modulos.filter((m) => m !== id)
      : [...espacio.modulos, id];
    try {
      await actualizar({ modulos });
    } catch (err) {
      // El backend explica qué dependencia lo impide (422).
      setToast({ type: 'error', message: getErrorMessage(err, 'No se pudo cambiar el módulo') });
    }
  }

  async function handleGuardar() {
    setSaving(true);
    try {
      await actualizar({ nombre: nombre.trim(), codigo: codigo.trim() });
      setEditandoNombre(false);
      setEditandoCodigo(false);
      setToast({ type: 'success', message: 'Cambios aplicados correctamente' });
    } catch (err) {
      setToast({ type: 'error', message: getErrorMessage(err, 'No se pudieron guardar los cambios') });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="max-w-3xl mx-auto px-6 md:px-8">
      <header className="mb-8 flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-[var(--lg-primary)] mb-1 tracking-widest uppercase">
            {espacio.nombre}
          </p>
          <h2 className="text-4xl font-bold text-[var(--lg-on-surface)] neon-text-glow leading-none">
            Detalles del Proyecto
          </h2>
        </div>
      </header>

      <div className="flex flex-col gap-10">
          <GlassCard className="flex-1">
            <h3 className="text-lg font-medium text-[var(--lg-on-surface)] mb-6 border-b border-[var(--lg-outline-variant)] pb-4">
              Información General
            </h3>
            <div className="space-y-7">
              <div>
                <label className="text-xs font-medium text-[var(--lg-on-surface-variant)] block mb-1">
                  Nombre del Proyecto
                </label>
                <div className="flex items-center gap-2">
                  <input
                    ref={nombreInputRef}
                    value={nombre}
                    onChange={(e) => setNombre(e.target.value)}
                    readOnly={!editandoNombre}
                    className={`w-full text-[var(--lg-on-surface)] font-medium bg-[var(--lg-surface-container-high)] border border-[var(--lg-outline-variant)] rounded-lg px-3 py-2 focus:outline-none focus:border-[var(--lg-primary)] ${
                      editandoNombre ? '' : 'cursor-default opacity-80'
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setNombre(espacio.nombre);
                      setEditandoNombre(true);
                      setTimeout(() => nombreInputRef.current?.focus(), 0);
                    }}
                    className="shrink-0 flex items-center justify-center w-9 h-9 rounded-lg border border-[var(--lg-outline-variant)] text-[var(--lg-on-surface-variant)] hover:text-[var(--lg-primary)] hover:border-[var(--lg-primary)]/50 transition-colors"
                    aria-label="Editar nombre del proyecto"
                  >
                    <span className="material-symbols-outlined text-[18px]">edit</span>
                  </button>
                </div>
              </div>
              <div>
                <label className="text-xs font-medium text-[var(--lg-on-surface-variant)] block mb-1">
                  Código de Proyecto
                </label>
                <div className="flex items-center gap-2">
                  <input
                    ref={codigoInputRef}
                    value={codigo}
                    onChange={(e) => setCodigo(e.target.value)}
                    readOnly={!editandoCodigo}
                    className={`w-full text-[var(--lg-primary)] font-medium bg-[var(--lg-surface-container-high)] border border-[var(--lg-outline-variant)] rounded-lg px-3 py-2 focus:outline-none focus:border-[var(--lg-primary)] ${
                      editandoCodigo ? '' : 'cursor-default opacity-80'
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setCodigo(espacio.codigo);
                      setEditandoCodigo(true);
                      setTimeout(() => codigoInputRef.current?.focus(), 0);
                    }}
                    className="shrink-0 flex items-center justify-center w-9 h-9 rounded-lg border border-[var(--lg-outline-variant)] text-[var(--lg-on-surface-variant)] hover:text-[var(--lg-primary)] hover:border-[var(--lg-primary)]/50 transition-colors"
                    aria-label="Editar código de proyecto"
                  >
                    <span className="material-symbols-outlined text-[18px]">edit</span>
                  </button>
                </div>
              </div>
              <div>
                <label className="text-xs font-medium text-[var(--lg-on-surface-variant)] block mb-1">
                  Responsable Principal
                </label>
                {lideres.length === 0 ? (
                  <div className="flex items-center gap-3 bg-[var(--lg-surface-container-high)] border border-[var(--lg-outline-variant)] rounded-lg px-3 py-2">
                    <div className="w-8 h-8 rounded-full bg-[var(--lg-surface-container-highest)] flex items-center justify-center text-[var(--lg-primary)] font-bold text-sm">
                      —
                    </div>
                    <span className="text-[var(--lg-on-surface)]">Sin asignar</span>
                  </div>
                ) : (
                  <div className="flex flex-col gap-2">
                    {lideres.map((lider) => (
                      <div
                        key={lider.id}
                        className="flex items-center gap-3 bg-[var(--lg-surface-container-high)] border border-[var(--lg-outline-variant)] rounded-lg px-3 py-2"
                      >
                        <div className="w-8 h-8 rounded-full bg-[var(--lg-surface-container-highest)] flex items-center justify-center text-[var(--lg-primary)] font-bold text-sm">
                          {lider.nombre.slice(0, 2).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <p className="text-[var(--lg-on-surface)] leading-tight truncate">{lider.nombre}</p>
                          <p className="text-xs text-[var(--lg-on-surface-variant)] truncate">{lider.email}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              {espacio.ubicacion && (
                <div>
                  <label className="text-xs font-medium text-[var(--lg-on-surface-variant)] block mb-1">
                    Ubicación
                  </label>
                  <div className="text-[var(--lg-on-surface)] flex items-center gap-2 bg-[var(--lg-surface-container-high)] border border-[var(--lg-outline-variant)] rounded-lg px-3 py-2">
                    <span className="material-symbols-outlined text-[var(--lg-primary)] text-sm">location_on</span>
                    {espacio.ubicacion}
                  </div>
                </div>
              )}
            </div>
            <div className="mt-8 pt-6 border-t border-[var(--lg-outline-variant)] flex justify-end">
              <GlassButton type="button" onClick={handleGuardar} disabled={saving}>
                {saving ? 'Guardando…' : 'Guardar cambios'}
              </GlassButton>
            </div>
          </GlassCard>

          <GlassCard>
            <div className="flex justify-between items-center mb-6">
              <h3 className="text-lg font-medium text-[var(--lg-on-surface)]">Módulos Activos</h3>
            </div>
            {modulosActivos.length === 0 ? (
              <p className="text-sm text-[var(--lg-on-surface-variant)]">No hay módulos activos.</p>
            ) : (
              <div className="flex flex-wrap gap-3">
                {modulosActivos.map((modulo) => (
                  <div
                    key={modulo.id}
                    className="group flex items-center gap-2 rounded-xl border border-[rgba(0,245,255,0.35)] bg-[linear-gradient(135deg,rgba(0,245,255,0.14),rgba(0,245,255,0.04))] py-1.5 pl-3 pr-1.5 text-sm font-medium text-[var(--lg-on-surface)] shadow-[0_0_14px_rgba(0,245,255,0.12),inset_0_1px_0_rgba(255,255,255,0.06)] transition-all duration-200 hover:border-[rgba(0,245,255,0.7)] hover:shadow-[0_0_20px_rgba(0,245,255,0.28),inset_0_1px_0_rgba(255,255,255,0.08)]"
                  >
                    <span className="material-symbols-outlined text-[18px] text-[var(--lg-primary)] drop-shadow-[0_0_6px_rgba(0,245,255,0.7)]">
                      {modulo.icono}
                    </span>
                    {MODULO_LABEL[modulo.id]}
                    <button
                      type="button"
                      onClick={() => toggleModulo(modulo.id)}
                      title="Quitar del proyecto"
                      aria-label={`Quitar ${MODULO_LABEL[modulo.id]} del proyecto`}
                      className="ml-1 flex h-6 w-6 items-center justify-center rounded-lg bg-white/5 text-[var(--lg-on-surface-variant)] transition-all duration-200 hover:bg-red-500/20 hover:text-red-300 hover:shadow-[0_0_10px_rgba(248,113,113,0.45)] focus:outline-none focus-visible:ring-1 focus-visible:ring-red-400"
                    >
                      <span className="material-symbols-outlined text-[16px]">close</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </GlassCard>

          <GlassCard>
            <div className="flex justify-between items-center mb-6">
              <h3 className="text-lg font-medium text-[var(--lg-on-surface)]">
                Módulos para agregar al proyecto
              </h3>
            </div>
            {modulosDisponibles.length === 0 ? (
              <p className="text-sm text-[var(--lg-on-surface-variant)]">
                Ya agregaste todos los módulos disponibles.
              </p>
            ) : (
              <div className="flex flex-wrap gap-3">
                {modulosDisponibles.map((modulo) => (
                  <button
                    key={modulo.id}
                    type="button"
                    onClick={() => toggleModulo(modulo.id)}
                    title="Agregar al proyecto"
                    className="group flex items-center gap-2 rounded-xl border border-dashed border-white/15 bg-white/[0.03] py-1.5 pl-3 pr-1.5 text-sm text-[var(--lg-on-surface-variant)] transition-all duration-200 hover:border-solid hover:border-[rgba(0,245,255,0.6)] hover:bg-[rgba(0,245,255,0.08)] hover:text-[var(--lg-on-surface)] hover:shadow-[0_0_16px_rgba(0,245,255,0.2)] focus:outline-none focus-visible:ring-1 focus-visible:ring-[var(--lg-primary)]"
                  >
                    <span className="material-symbols-outlined text-[18px] transition-colors group-hover:text-[var(--lg-primary)]">
                      {modulo.icono}
                    </span>
                    {MODULO_LABEL[modulo.id]}
                    <span className="ml-1 flex h-6 w-6 items-center justify-center rounded-lg bg-white/5 transition-all duration-200 group-hover:bg-[rgba(0,245,255,0.2)] group-hover:text-[var(--lg-primary)]">
                      <span className="material-symbols-outlined text-[16px]">add</span>
                    </span>
                  </button>
                ))}
              </div>
            )}
          </GlassCard>

      </div>

      <div
        role="status"
        aria-live="polite"
        className={`fixed top-24 right-6 z-50 flex items-center gap-3 rounded-xl border px-4 py-3 shadow-2xl transition-all duration-300 ease-out bg-[var(--lg-surface-container-high)] ${
          toast?.type === 'error' ? 'border-red-500/30' : 'border-[var(--lg-primary)]/30'
        } ${toast ? 'opacity-100 translate-y-0' : 'pointer-events-none opacity-0 -translate-y-2'}`}
      >
        {toast?.type === 'error' ? (
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-red-500/20 text-red-400">
            <span className="material-symbols-outlined text-base">close</span>
          </span>
        ) : (
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-500/20 text-emerald-400">
            <span className="material-symbols-outlined text-base">check</span>
          </span>
        )}
        <span className="text-sm font-medium text-[var(--lg-on-surface)]">{toast?.message}</span>
      </div>
    </div>
  );
}
