'use client';

import { useState } from 'react';
import { useCatalogoModulos } from '@/modules/espacios/hooks';
import type { CrearEspacioInput, Espacio, IconoEspacio } from '@/modules/espacios/types';
import { GlassButton } from '../ui/GlassButton';
import { GlassField, GlassInput } from '../ui/GlassInput';
import { GlassModal } from '../ui/GlassModal';
import { IconPicker } from './IconPicker';

interface CreateEspacioModalProps {
  open: boolean;
  onClose: () => void;
  onCreate: (input: CrearEspacioInput) => Promise<unknown>;
  /** Espacios existentes: de aquí salen los módulos de Cerro Verde con los que arranca el formulario. */
  espacios?: Espacio[];
}

// Todo espacio nuevo es un DEMO: un programa aislado en la BD que replica la
// estructura de SM o CV sin sus datos. Antes existía un tipo "Proyecto real"
// que solo creaba una tarjeta en el navegador sin programa detrás, y al entrar
// mostraba la plataforma compartida (monitoristas, fichas… de San Martín).
// San Martín y Cerro Verde son los únicos espacios permanentes.
/** Colores del proyecto: el diseño de Cerro Verde con otro acento (no amarillo). */
const COLORES_PROYECTO = [
  { nombre: 'Blanco', rgb: '240, 244, 248' },
  { nombre: 'Gris', rgb: '148, 163, 184' },
  { nombre: 'Cian', rgb: '0, 220, 229' },
  { nombre: 'Violeta', rgb: '232, 179, 255' },
  { nombre: 'Rojo', rgb: '255, 180, 171' },
  { nombre: 'Verde', rgb: '34, 197, 94' },
  { nombre: 'Amarillo', rgb: '255, 225, 108' },
];

const ESTADO_INICIAL = {
  colorRgb: COLORES_PROYECTO[0].rgb,
  nombre: '',
  codigo: '',
  icono: 'corporate_fare' as IconoEspacio,
  /** null = sin tocar: solo el módulo base. */
  modulos: null as string[] | null,
};

/** SIGMA-XX con las iniciales del nombre: "Cerro Verde" → SIGMA-CV, "Minsur" → SIGMA-MS. */
function codigoDesdeNombre(nombre: string): string {
  const palabras = nombre
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .split(/[^A-Z0-9]+/)
    .filter(Boolean);
  if (palabras.length === 0) return '';
  const iniciales =
    palabras.length > 1
      ? palabras[0][0] + palabras[1][0]
      : palabras[0][0] + (palabras[0].length > 1 ? palabras[0].slice(-1) : '');
  return `SIGMA-${iniciales}`;
}

