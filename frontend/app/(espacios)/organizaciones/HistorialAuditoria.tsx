'use client';

// HU-46 (SIG-595): historial de cambios de plan, suspensiones y
// reactivaciones de una organización (auditoria_acciones, inmutable).
import { useEffect, useState } from 'react';
import { GlassModal } from '@/components/espacios/ui/GlassModal';
import { getErrorMessage } from '@/lib/api';
import {
  describirAuditoria,
  fetchAuditoriaOrganizacion,
  motivoAuditoria,
  type EntradaAuditoria,
  type OrganizacionListado,
} from '@/modules/organizaciones/api';

interface Props {
  organizacion: OrganizacionListado;
  onCerrar: () => void;
}

export function HistorialAuditoria({ organizacion, onCerrar }: Props) {
  const [entradas, setEntradas] = useState<EntradaAuditoria[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let vigente = true;
    fetchAuditoriaOrganizacion(organizacion.id)
      .then((r) => {
        if (vigente) setEntradas(r);
      })
      .catch((err: unknown) => {
        if (vigente) setError(getErrorMessage(err, 'No se pudo cargar el historial.'));
      });
    return () => {
      vigente = false;
    };
  }, [organizacion.id]);

  return (
    <GlassModal open onClose={onCerrar} title={`Historial · ${organizacion.nombre}`} maxWidthClassName="max-w-2xl">
      {error && (
        <p role="alert" className="text-sm text-[var(--lg-error)]">
          {error}
        </p>
      )}
      {!error && entradas === null && (
        <p className="text-sm text-[var(--lg-on-surface-variant)]">Cargando historial…</p>
      )}
      {entradas?.length === 0 && (
        <p className="text-sm text-[var(--lg-on-surface-variant)]">
          Todavía no hay cambios de plan, suspensiones ni reactivaciones.
        </p>
      )}
      {entradas && entradas.length > 0 && (
        <ol className="space-y-3" aria-label="Operaciones auditadas">
          {entradas.map((e) => {
            const motivo = motivoAuditoria(e);
            return (
              <li key={e.id} className="rounded-lg border border-[var(--lg-outline-variant)] p-3 text-sm">
                <div className="flex flex-wrap justify-between gap-2">
                  <span className="font-medium text-[var(--lg-on-surface)]">{describirAuditoria(e)}</span>
                  <time dateTime={e.fecha} className="text-xs text-[var(--lg-on-surface-variant)]">
                    {new Date(e.fecha).toLocaleString('es-PE')}
                  </time>
                </div>
                {motivo && <p className="mt-1 text-[var(--lg-on-surface)]">Motivo: {motivo}</p>}
                <p className="mt-1 text-xs text-[var(--lg-on-surface-variant)]">
                  {e.usuario ? `${e.usuario.nombre || e.usuario.email} (${e.usuario.email})` : 'Usuario eliminado'}
                  {e.ip ? ` · IP ${e.ip}` : ''}
                </p>
              </li>
            );
          })}
        </ol>
      )}
    </GlassModal>
  );
}
