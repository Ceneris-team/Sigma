'use client';

import { useEspacioContext } from '@/modules/espacios/EspacioContext';
import { useNotificacionesEspacio } from '@/modules/espacios/hooks';
import { ConfiguracionNotificaciones } from '@/modules/notificaciones/ConfiguracionNotificaciones';
import { GlassCard } from '../../ui/GlassCard';

function formatearFecha(iso: string): string {
  return new Date(iso).toLocaleString('es-PE', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function NotificacionesTab() {
  const { espacio } = useEspacioContext();
  const { notificaciones, marcarLeida } = useNotificacionesEspacio(espacio.id, espacio.notificaciones);

  return (
    <div>
      <header className="mb-8">
        <p className="text-xs font-semibold text-[var(--lg-primary)] mb-1 tracking-widest uppercase">
          {espacio.nombre}
        </p>
        <h2 className="text-4xl font-bold text-[var(--lg-on-surface)] leading-none">Notificaciones</h2>
      </header>

      <ConfiguracionNotificaciones key={espacio.codigo} codigo={espacio.codigo} />

      <h3 className="mb-3 mt-6 text-lg font-semibold">Bandeja del espacio</h3>
      <GlassCard className="!p-0 overflow-hidden">
        {notificaciones.length === 0 ? (
          <p className="px-6 py-8 text-center text-sm text-[var(--lg-on-surface-variant)]">
            No hay notificaciones.
          </p>
        ) : (
          <ul className="divide-y divide-white/5">
            {notificaciones.map((n) => (
              <li
                key={n.id}
                className={`px-6 py-4 flex items-start gap-4 transition-colors ${
                  n.leida ? '' : 'bg-[var(--lg-primary)]/5'
                }`}
              >
                <span
                  className={`mt-1.5 w-2 h-2 rounded-full shrink-0 ${
                    n.leida ? 'bg-transparent' : 'bg-[var(--lg-primary-fixed-dim)] shadow-[0_0_6px_#00dce5]'
                  }`}
                />
                <div className="min-w-0 flex-1">
                  <p className="text-[var(--lg-on-surface)] text-sm font-medium">{n.titulo}</p>
                  <p className="text-[var(--lg-on-surface-variant)] text-sm mt-0.5">{n.mensaje}</p>
                  <p className="text-[var(--lg-on-surface-variant)] text-xs mt-2">{formatearFecha(n.fecha)}</p>
                </div>
                {!n.leida && (
                  <button
                    onClick={() => marcarLeida(n.id)}
                    className="text-xs text-[var(--lg-primary)] hover:underline shrink-0"
                  >
                    Marcar leída
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </GlassCard>
    </div>
  );
}