export function CreateEspacioModal({ open, onClose, onCreate }: CreateEspacioModalProps) {
  const [form, setForm] = useState(ESTADO_INICIAL);
  const [saving, setSaving] = useState(false);
  const [codigoManual, setCodigoManual] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { catalogo, error: errorCatalogo } = useCatalogoModulos();
  // Los módulos base (es_core) van siempre y no se pueden desmarcar.
  const modulosBase = catalogo.filter((m) => m.esCore).map((m) => m.clave);

  // Solo "Inicio" arranca marcado; el usuario agrega el resto y el proyecto
  // muestra únicamente los módulos que deje marcados.
  const modulosActivos = form.modulos ?? modulosBase;

  function toggleModulo(id: string) {
    setForm((prev) => {
      const actuales = prev.modulos ?? modulosBase;
      return {
        ...prev,
        modulos: actuales.includes(id) ? actuales.filter((m) => m !== id) : [...actuales, id],
      };
    });
  }

  function handleClose() {
    setForm(ESTADO_INICIAL);
    setCodigoManual(false);
    setError(null);
    onClose();
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.nombre.trim() || !form.codigo.trim()) return;
    setSaving(true);
    setError(null);
    try {
      await onCreate({
        nombre: form.nombre.trim(),
        codigo: form.codigo.trim(),
        icono: form.icono,
        modulos: modulosActivos,
        tipo: 'demo',
        plantilla: 'CV',
        colorRgb: form.colorRgb,
      });
      handleClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo crear el espacio.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <GlassModal open={open} onClose={handleClose} title="Nuevo proyecto">
      <form className="space-y-6" onSubmit={handleSubmit}>
        <p className="text-xs text-[var(--lg-on-surface-variant)] leading-relaxed">
          El proyecto replica el diseño y la estructura de Cerro Verde (módulos, formularios de
          fichas y catálogos) con su propio nombre, icono y color. <strong>No</strong> trae
          subproyectos, fichas, equipos, personal, monitoristas ni usuarios, y nada de lo que crees
          dentro aparecerá en Cerro Verde. Se puede eliminar en cualquier momento desde el selector.
        </p>

        <GlassField label="Nombre del proyecto">
          <GlassInput
            placeholder="Ej. Minsur"
            value={form.nombre}
            onChange={(e) => {
              const nombre = e.target.value;
              setForm((p) => ({
                ...p,
                nombre,
                codigo: codigoManual ? p.codigo : codigoDesdeNombre(nombre),
              }));
            }}
            required
          />
        </GlassField>

        <GlassField label="Código (identificador)">
          <GlassInput
            placeholder="SIGMA-MS"
            className="uppercase"
            value={form.codigo}
            onChange={(e) => {
              setCodigoManual(true);
              setForm((p) => ({ ...p, codigo: e.target.value.toUpperCase() }));
            }}
            required
          />
        </GlassField>

        <GlassField label="Color del proyecto">
          <div className="flex flex-wrap gap-3">
            {COLORES_PROYECTO.map((c) => (
              <button
                key={c.rgb}
                type="button"
                title={c.nombre}
                aria-label={c.nombre}
                onClick={() => setForm((p) => ({ ...p, colorRgb: c.rgb }))}
                aria-pressed={form.colorRgb === c.rgb}
                className={`flex h-8 w-8 items-center justify-center rounded-full transition-all ${
                  form.colorRgb === c.rgb
                    ? 'scale-110 ring-2 ring-white ring-offset-2 ring-offset-[#0b1413]'
                    : 'opacity-70 hover:opacity-100 hover:scale-105'
                }`}
                style={{ background: `rgb(${c.rgb})` }}
              >
                {form.colorRgb === c.rgb && (
                  <span className="material-symbols-outlined text-[18px] font-bold text-black/70">check</span>
                )}
              </button>
            ))}
          </div>
        </GlassField>

        <GlassField label="Icono Principal">
          <IconPicker value={form.icono} onChange={(icono) => setForm((p) => ({ ...p, icono }))} />
        </GlassField>

        <GlassField label="Módulos del proyecto">
          <div className="space-y-2">
            {errorCatalogo && <p className="text-sm text-red-300">{errorCatalogo}</p>}
            {catalogo.map((modulo) => (
              <label
                key={modulo.clave}
                title={modulo.descripcion ?? undefined}
                className="flex items-center gap-3 p-3 rounded-lg bg-white/5 border border-white/5 cursor-pointer hover:bg-white/10"
              >
                <input
                  type="checkbox"
                  checked={modulo.esCore || modulosActivos.includes(modulo.clave)}
                  disabled={modulo.esCore}
                  onChange={() => toggleModulo(modulo.clave)}
                  className="rounded bg-transparent border-white/20 text-[var(--lg-primary-fixed-dim)] focus:ring-[var(--lg-primary-fixed-dim)]"
                />
                <span className="text-sm text-[var(--lg-on-surface)]">{modulo.etiqueta}</span>
              </label>
            ))}
          </div>
        </GlassField>

        {error && (
          <p className="text-sm text-[var(--lg-error,#ffb4ab)] bg-red-500/10 border border-red-500/30 rounded-lg px-3 py-2">
            {error}
          </p>
        )}

        <GlassButton type="submit" className="w-full" disabled={saving}>
          {saving ? 'Creando…' : 'Crear proyecto'}
        </GlassButton>
      </form>
    </GlassModal>
  );
}
