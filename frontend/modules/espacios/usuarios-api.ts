// frontend/modules/espacios/usuarios-api.ts
// Usuarios reales (tabla `usuarios` + `roles`) para los espacios que ya tienen
// backend real (ver `ESPACIO_A_PROGRAMA_CODIGO` en programa-api.ts).
import type {
  CrearUsuarioEspacioInput,
  EditarUsuarioEspacioInput,
  PersonalVinculable,
  RolUsuarioEspacio,
  UsuarioEspacio,
} from './types';

const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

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

/** `programa` (SM, CV…) limita el listado a los usuarios de ese programa/espacio. */
export async function fetchUsuariosReales(programa?: string): Promise<UsuarioEspacio[]> {
  const query = programa ? `?programa=${encodeURIComponent(programa)}` : '';
  const res = await fetch(`${API}/usuarios${query}`);
  if (!res.ok) throw new Error(await mensajeError(res, 'No se pudieron cargar los usuarios'));
  const usuarios = (await res.json()) as UsuarioEspacio[];
  return usuarios.map((u) => ({
    ...u,
    fotoUrl: u.fotoUrl ?? null,
    rol: u.email === OWNER_EMAIL ? ('owner' as RolUsuarioEspacio) : u.rol,
  }));
}

/**
 * Trabajadores de planilla para enlazar a una cuenta. Va con `credentials`
 * porque el endpoint sí exige sesión (devuelve DNI), a diferencia del resto
 * del panel de usuarios.
 */
export async function fetchPersonalVinculable(q?: string): Promise<PersonalVinculable[]> {
  const query = q?.trim() ? `?q=${encodeURIComponent(q.trim())}` : '';
  const res = await fetch(`${API}/usuarios/personal-vinculable${query}`, {
    credentials: 'include',
  });
  if (!res.ok) throw new Error(await mensajeError(res, 'No se pudo cargar el personal de planilla'));
  return (await res.json()) as PersonalVinculable[];
}

export async function crearUsuarioReal(input: CrearUsuarioEspacioInput, programa?: string): Promise<UsuarioEspacio> {
  const res = await fetch(`${API}/usuarios`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      apellidos: input.apellidos,
      nombres: input.nombres,
      email: input.email,
      contrasena: input.contrasena,
      rol: input.rol,
      programa,
      ...(input.personalId ? { personalId: input.personalId } : {}),
    }),
  });
  if (!res.ok) throw new Error(await mensajeError(res, 'No se pudo crear el usuario'));
  const usuario = (await res.json()) as UsuarioEspacio;
  return { ...usuario, fotoUrl: usuario.fotoUrl ?? null };
}

export async function editarUsuarioReal(
  usuarioId: string,
  input: EditarUsuarioEspacioInput,
): Promise<UsuarioEspacio> {
  const res = await fetch(`${API}/usuarios/${encodeURIComponent(usuarioId)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      apellidos: input.apellidos,
      nombres: input.nombres,
      email: input.email,
      // Solo se manda si el formulario lo tocó: omitirlo deja el enlace intacto.
      ...(input.personalId !== undefined ? { personalId: input.personalId } : {}),
    }),
  });
  if (!res.ok) throw new Error(await mensajeError(res, 'No se pudo editar el usuario'));
  const usuario = (await res.json()) as UsuarioEspacio;
  return { ...usuario, fotoUrl: usuario.fotoUrl ?? null };
}

export async function resetearContrasenaUsuarioReal(usuarioId: string, contrasena: string): Promise<UsuarioEspacio> {
  const res = await fetch(`${API}/usuarios/${encodeURIComponent(usuarioId)}/contrasena`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ contrasena }),
  });
  if (!res.ok) throw new Error(await mensajeError(res, 'No se pudo restablecer la contraseña'));
  const usuario = (await res.json()) as UsuarioEspacio;
  return { ...usuario, fotoUrl: usuario.fotoUrl ?? null };
}

export async function eliminarUsuarioReal(usuarioId: string): Promise<void> {
  const res = await fetch(`${API}/usuarios/${encodeURIComponent(usuarioId)}`, { method: 'DELETE' });
  if (!res.ok) throw new Error(await mensajeError(res, 'No se pudo eliminar el usuario'));
}

export async function cambiarRolUsuarioReal(usuarioId: string, rol: RolUsuarioEspacio): Promise<UsuarioEspacio> {
  const res = await fetch(`${API}/usuarios/${encodeURIComponent(usuarioId)}/rol`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ rol }),
  });
  if (!res.ok) throw new Error(await mensajeError(res, 'No se pudo cambiar el rol'));
  const usuario = (await res.json()) as UsuarioEspacio;
  return { ...usuario, fotoUrl: usuario.fotoUrl ?? null };
}
