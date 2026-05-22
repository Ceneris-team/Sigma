// Auth client-side.
// Token: vive en cookie HttpOnly seteada por el backend. JS no la lee ni la guarda.
// localStorage solo cachea metadata UI (usuario + permisos) — no es fuente de verdad.

import { apiFetch } from '@/lib/api';
import type { LoginDto, LoginResponse, PermisosMap, UsuarioAuth } from '@/types/auth.types';

const USER_KEY     = 'sigma_user';
const PERMISOS_KEY = 'sigma_permisos';

type LoginResponseBody = Omit<LoginResponse, 'accessToken'>;

type MeResponse = {
  usuario: UsuarioAuth;
  permisos: PermisosMap;
};

function clearStorage() {
  if (typeof window === 'undefined') return;
  localStorage.removeItem(USER_KEY);
  localStorage.removeItem(PERMISOS_KEY);
}

export const authService = {
  // ── Login ────────────────────────────────────────────────────────────────
  async login(dto: LoginDto): Promise<LoginResponseBody> {
    // El backend setea cookie HttpOnly con el JWT y devuelve datos del usuario
    const data = await apiFetch<LoginResponseBody>('/auth/login', {
      method: 'POST',
      body: dto,
    });

    localStorage.setItem(USER_KEY, JSON.stringify(data.usuario));

    // Cargar permisos (también vía cookie, ya autenticado)
    const permisos = await apiFetch<PermisosMap>('/auth/permisos');
    localStorage.setItem(PERMISOS_KEY, JSON.stringify(permisos));

    return data;
  },

  // ── Logout — backend limpia la cookie ────────────────────────────────────
  async logout(): Promise<void> {
    await apiFetch('/auth/logout', { method: 'POST' }).catch(() => {});
    clearStorage();
  },

  // Limpieza local sin backend — para 401/expirado.
  clearSession(): void {
    clearStorage();
  },

  /**
   * Verifica la sesión contra el backend (la única fuente de verdad).
   * Devuelve usuario+permisos si la cookie es válida; null si no.
   * Actualiza el caché de localStorage de paso.
   */
  async verifySession(): Promise<MeResponse | null> {
    try {
      const data = await apiFetch<MeResponse>('/auth/me');
      if (typeof window !== 'undefined') {
        localStorage.setItem(USER_KEY,     JSON.stringify(data.usuario));
        localStorage.setItem(PERMISOS_KEY, JSON.stringify(data.permisos));
      }
      return data;
    } catch {
      clearStorage();
      return null;
    }
  },

  // ── Cache de UI (no security) ────────────────────────────────────────────
  getUsuario(): UsuarioAuth | null {
    if (typeof window === 'undefined') return null;
    const raw = localStorage.getItem(USER_KEY);
    if (!raw) return null;
    try { return JSON.parse(raw) as UsuarioAuth; } catch { return null; }
  },

  getPermisos(): PermisosMap {
    if (typeof window === 'undefined') return {};
    const raw = localStorage.getItem(PERMISOS_KEY);
    if (!raw) return {};
    try { return JSON.parse(raw) as PermisosMap; } catch { return {}; }
  },

  /**
   * Optimista: si tenemos caché del usuario, asumimos sesión.
   * La verificación real la hace AuthGuard llamando a /auth/me.
   */
  isAuthenticated(): boolean {
    return !!this.getUsuario();
  },

  tienePermiso(modulo: string, accion: string): boolean {
    const permisos = this.getPermisos();
    return permisos[modulo]?.includes(accion) ?? false;
  },
};
