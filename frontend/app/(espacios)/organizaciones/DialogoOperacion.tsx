'use client';

// HU-46 (SIG-595): diálogo de las tres operaciones del owner sobre una
// organización. Todas piden un motivo, que queda en la auditoría.
import { useState } from 'react';
import { GlassButton } from '@/components/espacios/ui/GlassButton';
import { GlassModal } from '@/components/espacios/ui/GlassModal';
import { getErrorMessage } from '@/lib/api';
import {
  cambiarPlan,
  etiquetaPlan,
  MOTIVO_MAX,
  MOTIVO_MIN,
  motivoValido,
  reactivarOrganizacion,
  suspenderOrganizacion,
  type OrganizacionListado,
} from '@/modules/organizaciones/api';

export type Operacion = 'plan' | 'suspender' | 'reactivar';

interface Props {
  operacion: Operacion;
  organizacion: OrganizacionListado;
  planesDisponibles: string[];
  onCerrar: () => void;
  /** Se llama tras una operación correcta, con un texto para el aviso. */
  onHecho: (aviso: string) => void;
}

const TITULO: Record<Operacion, string> = {
  plan: 'Cambiar plan',
  suspender: 'Suspender organización',
  reactivar: 'Reactivar organización',
};

export function DialogoOperacion({ operacion, organizacion, planesDisponibles, onCerrar, onHecho }: Props) {
  const otrosPlanes = planesDisponibles.filter((p) => p !== organizacion.plan);
  const [plan, setPlan] = useState(otrosPlanes[0] ?? '');
  const [motivo, setMotivo] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const puedeEnviar = motivoValido(motivo) && (operacion !== 'plan' || !!plan) && !enviando;

  async function confirmar() {
    if (!puedeEnviar) return;
    setEnviando(true);
    setError(null);
    try {
      const m = motivo.trim();
      if (operacion === 'plan') {
        await cambiarPlan(organizacion.id, plan, m);
        onHecho(`${organizacion.nombre} pasó al plan ${etiquetaPlan(plan)}.`);
      } else if (operacion === 'suspender') {
        await suspenderOrganizacion(organizacion.id, m);
        onHecho(`${organizacion.nombre} quedó suspendida.`);
      } else {
        await reactivarOrganizacion(organizacion.id, m);
        onHecho(`${organizacion.nombre} quedó reactivada.`);
      }
    } catch (err) {
      setError(getErrorMessage(err, 'No se pudo completar la operación.'));
      setEnviando(false);
    }
  }

  function cerrar() {
    if (!enviando) onCerrar();
  }

  const largo = motivo.trim().length;

  return (
    <GlassModal
      open
      onClose={cerrar}
      title={TITULO[operacion]}
      tone={operacion === 'suspender' ? 'danger' : 'neutral'}
    >
      <p className="text-sm text-[var(--lg-on-surface-variant)] mb-5">
        <span className="text-[var(--lg-on-surface)] font-medium">{organizacion.nombre}</span>{' '}
        (<span className="font-mono">{organizacion.codigo}</span>)
        {operacion === 'plan' && <> · plan actual: {etiquetaPlan(organizacion.plan)}</>}
      </p>

      {operacion === 'suspender' && (
        <p className="text-sm mb-5 rounded-lg border border-[var(--lg-error)]/30 bg-[var(--lg-error)]/10 p-3">
          {organizacion.uso.usuarios === 1
            ? 'Su único usuario perderá'
            : `Sus ${organizacion.uso.usuarios} usuarios perderán`}{' '}
          el acceso al momento, también con la sesión abierta. Sus datos no se borran y el acceso vuelve al
          reactivarla.
        </p>
      )}
      {operacion === 'reactivar' && organizacion.suspension && (
        <p className="text-sm mb-5 text-[var(--lg-on-surface-variant)]">
          Suspendida el {new Date(organizacion.suspension.desde).toLocaleString('es-PE')} por:{' '}
          <span className="text-[var(--lg-on-surface)]">{organizacion.suspension.motivo}</span>
        </p>
      )}

      {operacion === 'plan' && (
        <label className="block mb-4">
          <span className="block text-sm font-medium mb-1">Nuevo plan</span>
          {otrosPlanes.length === 0 ? (
            <p className="text-sm text-[var(--lg-on-surface-variant)]">
              No hay otro plan configurado. Los planes salen de LIMITES_USUARIOS_POR_PLAN en el servidor.
            </p>
          ) : (
            <select
              value={plan}
              onChange={(e) => setPlan(e.target.value)}
              className="h-10 w-full rounded-lg border border-[var(--lg-outline-variant)] bg-[var(--lg-surface-container)] px-3 text-sm text-[var(--lg-on-surface)]"
            >
              {otrosPlanes.map((p) => (
                <option key={p} value={p}>
                  {etiquetaPlan(p)}
                </option>
              ))}
            </select>
          )}
        </label>
      )}

      <label className="block mb-2">
        <span className="block text-sm font-medium mb-1">Motivo</span>
        <textarea
          value={motivo}
          onChange={(e) => setMotivo(e.target.value)}
          maxLength={MOTIVO_MAX}
          rows={3}
          placeholder="Queda en la auditoría de la organización"
          className="w-full rounded-lg border border-[var(--lg-outline-variant)] bg-[var(--lg-surface-container)] p-3 text-sm text-[var(--lg-on-surface)] focus:outline-none focus:border-[var(--lg-primary)]"
        />
      </label>
      <p className="text-xs text-[var(--lg-on-surface-variant)] mb-6">
        {largo < MOTIVO_MIN ? `Mínimo ${MOTIVO_MIN} caracteres.` : `${largo}/${MOTIVO_MAX}`}
      </p>

      {error && (
        <p role="alert" className="text-sm text-[var(--lg-error)] mb-4">
          {error}
        </p>
      )}

      <div className="flex gap-3">
        <GlassButton
          variant={operacion === 'suspender' ? 'danger' : 'primary'}
          type="button"
          className="flex-1 disabled:opacity-50 disabled:pointer-events-none"
          disabled={!puedeEnviar}
          onClick={() => void confirmar()}
        >
          {enviando ? 'Guardando…' : TITULO[operacion].split(' ')[0]}
        </GlassButton>
        <GlassButton variant="ghost" type="button" className="flex-1" disabled={enviando} onClick={cerrar}>
          Cancelar
        </GlassButton>
      </div>
    </GlassModal>
  );
}
