'use client';

import { useEffect, useRef, useState } from 'react';
import { IconEye, IconEyeOff } from '@tabler/icons-react';
import type { CrearUsuarioEspacioInput } from '@/modules/espacios/types';
import { GlassButton } from '../ui/GlassButton';
import { GlassField, GlassInput } from '../ui/GlassInput';
import { GlassModal } from '../ui/GlassModal';
import { PersonalVinculableSelect } from './PersonalVinculableSelect';

interface UsuarioFormModalProps {
  open: boolean;
  onClose: () => void;
  onCreate: (input: CrearUsuarioEspacioInput) => Promise<unknown>;
}

const ROLES = [
  { value: 'administrador', label: 'Administrador', icono: 'manage_accounts' },
  { value: 'lider', label: 'Líder de Proyecto', icono: 'supervisor_account' },
  { value: 'gabinete', label: 'Gabinete', icono: 'fact_check' },
  { value: 'monitorista', label: 'Monitorista', icono: 'monitoring' },
  // Cerro Verde, pensado para un único usuario: firma final de cadenas ya
  // aprobadas por gabinete.
  { value: 'administrador_contrato', label: 'Administrador de Contrato', icono: 'verified' },
] as const;

const ESTADO_INICIAL = {
  apellidos: '',
  nombres: '',
  email: '',
  contrasena: '',
  rol: '' as CrearUsuarioEspacioInput['rol'] | '',
  personalId: null as string | null,
  personalNombre: null as string | null,
};

/** Roles que obligan a enlazar una ficha de planilla. El monitorista firma
 *  fichas de campo y debe poder asignarse al equipo de un proyecto, y eso
 *  sale de `personal`, no de `usuarios`. */
const ROLES_REQUIEREN_PERSONAL: ReadonlyArray<CrearUsuarioEspacioInput['rol']> = ['monitorista'];

