'use client';

import { useState } from 'react';
import { ROL_LABEL } from '@/modules/espacios/constants';
import { useEspacioContext } from '@/modules/espacios/EspacioContext';
import { useUsuariosEspacio } from '@/modules/espacios/hooks';
import { useAuth } from '@/modules/auth/hooks/useAuth';
import { ROL_OWNER } from '@/modules/auth/monitorista-access';
import type {
  CrearUsuarioEspacioInput,
  EditarUsuarioEspacioInput,
  RolUsuarioEspacio,
  UsuarioEspacio,
} from '@/modules/espacios/types';
import { GlassButton } from '../../ui/GlassButton';
import { GlassCard } from '../../ui/GlassCard';
import { EliminarUsuarioModal } from '../EliminarUsuarioModal';
import { ResetPasswordModal } from '../ResetPasswordModal';
import { UsuarioEditModal } from '../UsuarioEditModal';
import { UsuarioFormModal } from '../UsuarioFormModal';

/** Tinte del badge de rol. Gabinete lleva el suyo para no confundirse con monitorista. */
const COLOR_ROL: Partial<Record<RolUsuarioEspacio, string>> = {
  lider:
    'bg-[var(--lg-secondary-container)]/20 border-[var(--lg-secondary)]/30 text-[var(--lg-secondary)] hover:bg-[var(--lg-secondary-container)]/30',
  gabinete: 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400 hover:bg-emerald-500/20',
  monitorista:
    'bg-[var(--lg-primary)]/10 border-[var(--lg-primary)]/30 text-[var(--lg-primary)] hover:bg-[var(--lg-primary)]/20',
  administrador:
    'bg-[var(--lg-primary)]/10 border-[var(--lg-primary)]/30 text-[var(--lg-primary)] hover:bg-[var(--lg-primary)]/20',
  administrador_contrato: 'bg-amber-500/10 border-amber-500/30 text-amber-400 hover:bg-amber-500/20',
};

