// frontend/modules/espacios/usuarios-api.ts
// Usuarios reales (tabla `usuarios` + `roles`) para los espacios que ya tienen
// backend real (ver `ESPACIO_A_PROGRAMA_CODIGO` en programa-api.ts).
import type { CrearUsuarioEspacioInput, EditarUsuarioEspacioInput, RolUsuarioEspacio, UsuarioEspacio } from './types';

const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

const OWNER_EMAIL = 'owner@sigma.pe';

/** `programa` (SM, CV…) limita el listado a los usuarios de ese programa/espacio. */
export async function fetchUsuariosReales(programa?: string): Promise<UsuarioEspacio[]> {
  const query = programa ? `?programa=${encodeURIComponent(programa)}` : '';
  const res = await fetch(`${API}/usuarios${query}`);
  if (!res.ok) throw new Error('No se pudieron cargar los usuarios');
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
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      apellidos: input.apellidos,
      nombres: input.nombres,
      email: input.email,
      contrasena: input.contrasena,
      rol: input.rol,
      programa,
    }),
  });
  if (!res.ok) throw new Error('No se pudo crear el usuario');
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
    }),
  });
  if (!res.ok) throw new Error('No se pudo editar el usuario');
  const usuario = (await res.json()) as UsuarioEspacio;
  return { ...usuario, fotoUrl: usuario.fotoUrl ?? null };
}

export async function resetearContrasenaUsuarioReal(usuarioId: string, contrasena: string): Promise<UsuarioEspacio> {
  const res = await fetch(`${API}/usuarios/${encodeURIComponent(usuarioId)}/contrasena`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ contrasena }),
  });
  if (!res.ok) throw new Error('No se pudo restablecer la contraseña');
  const usuario = (await res.json()) as UsuarioEspacio;
  return { ...usuario, fotoUrl: usuario.fotoUrl ?? null };
}

export async function eliminarUsuarioReal(usuarioId: string): Promise<void> {
  const res = await fetch(`${API}/usuarios/${encodeURIComponent(usuarioId)}`, { method: 'DELETE' });
  if (!res.ok) throw new Error('No se pudo eliminar el usuario');
}

export async function cambiarRolUsuarioReal(usuarioId: string, rol: RolUsuarioEspacio): Promise<UsuarioEspacio> {
  const res = await fetch(`${API}/usuarios/${encodeURIComponent(usuarioId)}/rol`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ rol }),
  });
  if (!res.ok) throw new Error('No se pudo cambiar el rol');
  const usuario = (await res.json()) as UsuarioEspacio;
  return { ...usuario, fotoUrl: usuario.fotoUrl ?? null };
}
