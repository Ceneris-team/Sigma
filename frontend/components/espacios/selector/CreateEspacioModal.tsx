'use client';

import { useState } from 'react';
import { MODULOS_DISPONIBLES } from '@/modules/espacios/constants';
import type {
  CrearEspacioInput,
  Espacio,
  IconoEspacio,
  ModuloEspacioId,
  PlantillaDemo,
} from '@/modules/espacios/types';
import { GlassButton } from '../ui/GlassButton';
import { GlassField, GlassInput } from '../ui/GlassInput';
import { GlassModal } from '../ui/GlassModal';
import { IconPicker } from './IconPicker';

interface CreateEspacioModalProps {
  open: boolean;
  onClose: () => void;
  onCreate: (input: CrearEspacioInput) => Promise<unknown>;
  /** Espacios existentes: de aquí salen las plantillas (SM/CV) que un demo puede replicar. */
  espacios?: Espacio[];
}

type TipoEspacio = 'real' | 'demo';

const ESTADO_INICIAL = {
  tipo: 'real' as TipoEspacio,
  plantilla: 'SM' as PlantillaDemo,
  nombre: '',
  codigo: '',
  icono: 'corporate_fare' as IconoEspacio,
  modulos: ['cronograma', 'personal'] as ModuloEspacioId[],
};

const PLANTILLAS: { codigo: PlantillaDemo; etiqueta: string }[] = [
  { codigo: 'SM', etiqueta: 'Proyecto San Martín' },
  { codigo: 'CV', etiqueta: 'Proyecto Cerro Verde' },
];