export function UsuariosTab() {
  const { espacio } = useEspacioContext();
  const { usuario: usuarioActual } = useAuth();
  const { usuarios, loading, crearUsuario, cambiarRol, editarUsuario, resetearContrasena, eliminarUsuario } =
    useUsuariosEspacio(espacio.id);

  const [modalOpen, setModalOpen] = useState(false);
  const [editando, setEditando] = useState<UsuarioEspacio | null>(null);
  const [resetando, setResetando] = useState<UsuarioEspacio | null>(null);
  const [eliminando, setEliminando] = useState<UsuarioEspacio | null>(null);
  const [errorRol, setErrorRol] = useState<string | null>(null);

  const esOwner = usuarioActual?.rol?.nombre?.toLowerCase() === ROL_OWNER;

  // Orden del ciclo del botón "Cambiar rol", de menor a mayor alcance.
  const ORDEN_ROLES: RolUsuarioEspacio[] = ['monitorista', 'gabinete', 'lider', 'administrador'];

  async function siguienteRol(usuarioId: string, rolActual: RolUsuarioEspacio) {
    // 'administrador_contrato' queda fuera del ciclo a propósito (pensado
    // para un único usuario) — sin este corte, indexOf devuelve -1 y el
    // cálculo de "siguiente" lo degradaría en silencio a 'monitorista'.
    if (rolActual === 'owner' || rolActual === 'administrador_contrato') return;
    const idx = ORDEN_ROLES.indexOf(rolActual);
    const siguiente = ORDEN_ROLES[(idx + 1) % ORDEN_ROLES.length];
    setErrorRol(null);
    try {
      await cambiarRol(usuarioId, siguiente);
    } catch (e) {
      // Pasar a monitorista exige ficha de planilla: sin esto el botón no hacía
      // nada visible y el rechazo del backend se perdía como promesa sin capturar.
      setErrorRol(e instanceof Error ? e.message : 'No se pudo cambiar el rol');
    }
  }

  async function handleCrear(input: CrearUsuarioEspacioInput) {
    await crearUsuario(input);
  }

  async function handleEditar(usuarioId: string, input: EditarUsuarioEspacioInput) {
    await editarUsuario(usuarioId, input);
  }

  async function handleResetContrasena(usuarioId: string, contrasena: string) {
    await resetearContrasena(usuarioId, contrasena);
  }

  async function handleEliminar(usuarioId: string) {
    await eliminarUsuario(usuarioId);
  }

  return (
    <div>
      <header className="mb-8 flex items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-[var(--lg-primary)] mb-1 tracking-widest uppercase">
            {espacio.nombre}
          </p>
          <h2 className="text-4xl font-bold text-[var(--lg-on-surface)] leading-none">Usuarios permitidos</h2>
        </div>
        <GlassButton onClick={() => setModalOpen(true)}>
          <span className="material-symbols-outlined text-base">add</span>
          Nuevo usuario
        </GlassButton>
      </header>

      {errorRol && (
        <div className="mb-4 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
          {errorRol}
        </div>
      )}

      <GlassCard className="!p-0 overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs uppercase tracking-wider text-[var(--lg-on-surface-variant)] border-b border-white/10">
              <th className="px-6 py-4 font-semibold">Usuario</th>
              <th className="px-6 py-4 font-semibold">Email</th>
              <th className="px-6 py-4 font-semibold">Rol</th>
              <th className="px-6 py-4 font-semibold"></th>
            </tr>
          </thead>
          <tbody>
            {!loading && usuarios.length === 0 && (
              <tr>
                <td colSpan={4} className="px-6 py-8 text-center text-[var(--lg-on-surface-variant)]">
                  Aún no hay usuarios en este espacio.
                </td>
              </tr>
            )}
            {usuarios.map((usuario) => (
              <tr key={usuario.id} className="border-b border-white/5 hover:bg-white/5 transition-colors">
                <td className="px-6 py-4 flex items-center gap-3">
                  <div className="w-8 h-8 rounded-full bg-[var(--lg-surface-bright)] flex items-center justify-center text-[var(--lg-primary)] font-bold text-xs shrink-0">
                    {usuario.nombre.slice(0, 2).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <span className="block text-[var(--lg-on-surface)] truncate">{usuario.nombre}</span>
                    {/* Sin ficha de planilla el monitorista no puede asignarse al
                        equipo de ningún proyecto: se avisa aquí para que no se
                        descubra recién al intentar asignarlo en Cronograma. */}
                    {usuario.rol === 'monitorista' &&
                      (usuario.personalId ? (
                        <span className="block text-[11px] text-[var(--lg-on-surface-variant)] truncate">
                          Planilla: {usuario.personalNombre}
                          {usuario.personalDni ? ` · DNI ${usuario.personalDni}` : ''}
                        </span>
                      ) : (
                        <span className="block text-[11px] text-amber-400 truncate">
                          Sin ficha de planilla — no se puede asignar a proyectos
                        </span>
                      ))}
                  </div>
                </td>
                <td className="px-6 py-4 text-[var(--lg-on-surface-variant)]">{usuario.email}</td>
                <td className="px-6 py-4">
                  {usuario.rol === 'owner' || usuario.rol === 'administrador_contrato' ? (
                    <span className="px-3 py-1.5 rounded-full text-xs border bg-amber-500/10 border-amber-500/30 text-amber-400 inline-flex items-center gap-1">
                      <span className="material-symbols-outlined text-[14px]">shield_person</span>
                      {ROL_LABEL[usuario.rol]}
                    </span>
                  ) : (
                    <button
                      onClick={() => void siguienteRol(usuario.id, usuario.rol)}
                      className={`px-3 py-1.5 rounded-full text-xs border transition-colors ${
                        COLOR_ROL[usuario.rol] ?? COLOR_ROL.monitorista
                      }`}
                      title="Cambiar rol"
                    >
                      {ROL_LABEL[usuario.rol]}
                      <span className="material-symbols-outlined text-[14px] ml-1 align-middle">sync_alt</span>
                    </button>
                  )}
                </td>
                <td className="px-6 py-4 text-right">
                  <div className="flex items-center justify-end gap-1">
                    {esOwner && usuario.rol !== 'owner' && (
                      <button
                        onClick={() => setResetando(usuario)}
                        className="p-1.5 rounded-lg text-[var(--lg-on-surface-variant)] hover:text-[var(--lg-secondary)] hover:bg-[var(--lg-secondary)]/10 transition-colors"
                        title="Restablecer contraseña"
                      >
                        <span className="material-symbols-outlined text-[18px]">lock_reset</span>
                      </button>
                    )}
                    <button
                      onClick={() => setEditando(usuario)}
                      className="p-1.5 rounded-lg text-[var(--lg-on-surface-variant)] hover:text-[var(--lg-primary)] hover:bg-[var(--lg-primary)]/10 transition-colors"
                      title="Editar usuario"
                    >
                      <span className="material-symbols-outlined text-[18px]">edit</span>
                    </button>
                    {usuario.rol !== 'owner' && (
                      <button
                        onClick={() => setEliminando(usuario)}
                        className="p-1.5 rounded-lg text-[var(--lg-on-surface-variant)] hover:text-[var(--lg-error)] hover:bg-[var(--lg-error)]/10 transition-colors"
                        title="Eliminar usuario"
                      >
                        <span className="material-symbols-outlined text-[18px]">delete</span>
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </GlassCard>

      <UsuarioFormModal open={modalOpen} onClose={() => setModalOpen(false)} onCreate={handleCrear} />
      <UsuarioEditModal
        open={editando !== null}
        usuario={editando}
        onClose={() => setEditando(null)}
        onEdit={handleEditar}
      />
      <ResetPasswordModal
        open={resetando !== null}
        usuario={resetando}
        onClose={() => setResetando(null)}
        onReset={handleResetContrasena}
      />
      <EliminarUsuarioModal
        open={eliminando !== null}
        usuario={eliminando}
        onClose={() => setEliminando(null)}
        onConfirm={() => handleEliminar(eliminando!.id)}
      />
    </div>
  );
}
