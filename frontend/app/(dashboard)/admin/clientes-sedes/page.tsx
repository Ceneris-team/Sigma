'use client';

import { useEffect, useState, useCallback } from 'react';
import {
  IconBuilding,
  IconLoader2,
  IconMapPin,
  IconPencil,
  IconPlus,
  IconSearch,
  IconTrash,
  IconX,
} from '@tabler/icons-react';
import {
  clientesService,
  type Cliente,
  type CrearClienteInput,
  type ActualizarClienteInput,
} from '@/modules/clientes/clientes.service';
import {
  fetchSedesCatalogo,
  crearSede,
  actualizarSede,
  eliminarSede,
  type SedeMineraAdmin,
  type CrearSedeInput,
  type ActualizarSedeInput,
} from '@/modules/sedes/sedes.api';

type Tab = 'clientes' | 'sedes';

const SEDES_CATALOGO_VALIDAS = [
  'ATOCONGO', 'PUCARA', 'TARMA', 'TEMBLADERA',
  'CRDC', 'SHOUGANG', 'SEDE CENTRAL', 'LA TAPADA', 'INMACULADA',
];

export default function AdminClientesSedesPage() {
  const [tab, setTab] = useState<Tab>('clientes');
  const [busqueda, setBusqueda] = useState('');

  return (
    <div className="max-w-5xl mx-auto px-4 py-6 space-y-5">
      <header className="space-y-1">
        <h1 className="text-[18px] font-semibold text-gray-800 dark:text-[#8ab4cc]">
          Administración · Clientes y Sedes
        </h1>
        <p className="text-[12px] text-gray-500 dark:text-[#5a7a95]">
          Da de alta clientes y sedes mineras para poder crear proyectos nuevos.
        </p>
      </header>

      {/* Tabs */}
      <div className="flex border-b border-black/[0.08] dark:border-white/[0.08]">
        <button
          onClick={() => setTab('clientes')}
          className={`flex items-center gap-2 px-4 py-2.5 text-[12.5px] font-medium border-b-2 transition-colors ${
            tab === 'clientes'
              ? 'border-[#185FA5] text-[#185FA5] dark:border-[#5ba3d9] dark:text-[#5ba3d9]'
              : 'border-transparent text-gray-500 dark:text-gray-400 hover:text-gray-700'
          }`}
        >
          <IconBuilding size={14} />
          Clientes
        </button>
        <button
          onClick={() => setTab('sedes')}
          className={`flex items-center gap-2 px-4 py-2.5 text-[12.5px] font-medium border-b-2 transition-colors ${
            tab === 'sedes'
              ? 'border-[#185FA5] text-[#185FA5] dark:border-[#5ba3d9] dark:text-[#5ba3d9]'
              : 'border-transparent text-gray-500 dark:text-gray-400 hover:text-gray-700'
          }`}
        >
          <IconMapPin size={14} />
          Sedes
        </button>
      </div>

      {/* Buscador */}
      <div className="relative">
        <IconSearch
          size={14}
          className="absolute left-3 top-2.5 text-gray-400 dark:text-gray-500"
        />
        <input
          type="text"
          value={busqueda}
          onChange={(e) => setBusqueda(e.target.value)}
          placeholder={tab === 'clientes' ? 'Buscar por razón social o RUC...' : 'Buscar por nombre...'}
          className="w-full pl-9 pr-3 py-2 rounded-lg text-[12.5px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-[#0a1828] text-gray-700 dark:text-[#7a9ab5] outline-none focus:border-[#185FA5]"
        />
      </div>

      {tab === 'clientes' ? (
        <ClientesTab busqueda={busqueda} />
      ) : (
        <SedesTab busqueda={busqueda} />
      )}
    </div>
  );
}

// ════════════════════════════════════════════════════════════════════════════
// CLIENTES
// ════════════════════════════════════════════════════════════════════════════

