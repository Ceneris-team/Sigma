// Auth client-side.
// Token: vive en cookie HttpOnly seteada por el backend. JS no la lee ni la guarda.
// localStorage solo cachea metadata UI (usuario + permisos) — no es fuente de verdad.

import { apiFetch, ApiError } from '@/lib/api';
import { rolCanonico } from '@/modules/auth/roles.generated';
import type { LoginDto, LoginResponse, PermisosMap, UsuarioAuth } from '@/types/auth.types';
import { cachearCredencialOffline, verificarCredencialOffline } from '../offline-login';
import { limpiarPantallasGuardadas } from '@/lib/offline/service-worker';
import { borrarNavegacionOffline } from '@/lib/navegacion-offline';
import { guardarExpiracionAcceso, olvidarExpiracionAcceso } from '@/lib/sesion-refresco';

const USER_KEY     = 'sigma_user';
const PERMISOS_KEY = 'sigma_permisos';
/** Avisa a los componentes de este mismo tab cuando cambia el caché de permisos. */
export const PERMISOS_ACTUALIZADOS = 'sigma:permisos-actualizados';
// Marca que la sesión activa se abrió offline (sin cookie JWT real). Al
// recuperar conexión, verifySession() vuelve a validar contra /auth/me; si
// el backend responde 401 (no hay cookie real), la sesión offline se limpia.
const OFFLINE_SESSION_KEY = 'sigma_offline_session';

type LoginResponseBody = Omit<LoginResponse, 'accessToken'>;

/**
 * Las credenciales eran correctas (/auth/login devolvió 200) pero la petición
 * siguiente salió sin cookie. Es un problema de transporte de la sesión, no de
 * contraseña, y merece su propio error: tratarlo como un 401 más manda a quien
 * diagnostica a revisar usuarios y hashes cuando la causa está en la cookie
 * (flag Secure sobre http://, cookies bloqueadas, API en otro origen).
 */
export class SesionNoPersistidaError extends ApiError {
  constructor() {
    super(
      401,
      'Tu usuario y contraseña son correctos, pero el navegador no conservó la sesión. ' +
        'Suele pasar al entrar por una dirección insegura (http://) o con las cookies bloqueadas. ' +
        'Prueba con la dirección https:// del sistema y, si sigue igual, avisa a soporte.',
    );
    this.name = 'SesionNoPersistidaError';
  }
}

type MeResponse = {
  usuario: UsuarioAuth;
  permisos: PermisosMap;
};

/** Respuesta de POST /auth/cambiar-programa. El token va en la cookie. */
export type CambiarProgramaResponse = {
  tokenType: string;
  /** Segundos de vida del acceso reemitido (HU-19). */
  expiresIn?: number;
  rol: { nombre: string; etiqueta: string };
  programa: {
    codigo: string;
    nombre: string;
    esDemo: boolean;
    plantillaCodigo: string | null;
    motorExport?: 'pdf_descriptor' | 'excel_plantilla' | null;
  };
};

/** Compatible con respuestas antiguas de /auth/me (rolNombre plano). */
export function normalizeUsuario(raw: unknown): UsuarioAuth | null {
  if (!raw || typeof raw !== 'object') return null;
  const u = raw as Record<string, unknown>;

  // Programa/espacio del usuario. Ausente en respuestas antiguas.
  let programa: UsuarioAuth['programa'] = null;
  if (u.programa && typeof u.programa === 'object') {
    const p = u.programa as {
      codigo?: string;
      nombre?: string;
      esDemo?: boolean;
      plantillaCodigo?: string | null;
      motorExport?: 'pdf_descriptor' | 'excel_plantilla' | null;
    };
    if (p.codigo) {
      programa = {
        codigo: String(p.codigo),
        nombre: String(p.nombre ?? ''),
        esDemo: !!p.esDemo,
        plantillaCodigo: p.plantillaCodigo ?? null,
        motorExport: p.motorExport ?? null,
      };
    }
  }

  // Firma propia (aprobador firmante, monitorista). Ausente en respuestas antiguas.
  const firmaImagenUrl = typeof u.firmaImagenUrl === 'string' ? u.firmaImagenUrl : null;

  // Modo híbrido: ausente en respuestas antiguas / roles sin
  // este campo. Ver backend/src/common/roles-hibridos.ts.
  const hibrido = typeof u.hibrido === 'boolean' ? u.hibrido : undefined;

  if (u.rol && typeof u.rol === 'object') {
    const rol = u.rol as { nombre?: string; etiqueta?: string };
    return {
      id: String(u.id),
      nombres: String(u.nombres),
      apellidos: String(u.apellidos),
      email: String(u.email),
      rol: {
        nombre: rolCanonico(String(rol.nombre ?? '')) ?? '',
        etiqueta: String(rol.etiqueta ?? ''),
      },
      programa,
      firmaImagenUrl,
      hibrido,
    };
  }
  if (u.rolNombre) {
    return {
      id: String(u.id),
      nombres: String(u.nombres),
      apellidos: String(u.apellidos),
      email: String(u.email),
      rol: {
        nombre: rolCanonico(String(u.rolNombre)) ?? '',
        etiqueta: String(u.rolEtiqueta ?? u.rolNombre),
      },
      programa,
      firmaImagenUrl,
      hibrido,
    };
  }
  return null;
}

