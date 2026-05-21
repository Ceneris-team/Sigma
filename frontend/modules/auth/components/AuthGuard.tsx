'use client';

import { useEffect, useRef } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { authService } from '../services/auth.service';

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
  const router   = useRouter();
  const pathname = usePathname();
  const verified = useRef(false);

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
      }
    })();
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return <>{children}</>;
}
