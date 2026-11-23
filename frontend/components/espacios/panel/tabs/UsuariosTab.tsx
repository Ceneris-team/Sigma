'use client';

import { RolesTenantPanel } from '../RolesTenantPanel';

import { useState } from 'react';
import { ROL_LABEL } from '@/modules/espacios/constants';
import { useEspacioContext } from '@/modules/espacios/EspacioContext';
import { useUsuariosEspacio } from '@/modules/espacios/hooks';
import { useAuth } from '@/modules/auth/hooks/useAuth';
import { ROL_OWNER } from '@/modules/auth/monitorista-access';
import { ROL_APROBADOR_FIRMANTE } from '@/modules/auth/roles.generated';
import { estiloBadgeRol, visualDeRol } from '@/modules/roles/roles-colores';
import type {
  CrearUsuarioEspacioInput,
  EditarUsuarioEspacioInput,
  RolUsuarioEspacio,
  UsuarioEspacio,
} from '@/modules/espacios/types';
import { GlassButton } from '../../ui/GlassButton';
import { GlassCard } from '../../ui/GlassCard';
import { EliminarUsuarioModal } from '../EliminarUsuarioModal';
import { InvitarUsuarioModal } from '../InvitarUsuarioModal';
import { InvitacionesPanel } from '../InvitacionesPanel';
import { ResetPasswordModal } from '../ResetPasswordModal';
import { UsuarioEditModal } from '../UsuarioEditModal';
import { UsuarioFormModal } from '../UsuarioFormModal';
import { ExcelMaestros } from '@/components/campo/ExcelMaestros';

// El tinte del badge sale de la paleta única de roles (`modules/roles/roles-colores`),
// la misma que usa "Equipo de trabajo": cada rol tiene SU color y
// ninguno se repite. Antes monitorista y administrador compartían --lg-primary,
// así que el badge no distinguía uno de otro.