function ClientesTab({ busqueda }: { busqueda: string }) {
  const [items, setItems] = useState<Cliente[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editando, setEditando] = useState<Cliente | null>(null);
  const [mostrarInactivos, setMostrarInactivos] = useState(false);

  const cargar = useCallback(async () => {
    setCargando(true);
    setError('');
    try {
      const data = mostrarInactivos
        ? await clientesService.listarTodos(busqueda)
        : await clientesService.listarActivos(busqueda);
      setItems(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error al cargar clientes');
    } finally {
      setCargando(false);
    }
  }, [busqueda, mostrarInactivos]);

  useEffect(() => {
    const t = window.setTimeout(cargar, 200);
    return () => window.clearTimeout(t);
  }, [cargar]);

  const handleEliminar = async (c: Cliente) => {
    if (!window.confirm(`¿Eliminar el cliente "${c.razonSocial}"? Esta acción lo desactivará y no aparecerá en los formularios de proyectos.`)) return;
    try {
      await clientesService.eliminar(c.id);
      void cargar();
    } catch (e) {
      window.alert(e instanceof Error ? e.message : 'Error al eliminar');
    }
  };

  const handleEditar = (c: Cliente) => {
    setEditando(c);
    setModalOpen(true);
  };

  const handleNuevo = () => {
    setEditando(null);
    setModalOpen(true);
  };

  return (
    <>
      <div className="flex items-center justify-between gap-3">
        <label className="flex items-center gap-2 text-[12px] text-gray-600 dark:text-gray-400">
          <input
            type="checkbox"
            checked={mostrarInactivos}
            onChange={(e) => setMostrarInactivos(e.target.checked)}
            className="rounded"
          />
          Mostrar inactivos
        </label>
        <button
          onClick={handleNuevo}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#185FA5] text-white text-[12px] font-medium hover:bg-[#145089]"
        >
          <IconPlus size={13} /> Nuevo cliente
        </button>
      </div>

      {error && (
        <div className="px-3 py-2 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 text-[11.5px] text-red-600 dark:text-red-400">
          {error}
        </div>
      )}

      {cargando ? (
        <div className="flex items-center justify-center py-10 text-gray-400 text-[12px]">
          <IconLoader2 size={14} className="animate-spin mr-2" /> Cargando...
        </div>
      ) : items.length === 0 ? (
        <div className="py-12 text-center text-[12px] text-gray-400 dark:text-[#3d5a72]">
          {mostrarInactivos ? 'No hay clientes registrados.' : 'No hay clientes activos. Crea el primero con &quot;Nuevo cliente&quot;.'}
        </div>
      ) : (
        <div className="bg-white dark:bg-[#0e1c2f] rounded-xl border border-black/[0.07] dark:border-white/[0.07] overflow-hidden">
          <table className="w-full text-[12px]">
            <thead className="bg-gray-50 dark:bg-[#0a1828]">
              <tr>
                <th className="text-left px-3 py-2 font-medium text-gray-600 dark:text-[#5a7a95]">Razón social</th>
                <th className="text-left px-3 py-2 font-medium text-gray-600 dark:text-[#5a7a95]">RUC</th>
                <th className="text-left px-3 py-2 font-medium text-gray-600 dark:text-[#5a7a95]">Contacto</th>
                <th className="text-left px-3 py-2 font-medium text-gray-600 dark:text-[#5a7a95]">Email</th>
                <th className="text-left px-3 py-2 font-medium text-gray-600 dark:text-[#5a7a95]">Estado</th>
                <th className="text-right px-3 py-2 font-medium text-gray-600 dark:text-[#5a7a95]">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {items.map((c) => (
                <tr key={c.id} className="border-t border-black/[0.05] dark:border-white/[0.05]">
                  <td className="px-3 py-2 text-gray-800 dark:text-[#8ab4cc] font-medium">{c.razonSocial}</td>
                  <td className="px-3 py-2 text-gray-600 dark:text-[#5a7a95] font-mono">{c.ruc ?? '—'}</td>
                  <td className="px-3 py-2 text-gray-600 dark:text-[#5a7a95]">{c.contacto ?? '—'}</td>
                  <td className="px-3 py-2 text-gray-600 dark:text-[#5a7a95]">{c.email ?? '—'}</td>
                  <td className="px-3 py-2">
                    {c.activo ? (
                      <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-green-50 text-green-700 dark:bg-green-950/60 dark:text-green-400">
                        Activo
                      </span>
                    ) : (
                      <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-gray-100 text-gray-500 dark:bg-white/[0.05]">
                        Inactivo
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2 text-right">
                    <div className="flex items-center justify-end gap-1">
                      <button
                        onClick={() => handleEditar(c)}
                        className="p-1.5 rounded hover:bg-gray-100 dark:hover:bg-white/[0.05] text-gray-500 hover:text-[#185FA5]"
                        title="Editar"
                      >
                        <IconPencil size={13} />
                      </button>
                      {c.activo && (
                        <button
                          onClick={() => void handleEliminar(c)}
                          className="p-1.5 rounded hover:bg-red-50 dark:hover:bg-red-950/30 text-gray-500 hover:text-red-600"
                          title="Eliminar"
                        >
                          <IconTrash size={13} />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {modalOpen && (
        <ClienteFormModal
          cliente={editando}
          onClose={() => setModalOpen(false)}
          onSaved={() => {
            setModalOpen(false);
            void cargar();
          }}
        />
      )}
    </>
  );
}

function ClienteFormModal({
  cliente,
  onClose,
  onSaved,
}: {
  cliente: Cliente | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [razonSocial, setRazonSocial] = useState(cliente?.razonSocial ?? '');
  const [ruc, setRuc] = useState(cliente?.ruc ?? '');
  const [contacto, setContacto] = useState(cliente?.contacto ?? '');
  const [email, setEmail] = useState(cliente?.email ?? '');
  const [telefono, setTelefono] = useState(cliente?.telefono ?? '');
  const [activo, setActivo] = useState(cliente?.activo ?? true);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');

  const esEdicion = cliente !== null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!razonSocial.trim()) {
      setError('La razón social es obligatoria.');
      return;
    }
    setGuardando(true);
    setError('');
    try {
      if (esEdicion) {
        const payload: ActualizarClienteInput = {
          razonSocial,
          ruc,
          contacto,
          email,
          telefono,
          activo,
        };
        await clientesService.actualizar(cliente.id, payload);
      } else {
        const payload: CrearClienteInput = {
          razonSocial,
          ruc,
          contacto,
          email,
          telefono,
        };
        await clientesService.crear(payload);
      }
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error al guardar');
    } finally {
      setGuardando(false);
    }
  };

  const inputCls = 'w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-[#0a1828] text-gray-700 dark:text-[#7a9ab5] outline-none focus:border-[#185FA5]';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm" onClick={onClose}>
      <form
        onSubmit={(e) => void handleSubmit(e)}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-white dark:bg-[#0e1c2f] rounded-2xl shadow-xl border border-black/[0.07] dark:border-white/[0.07] max-h-[90vh] overflow-y-auto"
      >
        <div className="flex items-center justify-between p-4 border-b border-black/[0.06] dark:border-white/[0.06]">
          <div className="flex items-center gap-2">
            <IconBuilding size={16} className="text-[#185FA5]" />
            <h3 className="text-[14px] font-semibold text-gray-800 dark:text-[#8ab4cc]">
              {esEdicion ? 'Editar cliente' : 'Nuevo cliente'}
            </h3>
          </div>
          <button type="button" onClick={onClose} className="text-gray-400 hover:text-gray-600 p-1">
            <IconX size={16} />
          </button>
        </div>

        <div className="p-4 space-y-3">
          {error && (
            <div className="px-3 py-2 rounded-lg bg-red-50 border border-red-200 text-[11.5px] text-red-600">
              {error}
            </div>
          )}
          <div>
            <label className="text-[10.5px] text-gray-500 mb-1 block">Razón social *</label>
            <input
              type="text"
              value={razonSocial}
              onChange={(e) => setRazonSocial(e.target.value)}
              required
              className={inputCls}
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[10.5px] text-gray-500 mb-1 block">RUC</label>
              <input
                type="text"
                value={ruc}
                onChange={(e) => setRuc(e.target.value)}
                maxLength={20}
                className={inputCls}
              />
            </div>
            <div>
              <label className="text-[10.5px] text-gray-500 mb-1 block">Teléfono</label>
              <input
                type="text"
                value={telefono}
                onChange={(e) => setTelefono(e.target.value)}
                maxLength={30}
                className={inputCls}
              />
            </div>
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 mb-1 block">Contacto</label>
            <input
              type="text"
              value={contacto}
              onChange={(e) => setContacto(e.target.value)}
              maxLength={150}
              className={inputCls}
            />
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 mb-1 block">Email</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className={inputCls}
            />
          </div>
          {esEdicion && (
            <label className="flex items-center gap-2 text-[12px] text-gray-600 dark:text-gray-400">
              <input
                type="checkbox"
                checked={activo}
                onChange={(e) => setActivo(e.target.checked)}
                className="rounded"
              />
              Cliente activo
            </label>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 p-4 border-t border-black/[0.06] dark:border-white/[0.06]">
          <button
            type="button"
            onClick={onClose}
            disabled={guardando}
            className="px-3 py-1.5 rounded-lg text-[12px] text-gray-500 border border-black/[0.08] hover:bg-gray-50 disabled:opacity-50"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={guardando}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#185FA5] text-white text-[12px] font-medium hover:bg-[#145089] disabled:opacity-50"
          >
            {guardando && <IconLoader2 size={12} className="animate-spin" />}
            {esEdicion ? 'Guardar cambios' : 'Crear cliente'}
          </button>
        </div>
      </form>
    </div>
  );
}

// ════════════════════════════════════════════════════════════════════════════
// SEDES
// ════════════════════════════════════════════════════════════════════════════

function SedesTab({ busqueda }: { busqueda: string }) {
  const [items, setItems] = useState<SedeMineraAdmin[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editando, setEditando] = useState<SedeMineraAdmin | null>(null);
  const [mostrarInactivos, setMostrarInactivos] = useState(false);

  const cargar = useCallback(async () => {
    setCargando(true);
    setError('');
    try {
      const data = await fetchSedesCatalogo();
      let filtrado = mostrarInactivos ? data : data.filter((s) => s.activa);
      if (busqueda.trim()) {
        const q = busqueda.toLowerCase();
        filtrado = filtrado.filter((s) => s.nombre.toLowerCase().includes(q));
      }
      setItems(filtrado);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error al cargar sedes');
    } finally {
      setCargando(false);
    }
  }, [busqueda, mostrarInactivos]);

  useEffect(() => {
    const t = window.setTimeout(cargar, 200);
    return () => window.clearTimeout(t);
  }, [cargar]);

  const handleEliminar = async (s: SedeMineraAdmin) => {
    if (!window.confirm(`¿Eliminar la sede "${s.nombre}"?`)) return;
    try {
      await eliminarSede(s.id);
      void cargar();
    } catch (e) {
      window.alert(e instanceof Error ? e.message : 'Error al eliminar');
    }
  };

  const handleEditar = (s: SedeMineraAdmin) => {
    setEditando(s);
    setModalOpen(true);
  };

  const handleNuevo = () => {
    setEditando(null);
    setModalOpen(true);
  };

  return (
    <>
      <div className="flex items-center justify-between gap-3">
        <label className="flex items-center gap-2 text-[12px] text-gray-600 dark:text-gray-400">
          <input
            type="checkbox"
            checked={mostrarInactivos}
            onChange={(e) => setMostrarInactivos(e.target.checked)}
            className="rounded"
          />
          Mostrar inactivas
        </label>
        <button
          onClick={handleNuevo}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#185FA5] text-white text-[12px] font-medium hover:bg-[#145089]"
        >
          <IconPlus size={13} /> Nueva sede
        </button>
      </div>

      {error && (
        <div className="px-3 py-2 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 text-[11.5px] text-red-600 dark:text-red-400">
          {error}
        </div>
      )}

      {cargando ? (
        <div className="flex items-center justify-center py-10 text-gray-400 text-[12px]">
          <IconLoader2 size={14} className="animate-spin mr-2" /> Cargando...
        </div>
      ) : items.length === 0 ? (
          <div className="py-12 text-center text-[12px] text-gray-400 dark:text-[#3d5a72]">
            No hay sedes registradas. Crea la primera con &quot;Nueva sede&quot;.
          </div>
      ) : (
        <div className="bg-white dark:bg-[#0e1c2f] rounded-xl border border-black/[0.07] dark:border-white/[0.07] overflow-hidden">
          <table className="w-full text-[12px]">
            <thead className="bg-gray-50 dark:bg-[#0a1828]">
              <tr>
                <th className="text-left px-3 py-2 font-medium text-gray-600 dark:text-[#5a7a95]">Nombre</th>
                <th className="text-left px-3 py-2 font-medium text-gray-600 dark:text-[#5a7a95]">Ubicación</th>
                <th className="text-right px-3 py-2 font-medium text-gray-600 dark:text-[#5a7a95]">Headcount</th>
                <th className="text-right px-3 py-2 font-medium text-gray-600 dark:text-[#5a7a95]">Trasl.</th>
                <th className="text-right px-3 py-2 font-medium text-gray-600 dark:text-[#5a7a95]">Induc.</th>
                <th className="text-left px-3 py-2 font-medium text-gray-600 dark:text-[#5a7a95]">Estado</th>
                <th className="text-right px-3 py-2 font-medium text-gray-600 dark:text-[#5a7a95]">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {items.map((s) => (
                <tr key={s.id} className="border-t border-black/[0.05] dark:border-white/[0.05]">
                  <td className="px-3 py-2 text-gray-800 dark:text-[#8ab4cc] font-medium">{s.nombre}</td>
                  <td className="px-3 py-2 text-gray-600 dark:text-[#5a7a95]">{s.ubicacion ?? '—'}</td>
                  <td className="px-3 py-2 text-right text-gray-600 dark:text-[#5a7a95]">{s.headcount}</td>
                  <td className="px-3 py-2 text-right text-gray-600 dark:text-[#5a7a95]">{s.diasTraslado}d</td>
                  <td className="px-3 py-2 text-right text-gray-600 dark:text-[#5a7a95]">{s.diasInduccion}d</td>
                  <td className="px-3 py-2">
                    {s.activa ? (
                      <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-green-50 text-green-700 dark:bg-green-950/60 dark:text-green-400">
                        Activa
                      </span>
                    ) : (
                      <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-gray-100 text-gray-500 dark:bg-white/[0.05]">
                        Inactiva
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2 text-right">
                    <div className="flex items-center justify-end gap-1">
                      <button
                        onClick={() => handleEditar(s)}
                        className="p-1.5 rounded hover:bg-gray-100 dark:hover:bg-white/[0.05] text-gray-500 hover:text-[#185FA5]"
                        title="Editar"
                      >
                        <IconPencil size={13} />
                      </button>
                      {s.activa && (
                        <button
                          onClick={() => void handleEliminar(s)}
                          className="p-1.5 rounded hover:bg-red-50 dark:hover:bg-red-950/30 text-gray-500 hover:text-red-600"
                          title="Eliminar"
                        >
                          <IconTrash size={13} />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {modalOpen && (
        <SedeFormModal
          sede={editando}
          onClose={() => setModalOpen(false)}
          onSaved={() => {
            setModalOpen(false);
            void cargar();
          }}
        />
      )}
    </>
  );
}

function SedeFormModal({
  sede,
  onClose,
  onSaved,
}: {
  sede: SedeMineraAdmin | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [nombre, setNombre] = useState(sede?.nombre ?? '');
  const [ubicacion, setUbicacion] = useState(sede?.ubicacion ?? '');
  const [headcount, setHeadcount] = useState(sede?.headcount ?? 0);
  const [diasTraslado, setDiasTraslado] = useState(sede?.diasTraslado ?? 0);
  const [diasInduccion, setDiasInduccion] = useState(sede?.diasInduccion ?? 0);
  const [activa, setActiva] = useState(sede?.activa ?? true);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');

  const esEdicion = sede !== null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nombre.trim()) {
      setError('El nombre es obligatorio.');
      return;
    }
    if (!SEDES_CATALOGO_VALIDAS.includes(nombre.toUpperCase())) {
      setError(`La sede debe pertenecer al catálogo: ${SEDES_CATALOGO_VALIDAS.join(', ')}.`);
      return;
    }
    setGuardando(true);
    setError('');
    try {
      if (esEdicion) {
        const payload: ActualizarSedeInput = {
          nombre: nombre.toUpperCase(),
          ubicacion: ubicacion || undefined,
          headcount,
          dias_traslado: diasTraslado,
          dias_induccion: diasInduccion,
          activa,
        };
        await actualizarSede(sede.id, payload);
      } else {
        const payload: CrearSedeInput = {
          nombre: nombre.toUpperCase(),
          ubicacion: ubicacion || undefined,
          headcount,
          dias_traslado: diasTraslado,
          dias_induccion: diasInduccion,
        };
        await crearSede(payload);
      }
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error al guardar');
    } finally {
      setGuardando(false);
    }
  };

  const inputCls = 'w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-[#0a1828] text-gray-700 dark:text-[#7a9ab5] outline-none focus:border-[#185FA5]';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm" onClick={onClose}>
      <form
        onSubmit={(e) => void handleSubmit(e)}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-white dark:bg-[#0e1c2f] rounded-2xl shadow-xl border border-black/[0.07] dark:border-white/[0.07] max-h-[90vh] overflow-y-auto"
      >
        <div className="flex items-center justify-between p-4 border-b border-black/[0.06] dark:border-white/[0.06]">
          <div className="flex items-center gap-2">
            <IconMapPin size={16} className="text-[#185FA5]" />
            <h3 className="text-[14px] font-semibold text-gray-800 dark:text-[#8ab4cc]">
              {esEdicion ? 'Editar sede' : 'Nueva sede'}
            </h3>
          </div>
          <button type="button" onClick={onClose} className="text-gray-400 hover:text-gray-600 p-1">
            <IconX size={16} />
          </button>
        </div>

        <div className="p-4 space-y-3">
          {error && (
            <div className="px-3 py-2 rounded-lg bg-red-50 border border-red-200 text-[11.5px] text-red-600">
              {error}
            </div>
          )}
          <div>
            <label className="text-[10.5px] text-gray-500 mb-1 block">Nombre *</label>
            {!esEdicion ? (
              <select
                value={nombre}
                onChange={(e) => setNombre(e.target.value)}
                required
                className={inputCls}
              >
                <option value="">Seleccionar sede del catálogo...</option>
                {SEDES_CATALOGO_VALIDAS.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            ) : (
              <input
                type="text"
                value={nombre}
                onChange={(e) => setNombre(e.target.value)}
                required
                disabled
                className={`${inputCls} opacity-60`}
              />
            )}
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 mb-1 block">Ubicación</label>
            <input
              type="text"
              value={ubicacion}
              onChange={(e) => setUbicacion(e.target.value)}
              maxLength={300}
              placeholder="Ej. Av. Principal 123, Lima"
              className={inputCls}
            />
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="text-[10.5px] text-gray-500 mb-1 block">Headcount</label>
              <input
                type="number"
                min={0}
                value={headcount}
                onChange={(e) => setHeadcount(Math.max(0, Number(e.target.value) || 0))}
                className={inputCls}
              />
            </div>
            <div>
              <label className="text-[10.5px] text-gray-500 mb-1 block">Días traslado</label>
              <input
                type="number"
                min={0}
                value={diasTraslado}
                onChange={(e) => setDiasTraslado(Math.max(0, Number(e.target.value) || 0))}
                className={inputCls}
              />
            </div>
            <div>
              <label className="text-[10.5px] text-gray-500 mb-1 block">Días inducción</label>
              <input
                type="number"
                min={0}
                value={diasInduccion}
                onChange={(e) => setDiasInduccion(Math.max(0, Number(e.target.value) || 0))}
                className={inputCls}
              />
            </div>
          </div>
          {esEdicion && (
            <label className="flex items-center gap-2 text-[12px] text-gray-600 dark:text-gray-400">
              <input
                type="checkbox"
                checked={activa}
                onChange={(e) => setActiva(e.target.checked)}
                className="rounded"
              />
              Sede activa
            </label>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 p-4 border-t border-black/[0.06] dark:border-white/[0.06]">
          <button
            type="button"
            onClick={onClose}
            disabled={guardando}
            className="px-3 py-1.5 rounded-lg text-[12px] text-gray-500 border border-black/[0.08] hover:bg-gray-50 disabled:opacity-50"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={guardando}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#185FA5] text-white text-[12px] font-medium hover:bg-[#145089] disabled:opacity-50"
          >
            {guardando && <IconLoader2 size={12} className="animate-spin" />}
            {esEdicion ? 'Guardar cambios' : 'Crear sede'}
          </button>
        </div>
      </form>
    </div>
  );
}
