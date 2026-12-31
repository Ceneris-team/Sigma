'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  IconAlertTriangle,
  IconLoader2,
  IconPencil,
  IconPlus,
  IconSearch,
  IconSignature,
  IconTrash,
  IconUpload,
  IconUserPlus,
  IconUsers,
  IconX,
} from '@tabler/icons-react';
import { getErrorMessage } from '@/lib/api';
import {
  actualizarMonitorista,
  crearMonitorista,
  eliminarFirmaMonitorista,
  eliminarMonitorista,
  guardarFirmaMonitorista,
  listarMonitoristas,
  urlFirmaMonitorista,
} from '@/modules/monitoristas/api';
import type { MonitoristaAdmin } from '@/modules/monitoristas/types';
import { useAuth } from '@/modules/auth/hooks/useAuth';
import { programaParam } from '@/lib/programa-activo';
// Fuente única: backend/src/db/rbac-catalogo.ts. El backend ya responde 403 al
// resto; esto evita además que alguien que entre por URL vea el panel vacío
// sin entender por qué.
import { ROLES_ADMIN_MONITORISTAS } from '@/modules/auth/roles.generated';

const FORMATOS_FIRMA = ['image/png', 'image/jpeg'];
const MAX_FIRMA_BYTES = 4 * 1024 * 1024;

const inputCls =
  'w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-project-input text-gray-700 dark:text-project-muted outline-none focus:border-project';
const labelCls = 'block text-[11px] font-medium text-gray-600 dark:text-project-muted mb-1';

function iniciales(m: MonitoristaAdmin): string {
  return `${m.apellidos[0] ?? ''}${m.nombres[0] ?? ''}`.toUpperCase() || '?';
}

function archivoADataUrl(archivo: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const lector = new FileReader();
    lector.onload = () => resolve(lector.result as string);
    lector.onerror = () => reject(new Error('No se pudo leer el archivo.'));
    lector.readAsDataURL(archivo);
  });
}

