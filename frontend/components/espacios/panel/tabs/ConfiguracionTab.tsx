'use client';

import { IdentidadPanel } from '../IdentidadPanel';
import { useEffect, useRef, useState } from 'react';
import { getErrorMessage } from '@/lib/api';
import { useEspacioContext } from '@/modules/espacios/EspacioContext';
import { ESTADOS_DISPONIBLES, ESTADO_LABEL } from '@/modules/espacios/constants';
import {
  fetchAgentesEspacio,
  fetchPresetsFicha,
  fijarAgentesEspacio,
  type AgenteEspacio,
} from '@/modules/espacios/api';
import { MODULO_FICHAS, type EstadoEspacio, type PresetFicha } from '@/modules/espacios/types';
import { useAuth } from '@/modules/auth/hooks/useAuth';
import { ROL_ADMINISTRADOR, ROL_OWNER } from '@/modules/auth/roles.generated';
import { GlassButton } from '../../ui/GlassButton';
import { GlassCard } from '../../ui/GlassCard';
import { GlassField, GlassInput } from '../../ui/GlassInput';
import { RetencionPanel } from '../RetencionPanel';
import { ExportacionOrganizacionPanel } from '../ExportacionOrganizacionPanel';
import { PlantillasEntregablesPanel } from '../PlantillasEntregablesPanel';
import { VersionesAgentePanel } from '../VersionesAgentePanel';
import { EditorAgentesPanel } from '../editor-agentes/EditorAgentesPanel';

const TOAST_DURATION_MS = 3000;

type Toast = { type: 'success' | 'error'; message: string };

const claseSelect =
  'w-full bg-white/5 border-b border-white/10 rounded-t-md px-4 py-3 text-[var(--lg-on-surface)] focus:outline-none focus:border-[var(--lg-primary-fixed-dim)] focus:bg-white/10 transition-colors text-base disabled:opacity-60';

const claseOpcion = 'bg-[var(--lg-surface-container-high)] text-[var(--lg-on-surface)]';

