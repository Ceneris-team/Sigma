'use client';

import { useState, useCallback, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { authService } from '../services/auth.service';
import { ApiError } from '@/lib/api';
import type { LoginDto, UsuarioAuth } from '@/types/auth.types';
import { ROL_MONITORISTA, RUTA_INICIO_MONITORISTA, ROL_OWNER, RUTA_INICIO_OWNER } from '../monitorista-access';

// Solo permitimos rutas internas en `next` para evitar open-redirect
function safeNext(raw: string | null, defaultRoute: string): string {
  if (!raw) return defaultRoute;
  if (!raw.startsWith('/') || raw.startsWith('//')) return defaultRoute;
  if (raw === '/login') return defaultRoute;
  return raw;
}

// Lee `?next=` directamente de la URL en el momento del login.
// Evita useSearchParams (que requiere Suspense boundary en pre-render).
function readNextFromUrl(): string | null {
  if (typeof window === 'undefined') return null;
  const params = new URLSearchParams(window.location.search);
  return params.get('next');
}

export function rutaInicioParaRol(rolNombre: string | undefined): string {
  const rol = rolNombre?.toLowerCase();
  if (rol === ROL_MONITORISTA) return RUTA_INICIO_MONITORISTA;
  if (rol === ROL_OWNER) return RUTA_INICIO_OWNER;
  return '/inicio';
}

export function useAuth() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error,   setError]   = useState<string | null>(null);
  // Lazy initializer: se ejecuta solo en el primer render (cliente).
  // Sirve el caché de localStorage sin provocar un re-render extra.
  const [usuario, setUsuario] = useState<UsuarioAuth | null>(() =>
    typeof window !== 'undefined' ? authService.getUsuario() : null
  );

  // Verifica la sesión contra el backend y actualiza con datos frescos.
  useEffect(() => {
    let active = true;
    (async () => {
      const session = await authService.verifySession();
      if (!active) return;
      if (session?.usuario) {
        setUsuario(session.usuario);
      } else {
        setUsuario(authService.getUsuario());
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const login = useCallback(async (dto: LoginDto, opts?: { skipRedirect?: boolean }): Promise<UsuarioAuth | null> => {
    setLoading(true);
    setError(null);
    try {
      const data = await authService.login(dto);
      const usuarioLogueado = data.usuario ?? null;
      if (!opts?.skipRedirect) {
        const defaultRoute = rutaInicioParaRol(usuarioLogueado?.rol?.nombre);
        const next = safeNext(readNextFromUrl(), defaultRoute);
        router.replace(next);
      }
      return usuarioLogueado;
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 401) setError('Correo o contraseña incorrectos');
        else if (err.status === 403) setError(err.message);
        else setError('Error al conectar con el servidor');
      } else {
        setError('Error inesperado. Intenta nuevamente.');
      }
      return null;
    } finally {
      setLoading(false);
    }
  }, [router]);

  const logout = useCallback(async () => {
    await authService.logout();
    setUsuario(null);
    router.replace('/login');
  }, [router]);

  return {
    login,
    logout,
    loading,
    error,
    isAuthenticated: !!usuario,
    usuario,
    tienePermiso:    authService.tienePermiso.bind(authService),
  };
}