export function UsuariosTab() {
  const { espacio } = useEspacioContext();
  const { usuario: usuarioActual } = useAuth();
  const { usuarios, loading, crearUsuario, cambiarRol, editarUsuario, resetearContrasena, eliminarUsuario, recargar } =
    useUsuariosEspacio(espacio.id);

  const [modalOpen, setModalOpen] = useState(false);
  const [invitando, setInvitando] = useState(false);
  const [invitacionEnviada, setInvitacionEnviada] = useState<string | null>(null);
  const [revisionInvitaciones, setRevisionInvitaciones] = useState(0);
  const [editando, setEditando] = useState<UsuarioEspacio | null>(null);
  const [resetando, setResetando] = useState<UsuarioEspacio | null>(null);
  const [eliminando, setEliminando] = useState<UsuarioEspacio | null>(null);
  const [errorRol, setErrorRol] = useState<string | null>(null);

  const esOwner = usuarioActual?.rol?.nombre?.toLowerCase() === ROL_OWNER;

  // Orden del ciclo del botón "Cambiar rol", de menor a mayor alcance.
  const ORDEN_ROLES: RolUsuarioEspacio[] = ['monitorista', 'gabinete', 'supervisor', 'lider', 'administrador'];

  async function siguienteRol(usuarioId: string, rolActual: RolUsuarioEspacio) {
    // 'aprobador_firmante' queda fuera del ciclo a propósito: no es un escalón
    // de alcance sino una capacidad (firma final); se asigna desde "Editar".
    // Sin este corte, indexOf devuelve -1 y el cálculo de "siguiente" lo
    // degradaría en silencio a 'monitorista'.
    if (rolActual === 'owner' || rolActual === ROL_APROBADOR_FIRMANTE) return;
    const idx = ORDEN_ROLES.indexOf(rolActual);
    const siguiente = ORDEN_ROLES[(idx + 1) % ORDEN_ROLES.length];
    setErrorRol(null);
    try {
      await cambiarRol(usuarioId, siguiente);
    } catch (e) {
      // Pasar a monitorista exige DNI registrado: sin esto el botón no hacía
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

  async function reactivar(usuario: UsuarioEspacio) {
    setErrorRol(null);
    try {
      await editarUsuario(usuario.id, { nombres: usuario.nombres, apellidos: usuario.apellidos, email: usuario.email, activo: true });
    } catch (e) {
      setErrorRol(e instanceof Error ? e.message : 'No se pudo reactivar la cuenta.');
    }
  }

  return (
    <div>
      <header className="mb-8 flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-[var(--lg-primary)] mb-1 tracking-widest uppercase">
            {espacio.nombre}
          </p>
          <h2 className="text-4xl font-bold text-[var(--lg-on-surface)] leading-none">Usuarios permitidos</h2>
        </div>
        <div className="flex flex-wrap gap-2">
          <GlassButton variant="ghost" onClick={() => setModalOpen(true)}>
            <span className="material-symbols-outlined text-base">add</span>
            Nuevo usuario
          </GlassButton>
          <GlassButton onClick={() => setInvitando(true)}>
            <span className="material-symbols-outlined text-base">mail</span>
            Invitar usuario
          </GlassButton>
        </div>
      </header>

      <RolesTenantPanel codigo={espacio.programaCodigo ?? espacio.codigo} usuarios={usuarios} />
      <div className="mb-5">
        <ExcelMaestros ruta="/usuarios/personal-maestro" nombre="monitoristas-y-supervisores.xlsx" onImportar={recargar}
          ayuda="Usa las columnas del Excel exportado. Para altas agrega una fila sin ID y escribe la contraseña inicial en Contrasena. Las cuentas ya registradas no cambian de rol ni contraseña desde Excel." />
      </div>

      {invitacionEnviada && (
        <p role="status" className="mb-4 text-sm text-[var(--lg-on-surface)]">
          Invitación enviada a {invitacionEnviada}.
        </p>
      )}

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
                    {usuario.activo === false && <span className="text-xs text-[var(--lg-on-surface-variant)]">Cuenta inactiva</span>}
                    {usuario.rol === 'monitorista' && usuario.personalId && (
                      <span className="block text-[11px] text-[var(--lg-on-surface-variant)] truncate">
                        Planilla: {usuario.personalNombre}
                        {usuario.personalDni ? ` · DNI ${usuario.personalDni}` : ''}
                      </span>
                    )}
                  </div>
                </td>
                <td className="px-6 py-4 text-[var(--lg-on-surface-variant)]">{usuario.email}</td>
                <td className="px-6 py-4">
                  {usuario.rol === 'owner' || usuario.rol === ROL_APROBADOR_FIRMANTE ? (
                    <span
                      className="px-3 py-1.5 rounded-full text-xs inline-flex items-center gap-1"
                      style={estiloBadgeRol(usuario.rol)}
                    >
                      <span className="material-symbols-outlined text-[14px]">
                        {visualDeRol(usuario.rol).icono}
                      </span>
                      {ROL_LABEL[usuario.rol]}
                    </span>
                  ) : (
                    <button
                      onClick={() => void siguienteRol(usuario.id, usuario.rol)}
                      className="px-3 py-1.5 rounded-full text-xs transition-opacity hover:opacity-80"
                      style={estiloBadgeRol(usuario.rol)}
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
                    {usuario.activo === false && (usuario.rol === 'monitorista' || usuario.rol === 'supervisor') && (
                      <button type="button" onClick={() => void reactivar(usuario)} className="px-2 text-xs underline">Reactivar</button>
                    )}
                    {usuario.rol !== 'owner' && usuario.activo !== false && (
                      <button
                        onClick={() => setEliminando(usuario)}
                        className="p-1.5 rounded-lg text-[var(--lg-on-surface-variant)] hover:text-[var(--lg-error)] hover:bg-[var(--lg-error)]/10 transition-colors"
                        title={usuario.rol === 'monitorista' || usuario.rol === 'supervisor' ? 'Desactivar usuario' : 'Eliminar usuario'}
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

      <InvitacionesPanel key={`${espacio.id}:${revisionInvitaciones}`} espacioId={espacio.id} />
      <UsuarioFormModal open={modalOpen} onClose={() => setModalOpen(false)} onCreate={handleCrear} />
      {invitando && (
        <InvitarUsuarioModal
          espacioId={espacio.id}
          onClose={() => setInvitando(false)}
          onSent={(email) => {
            setInvitacionEnviada(email);
            setRevisionInvitaciones((valor) => valor + 1);
            setInvitando(false);
          }}
        />
      )}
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