export function ConfiguracionTab() {
  const { espacio, actualizar } = useEspacioContext();
  const { usuario } = useAuth();
  const esOwner = usuario?.rol?.nombre === ROL_OWNER;
  // Preset y agentes de higiene solo existen para las fichas: sin ese módulo no se muestran.
  const conFichas = espacio.modulos.includes(MODULO_FICHAS);
  const [imagenUrl, setImagenUrl] = useState<string | null>(espacio.imagenUrl ?? null);
  const [estado, setEstado] = useState<EstadoEspacio>(espacio.estado);
  const [presetFicha, setPresetFicha] = useState(espacio.presetFicha ?? '');
  const [presets, setPresets] = useState<PresetFicha[]>([]);
  const [agentes, setAgentes] = useState<AgenteEspacio[]>([]);
  const [saving, setSaving] = useState(false);
  const [guardandoAgentes, setGuardandoAgentes] = useState(false);
  const [toast, setToast] = useState<Toast | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), TOAST_DURATION_MS);
    return () => clearTimeout(timer);
  }, [toast]);

  // Presets de la tabla presets_ficha: una fila nueva aparece aquí sin desplegar.
  useEffect(() => {
    fetchPresetsFicha()
      .then(setPresets)
      .catch(() => setPresets([]));
  }, []);

  // Con el preset cambia el catálogo de agentes: se vuelve a pedir.
  useEffect(() => {
    fetchAgentesEspacio(espacio.id)
      .then(setAgentes)
      .catch(() => setAgentes([]));
  }, [espacio.id, espacio.presetFicha]);

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setImagenUrl(reader.result as string);
    };
    reader.readAsDataURL(file);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await actualizar({
        imagenUrl,
        estado,
        // Solo lo que cambió: el backend rechaza cambiar el preset de un programa con fichas.
        ...(esOwner && conFichas && presetFicha && presetFicha !== espacio.presetFicha ? { presetFicha } : {}),
      });
      setToast({ type: 'success', message: 'Cambios aplicados correctamente' });
    } catch (err) {
      setToast({ type: 'error', message: getErrorMessage(err, 'No se pudieron guardar los cambios') });
    } finally {
      setSaving(false);
    }
  }

  async function guardarAgentes() {
    setGuardandoAgentes(true);
    try {
      const actualizados = await fijarAgentesEspacio(
        espacio.id,
        agentes.map((a, i) => ({ clave: a.clave, activo: a.activo, orden: i + 1 })),
      );
      setAgentes(actualizados);
      setToast({ type: 'success', message: 'Agentes de higiene guardados' });
    } catch (err) {
      setToast({ type: 'error', message: getErrorMessage(err, 'No se pudieron guardar los agentes') });
    } finally {
      setGuardandoAgentes(false);
    }
  }

  return (
    <div className="max-w-2xl mx-auto w-full px-4">
      <header className="mb-8">
        <p className="text-xs font-semibold text-[var(--lg-primary)] mb-1 tracking-widest uppercase">
          {espacio.nombre}
        </p>
        <h2 className="text-4xl font-bold text-[var(--lg-on-surface)] leading-none">Configuración</h2>
      </header>

      <IdentidadPanel key={espacio.id} codigo={espacio.codigo} />
      <GlassCard className="max-w-xl">
        <form className="space-y-6" onSubmit={handleSubmit}>
          <GlassField label="Ícono del proyecto">
            <div className="flex flex-col gap-3 py-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="relative w-full aspect-video rounded-xl overflow-hidden border border-white/10 bg-white/5 shadow-lg cursor-pointer flex items-center justify-center hover:border-[var(--lg-primary-fixed-dim)]/60 hover:shadow-xl transition-all duration-300 group"
              >
                {imagenUrl ? (
                  <img
                    src={imagenUrl}
                    alt={espacio.nombre}
                    className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                  />
                ) : (
                  <div className="flex flex-col items-center gap-2 text-[var(--lg-on-surface-variant)]">
                    <span className="material-symbols-outlined text-4xl">add_photo_alternate</span>
                    <span className="text-sm">Subir imagen de portada</span>
                  </div>
                )}
                <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity duration-300 flex items-center justify-center gap-2">
                  <span className="material-symbols-outlined text-xl text-white">edit</span>
                  <span className="text-sm font-medium text-white">Cambiar imagen</span>
                </div>
              </button>
              <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={handleFileChange} />
              <p className="text-xs text-[var(--lg-on-surface-variant)] text-center">
                Se mostrará como portada en la tarjeta del proyecto.
              </p>
            </div>
          </GlassField>

          <GlassField label="Estado del proyecto">
            <select value={estado} onChange={(e) => setEstado(e.target.value as EstadoEspacio)} className={claseSelect}>
              {ESTADOS_DISPONIBLES.map((valor) => (
                <option key={valor} value={valor} className={claseOpcion}>
                  {ESTADO_LABEL[valor]}
                </option>
              ))}
            </select>
          </GlassField>

          {conFichas && (
            <GlassField label="Preset de ficha">
              <select
                value={presetFicha}
                onChange={(e) => setPresetFicha(e.target.value)}
                disabled={!esOwner}
                className={claseSelect}
              >
                {!presetFicha && (
                  <option value="" className={claseOpcion}>
                    Sin preset (no exporta)
                  </option>
                )}
                {presets.map((p) => (
                  <option key={p.clave} value={p.clave} className={claseOpcion}>
                    {p.etiqueta}
                  </option>
                ))}
              </select>
              <p className="mt-2 text-xs text-[var(--lg-on-surface-variant)]">
                Decide la exportación, las pantallas de fichas y el catálogo de agentes de higiene. Solo se puede
                cambiar mientras el programa no tenga fichas{esOwner ? '' : '; lo cambia el owner'}.
              </p>
            </GlassField>
          )}

          {/* Fijo: código del programa y correlativo por orden de creación. */}
          <GlassField label="Código de subproyecto">
            <GlassInput value={`${espacio.codigo}-0001, ${espacio.codigo}-0002…`} disabled className="font-mono" />
            <p className="mt-2 text-xs text-[var(--lg-on-surface-variant)]">
              Lo asigna el sistema: el código del programa ({espacio.codigo}) y un correlativo según el orden en que se
              crea cada subproyecto. No se puede cambiar.
            </p>
          </GlassField>

          <GlassButton type="submit" disabled={saving}>
            {saving ? 'Guardando…' : 'Guardar cambios'}
          </GlassButton>
        </form>
      </GlassCard>

      {conFichas && <GlassCard className="max-w-xl mt-8">
        <div className="space-y-4">
          <div>
            <h3 className="text-base font-semibold text-[var(--lg-on-surface)]">Agentes de higiene</h3>
            <p className="text-xs text-[var(--lg-on-surface-variant)]">
              Los del catálogo del preset de ficha de este programa. Al cambiar el preset, el catálogo cambia con él.
            </p>
          </div>
          {agentes.length === 0 ? (
            <p className="text-sm text-[var(--lg-on-surface-variant)]">Este programa no tiene agentes en su catálogo.</p>
          ) : (
            <div className="grid gap-2 sm:grid-cols-2">
              {agentes.map((a) => (
                <label
                  key={a.agenteId}
                  className="flex items-center gap-3 p-3 rounded-lg bg-white/5 border border-white/5 cursor-pointer hover:bg-white/10"
                >
                  <input
                    type="checkbox"
                    checked={a.activo}
                    onChange={() =>
                      setAgentes((prev) => prev.map((x) => (x.agenteId === a.agenteId ? { ...x, activo: !x.activo } : x)))
                    }
                    className="rounded bg-transparent border-white/20"
                  />
                  <span className="text-sm text-[var(--lg-on-surface)]">{a.nombre}</span>
                </label>
              ))}
            </div>
          )}
          {agentes.length > 0 && (
            <GlassButton type="button" onClick={guardarAgentes} disabled={guardandoAgentes}>
              {guardandoAgentes ? 'Guardando…' : 'Guardar agentes'}
            </GlassButton>
          )}
        </div>
      </GlassCard>}

      {conFichas && <PlantillasEntregablesPanel key={`plantillas-${espacio.id}`} codigo={espacio.id} />}
      {conFichas && <VersionesAgentePanel key={`versiones-${espacio.id}`} codigo={espacio.id} />}
      {conFichas && <EditorAgentesPanel key={`editor-agentes-${espacio.id}`} codigo={espacio.id} />}
      <RetencionPanel key={espacio.id} codigo={espacio.id} />
      {usuario?.rol?.nombre === ROL_ADMINISTRADOR && (
        <ExportacionOrganizacionPanel
          key={usuario.id + ':' + espacio.id}
          codigo={espacio.id}
          usuarioId={usuario.id}
        />
      )}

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