/**
 * En dev/producción sin despliegue separado, el frontend llama a `/api/*`
 * (ver `getApiUrl`), que Next.js reescribe server-side hacia el backend real
 * (`next.config.ts`). Si el backend está caído, el `fetch()` del navegador
 * SÍ llega a Next.js (no hay falla de red pura, status 0) — es Next quien no
 * puede reenviar la petición y devuelve un error 5xx. Por eso, además de
 * status 0 (falla de red directa, ej. con NEXT_PUBLIC_API_URL apuntando al
 * backend sin proxy), tratamos los 5xx típicos de gateway/proxy caído como
 * "no se pudo contactar al backend" para activar el login offline.
 */
function esFalloDeConectividad(err: unknown): err is ApiError {
  if (!(err instanceof ApiError)) return false;
  return err.status === 0 || [500, 502, 503, 504].includes(err.status);
}

function clearStorage() {
  if (typeof window === 'undefined') return;
  localStorage.removeItem(USER_KEY);
  localStorage.removeItem(PERMISOS_KEY);
  localStorage.removeItem(OFFLINE_SESSION_KEY);
  // HU-27 (OBS-58): el menú guardado para abrir sin red es de este usuario.
  borrarNavegacionOffline();
  olvidarExpiracionAcceso();
  window.dispatchEvent(new Event(PERMISOS_ACTUALIZADOS));
}

/** Sesión abierta de la cuenta en algún dispositivo (GET /auth/sesiones, HU-19). */
export type SesionAbierta = {
  id: string;
  ipOrigen: string | null;
  userAgent: string | null;
  creadaEn: string;
  ultimoUsoEn: string | null;
  expiraEn: string;
  actual: boolean;
};

function guardarPermisos(permisos: PermisosMap) {
  localStorage.setItem(PERMISOS_KEY, JSON.stringify(permisos));
  window.dispatchEvent(new Event(PERMISOS_ACTUALIZADOS));
}