function RolSelect({
  value,
  onChange,
}: {
  value: string;
  onChange: (val: CrearUsuarioEspacioInput['rol']) => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function handleOutside(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [open]);

  const selected = ROLES.find((r) => r.value === value);

  return (
    <div ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={`w-full flex items-center justify-between bg-white/5 border-b px-4 py-3 text-base rounded-t-md transition-colors focus:outline-none ${
          open
            ? 'border-[var(--lg-primary-fixed-dim)] bg-white/10'
            : 'border-white/10 hover:bg-white/8'
        }`}
      >
        <span
          className={
            selected
              ? 'text-[var(--lg-on-surface)] flex items-center gap-2'
              : 'text-[var(--lg-on-surface-variant)]'
          }
        >
          {selected ? (
            <>
              <span className="material-symbols-outlined text-[16px] text-[var(--lg-primary)]">
                {selected.icono}
              </span>
              {selected.label}
            </>
          ) : (
            'Seleccionar rol'
          )}
        </span>
        <span
          className={`material-symbols-outlined text-[18px] text-[var(--lg-on-surface-variant)] transition-transform duration-200 ${
            open ? 'rotate-180' : ''
          }`}
        >
          expand_more
        </span>
      </button>

      {open && (
        <div className="mt-1.5 rounded-xl border border-white/10 bg-[var(--lg-surface-container)] shadow-[0_8px_32px_rgba(0,0,0,0.5)] overflow-hidden">
          {ROLES.map((rol) => {
            const activo = value === rol.value;
            return (
              <button
                type="button"
                key={rol.value}
                onClick={() => {
                  onChange(rol.value);
                  setOpen(false);
                }}
                className={`w-full text-left px-4 py-3 text-sm flex items-center gap-3 transition-colors ${
                  activo
                    ? 'bg-[var(--lg-primary)]/15 text-[var(--lg-primary)]'
                    : 'text-[var(--lg-on-surface-variant)] hover:bg-white/5 hover:text-[var(--lg-on-surface)]'
                }`}
              >
                <span
                  className={`material-symbols-outlined text-[17px] ${
                    activo ? 'text-[var(--lg-primary)]' : 'text-[var(--lg-on-surface-variant)]/60'
                  }`}
                >
                  {rol.icono}
                </span>
                <span className="flex-1">{rol.label}</span>
                {activo && (
                  <span className="material-symbols-outlined text-[15px] text-[var(--lg-primary)]">
                    check
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function UsuarioFormModal({ open, onClose, onCreate }: UsuarioFormModalProps) {
  const [form, setForm] = useState(ESTADO_INICIAL);
  const [saving, setSaving] = useState(false);
  const [verContrasena, setVerContrasena] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function handleClose() {
    setForm(ESTADO_INICIAL);
    setVerContrasena(false);
    setError(null);
    onClose();
  }

  const requierePersonal = !!form.rol && ROLES_REQUIEREN_PERSONAL.includes(form.rol);
  const faltaPersonal = requierePersonal && !form.personalId;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.apellidos.trim() || !form.nombres.trim() || !form.email.trim() || !form.rol) return;
    if (faltaPersonal) return;
    setSaving(true);
    setError(null);
    try {
      // `personalNombre` es solo para mostrar en el selector; no viaja al backend.
      await onCreate({
        apellidos: form.apellidos,
        nombres: form.nombres,
        email: form.email,
        contrasena: form.contrasena,
        rol: form.rol as CrearUsuarioEspacioInput['rol'],
        personalId: form.personalId,
      });
      handleClose();
    } catch (e) {
      // Se queda en el modal (con lo ya tipeado) para que se pueda corregir
      // y reintentar, en vez de perderse como un error sin manejar.
      setError(e instanceof Error ? e.message : 'No se pudo crear el usuario');
    } finally {
      setSaving(false);
    }
  }

  return (
    <GlassModal open={open} onClose={handleClose} title="Nuevo usuario">
      <form className="space-y-6" onSubmit={handleSubmit}>
        {error && (
          <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
            {error}
          </div>
        )}
        <GlassField label="Apellidos">
          <GlassInput
            value={form.apellidos}
            onChange={(e) => setForm((p) => ({ ...p, apellidos: e.target.value }))}
            placeholder="Ej. López García"
            required
          />
        </GlassField>
        <GlassField label="Nombres">
          <GlassInput
            value={form.nombres}
            onChange={(e) => setForm((p) => ({ ...p, nombres: e.target.value }))}
            placeholder="Ej. María"
            required
          />
        </GlassField>
        <GlassField label="Email">
          <GlassInput
            type="email"
            value={form.email}
            onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
            placeholder="maria.lopez@sigma.com"
            required
          />
        </GlassField>
        <GlassField label="Contraseña">
          <div className="relative">
            <GlassInput
              type={verContrasena ? 'text' : 'password'}
              value={form.contrasena}
              onChange={(e) => setForm((p) => ({ ...p, contrasena: e.target.value }))}
              placeholder="Contraseña"
              className="pr-12"
              minLength={8}
              required
            />
            <button
              type="button"
              onClick={() => setVerContrasena((v) => !v)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--lg-on-surface-variant)] hover:text-[var(--lg-on-surface)] transition-colors"
              tabIndex={-1}
              aria-label={verContrasena ? 'Ocultar contraseña' : 'Ver contraseña'}
            >
              {verContrasena ? <IconEyeOff size={18} /> : <IconEye size={18} />}
            </button>
          </div>
          <p className="mt-1.5 text-xs text-[var(--lg-on-surface-variant)]">Mínimo 8 caracteres.</p>
        </GlassField>
        <GlassField label="Rol">
          <RolSelect
            value={form.rol}
            onChange={(rol) => setForm((p) => ({ ...p, rol }))}
          />
        </GlassField>
        {requierePersonal && (
          <GlassField label="Trabajador de planilla">
            <PersonalVinculableSelect
              value={form.personalId}
              valueLabel={form.personalNombre}
              disabled={saving}
              onChange={(personalId, personalNombre) =>
                setForm((p) => ({ ...p, personalId, personalNombre }))
              }
            />
            <p className="mt-2 text-xs text-[var(--lg-on-surface-variant)]">
              Obligatorio para monitoristas: es lo que permite asignarlo al equipo de un proyecto
              desde Cronograma. Si no aparece, regístrelo antes en Personal → Ver personal →
              Importar Excel.
            </p>
          </GlassField>
        )}
        <div className="pt-2">
          <GlassButton type="submit" className="w-full" disabled={saving || !form.rol || faltaPersonal}>
            {saving ? 'Guardando…' : 'Añadir usuario'}
          </GlassButton>
        </div>
      </form>
    </GlassModal>
  );
}
