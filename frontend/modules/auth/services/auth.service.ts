// Auth client-side.
// Token: vive en cookie HttpOnly seteada por el backend. JS no la lee ni la guarda.
// localStorage solo cachea metadata UI (usuario + permisos) — no es fuente de verdad.

import { apiFetch, ApiError } from '@/lib/api';
import type { LoginDto, LoginResponse, PermisosMap, UsuarioAuth } from '@/types/auth.types';

const USER_KEY     = 'sigma_user';
const PERMISOS_KEY = 'sigma_permisos';

type LoginResponseBody = Omit<LoginResponse, 'accessToken'>;

type MeResponse = {
  usuario: UsuarioAuth;
  permisos: PermisosMap;
};

/** Compatible con respuestas antiguas de /auth/me (rolNombre plano). */
export function normalizeUsuario(raw: unknown): UsuarioAuth | null {
  if (!raw || typeof raw !== 'object') return null;
  const u = raw as Record<string, unknown>;
  if (u.rol && typeof u.rol === 'object') {
    const rol = u.rol as { nombre?: string; etiqueta?: string };
    return {
      id: String(u.id),
      nombres: String(u.nombres),
      apellidos: String(u.apellidos),
      email: String(u.email),
      rol: {
        nombre: String(rol.nombre ?? ''),
        etiqueta: String(rol.etiqueta ?? ''),
      },
    };
  }
  if (u.rolNombre) {
    return {
      id: String(u.id),
      nombres: String(u.nombres),
      apellidos: String(u.apellidos),
      email: String(u.email),
      rol: {
        nombre: String(u.rolNombre),
        etiqueta: String(u.rolEtiqueta ?? u.rolNombre),
      },
    };
  }
  return null;
}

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

    const usuario = normalizeUsuario(data.usuario) ?? data.usuario;
    localStorage.setItem(USER_KEY, JSON.stringify(usuario));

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
      const usuario = normalizeUsuario(data.usuario) ?? data.usuario;
      if (typeof window !== 'undefined') {
        localStorage.setItem(USER_KEY, JSON.stringify(usuario));
        localStorage.setItem(PERMISOS_KEY, JSON.stringify(data.permisos));
      }
      return { usuario, permisos: data.permisos };
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        clearStorage();
        return null;
      }
      // Sin red o API caída: mantener sesión en caché para modo offline de campo
      const usuario = this.getUsuario();
      if (usuario) {
        return { usuario, permisos: this.getPermisos() };
      }
      return null;
    }
  },

  // ── Cache de UI (no security) ────────────────────────────────────────────
  getUsuario(): UsuarioAuth | null {
    if (typeof window === 'undefined') return null;
    const raw = localStorage.getItem(USER_KEY);
    if (!raw) return null;
    try {
      return normalizeUsuario(JSON.parse(raw)) ?? null;
    } catch {
      return null;
    }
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
