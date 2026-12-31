'use client';

import { useCallback, useEffect, useState } from 'react';
import { getErrorMessage } from '@/lib/api';
import * as api from './api';
import { invalidarEspacioActivo } from './useEspacioActivo';
import type {
  CrearEspacioInput,
  CrearUsuarioEspacioInput,
  EditarUsuarioEspacioInput,
  Espacio,
  ModuloCatalogo,
  RolUsuarioEspacio,
  UsuarioEspacio,
} from './types';

export function useEspacios() {
  const [espacios, setEspacios] = useState<Espacio[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const recargar = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.fetchEspacios();
      setEspacios(data);
    } catch (err) {
      setError(getErrorMessage(err, 'No se pudieron cargar los proyectos.'));
    } finally {
      setLoading(false);
    }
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

  return { espacios, loading, error, crear, eliminar, recargar };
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
      // Puede traer módulos, nombre, icono o color: menú, marca y proxy se refrescan.
      await invalidarEspacioActivo(actualizado.programaCodigo ?? undefined);
      // El PATCH no trae las notificaciones del panel: se conservan las cargadas.
      setEspacio((prev) => ({ ...actualizado, notificaciones: prev?.notificaciones ?? actualizado.notificaciones }));
      return actualizado;
    },
    [id],
  );

  const cambiarModulo = useCallback(
    async (clave: string, activo: boolean) => {
      const actualizado = await api.cambiarModuloEspacio(id, clave, activo);
      // El menú del espacio (AppShell) se vuelve a pedir con los módulos nuevos.
      await invalidarEspacioActivo(actualizado.programaCodigo ?? undefined);
      // El PATCH no trae las notificaciones del panel: se conservan las cargadas.
      setEspacio((prev) => ({ ...actualizado, notificaciones: prev?.notificaciones ?? actualizado.notificaciones }));
      return actualizado;
    },
    [id],
  );

  return { espacio, loading, actualizar, cambiarModulo, recargar };
}

/** Catálogo de módulos de la BD. `error` si no se pudo cargar: sin catálogo no se pinta ningún módulo. */
export function useCatalogoModulos() {
  const [catalogo, setCatalogo] = useState<ModuloCatalogo[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let activo = true;
    api
      .fetchCatalogoModulos()
      .then((c) => activo && setCatalogo([...c].sort((a, b) => a.orden - b.orden)))
      .catch(() => activo && setError('No se pudo cargar el catálogo de módulos.'));
    return () => {
      activo = false;
    };
  }, []);

  return { catalogo, error };
}

export function useUsuariosEspacio(espacioId: string) {
  const [error, setError] = useState<string | null>(null);
  const [usuarios, setUsuarios] = useState<Espacio['usuarios']>([]);
  const [loading, setLoading] = useState(true);

  const recargar = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setUsuarios(await api.fetchUsuariosEspacio(espacioId));
    } catch (e) {
      setError(getErrorMessage(e, 'No se pudieron cargar los usuarios.'));
    } finally {
      setLoading(false);
    }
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
      setUsuarios((prev) => prev.flatMap((u) => {
        if (u.id !== usuarioId) return [u];
        return u.rol === 'monitorista' || u.rol === 'supervisor' ? [{ ...u, activo: false }] : [];
      }));
    },
    [espacioId],
  );

  return { usuarios, error, loading, crearUsuario, cambiarRol, editarUsuario, resetearContrasena, eliminarUsuario, recargar };
}

/** Subproyectos del programa del espacio (su id es el código de programa). */
export function useSubproyectosEspacio(codigoPrograma: string) {
  const [subproyectos, setSubproyectos] = useState<api.SubproyectoEspacio[]>([]);
  const [loading, setLoading] = useState(true);

  const recargar = useCallback(async () => {
    setLoading(true);
    const data = await api.fetchSubproyectosEspacio(codigoPrograma);
    setSubproyectos(data);
    setLoading(false);
  }, [codigoPrograma]);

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
