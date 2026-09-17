'use client';

import { useCallback, useEffect, useState } from 'react';
import * as api from './api';
import type {
  CrearEspacioInput,
  CrearUsuarioEspacioInput,
  EditarUsuarioEspacioInput,
  Espacio,
  RolUsuarioEspacio,
  UsuarioEspacio,
} from './types';

export function useEspacios() {
  const [espacios, setEspacios] = useState<Espacio[]>([]);
  const [loading, setLoading] = useState(true);

  const recargar = useCallback(async () => {
    setLoading(true);
    const data = await api.fetchEspacios();
    setEspacios(data);
    setLoading(false);
  }, []);

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void recargar(); }, [recargar]);

  const crear = useCallback(
    async (input: CrearEspacioInput) => {
      const nuevo = await api.crearEspacio(input);
      setEspacios((prev) => [...prev, nuevo]);
      return nuevo;
    },
    [],
  );

  const eliminar = useCallback(async (id: string) => {
    await api.eliminarEspacio(id);
    setEspacios((prev) => prev.filter((e) => e.id !== id));
  }, []);

  return { espacios, loading, crear, eliminar, recargar };
}

export function useEspacio(id: string) {
  const [espacio, setEspacio] = useState<Espacio | null>(null);
  const [loading, setLoading] = useState(true);

  const recargar = useCallback(async () => {
    setLoading(true);
    const data = await api.fetchEspacio(id);
    setEspacio(data);
    setLoading(false);
  }, [id]);

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void recargar(); }, [recargar]);

  const actualizar = useCallback(
    async (cambios: Parameters<typeof api.actualizarEspacio>[1]) => {
      const actualizado = await api.actualizarEspacio(id, cambios);
      setEspacio(actualizado);
      return actualizado;
    },
    [id],
  );

  return { espacio, loading, actualizar, recargar };
}

export function useUsuariosEspacio(espacioId: string) {
  const [usuarios, setUsuarios] = useState<Espacio['usuarios']>([]);
  const [loading, setLoading] = useState(true);

  const recargar = useCallback(async () => {
    setLoading(true);
    const data = await api.fetchUsuariosEspacio(espacioId);
    setUsuarios(data);
    setLoading(false);
  }, [espacioId]);

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void recargar(); }, [recargar]);

  const crearUsuario = useCallback(
    async (input: CrearUsuarioEspacioInput) => {
      const nuevo = await api.crearUsuarioEspacio(espacioId, input);
      setUsuarios((prev) => [...prev, nuevo]);
      return nuevo;
    },
    [espacioId],
  );

  const cambiarRol = useCallback(
    async (usuarioId: string, rol: RolUsuarioEspacio) => {
      const actualizado = await api.cambiarRolUsuario(espacioId, usuarioId, rol);
      setUsuarios((prev) => prev.map((u) => (u.id === usuarioId ? actualizado : u)));
      return actualizado;
    },
    [espacioId],
  );

  const editarUsuario = useCallback(
    async (usuarioId: string, input: EditarUsuarioEspacioInput) => {
      const actualizado = await api.editarUsuarioEspacio(espacioId, usuarioId, input);
      setUsuarios((prev) => prev.map((u) => (u.id === usuarioId ? actualizado : u)));
      return actualizado;
    },
    [espacioId],
  );

  const resetearContrasena = useCallback(
    async (usuarioId: string, contrasena: string): Promise<UsuarioEspacio> => {
      return api.resetearContrasenaUsuario(espacioId, usuarioId, contrasena);
    },
    [espacioId],
  );

  const eliminarUsuario = useCallback(
    async (usuarioId: string) => {
      await api.eliminarUsuarioEspacio(espacioId, usuarioId);
      setUsuarios((prev) => prev.filter((u) => u.id !== usuarioId));
    },
    [espacioId],
  );

  return { usuarios, loading, crearUsuario, cambiarRol, editarUsuario, resetearContrasena, eliminarUsuario, recargar };
}

export function useSubproyectosEspacio(espacioId: string, nombreEspacio: string) {
  const [subproyectos, setSubproyectos] = useState<api.SubproyectoEspacio[]>([]);
  const [loading, setLoading] = useState(true);

  const recargar = useCallback(async () => {
    setLoading(true);
    const data = await api.fetchSubproyectosEspacio(espacioId, nombreEspacio);
    setSubproyectos(data);
    setLoading(false);
  }, [espacioId, nombreEspacio]);

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void recargar(); }, [recargar]);

  return { subproyectos, loading, recargar };
}

export function useNotificacionesEspacio(espacioId: string, seed: Espacio['notificaciones']) {
  const [notificaciones, setNotificaciones] = useState(seed);

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { setNotificaciones(seed); }, [seed]);

  const marcarLeida = useCallback(
    async (notificacionId: string) => {
      setNotificaciones((prev) =>
        prev.map((n) => (n.id === notificacionId ? { ...n, leida: true } : n)),
      );
      await api.marcarNotificacionLeida(espacioId, notificacionId);
    },
    [espacioId],
  );

  return { notificaciones, marcarLeida };
}
