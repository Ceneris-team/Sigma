'use client';

import { useEspacioContext } from '@/modules/espacios/EspacioContext';
import { useUsuariosEspacio } from '@/modules/espacios/hooks';
import type { UsuarioEspacio } from '@/modules/espacios/types';
import { GlassCard } from '../../ui/GlassCard';

function ListaUsuarios({ titulo, usuarios }: { titulo: string; usuarios: UsuarioEspacio[] }) {
  return (
    <GlassCard className="flex-1">
      <h3 className="text-lg font-medium text-[var(--lg-on-surface)] mb-6 border-b border-white/10 pb-4">
        {titulo} <span className="text-[var(--lg-on-surface-variant)] text-sm font-normal">({usuarios.length})</span>
      </h3>
      {usuarios.length === 0 ? (
        <p className="text-sm text-[var(--lg-on-surface-variant)]">Sin usuarios asignados.</p>
      ) : (
        <ul className="space-y-3">
          {usuarios.map((u) => (
            <li key={u.id} className="flex items-center gap-3 bg-black/20 border border-white/5 rounded-lg px-3 py-2">
              <div className="w-8 h-8 rounded-full bg-[var(--lg-surface-bright)] flex items-center justify-center text-[var(--lg-primary)] font-bold text-xs">
                {u.nombre.slice(0, 2).toUpperCase()}
              </div>
              <div className="min-w-0">
                <p className="text-[var(--lg-on-surface)] text-sm truncate">{u.nombre}</p>
                <p className="text-[var(--lg-on-surface-variant)] text-xs truncate">{u.email}</p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </GlassCard>
  );
}

export function MonitoristasLideresTab() {
  const { espacio } = useEspacioContext();
  const { usuarios } = useUsuariosEspacio(espacio.id);

  const monitoristas = usuarios.filter((u) => u.rol === 'monitorista');
  const lideres = usuarios.filter((u) => u.rol === 'lider');

  return (
    <div>
      <header className="mb-8">
        <p className="text-xs font-semibold text-[var(--lg-primary)] mb-1 tracking-widest uppercase">
          {espacio.nombre}
        </p>
        <h2 className="text-4xl font-bold text-[var(--lg-on-surface)] leading-none">Monitoristas y Líderes</h2>
      </header>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <ListaUsuarios titulo="Monitoristas" usuarios={monitoristas} />
        <ListaUsuarios titulo="Líderes de Proyecto" usuarios={lideres} />
      </div>
    </div>
  );
}
