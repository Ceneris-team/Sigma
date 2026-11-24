'use client';

import { useCallback, useEffect, useState } from 'react';
import { apiFetch, getErrorMessage } from '@/lib/api';
import type { UsuarioEspacio } from '@/modules/espacios/types';
import { GlassCard } from '../ui/GlassCard';
import { GlassButton } from '../ui/GlassButton';

interface RolTenant {
  id: string; nombre: string; etiqueta: string; descripcion: string | null;
  rol_base_id: string; rol_base: string; permisos: string[]; activo: boolean; protegido: boolean; es_base: boolean;
}
interface Plantilla { id: string; nombre: string; etiqueta: string; permisos: string[] }
interface Datos {
  roles: RolTenant[]; plantillas: Plantilla[];
  asignaciones: { usuario_id: string; rol_tenant_id: string }[];
}
const vacio = { nombre: '', etiqueta: '', descripcion: '', rolBaseId: '', permisos: [] as string[] };
const input = 'w-full rounded border border-[var(--lg-outline-variant)] bg-[var(--lg-surface)] p-2 text-sm';
const rolFuncional = (rol: string) => rol === 'lider' ? 'lider_proyecto' : rol;

export function RolesTenantPanel({ codigo, usuarios }: { codigo: string; usuarios: UsuarioEspacio[] }) {
  const [datos, setDatos] = useState<Datos | null>(null);
  const [form, setForm] = useState(vacio);
  const [editando, setEditando] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [historial, setHistorial] = useState<unknown[] | null>(null);
  const ruta = '/configuracion-espacio/' + encodeURIComponent(codigo) + '/roles-tenant';
  const cargar = useCallback(async () => setDatos(await apiFetch<Datos>(ruta)), [ruta]);
  useEffect(() => {
    let vigente = true;
    apiFetch<Datos>(ruta).then(d => { if (vigente) setDatos(d); })
      .catch(e => { if (vigente) setError(getErrorMessage(e, 'No se pudieron cargar los roles del tenant.')); });
    return () => { vigente = false; };
  }, [ruta]);

  const operar = async (accion: () => Promise<void>) => {
    setOcupado(true); setError(null); setMensaje(null);
    try { await accion(); await cargar(); setMensaje('Cambio guardado y auditado.'); }
    catch (e) { setError(getErrorMessage(e, 'No se pudo guardar el cambio.')); }
    finally { setOcupado(false); }
  };
  const guardar = () => operar(async () => {
    const body = editando
      ? { nombre: form.nombre, etiqueta: form.etiqueta, descripcion: form.descripcion, permisos: form.permisos }
      : form;
    await apiFetch(editando ? ruta + '/' + editando : ruta,
      { method: editando ? 'PATCH' : 'POST', body: JSON.stringify(body) });
    setEditando(null); setForm(vacio);
  });
  const plantilla = datos?.plantillas.find(p => p.id === form.rolBaseId);
  return <div className="my-6"><GlassCard>
    <h3 className="mb-2 text-lg font-medium">Roles de la organización</h3>
    <p className="mb-4 text-sm text-[var(--lg-on-surface-variant)]">
      Crea variantes de los roles funcionales con los permisos que tu organización necesita.
      El administrador base está protegido. Los roles desactivados dejan de autorizar sesiones.
    </p>
    {error && <p role="alert" className="my-2 text-sm text-red-600">{error}</p>}
    {mensaje && <p role="status" className="my-2 text-sm">{mensaje}</p>}
    {!datos ? <p>Cargando roles…</p> : <>
      <div className="mb-5 overflow-x-auto"><table className="w-full text-left text-sm">
        <thead><tr><th>Rol</th><th>Plantilla</th><th>Estado</th><th>Acciones</th></tr></thead>
        <tbody>{datos.roles.map(r => <tr key={r.id} className="border-t border-[var(--lg-outline-variant)]">
          <td className="p-2">{r.etiqueta}{r.es_base ? ' (base)' : ''}</td><td>{r.rol_base}</td>
          <td>{r.activo ? 'Activo' : 'Inactivo'}</td>
          <td className="flex flex-wrap gap-2 p-2">
            {!r.protegido && <>
              <button type="button" disabled={ocupado} onClick={() => {
                setEditando(r.id); setForm({ nombre: r.nombre, etiqueta: r.etiqueta, descripcion: r.descripcion ?? '',
                  rolBaseId: r.rol_base_id, permisos: r.permisos }); setMensaje(null);
              }}>Editar</button>
              <button type="button" disabled={ocupado} onClick={() => void operar(async () => {
                await apiFetch(ruta + '/' + r.id, { method: 'PATCH', body: JSON.stringify({ activo: !r.activo }) });
              })}>{r.activo ? 'Desactivar' : 'Reactivar'}</button>
            </>}
            <button type="button" disabled={ocupado} onClick={() => {
              setError(null);
              apiFetch<unknown[]>(ruta + '/' + r.id + '/historial').then(setHistorial)
                .catch(e => setError(getErrorMessage(e, 'No se pudo consultar la auditoría.')));
            }}>Ver auditoría</button>
          </td>
        </tr>)}</tbody>
      </table></div>
      <fieldset disabled={ocupado} className="space-y-3">
        <legend className="mb-2 font-medium">{editando ? 'Editar rol' : 'Crear rol propio'}</legend>
        <label className="block text-sm">Plantilla funcional
          <select className={input} value={form.rolBaseId} disabled={!!editando || ocupado} onChange={e => {
            const p = datos.plantillas.find(p => p.id === e.target.value);
            setForm(f => ({ ...f, rolBaseId: e.target.value, permisos: p?.permisos ?? [] }));
          }}><option value="">Seleccionar plantilla</option>
            {datos.plantillas.map(p => <option key={p.id} value={p.id}>{p.etiqueta}</option>)}
          </select>
        </label>
        <label className="block text-sm">Código (letras minúsculas, números y guion bajo)
          <input className={input} value={form.nombre} maxLength={50} onChange={e => setForm(f => ({ ...f, nombre: e.target.value }))} />
        </label>
        <label className="block text-sm">Nombre visible
          <input className={input} value={form.etiqueta} maxLength={100} onChange={e => setForm(f => ({ ...f, etiqueta: e.target.value }))} />
        </label>
        <label className="block text-sm">Descripción
          <input className={input} value={form.descripcion} maxLength={500} onChange={e => setForm(f => ({ ...f, descripcion: e.target.value }))} />
        </label>
        <div className="grid max-h-64 gap-2 overflow-auto sm:grid-cols-2" aria-label="Permisos del rol">
          {plantilla?.permisos.map(p => <label className="flex items-center gap-2 text-sm" key={p}>
            <input type="checkbox" checked={form.permisos.includes(p)} onChange={e => setForm(f => ({
              ...f, permisos: e.target.checked ? [...f.permisos, p] : f.permisos.filter(v => v !== p),
            }))} />{p}
          </label>)}
        </div>
        <div className="flex gap-2">
          <GlassButton type="button" onClick={() => void guardar()}
            disabled={ocupado || !form.rolBaseId || !form.etiqueta.trim() || !/^[a-z][a-z0-9_]{1,49}$/.test(form.nombre)}>
            {ocupado ? 'Guardando…' : 'Guardar rol'}
          </GlassButton>
          {editando && <GlassButton type="button" variant="ghost" onClick={() => { setEditando(null); setForm(vacio); }}>Cancelar</GlassButton>}
        </div>
      </fieldset>
      <h4 className="mt-5 mb-2 font-medium">Asignar roles a usuarios del espacio</h4>
      <p className="mb-3 text-xs">Se ofrecen roles de la misma plantilla funcional. El rol base también permite retirar una variante propia.</p>
      <div className="space-y-2">{usuarios.filter(u => !['owner', 'administrador'].includes(u.rol)).map(u => {
        const compatibles = datos.roles.filter(r => r.activo && !r.protegido && r.rol_base === rolFuncional(u.rol));
        const asignado = datos.asignaciones.find(a => a.usuario_id === u.id)?.rol_tenant_id
          ?? compatibles.find(r => r.es_base)?.id ?? '';
        return <label key={u.id} className="grid gap-2 text-sm sm:grid-cols-2">
          <span>{u.nombre}</span><select className={input} value={asignado} disabled={ocupado} onChange={e => {
            const id = e.target.value;
            void operar(async () => { await apiFetch(ruta + '/' + id + '/usuarios/' + u.id, { method: 'PUT' }); });
          }}>
            <option value="" disabled>Seleccionar rol</option>
            {asignado && !compatibles.some(r => r.id === asignado) && <option value={asignado} disabled>Rol asignado inactivo o incompatible</option>}
            {compatibles.map(r => <option key={r.id} value={r.id}>{r.etiqueta}</option>)}
          </select>
        </label>;
      })}</div>
      {historial && <div className="mt-4"><h4 className="font-medium">Auditoría del rol</h4>
        <pre className="max-h-64 overflow-auto whitespace-pre-wrap text-xs">{JSON.stringify(historial, null, 2)}</pre>
        <button type="button" onClick={() => setHistorial(null)}>Cerrar auditoría</button>
      </div>}
    </>}
  </GlassCard></div>;
}