export function CreateEspacioModal({ open, onClose, onCreate, espacios = [] }: CreateEspacioModalProps) {
  const [form, setForm] = useState(ESTADO_INICIAL);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const esDemo = form.tipo === 'demo';

  /** Espacio real que sirve de plantilla (por su programa en la BD). */
  function espacioPlantilla(codigo: PlantillaDemo): Espacio | undefined {
    return (
      espacios.find((e) => e.programaCodigo === codigo) ??
      espacios.find((e) => e.id === (codigo === 'CV' ? 'cerro-verde' : 'san-martin'))
    );
  }

  function elegirTipo(tipo: TipoEspacio) {
    setError(null);
    if (tipo === 'demo') {
      const base = espacioPlantilla(form.plantilla);
      setForm((p) => ({
        ...p,
        tipo,
        icono: base?.icono ?? p.icono,
        modulos: base?.modulos ?? p.modulos,
        codigo: p.codigo || `DEMO-${form.plantilla}`,
      }));
      return;
    }
    setForm((p) => ({ ...p, tipo }));
  }

  function elegirPlantilla(plantilla: PlantillaDemo) {
    const base = espacioPlantilla(plantilla);
    setForm((p) => ({
      ...p,
      plantilla,
      icono: base?.icono ?? p.icono,
      modulos: base?.modulos ?? p.modulos,
      codigo: /^DEMO-(SM|CV)$/.test(p.codigo) ? `DEMO-${plantilla}` : p.codigo,
    }));
  }

  function toggleModulo(id: ModuloEspacioId) {
    setForm((prev) => ({
      ...prev,
      modulos: prev.modulos.includes(id)
        ? prev.modulos.filter((m) => m !== id)
        : [...prev.modulos, id],
    }));
  }

  function handleClose() {
    setForm(ESTADO_INICIAL);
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
        modulos: form.modulos,
        tipo: form.tipo,
        plantilla: esDemo ? form.plantilla : undefined,
      });
      handleClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo crear el espacio.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <GlassModal open={open} onClose={handleClose} title="Nuevo Espacio">
      <form className="space-y-6" onSubmit={handleSubmit}>
        <GlassField label="Tipo de espacio">
          <div className="grid grid-cols-2 gap-2">
            <TipoOption
              activo={form.tipo === 'real'}
              icono="corporate_fare"
              titulo="Proyecto"
              detalle="Espacio operativo real"
              onClick={() => elegirTipo('real')}
            />
            <TipoOption
              activo={form.tipo === 'demo'}
              icono="science"
              titulo="Demo"
              detalle="Entorno de prueba aislado"
              onClick={() => elegirTipo('demo')}
            />
          </div>
        </GlassField>

        {esDemo && (
          <GlassField label="Replicar estructura de">
            <div className="space-y-2">
              {PLANTILLAS.map((p) => (
                <label
                  key={p.codigo}
                  className={`flex items-center gap-3 p-3 rounded-lg border cursor-pointer transition-colors ${
                    form.plantilla === p.codigo
                      ? 'bg-[var(--lg-primary)]/10 border-[var(--lg-primary)]/50'
                      : 'bg-white/5 border-white/5 hover:bg-white/10'
                  }`}
                >
                  <input
                    type="radio"
                    name="plantilla"
                    value={p.codigo}
                    checked={form.plantilla === p.codigo}
                    onChange={() => elegirPlantilla(p.codigo)}
                    className="bg-transparent border-white/20 text-[var(--lg-primary-fixed-dim)] focus:ring-[var(--lg-primary-fixed-dim)]"
                  />
                  <span className="text-sm text-[var(--lg-on-surface)]">{p.etiqueta}</span>
                  <span className="ml-auto text-[10px] font-bold tracking-wider text-[var(--lg-on-surface-variant)]">
                    {p.codigo}
                  </span>
                </label>
              ))}
            </div>
            <p className="mt-2 text-xs text-[var(--lg-on-surface-variant)] leading-relaxed">
              El demo copia los módulos, formularios de fichas y catálogos (agentes de higiene,
              tipos de equipo, opciones) del proyecto elegido. <strong>No</strong> trae sus subproyectos,
              fichas, equipos, personal ni usuarios, y nada de lo que crees dentro del demo aparecerá en
              el proyecto original.
            </p>
          </GlassField>
        )}

        <GlassField label={esDemo ? 'Nombre del Demo' : 'Nombre del Proyecto'}>
          <GlassInput
            placeholder={esDemo ? 'Ej. Demo San Martín' : 'Ej. Alpha Prime'}
            value={form.nombre}
            onChange={(e) => setForm((p) => ({ ...p, nombre: e.target.value }))}
            required
          />
        </GlassField>

        <GlassField label="Código (Identificador)">
          <GlassInput
            placeholder={esDemo ? 'DEMO-SM' : 'PRJ-001'}
            className="uppercase"
            value={form.codigo}
            onChange={(e) => setForm((p) => ({ ...p, codigo: e.target.value.toUpperCase() }))}
            required
          />
        </GlassField>

        <GlassField label="Icono Principal">
          <IconPicker value={form.icono} onChange={(icono) => setForm((p) => ({ ...p, icono }))} />
        </GlassField>

        <GlassField label={esDemo ? 'Módulos (heredados de la plantilla)' : 'Módulos Activos'}>
          <div className="space-y-2">
            {MODULOS_DISPONIBLES.map((modulo) => (
              <label
                key={modulo.id}
                className="flex items-center gap-3 p-3 rounded-lg bg-white/5 border border-white/5 cursor-pointer hover:bg-white/10"
              >
                <input
                  type="checkbox"
                  checked={form.modulos.includes(modulo.id)}
                  onChange={() => toggleModulo(modulo.id)}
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
          {saving ? 'Creando…' : esDemo ? 'Crear entorno demo' : 'Inicializar Proyecto'}
        </GlassButton>
      </form>
    </GlassModal>
  );
}

function TipoOption({
  activo,
  icono,
  titulo,
  detalle,
  onClick,
}: {
  activo: boolean;
  icono: string;
  titulo: string;
  detalle: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={activo}
      className={`flex items-center gap-3 p-3 rounded-lg border text-left transition-colors ${
        activo
          ? 'bg-[var(--lg-primary)]/10 border-[var(--lg-primary)]/50'
          : 'bg-white/5 border-white/5 hover:bg-white/10'
      }`}
    >
      <span
        className={`material-symbols-outlined ${
          activo ? 'text-[var(--lg-primary)]' : 'text-[var(--lg-on-surface-variant)]'
        }`}
      >
        {icono}
      </span>
      <span className="min-w-0">
        <span className="block text-sm font-medium text-[var(--lg-on-surface)]">{titulo}</span>
        <span className="block text-[11px] text-[var(--lg-on-surface-variant)] truncate">{detalle}</span>
      </span>
    </button>
  );
}
