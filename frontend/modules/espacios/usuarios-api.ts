// frontend/modules/espacios/usuarios-api.ts
// Usuarios reales (tabla `usuarios` + `roles`) para los espacios que ya tienen
// backend real (ver `ESPACIO_A_PROGRAMA_CODIGO` en programa-api.ts).
import type {
  CrearUsuarioEspacioInput,
  EditarUsuarioEspacioInput,
  RolUsuarioEspacio,
  UsuarioEspacio,
} from './types';
import { apiFetch } from '@/lib/api';
import { getApiUrl } from '@/lib/api-url';

const API = getApiUrl();

const OWNER_EMAIL = 'owner@sigma.pe';

/**
 * El backend (NestJS) devuelve `{ statusCode, message, error }` en sus
 * errores — `message` es un string (excepciones propias, p. ej. email
 * duplicado) o un array de strings (errores de validación de class-validator,
 * p. ej. "contrasena must be longer than or equal to 8 characters"). Sin
 * esto, cualquier fallo se mostraba como un genérico "No se pudo..." que no
 * decía si el problema era un email repetido, una contraseña muy corta, etc.
 */
async function mensajeError(res: Response, fallback: string): Promise<string> {
  try {
    const body = (await res.json()) as { message?: string | string[] };
    if (Array.isArray(body.message)) return body.message.join(' — ');
    if (typeof body.message === 'string') return body.message;
  } catch {
    // Respuesta sin cuerpo JSON (p. ej. error de red o 5xx sin handler): usa el fallback.
  }
  return fallback;
}

/** `programa` (código) limita el listado a los usuarios de ese programa/espacio. */
export async function fetchUsuariosReales(programa?: string): Promise<UsuarioEspacio[]> {
  const query = programa ? `?programa=${encodeURIComponent(programa)}` : '';
  const res = await fetch(`${API}/usuarios${query}`, { credentials: 'include' });
  if (!res.ok) throw new Error(await mensajeError(res, 'No se pudieron cargar los usuarios'));
  const usuarios = (await res.json()) as UsuarioEspacio[];
  return usuarios.map((u) => ({
    ...u,
    fotoUrl: u.fotoUrl ?? null,
    rol: u.email === OWNER_EMAIL ? ('owner' as RolUsuarioEspacio) : u.rol,
  }));
}

export async function crearUsuarioReal(input: CrearUsuarioEspacioInput, programa?: string): Promise<UsuarioEspacio> {
  const res = await fetch(`${API}/usuarios`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      apellidos: input.apellidos,
      nombres: input.nombres,
      email: input.email,
      contrasena: input.contrasena,
      rol: input.rol,
      programa,
      ...(input.dni ? { dni: input.dni } : {}),
    }),
  });
  if (!res.ok) throw new Error(await mensajeError(res, 'No se pudo crear el usuario'));
  const usuario = (await res.json()) as UsuarioEspacio;
  return { ...usuario, fotoUrl: usuario.fotoUrl ?? null };
}

export async function emitirInvitacionReal(
  input: { email: string; rol: Exclude<RolUsuarioEspacio, 'owner'> },
  programa: string,
): Promise<void> {
  const res = await fetch(`${API}/usuarios/invitaciones`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...input, programa }),
  });
  if (!res.ok) throw new Error(await mensajeError(res, 'No se pudo enviar la invitación'));
}

export interface InvitacionOrganizacion {
  id: string;
  email: string;
  rol: RolUsuarioEspacio;
  expiraEn: string;
  estado: 'pendiente' | 'aceptada' | 'revocada' | 'vencida';
}

export function fetchInvitacionesReales(programa: string) {
  return apiFetch<InvitacionOrganizacion[]>(`/usuarios/invitaciones?programa=${encodeURIComponent(programa)}`);
}

export function gestionarInvitacionReal(programa: string, id: string, accion: 'reenviar' | 'revocar') {
  const ruta = `/usuarios/invitaciones/${encodeURIComponent(id)}`;
  const query = `?programa=${encodeURIComponent(programa)}`;
  return accion === 'reenviar'
    ? apiFetch<void>(`${ruta}/reenviar${query}`, { method: 'POST' })
    : apiFetch<void>(`${ruta}${query}`, { method: 'DELETE' });
}

export async function editarUsuarioReal(
  usuarioId: string,
  input: EditarUsuarioEspacioInput,
): Promise<UsuarioEspacio> {
  const res = await fetch(`${API}/usuarios/${encodeURIComponent(usuarioId)}`, {
    method: 'PATCH',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      apellidos: input.apellidos,
      nombres: input.nombres,
      email: input.email,
      // Solo se manda si el formulario lo tocó: omitirlo deja la ficha intacta.
      ...(input.dni !== undefined ? { dni: input.dni } : {}),
      ...(input.activo !== undefined ? { activo: input.activo } : {}),
    }),
  });
  if (!res.ok) throw new Error(await mensajeError(res, 'No se pudo editar el usuario'));
  const usuario = (await res.json()) as UsuarioEspacio;
  return { ...usuario, fotoUrl: usuario.fotoUrl ?? null };
}

export async function resetearContrasenaUsuarioReal(usuarioId: string, contrasena: string): Promise<UsuarioEspacio> {
  const res = await fetch(`${API}/usuarios/${encodeURIComponent(usuarioId)}/contrasena`, {
    method: 'PATCH',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ contrasena }),
  });
  if (!res.ok) throw new Error(await mensajeError(res, 'No se pudo restablecer la contraseña'));
  const usuario = (await res.json()) as UsuarioEspacio;
  return { ...usuario, fotoUrl: usuario.fotoUrl ?? null };
}

export async function eliminarUsuarioReal(usuarioId: string): Promise<void> {
  const res = await fetch(`${API}/usuarios/${encodeURIComponent(usuarioId)}`, {
    method: 'DELETE',
    credentials: 'include',
  });
  if (!res.ok) throw new Error(await mensajeError(res, 'No se pudo eliminar el usuario'));
}

export async function cambiarRolUsuarioReal(usuarioId: string, rol: RolUsuarioEspacio): Promise<UsuarioEspacio> {
  const res = await fetch(`${API}/usuarios/${encodeURIComponent(usuarioId)}/rol`, {
    method: 'PATCH',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ rol }),
  });
  if (!res.ok) throw new Error(await mensajeError(res, 'No se pudo cambiar el rol'));
  const usuario = (await res.json()) as UsuarioEspacio;
  return { ...usuario, fotoUrl: usuario.fotoUrl ?? null };
}
