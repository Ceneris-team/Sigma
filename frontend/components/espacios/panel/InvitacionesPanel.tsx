'use client';

import { useEffect, useState } from 'react';
import { fetchInvitacionesEspacio, gestionarInvitacionEspacio } from '@/modules/espacios/api';
import { ROL_LABEL } from '@/modules/espacios/constants';
import type { InvitacionOrganizacion } from '@/modules/espacios/usuarios-api';
import { GlassButton } from '../ui/GlassButton';
import { GlassCard } from '../ui/GlassCard';
import { GlassModal } from '../ui/GlassModal';

const ESTADOS = {
  pendiente: 'Pendiente',
  aceptada: 'Aceptada',
  revocada: 'Revocada',
  vencida: 'Vencida',
};

export function InvitacionesPanel({ espacioId }: { espacioId: string }) {
  const [filas, setFilas] = useState<InvitacionOrganizacion[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [ocupada, setOcupada] = useState(false);
  const [porRevocar, setPorRevocar] = useState<InvitacionOrganizacion | null>(null);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    let vigente = true;
    void fetchInvitacionesEspacio(espacioId).then(
      (datos) => { if (vigente) setFilas(datos); },
      (err: unknown) => {
        if (vigente) setError(err instanceof Error ? err.message : 'No se pudieron cargar las invitaciones.');
      },
    );
    return () => { vigente = false; };
  }, [espacioId, revision]);

  async function gestionar(fila: InvitacionOrganizacion, accion: 'reenviar' | 'revocar') {
    if (ocupada) return;
    setOcupada(true);
    setError(null);
    setMensaje(null);
    try {
      await gestionarInvitacionEspacio(espacioId, fila.id, accion);
      setPorRevocar(null);
      setMensaje(accion === 'reenviar' ? `Invitación reenviada a ${fila.email}.` : `Invitación de ${fila.email} revocada.`);
      setFilas(null);
      setRevision((valor) => valor + 1);
    } catch (err) {
      setPorRevocar(null);
      setError(err instanceof Error ? err.message : 'No se pudo gestionar la invitación.');
      setRevision((valor) => valor + 1);
    } finally {
      setOcupada(false);
    }
  }

  if (filas?.length === 0 && !mensaje && !error) return null;

  return (
    <section className="mt-8" aria-labelledby="titulo-invitaciones">
      <h3 id="titulo-invitaciones" className="mb-4 text-xl font-semibold text-[var(--lg-on-surface)]">
        Invitaciones
      </h3>
      {mensaje && <p role="status" className="mb-3 text-sm">{mensaje}</p>}
      {error && (
        <div className="mb-3 flex flex-wrap items-center gap-3">
          <p role="alert" className="text-sm text-[var(--lg-error)]">{error}</p>
          {filas === null && (
            <GlassButton variant="ghost" onClick={() => {
              setError(null);
              setRevision((valor) => valor + 1);
            }}>
              Reintentar
            </GlassButton>
          )}
        </div>
      )}
      <GlassCard className="!p-0 overflow-x-auto">
        {filas === null ? (
          !error && <p role="status" className="p-5 text-sm">Cargando invitaciones…</p>
        ) : filas.length === 0 ? (
          <p className="p-5 text-sm">Aún no hay invitaciones en este espacio.</p>
        ) : (
          <table className="w-full text-left text-sm">
            <thead className="border-b border-white/10 text-[var(--lg-on-surface-variant)]">
              <tr>
                {['Correo', 'Rol', 'Estado', 'Vencimiento', 'Acciones'].map((columna) => (
                  <th key={columna} scope="col" className="px-4 py-3">{columna}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filas.map((fila) => (
                <tr key={fila.id} className="border-b border-white/5">
                  <td className="px-4 py-3">{fila.email}</td>
                  <td className="px-4 py-3">{ROL_LABEL[fila.rol]}</td>
                  <td className="px-4 py-3">{ESTADOS[fila.estado]}</td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    {new Date(fila.expiraEn).toLocaleString('es-PE', { dateStyle: 'short', timeStyle: 'short' })}
                  </td>
                  <td className="px-4 py-3">
                    {(fila.estado === 'pendiente' || fila.estado === 'vencida') && (
                      <div className="flex flex-wrap gap-2">
                        <GlassButton variant="ghost" className="!px-3 !py-1.5 disabled:opacity-50" disabled={ocupada}
                          aria-label={`Reenviar invitación a ${fila.email}`} onClick={() => void gestionar(fila, 'reenviar')}>
                          Reenviar
                        </GlassButton>
                        <GlassButton variant="danger" className="!px-3 !py-1.5 disabled:opacity-50" disabled={ocupada}
                          aria-label={`Revocar invitación de ${fila.email}`} onClick={() => setPorRevocar(fila)}>
                          Revocar
                        </GlassButton>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </GlassCard>
      {porRevocar && (
        <GlassModal open title="Revocar invitación" tone="danger" onClose={() => { if (!ocupada) setPorRevocar(null); }}>
          <p className="mb-5 text-sm">El enlace enviado a {porRevocar.email} dejará de funcionar.</p>
          <div className="flex flex-wrap justify-end gap-2">
            <GlassButton variant="ghost" disabled={ocupada} onClick={() => setPorRevocar(null)}>Cancelar</GlassButton>
            <GlassButton variant="danger" disabled={ocupada} onClick={() => void gestionar(porRevocar, 'revocar')}>
              {ocupada ? 'Revocando…' : 'Revocar invitación'}
            </GlassButton>
          </div>
        </GlassModal>
      )}
    </section>
  );
}
