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
import { IconUserPlus, IconChevronDown } from '@tabler/icons-react';
import { GlassModal } from '../../ui/GlassModal';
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
  const { usuarios, loading, error, crearUsuario, cambiarRol, editarUsuario, resetearContrasena, eliminarUsuario, recargar } =
    useUsuariosEspacio(espacio.id);

  const [roles, setRoles] = useState(false);
  const [cambio, setCambio] = useState<UsuarioEspacio | null>(null);
  const [destino, setDestino] = useState<RolUsuarioEspacio>('monitorista');
  const [saving, setSaving] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [invitando, setInvitando] = useState(false);
  const [invitacionEnviada, setInvitacionEnviada] = useState<string | null>(null);
  const [revisionInvitaciones, setRevisionInvitaciones] = useState(0);
  const [editando, setEditando] = useState<UsuarioEspacio | null>(null);
  const [resetando, setResetando] = useState<UsuarioEspacio | null>(null);
  const [eliminando, setEliminando] = useState<UsuarioEspacio | null>(null);
  const [errorRol, setErrorRol] = useState<string | null>(null);

  const esOwner = usuarioActual?.rol?.nombre?.toLowerCase() === ROL_OWNER;

  const opciones: RolUsuarioEspacio[] = ['monitorista', 'gabinete', 'supervisor', 'lider', 'administrador'];

  async function guardarRol() {
    if (!cambio || saving || cambio.rol === destino) return;
    setSaving(true);
    setErrorRol(null);
    try {
      await cambiarRol(cambio.id, destino);
      setCambio(null);
    } catch (e) {
      setErrorRol(e instanceof Error ? e.message : 'No se pudo cambiar el rol.');
    } finally {
      setSaving(false);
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

  const vacio = !error && !loading && usuarios.length === 0;
  const invitar = <button className="lg-action lg-primary" onClick={() => setInvitando(true)}>Invitar usuario ↗</button>;

  return (
    <div className="lg-users">
      <header className="lg-heading">
        <h1>Usuarios</h1>
        {!roles && <>
          <button className="lg-action" popoverTarget="users-excel">Excel <IconChevronDown size={15} /></button>
          <div id="users-excel" className="lg-picker" popover="auto">
            <ExcelMaestros ruta="/usuarios/personal-maestro" nombre="monitoristas-y-supervisores.xlsx" onImportar={recargar}
              ayuda="Usa las columnas del Excel exportado. Para altas agrega una fila sin ID y escribe la contraseña inicial en Contrasena. Las cuentas ya registradas no cambian de rol ni contraseña desde Excel." />
          </div>
          <button className="lg-action" onClick={() => setModalOpen(true)}>Crear cuenta</button>
          {!vacio && !loading && invitar}
        </>}
      </header>
      <div className="lg-tabs" role="group" aria-label="Secciones de usuarios">
        <button aria-pressed={!roles} onClick={() => setRoles(false)}>Acceso al proyecto</button>
        <button aria-pressed={roles} onClick={() => setRoles(true)}>Roles de la organización</button>
      </div>
      {error && <div role="alert">{error} <button className="lg-action" onClick={recargar}>Reintentar</button></div>}
      <div hidden={!roles}>
        <RolesTenantPanel codigo={espacio.programaCodigo ?? espacio.codigo} usuarios={usuarios} />
      </div>
      <div hidden={roles}>
      {invitacionEnviada && (
        <p role="status" className="mb-4 text-sm text-[var(--lg-on-surface)]">
          Invitación enviada a {invitacionEnviada}.
        </p>
      )}

      {errorRol && !cambio && (
        <div className="mb-4 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
          {errorRol}
        </div>
      )}

      <div className="lg-directory">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-sm text-[var(--lg-on-surface-variant)] border-b border-white/10">
              <th className="px-6 py-4 font-semibold">Usuario</th>
              <th className="px-6 py-4 font-semibold">Correo electrónico</th>
              <th className="px-6 py-4 font-semibold">Rol</th>
              <th className="px-6 py-4 font-semibold"></th>
            </tr>
          </thead>
          <tbody>
            {loading && <tr><td colSpan={4} role="status" className="p-8">Cargando usuarios…</td></tr>}
            {vacio && <tr><td colSpan={4}>
              <div className="lg-empty">
                <IconUserPlus size={46} stroke={1} aria-hidden />
                <h2>Este proyecto aún no tiene usuarios</h2>
                <p>Invita a una persona por correo o crea su cuenta desde aquí.</p>
                {invitar}
              </div>
            </td></tr>}
            {!loading && !error && usuarios.map((usuario) => (
              <tr key={usuario.id} data-user="" className="border-b border-white/5 hover:bg-white/5 transition-colors">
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
                      onClick={() => { setErrorRol(null); setCambio(usuario); setDestino(usuario.rol); }}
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
      </div>
      <p className="lg-help">Para modificar permisos, abre <button onClick={() => setRoles(true)}>Roles de la organización</button>.</p>

      <InvitacionesPanel key={`${espacio.id}:${revisionInvitaciones}`} espacioId={espacio.id} />
      </div>
      <GlassModal open={!!cambio} title="Cambiar rol" onClose={() => { if (!saving) { setCambio(null); setErrorRol(null); } }}>
        <p>{cambio?.nombre} · {cambio && ROL_LABEL[cambio.rol]}</p>
        <label>Nuevo rol
          <select className="lg-action w-full my-4" disabled={saving} value={destino} onChange={e => setDestino(e.target.value as RolUsuarioEspacio)}>
            {opciones.map(rol => <option key={rol} value={rol}>{ROL_LABEL[rol]}</option>)}
          </select>
        </label>
        {errorRol && <p role="alert">{errorRol}</p>}
        <GlassButton disabled={saving || destino === cambio?.rol} onClick={guardarRol}>Guardar rol</GlassButton>
      </GlassModal>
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
