'use client';

import { useState } from 'react';
import { MODULOS_DISPONIBLES } from '@/modules/espacios/constants';
import type { CrearEspacioInput, IconoEspacio, ModuloEspacioId } from '@/modules/espacios/types';
import { GlassButton } from '../ui/GlassButton';
import { GlassField, GlassInput } from '../ui/GlassInput';
import { GlassModal } from '../ui/GlassModal';
import { IconPicker } from './IconPicker';

interface CreateEspacioModalProps {
  open: boolean;
  onClose: () => void;
  onCreate: (input: CrearEspacioInput) => Promise<unknown>;
}

const ESTADO_INICIAL = {
  nombre: '',
  codigo: '',
  icono: 'corporate_fare' as IconoEspacio,
  modulos: ['fichas_campo', 'reportes_campo'] as ModuloEspacioId[],
};

export function CreateEspacioModal({ open, onClose, onCreate }: CreateEspacioModalProps) {
  const [form, setForm] = useState(ESTADO_INICIAL);
  const [saving, setSaving] = useState(false);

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
    onClose();
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.nombre.trim() || !form.codigo.trim()) return;
    setSaving(true);
    try {
      await onCreate(form);
      handleClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <GlassModal open={open} onClose={handleClose} title="Nuevo Espacio">
      <form className="space-y-6" onSubmit={handleSubmit}>
        <GlassField label="Nombre del Proyecto">
          <GlassInput
            placeholder="Ej. Alpha Prime"
            value={form.nombre}
            onChange={(e) => setForm((p) => ({ ...p, nombre: e.target.value }))}
            required
          />
        </GlassField>

        <GlassField label="Código (Identificador)">
          <GlassInput
            placeholder="PRJ-001"
            className="uppercase"
            value={form.codigo}
            onChange={(e) => setForm((p) => ({ ...p, codigo: e.target.value.toUpperCase() }))}
            required
          />
        </GlassField>

        <GlassField label="Icono Principal">
          <IconPicker value={form.icono} onChange={(icono) => setForm((p) => ({ ...p, icono }))} />
        </GlassField>

        <GlassField label="Módulos Activos">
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

        <GlassButton type="submit" className="w-full" disabled={saving}>
          {saving ? 'Creando…' : 'Inicializar Proyecto'}
        </GlassButton>
      </form>
    </GlassModal>
  );
}