export default function AdminMonitoristasPage() {
  const { usuario } = useAuth();
  const [items, setItems] = useState<MonitoristaAdmin[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');
  const [busqueda, setBusqueda] = useState('');
  const [editando, setEditando] = useState<MonitoristaAdmin | null>(null);
  const [creando, setCreando] = useState(false);
  const [eliminando, setEliminando] = useState<MonitoristaAdmin | null>(null);
  // Reemplazar una firma reescribe el mismo archivo (<usuarioId>.png), así que la
  // URL no cambia y el navegador seguiría mostrando la imagen anterior desde su
  // caché. Este sello por monitorista se agrega a la URL para forzar la recarga.
  const [selloFirma, setSelloFirma] = useState<Record<string, number>>({});

  const cargar = useCallback(async () => {
    setCargando(true);
    setError('');
    try {
      setItems(await listarMonitoristas(programaParam()));
    } catch (e) {
      setError(getErrorMessage(e, 'No se pudieron cargar los monitoristas.'));
    } finally {
      setCargando(false);
    }
  }, []);

  useEffect(() => {
    // Diferido un tick: el `setCargando` de `cargar` dentro del cuerpo del
    // efecto encadenaría un render extra (mismo patrón que el resto del panel).
    const t = window.setTimeout(() => void cargar(), 0);
    return () => window.clearTimeout(t);
  }, [cargar]);

  const filtrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    if (!q) return items;
    return items.filter((m) =>
      [m.nombreCompleto, m.email, m.dni ?? '', m.cargo ?? '', m.areaNombre ?? '']
        .join(' ')
        .toLowerCase()
        .includes(q),
    );
  }, [items, busqueda]);

  /** Reemplaza en la lista la fila que devuelve el backend, sin recargar todo. */
  const reemplazar = (actualizado: MonitoristaAdmin, firmaCambio = false) => {
    setItems((prev) => prev.map((m) => (m.id === actualizado.id ? actualizado : m)));
    setEditando((prev) => (prev && prev.id === actualizado.id ? actualizado : prev));
    if (firmaCambio) setSelloFirma((prev) => ({ ...prev, [actualizado.id]: Date.now() }));
  };

  /** Inserta el alta manteniendo el orden por apellidos que devuelve el backend. */
  const agregar = (nuevo: MonitoristaAdmin) => {
    setItems((prev) =>
      [...prev, nuevo].sort((a, b) => a.nombreCompleto.localeCompare(b.nombreCompleto, 'es')),
    );
  };

  const quitar = (id: string) => {
    setItems((prev) => prev.map((m) => m.id === id ? { ...m, activo: false } : m));
  };

  // `usuario` llega null en el primer render (la sesión se resuelve aparte): se
  // deja pasar para no parpadear un "sin permiso" que no corresponde.
  const rolNombre = usuario?.rol?.nombre?.toLowerCase();
  if (rolNombre && !ROLES_ADMIN_MONITORISTAS.includes(rolNombre)) {
    return (
      <div className="max-w-5xl mx-auto px-4 py-16 text-center space-y-2">
        <IconAlertTriangle size={22} className="mx-auto text-amber-500" />
        <p className="text-[13px] font-medium text-gray-700 dark:text-project-label">
          No tienes permiso para administrar monitoristas
        </p>
        <p className="text-[12px] text-gray-500 dark:text-project-muted">
          Este panel es de la líder de campo y de los administradores del sistema.
        </p>
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto px-4 py-6 space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-[18px] font-semibold text-gray-800 dark:text-project-label">
            Administrar monitoristas
          </h1>
          <p className="text-[12px] text-gray-500 dark:text-project-muted">
            Monitoristas de campo de este espacio: da de alta y de baja al equipo, corrige sus datos y
            la imagen de firma con la que cierran las fichas de campo.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setCreando(true)}
          className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-project text-on-project text-[12px] font-medium hover:bg-project-hover shrink-0"
        >
          <IconPlus size={14} /> Nuevo monitorista
        </button>
      </header>

      <div className="relative">
        <IconSearch size={14} className="absolute left-3 top-2.5 text-gray-400 dark:text-gray-500" />
        <input
          type="text"
          value={busqueda}
          onChange={(e) => setBusqueda(e.target.value)}
          placeholder="Buscar por nombre, correo, DNI, cargo o área..."
          className="w-full pl-9 pr-3 py-2 rounded-lg text-[12.5px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-project-input text-gray-700 dark:text-project-muted outline-none focus:border-project"
        />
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
      ) : filtrados.length === 0 ? (
        <div className="py-12 text-center text-[12px] text-gray-400 dark:text-project-muted">
          {items.length === 0
            ? 'Todavía no hay monitoristas registrados en San Martín.'
            : 'Ningún monitorista coincide con la búsqueda.'}
        </div>
      ) : (
        <div className="bg-white dark:bg-project-panel rounded-xl border border-black/[0.07] dark:border-white/[0.07] overflow-x-auto">
          <table className="w-full text-[12px]">
            <thead className="bg-gray-50 dark:bg-project-input">
              <tr>
                <th className="text-left px-3 py-2 font-medium text-gray-600 dark:text-project-muted">Monitorista</th>
                <th className="text-left px-3 py-2 font-medium text-gray-600 dark:text-project-muted">DNI</th>
                <th className="text-left px-3 py-2 font-medium text-gray-600 dark:text-project-muted">Cargo / Área</th>
                <th className="text-left px-3 py-2 font-medium text-gray-600 dark:text-project-muted">Estado</th>
                <th className="text-left px-3 py-2 font-medium text-gray-600 dark:text-project-muted">Firma</th>
                <th className="text-right px-3 py-2 font-medium text-gray-600 dark:text-project-muted">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {filtrados.map((m) => (
                <tr key={m.id} className="border-t border-black/[0.05] dark:border-white/[0.05]">
                  <td className="px-3 py-2">
                    <div className="flex items-center gap-2.5">
                      <div className="w-7 h-7 rounded-full shrink-0 flex items-center justify-center text-[10px] font-semibold bg-[#deeef9] text-project dark:bg-[#1a3a5c]">
                        {iniciales(m)}
                      </div>
                      <div className="min-w-0">
                        <div className="text-gray-800 dark:text-project-label font-medium truncate">
                          {m.nombreCompleto}
                        </div>
                        <div className="text-[11px] text-gray-500 dark:text-project-muted truncate">{m.email}</div>
                      </div>
                    </div>
                  </td>
                  <td className="px-3 py-2 text-gray-600 dark:text-project-muted font-mono">{m.dni ?? '—'}</td>
                  <td className="px-3 py-2 text-gray-600 dark:text-project-muted">
                    <div>{m.cargo ?? '—'}</div>
                    {m.areaNombre && <div className="text-[11px] text-gray-400">{m.areaNombre}</div>}
                  </td>
                  <td className="px-3 py-2">
                    {m.activo ? (
                      <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-green-50 text-green-700 dark:bg-green-950/60 dark:text-green-400">
                        Activo
                      </span>
                    ) : (
                      <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-gray-100 text-gray-500 dark:bg-white/[0.05]">
                        Inactivo
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2">
                    <FirmaMiniatura monitorista={m} sello={selloFirma[m.id]} />
                  </td>
                  <td className="px-3 py-2 text-right whitespace-nowrap">
                    <button
                      onClick={() => setEditando(m)}
                      className="p-1.5 rounded hover:bg-gray-100 dark:hover:bg-white/[0.05] text-gray-500 hover:text-project"
                      title="Editar monitorista"
                    >
                      <IconPencil size={13} />
                    </button>
                    <button
                      onClick={() => setEliminando(m)}
                      className="p-1.5 rounded hover:bg-red-50 dark:hover:bg-red-950/30 text-gray-500 hover:text-red-600"
                      title="Desactivar monitorista"
                    >
                      <IconTrash size={13} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {creando && (
        <MonitoristaCrearModal
          onClose={() => setCreando(false)}
          onCreado={(m) => {
            agregar(m);
            setCreando(false);
          }}
        />
      )}

      {eliminando && (
        <MonitoristaEliminarModal
          monitorista={eliminando}
          onClose={() => setEliminando(null)}
          onEliminado={(id) => {
            quitar(id);
            setEliminando(null);
          }}
        />
      )}

      {editando && (
        <MonitoristaEditModal
          monitorista={editando}
          sello={selloFirma[editando.id]}
          onClose={() => setEditando(null)}
          onActualizado={reemplazar}
        />
      )}
    </div>
  );
}

/** Alta de un monitorista. El rol lo fija el backend: este panel nunca crea
 *  cuentas con más privilegios que quien lo usa. */
function MonitoristaCrearModal({
  onClose,
  onCreado,
}: {
  onClose: () => void;
  onCreado: (m: MonitoristaAdmin) => void;
}) {
  const [nombres, setNombres] = useState('');
  const [apellidos, setApellidos] = useState('');
  const [email, setEmail] = useState('');
  const [dni, setDni] = useState('');
  const [contrasena, setContrasena] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nombres.trim() || !apellidos.trim()) {
      setError('Nombres y apellidos son obligatorios.');
      return;
    }
    if (!/^\d{7,15}$/.test(dni.trim())) {
      setError('El DNI debe ser numérico y tener entre 7 y 15 dígitos.');
      return;
    }
    if (contrasena.length < 8) {
      setError('La contraseña inicial debe tener al menos 8 caracteres.');
      return;
    }
    setGuardando(true);
    setError('');
    try {
      onCreado(
        await crearMonitorista({
          nombres: nombres.trim(),
          apellidos: apellidos.trim(),
          email: email.trim(),
          dni: dni.trim(),
          contrasena,
        }),
      );
    } catch (e) {
      setError(getErrorMessage(e, 'No se pudo crear el monitorista.'));
    } finally {
      setGuardando(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm"
      onClick={onClose}
    >
      <form
        onSubmit={(e) => void handleSubmit(e)}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg bg-white dark:bg-project-panel rounded-2xl shadow-xl border border-black/[0.07] dark:border-white/[0.07] max-h-[90vh] overflow-y-auto"
      >
        <div className="flex items-center justify-between p-4 border-b border-black/[0.06] dark:border-white/[0.06]">
          <div className="flex items-center gap-2">
            <IconUserPlus size={16} className="text-project" />
            <h3 className="text-[14px] font-semibold text-gray-800 dark:text-project-label">
              Nuevo monitorista
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded hover:bg-gray-100 dark:hover:bg-white/[0.05] text-gray-400"
            aria-label="Cerrar"
          >
            <IconX size={15} />
          </button>
        </div>

        <div className="p-4 space-y-4">
          {error && (
            <div className="px-3 py-2 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 text-[11.5px] text-red-600 dark:text-red-400">
              {error}
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Nombres</label>
              <input className={inputCls} value={nombres} onChange={(e) => setNombres(e.target.value)} />
            </div>
            <div>
              <label className={labelCls}>Apellidos</label>
              <input
                className={inputCls}
                value={apellidos}
                onChange={(e) => setApellidos(e.target.value)}
              />
            </div>
          </div>

          <div>
            <label className={labelCls}>Correo</label>
            <input
              type="email"
              className={inputCls}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>

          <div>
            <label className={labelCls}>DNI</label>
            <input
              className={inputCls}
              value={dni}
              onChange={(e) => setDni(e.target.value)}
              inputMode="numeric"
              placeholder="8 dígitos"
            />
            <p className="mt-1 text-[10.5px] text-gray-400 dark:text-project-muted">
              Obligatorio: con él nace su ficha de personal, que es lo que permite asignarlo a un
              proyecto y que firme en campo.
            </p>
          </div>

          <div>
            <label className={labelCls}>Contraseña inicial</label>
            <input
              type="password"
              className={inputCls}
              value={contrasena}
              onChange={(e) => setContrasena(e.target.value)}
              autoComplete="new-password"
              placeholder="Mínimo 8 caracteres"
            />
            <p className="mt-1 text-[10.5px] text-gray-400 dark:text-project-muted">
              Entrégasela al monitorista para su primer inicio de sesión. Desde este panel no se
              pueden resetear contraseñas después.
            </p>
          </div>

          <p className="text-[11px] text-gray-500 dark:text-project-muted">
            La cuenta se crea siempre con rol <strong>Monitorista de campo</strong> en San Martín, y
            su ficha de personal nace con el cargo <strong>MONITORISTA</strong>. Podrá cargar su
            firma desde <strong>Campo → Mi firma</strong>, o se la puedes adjuntar tú desde la
            edición.
          </p>
        </div>

        <div className="flex justify-end gap-2 p-4 border-t border-black/[0.06] dark:border-white/[0.06]">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 rounded-lg text-[12px] text-gray-600 dark:text-project-muted hover:bg-gray-100 dark:hover:bg-white/[0.05]"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={guardando}
            className="px-4 py-2 rounded-lg bg-project text-on-project text-[12px] font-medium hover:bg-project-hover disabled:opacity-60"
          >
            {guardando ? 'Creando...' : 'Crear monitorista'}
          </button>
        </div>
      </form>
    </div>
  );
}

/** Confirmación de baja. Se escribe aparte del `window.confirm` del resto del
 *  panel porque conviene explicar qué se borra y qué se conserva. */
function MonitoristaEliminarModal({
  monitorista,
  onClose,
  onEliminado,
}: {
  monitorista: MonitoristaAdmin;
  onClose: () => void;
  onEliminado: (id: string) => void;
}) {
  const [eliminando, setEliminando] = useState(false);
  const [error, setError] = useState('');

  const confirmar = async () => {
    setEliminando(true);
    setError('');
    try {
      await eliminarMonitorista(monitorista.id);
      onEliminado(monitorista.id);
    } catch (e) {
      setError(getErrorMessage(e, 'No se pudo desactivar el monitorista.'));
      setEliminando(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-white dark:bg-project-panel rounded-2xl shadow-xl border border-black/[0.07] dark:border-white/[0.07]"
      >
        <div className="p-5 space-y-3">
          <div className="flex items-center gap-2">
            <IconAlertTriangle size={17} className="text-red-500" />
            <h3 className="text-[14px] font-semibold text-gray-800 dark:text-project-label">
              Desactivar monitorista
            </h3>
          </div>

          {error && (
            <div className="px-3 py-2 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 text-[11.5px] text-red-600 dark:text-red-400">
              {error}
            </div>
          )}

          <p className="text-[12.5px] text-gray-600 dark:text-project-muted">
            La cuenta de <strong>{monitorista.nombreCompleto}</strong> perderá el acceso.
          </p>
          <ul className="text-[11.5px] text-gray-500 dark:text-project-muted list-disc pl-4 space-y-1">
            <li>
              Su ficha de personal se conserva: la comparten el equipo de los proyectos ylos descansos.
            </li>
            <li>Las fichas de campo que ya firmó mantienen su nombre y su firma.</li>
            <li>Puedes reactivar la cuenta desde la edición del monitorista.</li>
          </ul>
        </div>

        <div className="flex justify-end gap-2 p-4 border-t border-black/[0.06] dark:border-white/[0.06]">
          <button
            type="button"
            onClick={onClose}
            disabled={eliminando}
            className="px-3.5 py-2 rounded-lg text-[12px] text-gray-600 dark:text-project-muted hover:bg-gray-100 dark:hover:bg-white/[0.05] disabled:opacity-60"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={() => void confirmar()}
            disabled={eliminando}
            className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-red-600 text-white text-[12px] font-medium hover:bg-red-700 disabled:opacity-60"
          >
            <IconTrash size={13} />
            {eliminando ? 'Desactivando…' : 'Desactivar cuenta'}
          </button>
        </div>
      </div>
    </div>
  );
}

/** Miniatura de la firma en la tabla. La imagen del archivo lleva el nombre de
 *  la persona, así que se distingue si es la suya propia o la versionada. */
function FirmaMiniatura({ monitorista, sello }: { monitorista: MonitoristaAdmin; sello?: number }) {
  const url = urlFirmaMonitorista(monitorista, sello);
  if (!url) {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] text-amber-600 dark:text-amber-400">
        <IconAlertTriangle size={12} /> Sin firma
      </span>
    );
  }
  return (
    <div className="flex items-center gap-2">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={url}
        alt={`Firma de ${monitorista.nombreCompleto}`}
        className="h-9 w-24 object-contain rounded bg-white border border-black/[0.07] dark:border-white/[0.07]"
      />
      {!monitorista.firmaImagenUrl && (
        <span className="text-[10px] text-gray-400 dark:text-project-muted">predefinida</span>
      )}
    </div>
  );
}

function MonitoristaEditModal({
  monitorista,
  sello,
  onClose,
  onActualizado,
}: {
  monitorista: MonitoristaAdmin;
  sello?: number;
  onClose: () => void;
  onActualizado: (m: MonitoristaAdmin, firmaCambio?: boolean) => void;
}) {
  const [nombres, setNombres] = useState(monitorista.nombres);
  const [apellidos, setApellidos] = useState(monitorista.apellidos);
  const [email, setEmail] = useState(monitorista.email);
  const [dni, setDni] = useState(monitorista.dni ?? '');
  const [cargo, setCargo] = useState(monitorista.cargo ?? '');
  const [activo, setActivo] = useState(monitorista.activo);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');
  const [exito, setExito] = useState('');

  const inputFirmaRef = useRef<HTMLInputElement>(null);
  const [firmaPrevia, setFirmaPrevia] = useState<string | null>(null);
  const [firmaOcupada, setFirmaOcupada] = useState(false);

  const firmaActual = urlFirmaMonitorista(monitorista, sello);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nombres.trim() || !apellidos.trim()) {
      setError('Nombres y apellidos son obligatorios.');
      return;
    }
    setGuardando(true);
    setError('');
    setExito('');
    try {
      const actualizado = await actualizarMonitorista(monitorista.id, {
        nombres: nombres.trim(),
        apellidos: apellidos.trim(),
        email: email.trim(),
        // El DNI solo se manda si cambió: enviarlo igual relinkea la ficha de
        // personal sin necesidad.
        ...(dni.trim() !== (monitorista.dni ?? '') ? { dni: dni.trim() } : {}),
        cargo: cargo.trim(),
        activo,
      });
      onActualizado(actualizado);
      setExito('Datos guardados.');
    } catch (e) {
      setError(getErrorMessage(e, 'No se pudieron guardar los cambios.'));
    } finally {
      setGuardando(false);
    }
  };

  const onArchivoSeleccionado = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const archivo = e.target.files?.[0];
    e.target.value = '';
    if (!archivo) return;
    setError('');
    setExito('');
    if (!FORMATOS_FIRMA.includes(archivo.type)) {
      setError('Formato no permitido. Sube una imagen JPG o PNG de la firma.');
      return;
    }
    if (archivo.size > MAX_FIRMA_BYTES) {
      setError('La imagen pesa más de 4 MB. Usa una foto o escaneo más liviano.');
      return;
    }
    setFirmaPrevia(await archivoADataUrl(archivo));
  };

  const subirFirma = async () => {
    if (!firmaPrevia) return;
    setFirmaOcupada(true);
    setError('');
    setExito('');
    try {
      onActualizado(await guardarFirmaMonitorista(monitorista.id, firmaPrevia), true);
      setFirmaPrevia(null);
      setExito('Firma actualizada.');
    } catch (e) {
      setError(getErrorMessage(e, 'No se pudo guardar la firma.'));
    } finally {
      setFirmaOcupada(false);
    }
  };

  const quitarFirma = async () => {
    if (!window.confirm(`¿Quitar la firma registrada de ${monitorista.nombreCompleto}?`)) return;
    setFirmaOcupada(true);
    setError('');
    setExito('');
    try {
      onActualizado(await eliminarFirmaMonitorista(monitorista.id), true);
      setExito('Firma eliminada.');
    } catch (e) {
      setError(getErrorMessage(e, 'No se pudo eliminar la firma.'));
    } finally {
      setFirmaOcupada(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm"
      onClick={onClose}
    >
      <form
        onSubmit={(e) => void handleSubmit(e)}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg bg-white dark:bg-project-panel rounded-2xl shadow-xl border border-black/[0.07] dark:border-white/[0.07] max-h-[90vh] overflow-y-auto"
      >
        <div className="flex items-center justify-between p-4 border-b border-black/[0.06] dark:border-white/[0.06]">
          <div className="flex items-center gap-2">
            <IconUsers size={16} className="text-project" />
            <h3 className="text-[14px] font-semibold text-gray-800 dark:text-project-label">
              Editar monitorista
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded hover:bg-gray-100 dark:hover:bg-white/[0.05] text-gray-400"
            aria-label="Cerrar"
          >
            <IconX size={15} />
          </button>
        </div>

        <div className="p-4 space-y-4">
          {error && (
            <div className="px-3 py-2 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 text-[11.5px] text-red-600 dark:text-red-400">
              {error}
            </div>
          )}
          {exito && (
            <div className="px-3 py-2 rounded-lg bg-green-50 dark:bg-green-950/40 border border-green-200 dark:border-green-800 text-[11.5px] text-green-700 dark:text-green-400">
              {exito}
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Nombres</label>
              <input className={inputCls} value={nombres} onChange={(e) => setNombres(e.target.value)} />
            </div>
            <div>
              <label className={labelCls}>Apellidos</label>
              <input className={inputCls} value={apellidos} onChange={(e) => setApellidos(e.target.value)} />
            </div>
          </div>

          <div>
            <label className={labelCls}>Correo</label>
            <input type="email" className={inputCls} value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>DNI</label>
              <input
                className={inputCls}
                value={dni}
                onChange={(e) => setDni(e.target.value)}
                inputMode="numeric"
                placeholder="8 dígitos"
              />
              <p className="mt-1 text-[10.5px] text-gray-400 dark:text-project-muted">
                Con el DNI se enlaza su ficha de personal: es lo que permite asignarlo a un proyecto y
                que firme en campo.
              </p>
            </div>
            <div>
              <label className={labelCls}>Cargo</label>
              <input className={inputCls} value={cargo} onChange={(e) => setCargo(e.target.value)} />
            </div>
          </div>


          <label className="flex items-center gap-2 text-[12px] text-gray-600 dark:text-gray-400">
            <input
              type="checkbox"
              checked={activo}
              onChange={(e) => setActivo(e.target.checked)}
              className="rounded"
            />
            Cuenta activa (puede iniciar sesión)
          </label>

          {/* ── Firma ───────────────────────────────────────────────────── */}
          <div className="pt-2 border-t border-black/[0.06] dark:border-white/[0.06] space-y-3">
            <div className="flex items-center gap-2">
              <IconSignature size={15} className="text-project" />
              <span className="text-[12.5px] font-medium text-gray-800 dark:text-project-label">
                Firma adjunta
              </span>
            </div>

            {firmaActual ? (
              <div className="flex items-start gap-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={firmaActual}
                  alt={`Firma de ${monitorista.nombreCompleto}`}
                  className="h-20 w-44 object-contain rounded-lg bg-white border border-black/[0.07] dark:border-white/[0.07]"
                />
                <p className="text-[11px] text-gray-500 dark:text-project-muted">
                  {monitorista.firmaImagenUrl
                    ? 'Firma registrada para esta cuenta.'
                    : 'Firma predefinida: imagen versionada en el servidor cuyo archivo lleva su nombre. Al subir una nueva queda asociada a la cuenta.'}
                </p>
              </div>
            ) : (
              <p className="text-[11.5px] text-amber-600 dark:text-amber-400">
                Este monitorista todavía no tiene firma adjunta.
              </p>
            )}

            {firmaPrevia && (
              <div className="flex items-start gap-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={firmaPrevia}
                  alt="Firma por subir"
                  className="h-20 w-44 object-contain rounded-lg bg-white border border-dashed border-project"
                />
                <div className="flex flex-col gap-2">
                  <span className="text-[11px] text-gray-500 dark:text-project-muted">Nueva firma sin guardar</span>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={firmaOcupada}
                      onClick={() => void subirFirma()}
                      className="px-3 py-1.5 rounded-lg bg-project text-on-project text-[11.5px] font-medium hover:bg-project-hover disabled:opacity-60"
                    >
                      {firmaOcupada ? 'Guardando...' : 'Guardar firma'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setFirmaPrevia(null)}
                      className="px-3 py-1.5 rounded-lg text-[11.5px] text-gray-600 dark:text-project-muted hover:bg-gray-100 dark:hover:bg-white/[0.05]"
                    >
                      Descartar
                    </button>
                  </div>
                </div>
              </div>
            )}

            <input
              ref={inputFirmaRef}
              type="file"
              accept="image/png,image/jpeg"
              className="hidden"
              onChange={(e) => void onArchivoSeleccionado(e)}
            />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => inputFirmaRef.current?.click()}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11.5px] font-medium border border-black/[0.1] dark:border-white/[0.08] text-gray-700 dark:text-project-muted hover:bg-gray-50 dark:hover:bg-white/[0.05]"
              >
                <IconUpload size={13} /> {firmaActual ? 'Reemplazar firma' : 'Adjuntar firma'}
              </button>
              {monitorista.firmaImagenUrl && (
                <button
                  type="button"
                  disabled={firmaOcupada}
                  onClick={() => void quitarFirma()}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11.5px] text-gray-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 disabled:opacity-60"
                >
                  <IconTrash size={13} /> Quitar
                </button>
              )}
            </div>
            <p className="text-[10.5px] text-gray-400 dark:text-project-muted">
              JPG o PNG, máximo 4 MB. Esta imagen es la que se estampa cuando el monitorista cierra una
              ficha de campo.
            </p>
          </div>
        </div>

        <div className="flex justify-end gap-2 p-4 border-t border-black/[0.06] dark:border-white/[0.06]">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 rounded-lg text-[12px] text-gray-600 dark:text-project-muted hover:bg-gray-100 dark:hover:bg-white/[0.05]"
          >
            Cerrar
          </button>
          <button
            type="submit"
            disabled={guardando}
            className="px-3 py-1.5 rounded-lg bg-project text-on-project text-[12px] font-medium hover:bg-project-hover disabled:opacity-60"
          >
            {guardando ? 'Guardando...' : 'Guardar cambios'}
          </button>
        </div>
      </form>
    </div>
  );
}
