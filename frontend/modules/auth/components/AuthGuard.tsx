'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { authService } from '../services/auth.service';
import { ROL_MONITORISTA, esRutaPermitidaParaMonitorista, esRutaDeProgramaPermitida } from '../monitorista-access';
import { puedeEntrarARutaDeEspacios } from '../acceso-espacios';
import { rutaInicioParaUsuario } from '../hooks/useAuth';
import type { UsuarioAuth } from '@/types/auth.types';

/**
 * Protege cualquier subárbol del lado del cliente.
 *
 * No bloquea el render: la fuente de verdad es la cookie HttpOnly del backend.
 * Cualquier `apiFetch` sin sesión recibe 401 → el interceptor limpia el caché
 * y redirige a /login. Aquí solo:
 *
 * - Verificamos UNA vez con `/auth/me` al montar (catch para sesiones que ya
 *   no son válidas pero todavía tienen caché viejo en localStorage).
 * - Si la verificación falla, redirigimos a /login (acompañado de `next`).
 *
 * Renderizamos los hijos siempre — si no hay sesión real, las APIs van a 401
 * antes de mostrar datos sensibles. Esto evita splashes innecesarios y
 * problemas de re-render durante fast refresh / StrictMode.
 */
export function AuthGuard({ children }: { children: React.ReactNode }) {
  const router    = useRouter();
  const pathname  = usePathname();
  const verified  = useRef(false);
  const [rolNombre, setRolNombre] = useState<string | null>(null);
  const [programaCodigo, setProgramaCodigo] = useState<string | null>(null);
  const [usuario, setUsuario] = useState<UsuarioAuth | null>(null);

  // Verificamos la sesión UNA vez con /auth/me al montar.
  useEffect(() => {
    if (verified.current) return;
    verified.current = true;

    let active = true;
    (async () => {
      const session = await authService.verifySession();
      if (!active) return;
      if (!session) {
        const next = pathname && pathname !== '/login' ? `?next=${encodeURIComponent(pathname)}` : '';
        router.replace(`/login${next}`);
        return;
      }
      setUsuario(session.usuario ?? null);
      setRolNombre(session.usuario?.rol?.nombre ?? null);
      // Un demo se comporta como su plantilla (CV → puede navegar toda la app de su espacio).
      setProgramaCodigo(
        session.usuario?.programa?.plantillaCodigo ?? session.usuario?.programa?.codigo ?? null,
      );
    })();
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Selector de proyectos y panel de configuración (ver acceso-espacios): el
  // selector es del owner; un administrador solo entra al panel de SU
  // proyecto. A cualquier otro sitio se le devuelve a su inicio. El backend
  // responde 403 de todos modos; esto evita enseñar una pantalla vacía.
  const fueraDeSuEspacio = !!usuario && !!pathname && !puedeEntrarARutaDeEspacios(usuario, pathname);
  useEffect(() => {
    if (fueraDeSuEspacio) router.replace(rutaInicioParaUsuario(usuario));
  }, [fueraDeSuEspacio, usuario, router]);

  // Re-evaluamos en cada cambio de ruta (incluida navegación client-side),
  // usando el rol ya conocido — no requiere golpear de nuevo el backend.
  // Los usuarios de un programa con dashboard propio (p. ej. Cerro Verde)
  // pueden navegar ese dashboard aunque su rol sea monitorista.
  const denied =
    rolNombre === ROL_MONITORISTA &&
    !!pathname &&
    !esRutaPermitidaParaMonitorista(pathname) &&
    !esRutaDeProgramaPermitida(programaCodigo ?? undefined, pathname);

  if (fueraDeSuEspacio) return null;

  if (denied) {
    return (
      <div className="flex min-h-screen w-full items-center justify-center bg-[var(--pg-bg)] px-4">
        <div className="max-w-md text-center">
          <p className="text-[15px] font-medium text-[#5b7a8e]">
            No tienes permisos para acceder a este módulo.
          </p>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
