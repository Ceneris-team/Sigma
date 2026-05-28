// Cliente HTTP del frontend.
// Auth: el navegador manda automáticamente la cookie HttpOnly `sigma_token`
// gracias a `credentials: 'include'`. No leemos ni almacenamos el token en JS.

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

type HttpMethod = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';

interface FetchOptions {
  method?: HttpMethod;
  body?: unknown;
  /**
   * Si por alguna razón hace falta forzar un Bearer (tests, integraciones),
   * se puede pasar. En el flujo normal del frontend no se usa: el JWT viaja
   * por la cookie HttpOnly.
   */
  token?: string;
  /**
   * Para subidas de archivos (FormData). Si `body` es FormData, no
   * setear Content-Type — el navegador agrega el boundary.
   */
  isFormData?: boolean;
}

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export async function apiFetch<T>(
  path: string,
  options: FetchOptions = {},
): Promise<T> {
  const { method = 'GET', body, token, isFormData } = options;

  const headers: Record<string, string> = {};
  if (!isFormData) headers['Content-Type'] = 'application/json';
  if (token) headers['Authorization'] = `Bearer ${token}`;

  const res = await fetch(`${API_URL}${path}`, {
    method,
    headers,
    credentials: 'include',                                       // ← envía cookies cross-origin
    body: isFormData ? (body as BodyInit) : body ? JSON.stringify(body) : undefined,
  });

  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    if (res.status === 401) handleUnauthorized();
    throw new ApiError(res.status, data?.message ?? 'Error del servidor');
  }

  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

// Sesión inválida/vencida → limpiar UI y mandar a login.
function handleUnauthorized() {
  if (typeof window === 'undefined') return;
  if (window.location.pathname === '/login') return;
  try {
    // Solo metadata UI — el token (cookie) lo limpia el backend al expirar.
    localStorage.removeItem('sigma_user');
    localStorage.removeItem('sigma_permisos');
  } catch { /* storage no disponible */ }
  const next = encodeURIComponent(window.location.pathname + window.location.search);
  window.location.replace(`/login?next=${next}`);
}
