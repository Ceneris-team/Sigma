'use client';

import { useSyncExternalStore } from 'react';
import { IconFlask } from '@tabler/icons-react';
import { getProgramaActivo } from '@/lib/programa-activo';
import { authService } from '@/modules/auth/services/auth.service';

// localStorage no existe en SSR: se lee solo en cliente (snapshot del servidor = null)
// para no provocar un mismatch de hidratación.
function leerNombreDemo(): string | null {
  const activo = getProgramaActivo();
  if (activo?.esDemo) return activo.nombre || activo.codigo;
  const usuario = authService.getUsuario();
  if (usuario?.programa?.esDemo) return usuario.programa.nombre || usuario.programa.codigo;
  return null;
}

function suscribir(callback: () => void): () => void {
  window.addEventListener('storage', callback);
  return () => window.removeEventListener('storage', callback);
}

/**
 * Aviso "ENTORNO DEMO" en los dashboards. Se muestra cuando el espacio activo
 * (owner que entró a un demo) o el programa del usuario logueado es un demo,
 * para que nadie confunda los datos de prueba con los reales.
 */
export function DemoBadge({ className = '' }: { className?: string }) {
  const nombre = useSyncExternalStore(suscribir, leerNombreDemo, () => null);

  if (!nombre) return null;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border border-amber-400/50 bg-amber-400/15 px-2.5 py-1 text-[10.5px] font-bold uppercase tracking-[0.12em] text-amber-600 dark:text-amber-300 ${className}`}
      title={`Estás en el entorno de prueba "${nombre}". Nada de lo que hagas aquí afecta a los proyectos reales.`}
    >
      <IconFlask size={13} />
      Entorno demo
    </span>
  );
}
