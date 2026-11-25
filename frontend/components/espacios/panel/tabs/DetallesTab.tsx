'use client';

import { useEffect, useRef, useState } from 'react';
import { getErrorMessage } from '@/lib/api';
import { useEspacioContext } from '@/modules/espacios/EspacioContext';
import { useCatalogoModulos, useUsuariosEspacio } from '@/modules/espacios/hooks';
import { fetchNormasGases, fetchPresetsFicha, type NormaGases } from '@/modules/espacios/api';
import { MODULO_FICHAS, MODULO_GASES, type PresetFicha } from '@/modules/espacios/types';
import { GlassButton } from '../../ui/GlassButton';
import { GlassCard } from '../../ui/GlassCard';
import { ComplementoGasesCard } from './ComplementoGasesCard';
import { ModulosPorPlan } from './ModulosPorPlan';

const TOAST_DURATION_MS = 3000;

type Toast = { type: 'success' | 'error'; message: string };

export function DetallesTab() {
  const { espacio, actualizar, cambiarModulo } = useEspacioContext();
  const { catalogo, error: errorCatalogo } = useCatalogoModulos();
  const [moduloEnCurso, setModuloEnCurso] = useState<string | null>(null);
  const { usuarios: usuariosEspacio } = useUsuariosEspacio(espacio.id);

  const [nombre, setNombre] = useState(espacio.nombre);
  const [editandoNombre, setEditandoNombre] = useState(false);
  const nombreInputRef = useRef<HTMLInputElement>(null);
  const [saving, setSaving] = useState(false);
  const [guardandoIa, setGuardandoIa] = useState(false);
  const [toast, setToast] = useState<Toast | null>(null);
  // Fichas de campo en un proyecto sin preset: primero se elige el formato.
  const [eligiendoFormato, setEligiendoFormato] = useState(false);
  const [presets, setPresets] = useState<PresetFicha[]>([]);
  const [presetElegido, setPresetElegido] = useState('');

  useEffect(() => {
    if (!eligiendoFormato || presets.length) return;
    fetchPresetsFicha()
      .then(setPresets)
      .catch(() => setPresets([]));
  }, [eligiendoFormato, presets.length]);

  // HU-34: la norma de gases solo importa si el espacio tiene el módulo.
  const conGases = espacio.modulos.includes(MODULO_GASES);
  const [normas, setNormas] = useState<NormaGases[]>([]);
  const [guardandoNorma, setGuardandoNorma] = useState(false);

  useEffect(() => {
    if (!conGases || normas.length) return;
    fetchNormasGases()
      .then(setNormas)
      .catch(() => setNormas([]));
  }, [conGases, normas.length]);

  async function cambiarNorma(clave: string) {
    setGuardandoNorma(true);
    try {
      await actualizar({ normaGases: clave || null });
      setToast({ type: 'success', message: clave ? 'Norma de gases guardada' : 'Los gases nuevos nacerán sin límites' });
    } catch (err) {
      setToast({ type: 'error', message: getErrorMessage(err, 'No se pudo cambiar la norma de gases') });
    } finally {
      setGuardandoNorma(false);
    }
  }

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), TOAST_DURATION_MS);
    return () => clearTimeout(timer);
  }, [toast]);

  const lideres = usuariosEspacio.filter((u) => u.rol === 'lider');
  // Los módulos se pintan con el catálogo de la BD, no con una lista del
  // código: así un módulo nuevo aparece solo y nunca queda fuera de la vista.
  const encendidos = new Set(espacio.modulos);
  const etiqueta = (clave: string) => catalogo.find((m) => m.clave === clave)?.etiqueta ?? clave;
  const modulosActivos = catalogo.filter((m) => encendidos.has(m.clave));
  const modulosDisponibles = catalogo.filter((m) => m.clave !== MODULO_GASES && !encendidos.has(m.clave));
  // Listos: sus requisitos ya están encendidos. Bloqueados: esperan a otro módulo.
  const modulosListos = modulosDisponibles.filter((m) => m.requiere.every((r) => encendidos.has(r)));
  const modulosBloqueados = modulosDisponibles.filter((m) => !m.requiere.every((r) => encendidos.has(r)));

  const [seleccionado, setSeleccionado] = useState<string | null>(null);
  const [recienAgregado, setRecienAgregado] = useState<string | null>(null);
  const moduloSel = modulosListos.find((m) => m.clave === seleccionado) ?? null;
  const desbloqueaSel = moduloSel
    ? modulosDisponibles.filter((m) => m.clave !== moduloSel.clave && m.requiere.includes(moduloSel.clave))
    : [];
  // Lo que quedó listo gracias al módulo recién agregado (puede quedarse para después).
  const nuevosListos = recienAgregado
    ? modulosListos.filter((m) => m.requiere.includes(recienAgregado))
    : [];
  // Por módulo activo: cuántos módulos dependientes siguen sin agregar.
  const pendientesDe = (clave: string) => modulosListos.filter((m) => m.requiere.includes(clave));

  async function agregarSeleccionado(clave: string) {
    const ok = await cambiar(clave, true);
    if (ok) {
      setSeleccionado(null);
      setRecienAgregado(clave);
    }
  }

  // Solo viaja el módulo que cambia (PATCH de uno), nunca la lista entera.
  async function cambiar(clave: string, activo: boolean): Promise<boolean> {
    // Sin preset el backend rechaza encender Fichas de campo: se pide antes aquí.
    if (activo && clave === MODULO_FICHAS && !espacio.presetFicha) {
      setEligiendoFormato(true);
      return false;
    }
    setModuloEnCurso(clave);
    try {
      await cambiarModulo(clave, activo);
      return true;
    } catch (err) {
      // El backend explica qué dependencia lo impide (422).
      setToast({ type: 'error', message: getErrorMessage(err, 'No se pudo cambiar el módulo') });
      return false;
    } finally {
      setModuloEnCurso(null);
    }
  }

  async function encenderFichasConFormato() {
    if (!presetElegido) return;
    setModuloEnCurso(MODULO_FICHAS);
    try {
      await actualizar({ presetFicha: presetElegido });
      await cambiarModulo(MODULO_FICHAS, true);
      setEligiendoFormato(false);
      setSeleccionado(null);
      setRecienAgregado(MODULO_FICHAS);
      setToast({ type: 'success', message: 'Fichas de campo agregado' });
    } catch (err) {
      setToast({ type: 'error', message: getErrorMessage(err, 'No se pudo agregar Fichas de campo') });
    } finally {
      setModuloEnCurso(null);
    }
  }

  async function handleGuardar() {
    setSaving(true);
    try {
      await actualizar({ nombre: nombre.trim() });
      setEditandoNombre(false);
      setToast({ type: 'success', message: 'Cambios aplicados correctamente' });
    } catch (err) {
      setToast({ type: 'error', message: getErrorMessage(err, 'No se pudieron guardar los cambios') });
    } finally {
      setSaving(false);
    }
  }

  async function cambiarIa() {
    setGuardandoIa(true);
    try {
      await actualizar({ iaHabilitada: !espacio.iaHabilitada });
      setToast({ type: 'success', message: espacio.iaHabilitada ? 'Asistente IA deshabilitado' : 'Asistente IA habilitado' });
    } catch (err) {
      setToast({ type: 'error', message: getErrorMessage(err, 'No se pudo cambiar el asistente IA') });
    } finally {
      setGuardandoIa(false);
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
          <ModulosPorPlan codigo={espacio.programaCodigo ?? espacio.codigo} catalogo={catalogo} />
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
                {/* El código es el identificador estable del programa: se fija al crearlo. */}
                <input
                  value={espacio.codigo}
                  readOnly
                  title="El código se fija al crear el proyecto y no se puede cambiar."
                  className="w-full text-[var(--lg-primary)] font-medium bg-[var(--lg-surface-container-high)] border border-[var(--lg-outline-variant)] rounded-lg px-3 py-2 focus:outline-none cursor-default opacity-80"
                />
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
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h3 className="text-lg font-medium text-[var(--lg-on-surface)]">Asistente IA externo</h3>
                <p className="mt-1 text-sm text-[var(--lg-on-surface-variant)]">
                  {espacio.iaHabilitada ? 'Activo para este programa.' : 'Desactivado: el análisis usa solo el motor de reglas.'}
                </p>
                <p className="mt-1 text-xs text-[var(--lg-on-surface-variant)]">
                  Habilitar solo cuando exista autorización para enviar datos de este programa al proveedor externo.
                </p>
              </div>
              <button type="button" role="switch" aria-checked={espacio.iaHabilitada} aria-label="Habilitar asistente IA externo"
                onClick={cambiarIa} disabled={guardandoIa}
                className="rounded-lg border border-[var(--lg-outline-variant)] px-4 py-2 text-sm text-[var(--lg-on-surface)] disabled:opacity-50">
                {guardandoIa ? 'Guardando…' : espacio.iaHabilitada ? 'Deshabilitar IA' : 'Habilitar IA'}
              </button>
            </div>
          </GlassCard>

          {conGases && (
            <GlassCard>
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="min-w-0">
                  <h3 className="text-lg font-medium text-[var(--lg-on-surface)]">Norma de gases</h3>
                  <p className="mt-1 text-sm text-[var(--lg-on-surface-variant)]">
                    Límites con los que nace cada gas la primera vez que se importa en este programa.
                  </p>
                  <p className="mt-1 text-xs text-[var(--lg-on-surface-variant)]">
                    No cambia los límites ya configurados: esos se editan en Análisis de gases.
                  </p>
                </div>
                <select
                  aria-label="Norma de gases del programa"
                  value={espacio.normaGases ?? ''}
                  onChange={(e) => cambiarNorma(e.target.value)}
                  disabled={guardandoNorma}
                  className="max-w-full rounded-lg border border-[var(--lg-outline-variant)] bg-[var(--lg-surface-container-high)] px-3 py-2 text-sm text-[var(--lg-on-surface)] disabled:opacity-50"
                >
                  <option value="">Sin norma: los gases nacen sin límites</option>
                  {normas.map((n) => (
                    <option key={n.clave} value={n.clave}>
                      {n.etiqueta}
                    </option>
                  ))}
                </select>
              </div>
            </GlassCard>
          )}

          <ComplementoGasesCard key={espacio.id} />

          <GlassCard>
            <div className="flex justify-between items-center mb-6">
              <h3 className="text-lg font-medium text-[var(--lg-on-surface)]">Módulos Activos</h3>
            </div>
            {errorCatalogo ? (
              <p className="text-sm text-red-300">{errorCatalogo}</p>
            ) : modulosActivos.length === 0 ? (
              <p className="text-sm text-[var(--lg-on-surface-variant)]">No hay módulos activos.</p>
            ) : (
              <div className="flex flex-wrap gap-3">
                {modulosActivos.map((modulo) => (
                  <div
                    key={modulo.clave}
                    title={modulo.descripcion ?? undefined}
                    className="group flex items-center gap-2 rounded-xl border border-[rgba(0,245,255,0.35)] bg-[linear-gradient(135deg,rgba(0,245,255,0.14),rgba(0,245,255,0.04))] py-1.5 pl-3 pr-1.5 text-sm font-medium text-[var(--lg-on-surface)] shadow-[0_0_14px_rgba(0,245,255,0.12),inset_0_1px_0_rgba(255,255,255,0.06)] transition-all duration-200 hover:border-[rgba(0,245,255,0.7)] hover:shadow-[0_0_20px_rgba(0,245,255,0.28),inset_0_1px_0_rgba(255,255,255,0.08)]"
                  >
                    <span className="material-symbols-outlined text-[18px] text-[var(--lg-primary)] drop-shadow-[0_0_6px_rgba(0,245,255,0.7)]">
                      {modulo.icono}
                    </span>
                    {modulo.etiqueta}
                    {pendientesDe(modulo.clave).length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setSeleccionado(pendientesDe(modulo.clave)[0].clave);
                          setRecienAgregado(null);
                        }}
                        title={`Pendientes por agregar: ${pendientesDe(modulo.clave)
                          .map((m) => m.etiqueta)
                          .join(', ')}`}
                        className="flex items-center gap-0.5 rounded-full bg-[rgba(0,245,255,0.16)] px-2 py-0.5 text-[11px] font-semibold text-[var(--lg-primary)] transition-colors hover:bg-[rgba(0,245,255,0.3)]"
                      >
                        <span className="material-symbols-outlined text-[13px]">bolt</span>
                        {pendientesDe(modulo.clave).length}
                      </button>
                    )}
                    {modulo.clave === MODULO_GASES ? null : modulo.esCore ? (
                      <span
                        title="Módulo base: no se puede quitar"
                        className="ml-1 flex h-6 w-6 items-center justify-center text-[var(--lg-on-surface-variant)]"
                      >
                        <span className="material-symbols-outlined text-[15px]">lock</span>
                      </span>
                    ) : (
                    <button
                      type="button"
                      onClick={() => cambiar(modulo.clave, false)}
                      disabled={moduloEnCurso !== null}
                      title="Quitar del proyecto"
                      aria-label={`Quitar ${modulo.etiqueta} del proyecto`}
                      className="ml-1 flex h-6 w-6 items-center justify-center rounded-lg bg-white/5 text-[var(--lg-on-surface-variant)] transition-all duration-200 hover:bg-red-500/20 hover:text-red-300 hover:shadow-[0_0_10px_rgba(248,113,113,0.45)] focus:outline-none focus-visible:ring-1 focus-visible:ring-red-400"
                    >
                      <span className="material-symbols-outlined text-[16px]">close</span>
                    </button>
                    )}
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
            {errorCatalogo ? null : modulosDisponibles.length === 0 ? (
              <p className="text-sm text-[var(--lg-on-surface-variant)]">
                Ya agregaste todos los módulos disponibles.
              </p>
            ) : (
              <>
                {/* Maestro-detalle: la lista ofrece lo que ya se puede encender; al
                    elegir uno, el panel cuenta qué hace y qué módulos habilita. */}
                <div className="grid grid-cols-1 gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
                  <div className="flex flex-col gap-2">
                    {modulosListos.map((modulo) => {
                      const activo = seleccionado === modulo.clave;
                      const desbloqueadoPor = modulo.requiere.map(etiqueta);
                      return (
                        <button
                          key={modulo.clave}
                          type="button"
                          onClick={() => {
                            setSeleccionado(modulo.clave);
                            setRecienAgregado(null);
                          }}
                          aria-pressed={activo}
                          className={`group relative flex items-center gap-3 overflow-hidden rounded-xl border px-3 py-2.5 text-left transition-all duration-300 focus:outline-none focus-visible:ring-1 focus-visible:ring-[var(--lg-primary)] ${
                            activo
                              ? 'border-[rgba(0,245,255,0.65)] bg-[linear-gradient(135deg,rgba(0,245,255,0.16),rgba(0,245,255,0.04))] shadow-[0_0_22px_rgba(0,245,255,0.22)]'
                              : 'border-white/10 bg-white/[0.03] hover:border-[rgba(0,245,255,0.4)] hover:bg-[rgba(0,245,255,0.05)]'
                          }`}
                        >
                          {activo && (
                            <span className="absolute inset-y-2 left-0 w-0.5 rounded-full bg-[var(--lg-primary)] shadow-[0_0_10px_rgba(0,245,255,0.9)]" />
                          )}
                          <span
                            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border transition-all duration-300 ${
                              activo
                                ? 'border-[rgba(0,245,255,0.6)] bg-[rgba(0,245,255,0.16)] text-[var(--lg-primary)]'
                                : 'border-white/10 bg-white/5 text-[var(--lg-on-surface-variant)] group-hover:text-[var(--lg-primary)]'
                            }`}
                          >
                            <span className="material-symbols-outlined text-[20px]">{modulo.icono}</span>
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-medium text-[var(--lg-on-surface)]">
                              {modulo.etiqueta}
                            </span>
                            {desbloqueadoPor.length > 0 && (
                              <span className="flex items-center gap-1 text-[11px] text-[var(--lg-on-surface-variant)]">
                                <span className="material-symbols-outlined text-[12px] text-[var(--lg-primary)]">
                                  bolt
                                </span>
                                <span className="truncate">Desbloqueado por {desbloqueadoPor.join(', ')}</span>
                              </span>
                            )}
                          </span>
                          <span className="material-symbols-outlined text-[18px] text-[var(--lg-on-surface-variant)] transition-transform duration-300 group-hover:translate-x-0.5 group-hover:text-[var(--lg-primary)]">
                            chevron_right
                          </span>
                        </button>
                      );
                    })}
                    {modulosListos.length === 0 && (
                      <p className="text-sm text-[var(--lg-on-surface-variant)]">
                        No hay módulos listos para agregar.
                      </p>
                    )}
                  </div>

                  <aside className="relative min-h-[220px] overflow-hidden rounded-2xl border border-[rgba(0,245,255,0.22)] bg-[linear-gradient(160deg,rgba(0,245,255,0.07),rgba(255,255,255,0.02))] p-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
                    <span className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[rgba(0,245,255,0.8)] to-transparent" />
                    {recienAgregado ? (
                      <div className="flex h-full flex-col gap-4">
                        <div className="flex items-center gap-3">
                          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-emerald-500/20 text-emerald-400">
                            <span className="material-symbols-outlined text-[20px]">check</span>
                          </span>
                          <p className="text-sm font-medium text-[var(--lg-on-surface)]">
                            {etiqueta(recienAgregado)} agregado
                          </p>
                        </div>
                        {nuevosListos.length > 0 ? (
                          <>
                            <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-widest text-[var(--lg-primary)]">
                              <span className="material-symbols-outlined text-[15px]">lock_open</span>
                              {nuevosListos.length === 1
                                ? 'Se desbloqueó 1 módulo'
                                : `Se desbloquearon ${nuevosListos.length} módulos`}
                            </p>
                            <div className="flex flex-col gap-2">
                              {nuevosListos.map((m) => (
                                <div
                                  key={m.clave}
                                  className="flex items-center gap-2 rounded-lg border border-white/10 bg-white/[0.04] py-1.5 pl-3 pr-1.5"
                                >
                                  <span className="material-symbols-outlined text-[18px] text-[var(--lg-primary)]">
                                    {m.icono}
                                  </span>
                                  <span className="flex-1 truncate text-sm text-[var(--lg-on-surface)]">
                                    {m.etiqueta}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setSeleccionado(m.clave);
                                      setRecienAgregado(null);
                                    }}
                                    className="rounded-md px-2 py-1 text-xs font-medium text-[var(--lg-primary)] transition-colors hover:bg-[rgba(0,245,255,0.14)]"
                                  >
                                    Ver
                                  </button>
                                </div>
                              ))}
                            </div>
                            <p className="mt-auto text-xs text-[var(--lg-on-surface-variant)]">
                              No tienes que agregarlos ahora: seguirán en la lista, marcados como
                              «Desbloqueado por», y el módulo activo mostrará cuántos quedan pendientes.
                            </p>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setRecienAgregado(null)}
                            className="mt-auto self-start text-xs text-[var(--lg-primary)] hover:underline"
                          >
                            Seguir agregando
                          </button>
                        )}
                      </div>
                    ) : moduloSel ? (
                      <div className="flex h-full flex-col gap-4">
                        <div className="flex items-center gap-3">
                          <span className="flex h-12 w-12 items-center justify-center rounded-xl border border-[rgba(0,245,255,0.5)] bg-[rgba(0,245,255,0.14)] text-[var(--lg-primary)] shadow-[0_0_18px_rgba(0,245,255,0.3)]">
                            <span className="material-symbols-outlined text-[26px]">{moduloSel.icono}</span>
                          </span>
                          <h4 className="text-lg font-semibold text-[var(--lg-on-surface)]">
                            {moduloSel.etiqueta}
                          </h4>
                        </div>
                        <p className="text-sm leading-relaxed text-[var(--lg-on-surface-variant)]">
                          {moduloSel.descripcion ?? 'Sin descripción disponible.'}
                        </p>
                        {desbloqueaSel.length > 0 && (
                          <div className="rounded-xl border border-[rgba(0,245,255,0.2)] bg-[rgba(0,245,255,0.05)] p-3">
                            <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-widest text-[var(--lg-primary)]">
                              <span className="material-symbols-outlined text-[15px]">bolt</span>
                              {desbloqueaSel.length === 1
                                ? 'Desbloquea 1 módulo más'
                                : `Desbloquea ${desbloqueaSel.length} módulos más`}
                            </p>
                            <div className="flex flex-wrap gap-1.5">
                              {desbloqueaSel.map((m) => (
                                <span
                                  key={m.clave}
                                  className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-xs text-[var(--lg-on-surface)]"
                                >
                                  <span className="material-symbols-outlined text-[14px] text-[var(--lg-primary)]">
                                    {m.icono}
                                  </span>
                                  {m.etiqueta}
                                </span>
                              ))}
                            </div>
                          </div>
                        )}
                        <div className="mt-auto flex justify-end">
                          <GlassButton
                            type="button"
                            onClick={() => agregarSeleccionado(moduloSel.clave)}
                            disabled={moduloEnCurso !== null}
                          >
                            {moduloEnCurso === moduloSel.clave ? 'Agregando…' : `Agregar ${moduloSel.etiqueta}`}
                          </GlassButton>
                        </div>
                      </div>
                    ) : (
                      <div className="flex h-full min-h-[180px] flex-col items-center justify-center gap-2 text-center">
                        <span className="material-symbols-outlined text-[32px] text-[var(--lg-primary)] opacity-70">
                          touch_app
                        </span>
                        <p className="text-sm text-[var(--lg-on-surface-variant)]">
                          Elige un módulo para ver qué hace y qué desbloquea.
                        </p>
                      </div>
                    )}
                  </aside>
                </div>
                {modulosBloqueados.length > 0 && (
                  <p className="mt-4 flex items-center gap-2 text-xs text-[var(--lg-on-surface-variant)]">
                    <span className="material-symbols-outlined text-[15px] text-[var(--lg-primary)]">
                      lock
                    </span>
                    {modulosBloqueados.length === 1
                      ? '1 módulo más aparecerá al agregar los de la lista.'
                      : `${modulosBloqueados.length} módulos más aparecerán al agregar los de la lista.`}
                  </p>
                )}
              </>
            )}
            {eligiendoFormato && (
              <div className="mt-6 rounded-xl border border-white/10 bg-white/[0.03] p-4 space-y-3">
                <p className="text-sm text-[var(--lg-on-surface)]">
                  Fichas de campo necesita un formato de ficha. Elígelo para agregar el módulo.
                </p>
                <select
                  value={presetElegido}
                  onChange={(e) => setPresetElegido(e.target.value)}
                  className="w-full bg-white/5 border-b border-white/10 rounded-t-md px-4 py-3 text-[var(--lg-on-surface)] focus:outline-none focus:border-[var(--lg-primary-fixed-dim)] focus:bg-white/10 transition-colors text-base"
                >
                  <option value="" disabled className="bg-[var(--lg-surface-container-high)]">
                    Elige un preset…
                  </option>
                  {presets.map((p) => (
                    <option key={p.clave} value={p.clave} className="bg-[var(--lg-surface-container-high)]">
                      {p.etiqueta}
                    </option>
                  ))}
                </select>
                <div className="flex justify-end gap-2">
                  <GlassButton type="button" variant="ghost" onClick={() => setEligiendoFormato(false)}>
                    Cancelar
                  </GlassButton>
                  <GlassButton
                    type="button"
                    onClick={encenderFichasConFormato}
                    disabled={!presetElegido || moduloEnCurso !== null}
                  >
                    {moduloEnCurso === MODULO_FICHAS ? 'Agregando…' : 'Agregar Fichas de campo'}
                  </GlassButton>
                </div>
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
