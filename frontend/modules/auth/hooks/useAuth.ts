'use client';

import { useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { authService } from '../services/auth.service';
import { ApiError } from '@/lib/api';
import type { LoginDto } from '@/types/auth.types';

export function useAuth() {
  const router  = useRouter();
  const [loading, setLoading] = useState(false);
  const [error,   setError]   = useState<string | null>(null);

  const login = useCallback(async (dto: LoginDto) => {
    setLoading(true);
    setError(null);
    try {
      await authService.login(dto);
      router.push('/dashboard');
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 401) setError('Correo o contraseña incorrectos');
        else if (err.status === 403) setError(err.message);
        else setError('Error al conectar con el servidor');
      } else {
        setError('Error inesperado. Intenta nuevamente.');
      }
    } finally {
      setLoading(false);
    }
  }, [router]);

  const logout = useCallback(async () => {
    await authService.logout();
    router.push('/login');
  }, [router]);

  return {
    login,
    logout,
    loading,
    error,
    isAuthenticated: authService.isAuthenticated(),
    usuario:         authService.getUsuario(),
    tienePermiso:    authService.tienePermiso.bind(authService),
  };
}
