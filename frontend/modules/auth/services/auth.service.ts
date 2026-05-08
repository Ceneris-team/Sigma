import { apiFetch } from '@/lib/api';
import type { LoginDto, LoginResponse, PermisosMap } from '@/types/auth.types';

const TOKEN_KEY   = 'sigma_token';
const USER_KEY    = 'sigma_user';
const PERMISOS_KEY = 'sigma_permisos';

export const authService = {
  // ── Login ────────────────────────────────────────────────────────────────
  async login(dto: LoginDto): Promise<LoginResponse> {
    const data = await apiFetch<LoginResponse>('/auth/login', {
      method: 'POST',
      body: dto,
    });

    // Guardar en localStorage
    localStorage.setItem(TOKEN_KEY,    data.accessToken);
    localStorage.setItem(USER_KEY,     JSON.stringify(data.usuario));

    // Obtener y guardar permisos
    const permisos = await apiFetch<PermisosMap>('/auth/permisos', {
      token: data.accessToken,
    });
    localStorage.setItem(PERMISOS_KEY, JSON.stringify(permisos));

    return data;
  },

  // ── Logout ───────────────────────────────────────────────────────────────
  async logout(): Promise<void> {
    const token = this.getToken();
    if (token) {
      await apiFetch('/auth/logout', { method: 'POST', token }).catch(() => {});
    }
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    localStorage.removeItem(PERMISOS_KEY);
  },

  // ── Getters ──────────────────────────────────────────────────────────────
  getToken(): string | null {
    if (typeof window === 'undefined') return null;
    return localStorage.getItem(TOKEN_KEY);
  },

  getUsuario() {
    if (typeof window === 'undefined') return null;
    const raw = localStorage.getItem(USER_KEY);
    if (!raw) return null;
    try { return JSON.parse(raw); } catch { return null; }
  },

  getPermisos(): PermisosMap {
    if (typeof window === 'undefined') return {};
    const raw = localStorage.getItem(PERMISOS_KEY);
    if (!raw) return {};
    try { return JSON.parse(raw); } catch { return {}; }
  },

  isAuthenticated(): boolean {
    return !!this.getToken();
  },

  tienePermiso(modulo: string, accion: string): boolean {
    const permisos = this.getPermisos();
    return permisos[modulo]?.includes(accion) ?? false;
  },
};