export const authService = {
  // ── Login ────────────────────────────────────────────────────────────────
  async login(dto: LoginDto): Promise<LoginResponseBody> {
    try {
      // El backend setea cookie HttpOnly con el JWT y devuelve datos del usuario
      const data = await apiFetch<LoginResponseBody>('/auth/login', {
        method: 'POST',
        body: dto,
      });

      const usuario = normalizeUsuario(data.usuario) ?? data.usuario;
      localStorage.setItem(USER_KEY, JSON.stringify(usuario));
      localStorage.removeItem(OFFLINE_SESSION_KEY);
      // HU-19: cuándo vence el acceso, para renovarlo antes (useRefrescoSesion).
      guardarExpiracionAcceso(data.expiresIn);

      // Cargar permisos (también vía cookie, ya autenticado). Un 401 aquí no
      // puede ser la contraseña — el login de arriba ya pasó: significa que la
      // cookie recién emitida no volvió. Ver SesionNoPersistidaError.
      let permisos: PermisosMap;
      try {
        permisos = await apiFetch<PermisosMap>('/auth/permisos');
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          throw new SesionNoPersistidaError();
        }
        throw err;
      }
      guardarPermisos(permisos);

      // Login online real: guardar hash local (nunca la contraseña) para
      // que esta cuenta pueda entrar offline en este dispositivo más adelante.
      void cachearCredencialOffline(dto.email, dto.password, usuario, permisos);

      return data;
    } catch (err) {
      // Con credenciales erróneas (401) o cualquier otro error de negocio
      // (403, 400, etc.), no se intenta el camino offline: se propaga tal cual.
      if (esFalloDeConectividad(err)) {
        const offline = await verificarCredencialOffline(dto.email, dto.password);
        if (offline) {
          localStorage.setItem(USER_KEY, JSON.stringify(offline.usuario));
          guardarPermisos(offline.permisos);
          localStorage.setItem(OFFLINE_SESSION_KEY, '1');
          return {
            tokenType: 'offline',
            expiresIn: '0',
            usuario: offline.usuario,
          };
        }
        throw new ApiError(
          0,
          'No se pudo contactar al servidor y esta cuenta no tiene una sesión guardada en este dispositivo. Conéctese a internet para iniciar sesión la primera vez (o verifique la contraseña si ya lo hizo antes).',
        );
      }
      throw err;
    }
  },

  /**
   * Entra a un espacio y reemite la cookie con el rol y los permisos DE ESE
   * espacio (Fase 1, tarea 5).
   *
   * La cabecera `X-Programa` ya decide qué datos se ven, pero no con qué
   * permisos: el token seguía llevando el rol global. Esto hace falta para que
   * la misma persona pueda ser gabinetista en un espacio y líder en otro.
   *
   * Después refresca el caché de permisos, porque `/auth/permisos` responde
   * según el rol que lleve el token: sin esto la UI seguiría pintando los
   * botones del rol anterior.
   *
   * Lanza ApiError 403 si el usuario no tiene acceso a ese espacio y 404 si no
   * existe. Quien llama decide qué hacer.
   */
  async cambiarPrograma(codigo: string): Promise<CambiarProgramaResponse> {
    const data = await apiFetch<CambiarProgramaResponse>('/auth/cambiar-programa', {
      method: 'POST',
      body: { codigo },
    });
    guardarExpiracionAcceso(data.expiresIn);

    try {
      const permisos = await apiFetch<PermisosMap>('/auth/permisos');
      if (typeof window !== 'undefined') {
        guardarPermisos(permisos);
      }
    } catch {
      // El cambio de espacio sí ocurrió (la cookie nueva ya está puesta). Si
      // el refresco de permisos falla, el siguiente verifySession los corrige.
    }

    return data;
  },

  // ── Logout — backend limpia la cookie ────────────────────────────────────
  async logout(): Promise<void> {
    await apiFetch('/auth/logout', { method: 'POST' }).catch(() => {});
    clearStorage();
    // HU-27: las pantallas que el Service Worker guardó para abrir sin red no
    // deben quedar para el siguiente usuario del dispositivo.
    limpiarPantallasGuardadas();
  },

  /**
   * Cierra la sesión en TODOS los dispositivos, este incluido (HU-19,
   * SIG-228). Los demás quedan fuera en su siguiente petición. Devuelve
   * cuántas sesiones se cerraron.
   */
  async cerrarTodasLasSesiones(): Promise<number> {
    const r = await apiFetch<{ cerradas: number }>('/auth/sesiones/cerrar-todas', { method: 'POST' });
    clearStorage();
    limpiarPantallasGuardadas();
    return r.cerradas;
  },

  listarSesiones(): Promise<SesionAbierta[]> {
    return apiFetch<SesionAbierta[]>('/auth/sesiones');
  },

  // ── Recuperación de contraseña por correo (HU-19, SIG-228) ───────────────
  solicitarRecuperacion(email: string): Promise<{ message: string }> {
    return apiFetch<{ message: string }>('/auth/recuperar-contrasena', {
      method: 'POST',
      body: { email: email.trim() },
    });
  },

  async restablecerContrasena(token: string, password: string): Promise<{ message: string }> {
    const r = await apiFetch<{ message: string }>('/auth/restablecer-contrasena', {
      method: 'POST',
      body: { token, password },
    });
    // El backend cerró todas las sesiones: la caché local de este navegador tampoco vale.
    clearStorage();
    return r;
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
        guardarPermisos(data.permisos);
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
