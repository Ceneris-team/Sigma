'use client';

import { useState, useCallback, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { authService, SesionNoPersistidaError } from '../services/auth.service';
import { ApiError } from '@/lib/api';
import type { LoginDto, UsuarioAuth } from '@/types/auth.types';
import { rutaEspacio } from '@/lib/rutas-espacio';
import {
  ROL_MONITORISTA,
  RUTA_INICIO_MONITORISTA,
  ROL_OWNER,
  RUTA_INICIO_OWNER,
  RUTA_INICIO_PLANTILLA_EXCEL,
  tieneDashboardPropio,
} from '../monitorista-access';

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

/** Pantalla de inicio por rol, relativa al espacio; la del owner (el selector) es absoluta. */
export function rutaInicioParaRol(rolNombre: string | undefined): string {
  const rol = rolNombre?.toLowerCase();
  if (rol === ROL_MONITORISTA) return RUTA_INICIO_MONITORISTA;
  if (rol === ROL_OWNER) return RUTA_INICIO_OWNER;
  return '/inicio';
}

/**
 * URL de inicio del usuario, dentro de su espacio (/espacios/[codigo]/…): si
 * el preset de su programa tiene dashboard propio (motor excel_plantilla) entra
 * a su inicio sea cual sea su rol; si no, se decide por rol como siempre
 * (inicio, o /campo para el monitorista). El owner, al selector de proyectos.
 */
export function rutaInicioParaUsuario(usuario: UsuarioAuth | null | undefined): string {
  // Un demo hereda el preset de su plantilla, así que su motor ya es el suyo.
  const relativa = tieneDashboardPropio(usuario?.programa?.motorExport)
    ? RUTA_INICIO_PLANTILLA_EXCEL
    : rutaInicioParaRol(usuario?.rol?.nombre);
  const codigo = usuario?.programa?.codigo;
  if (relativa === RUTA_INICIO_OWNER || !codigo) return relativa;
  return rutaEspacio(codigo, relativa);
}

export function useAuth() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error,   setError]   = useState<string | null>(null);
  const [usuario, setUsuario] = useState<UsuarioAuth | null>(null);

  // Sincronizar usuario y permisos con /auth/me (misma fuente que AuthGuard).
  // El estado inicial es null para que SSR y la hidratación del cliente coincidan.
  // localStorage no existe en SSR; no se puede leer en un inicializador
  // perezoso sin provocar un mismatch de hidratación, así que se difiere
  // la lectura de caché a este efecto de montaje, y luego verificamos
  // contra el backend para obtener datos frescos.
  useEffect(() => {
    const cached = authService.getUsuario();
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (cached) setUsuario(cached);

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
        const defaultRoute = rutaInicioParaUsuario(usuarioLogueado);
        const next = safeNext(readNextFromUrl(), defaultRoute);
        router.replace(next);
      }
      return usuarioLogueado;
    } catch (err) {
      if (err instanceof ApiError) {
        // Antes que el 401 genérico: también es 401, pero las credenciales
        // estaban bien y el mensaje de "contraseña incorrecta" despista.
        if (err instanceof SesionNoPersistidaError) setError(err.message);
        else if (err.status === 401) setError('Correo o contraseña incorrectos');
        // 403: cuenta desactivada o bloqueada por intentos fallidos (HU-15).
        else if (err.status === 403) setError(err.message);
        // 429: límite de intentos de login por conexión (HU-15).
        else if (err.status === 429) setError(err.message);
        // status 0: sin conexión con el backend. authService.login ya intentó
        // el login offline con caché local; si llegamos aquí es porque no
        // había una sesión guardada en este dispositivo para esta cuenta.
        else if (err.status === 0) setError(err.message);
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

  /**
   * Cierra la sesión en todos los dispositivos (HU-19, SIG-228), este
   * incluido, previa confirmación. Devuelve false si el usuario se arrepintió
   * o el servidor no respondió.
   */
  const cerrarSesionEnTodos = useCallback(async (): Promise<boolean> => {
    const ok = window.confirm(
      'Se cerrará tu sesión en todos los dispositivos, también en este. ' +
        'Tendrás que volver a iniciar sesión en cada uno. ¿Continuar?',
    );
    if (!ok) return false;
    try {
      await authService.cerrarTodasLasSesiones();
    } catch (err) {
      window.alert(
        err instanceof ApiError && err.status === 0
          ? 'Sin conexión con el servidor: no se pudieron cerrar las sesiones. Inténtalo de nuevo.'
          : 'No se pudieron cerrar las sesiones. Inténtalo de nuevo.',
      );
      return false;
    }
    setUsuario(null);
    router.replace('/login');
    return true;
  }, [router]);

  return {
    login,
    logout,
    cerrarSesionEnTodos,
    loading,
    error,
    isAuthenticated: !!usuario,
    usuario,
    tienePermiso:    authService.tienePermiso.bind(authService),
  };
}
