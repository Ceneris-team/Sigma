'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';
import {
  IconPlus,
  IconCalendar,
  IconBuilding,
  IconMapPin,
  IconAlertTriangle,
  IconCheck,
  IconX,
  IconLoader2,
  IconChevronRight,
} from '@tabler/icons-react';

// ── Tipos ─────────────────────────────────────────────────────────────────────
interface Cliente { id: string; razonSocial: string; ruc: string | null; }
interface Sede    { id: string; nombre: string; ubicacion: string | null; diasTraslado: number; diasInduccion: number; }

interface Proyecto {
  id: string;
  codigo: string | null;
  nombre: string;
  clienteRazonSocial: string;
  sedeNombre: string;
  tipoServicio?: string | null;
  fechaInicio: string;
  fechaFin: string;
  estado: string;
  alertaFacturacion: boolean;
  sustentoDocUrl?: string | null; // ← agregar
}

const ESTADO_LABEL: Record<string, string> = {
  en_planificacion: 'En planificación',
  activo:           'Activo',
  reprogramado:     'Reprogramado',
  completado:       'Completado',
  cerrado:          'Cerrado',
};

const ESTADO_COLOR: Record<string, string> = {
  en_planificacion: 'bg-blue-50 text-blue-600 dark:bg-blue-950 dark:text-blue-400',
  activo:           'bg-green-50 text-green-600 dark:bg-green-950 dark:text-green-400',
  reprogramado:     'bg-amber-50 text-amber-600 dark:bg-amber-950 dark:text-amber-400',
  completado:       'bg-gray-100 text-gray-500 dark:bg-white/[0.05] dark:text-gray-500',
  cerrado:          'bg-gray-100 text-gray-400 dark:bg-white/[0.05] dark:text-gray-600',
};

const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

type ProyectosState = { proyectos: Proyecto[]; loading: boolean; };

const proyectoStore = (() => {
  let state: ProyectosState = { proyectos: [], loading: true };
  const listeners = new Set<() => void>();
  const getSnapshot = () => state;
  const subscribe = (l: () => void) => { listeners.add(l); return () => listeners.delete(l); };
  const setState = (next: Partial<ProyectosState>) => {
    state = { ...state, ...next };
    listeners.forEach(l => l());
  };
  const refresh = async () => {
    setState({ loading: true });
    try {
      const res = await fetch(`${API}/proyectos`);
      const data = await res.json();
      setState({ proyectos: Array.isArray(data) ? data : [], loading: false });
    } catch (error) {
      console.error(error);
      setState({ loading: false });
    }
  };
  return { getSnapshot, subscribe, refresh };
})();

// ── Hook para portales ────────────────────────────────────────────────────────
function useIsMounted() {
  const [mounted, setMounted] = useState(false);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setMounted(true), []);
  return mounted;
}

// ── Página principal ──────────────────────────────────────────────────────────
export default function CronogramaPage() {
  const router  = useRouter();
  const mounted = useIsMounted();
  const { proyectos, loading } = useSyncExternalStore(
    proyectoStore.subscribe,
    proyectoStore.getSnapshot,
    proyectoStore.getSnapshot,
  );
  const [clientes, setClientes]   = useState<Cliente[]>([]);
  const [sedes, setSedes]         = useState<Sede[]>([]);
  const [modalOpen, setModalOpen] = useState(false);

  useEffect(() => { void proyectoStore.refresh(); }, []);

  const cargarDropdowns = async () => {
    try {
      const [rc, rs] = await Promise.all([
        fetch(`${API}/clientes`).then(r => r.json()),
        fetch(`${API}/sedes-mineras`).then(r => r.json()),
      ]);
      setClientes(Array.isArray(rc) ? rc : []);
      setSedes(Array.isArray(rs) ? rs : []);
    } catch (e) { console.error(e); }
  };

  const handleAbrirModal = () => { cargarDropdowns(); setModalOpen(true); };

  // Al crear → redirige a activar cronograma
  const handleProyectoCreado = (proyectoId: string) => {
    setModalOpen(false);
    router.push(`/cronograma/${proyectoId}/activar`);
  };

  // Al hacer clic en una tarjeta → va a activar si está en planificación
  const handleCardClick = (p: Proyecto) => {
    // Si el cronograma ya fue activado, aquí irá al detalle del proyecto (HU futura)
    // Por ahora solo los que están en planificación SIN cronograma son clickeables
    const cronogramaActivado = !!p.sustentoDocUrl;
    if (p.estado === 'en_planificacion' && !cronogramaActivado) {
      router.push(`/cronograma/${p.id}/activar`);
    }
  };

  return (
    <>
      <div className={`transition-all duration-200 ${modalOpen ? 'blur-sm pointer-events-none select-none' : ''}`}>

        {/* Header */}
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className="text-[18px] font-semibold text-gray-800 dark:text-[#8ab4cc]">
              Cronograma
            </h1>
            <p className="text-[12px] text-gray-400 dark:text-[#3d5a72] mt-0.5">
              Proyectos de monitoreo activos y en planificación
            </p>
          </div>
          <button
            onClick={handleAbrirModal}
            className="flex items-center gap-2 px-4 py-2 rounded-lg bg-[#185FA5] text-white text-[13px] font-medium hover:bg-[#145089] transition-colors"
          >
            <IconPlus size={15} />
            Crear nuevo proyecto
          </button>
        </div>

        {/* Lista */}
        {loading ? (
          <div className="flex items-center justify-center h-48 text-gray-400 dark:text-[#3d5a72]">
            <IconLoader2 size={20} className="animate-spin mr-2" /> Cargando proyectos...
          </div>
        ) : proyectos.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-48 gap-2 text-gray-400 dark:text-[#3d5a72]">
            <IconCalendar size={36} className="opacity-30" />
            <p className="text-[13px]">No hay proyectos registrados aún.</p>
            <p className="text-[12px] opacity-70">Crea el primero con el botón de arriba.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3">
            {proyectos.map(p => (
              <ProyectoCard
                key={p.id}
                proyecto={p}
                onClick={() => handleCardClick(p)}
              />
            ))}
          </div>
        )}
      </div>

      {/* Portal: overlay + modal */}
      {mounted && modalOpen && createPortal(
        <>
          <div
            className="fixed inset-0 bg-black/30 dark:bg-black/50 backdrop-blur-sm z-40"
            onClick={() => setModalOpen(false)}
          />
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <ModalCrearProyecto
              clientes={clientes}
              sedes={sedes}
              onClose={() => setModalOpen(false)}
              onCreado={handleProyectoCreado}
            />
          </div>
        </>,
        document.body
      )}
    </>
  );
}

// ── Tarjeta de proyecto ───────────────────────────────────────────────────────
function ProyectoCard({ proyecto: p, onClick }: { proyecto: Proyecto; onClick: () => void }) {
    /**
   * DETECCIÓN DE CRONOGRAMA ACTIVADO — Opción B (campo sustentoDocUrl)
   *
   * Actualmente usamos sustentoDocUrl != null como señal de que el cronograma
   * fue activado (HU-47), ya que ese campo solo se llena al completar ese paso.
   *
   * TODO — Opción A (futura): cuando se implemente el cambio de estado en el
   * backend, reemplazar esta lógica por:
   *   const cronogramaActivado = p.estado === 'cronograma_activado';
   * y agregar ese valor al ENUM estado_proyecto en PostgreSQL + actualizar
   * el trigger o el endpoint de activar en cronograma.service.ts.
   *
   * NOTA DE RENDIMIENTO: este campo ya viene en el listado GET /proyectos,
   * no genera ninguna consulta adicional. Si en el futuro el listado crece
   * mucho, considerar paginación antes de agregar más campos al response.
   */
  const cronogramaActivado = !!p.sustentoDocUrl;
  const esClickeable = p.estado === 'en_planificacion' && !cronogramaActivado;
  const estadoLabel = cronogramaActivado
    ? 'Activo'
    : (ESTADO_LABEL[p.estado] ?? p.estado);
  const estadoColor = cronogramaActivado
    ? 'bg-green-50 text-green-600 dark:bg-green-950 dark:text-green-400'
    : (ESTADO_COLOR[p.estado] ?? 'bg-gray-100 text-gray-500');
  return (
    <div
      onClick={onClick}
      className={`
        bg-white dark:bg-[#0e1c2f]
        border border-black/[0.07] dark:border-white/[0.07]
        rounded-xl p-4 flex items-center gap-4
        transition-all
        ${cronogramaActivado
          ? 'bg-green-50/60 dark:bg-green-950/20 border-green-200/80 dark:border-green-900/50'
          : ''
        }
        ${esClickeable
          ? 'cursor-pointer hover:shadow-sm dark:hover:shadow-none dark:hover:border-white/[0.12] hover:border-black/[0.12]'
          : 'cursor-default'
        }
      `}
    >
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 mb-1">
          {p.codigo && (
            <span className="text-[10px] font-medium text-gray-400 dark:text-[#3d5a72] bg-gray-50 dark:bg-white/[0.04] border border-black/[0.06] dark:border-white/[0.06] px-2 py-[2px] rounded-full">
              {p.codigo}
            </span>
          )}
          <span className={`text-[10px] font-medium px-2 py-[2px] rounded-full ${estadoColor}`}>
            {estadoLabel}
          </span>
          {p.alertaFacturacion && (
            <span className="flex items-center gap-1 text-[10px] font-medium text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950 px-2 py-[2px] rounded-full">
              <IconAlertTriangle size={10} /> Alerta facturación
            </span>
          )}
          {cronogramaActivado && (
            <span className="flex items-center gap-1 text-[10px] font-medium text-green-600 dark:text-green-400 bg-green-50 dark:bg-green-950 px-2 py-[2px] rounded-full">
              <IconCheck size={10} /> Cronograma listo
            </span>
          )}
          {esClickeable && (
            <span className="text-[10px] text-gray-400 dark:text-[#3d5a72] ml-auto">
              Activar cronograma →
            </span>
          )}
        </div>
        <h3 className="text-[14px] font-medium text-gray-800 dark:text-[#8ab4cc] truncate">
          {p.nombre}
        </h3>
        <div className="flex items-center gap-3 mt-1">
          <span className="flex items-center gap-1 text-[12px] text-gray-400 dark:text-[#3d5a72]">
            <IconBuilding size={12} /> {p.clienteRazonSocial}
          </span>
          <span className="flex items-center gap-1 text-[12px] text-gray-400 dark:text-[#3d5a72]">
            <IconMapPin size={12} /> {p.sedeNombre}
          </span>
        </div>
      </div>
      <div className="text-right flex-shrink-0 flex items-center gap-3">
        <div>
          <div className="flex items-center gap-1 text-[12px] text-gray-500 dark:text-[#3d5a72] justify-end">
            <IconCalendar size={12} />
            <span>{formatFecha(p.fechaInicio)}</span>
            <span className="text-gray-300 dark:text-white/10">→</span>
            <span>{formatFecha(p.fechaFin)}</span>
          </div>
          {p.tipoServicio && (
            <span className="text-[11px] text-gray-400 dark:text-[#3d5a72] mt-1 block">
              {p.tipoServicio}
            </span>
          )}
        </div>
        {esClickeable && (
          <IconChevronRight size={14} className="text-gray-300 dark:text-white/20 flex-shrink-0" />
        )}
      </div>
    </div>
  );
}

// ── Modal crear proyecto ──────────────────────────────────────────────────────
interface ModalProps {
  clientes: Cliente[];
  sedes: Sede[];
  onClose: () => void;
  onCreado: (id: string) => void;
}

function ModalCrearProyecto({ clientes, sedes, onClose, onCreado }: ModalProps) {
  const [form, setForm] = useState({
    nombre: '', clienteId: '', sedeMineraId: '',
    fechaInicio: '', fechaFin: '', tipoServicio: '',
  });
  const [errors, setErrors]     = useState<Record<string, string>>({});
  const [saving, setSaving]     = useState(false);
  const [apiError, setApiError] = useState('');

  const set = (k: string, v: string) => {
    setForm(f => ({ ...f, [k]: v }));
    setErrors(e => ({ ...e, [k]: '' }));
    setApiError('');
  };

  const validate = () => {
    const e: Record<string, string> = {};
    if (!form.nombre.trim())    e.nombre       = 'El nombre es obligatorio.';
    if (!form.clienteId)        e.clienteId    = 'Selecciona un cliente.';
    if (!form.sedeMineraId)     e.sedeMineraId = 'Selecciona una sede.';
    if (!form.fechaInicio)      e.fechaInicio  = 'La fecha de inicio es obligatoria.';
    if (!form.fechaFin)         e.fechaFin     = 'La fecha de fin es obligatoria.';
    if (form.fechaInicio && form.fechaFin && form.fechaFin < form.fechaInicio)
      e.fechaFin = 'La fecha de fin no puede ser anterior a la de inicio.';
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const handleSubmit = async () => {
    if (!validate()) return;
    setSaving(true);
    try {
      const body = {
        nombre: form.nombre.trim(), clienteId: form.clienteId,
        sedeMineraId: form.sedeMineraId, fechaInicio: form.fechaInicio,
        fechaFin: form.fechaFin,
        ...(form.tipoServicio.trim() && { tipoServicio: form.tipoServicio.trim() }),
      };
      const res = await fetch(`${API}/proyectos`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const err = await res.json();
        setApiError(Array.isArray(err.message) ? err.message.join(' · ') : err.message ?? 'Error al crear el proyecto.');
        return;
      }
      const data = await res.json();
      onCreado(data.id);
    } catch {
      setApiError('No se pudo conectar con el servidor.');
    } finally {
      setSaving(false);
    }
  };

  const alertaFacturacion = form.fechaFin
    ? (() => { const [,m,d] = form.fechaFin.split('-').map(Number); return m === 12 && d > 7; })()
    : false;

  return (
    <div className="
      w-full max-w-lg
      bg-white dark:bg-[#0e1c2f]
      border border-black/[0.08] dark:border-white/[0.07]
      rounded-2xl shadow-2xl overflow-hidden
      animate-in fade-in zoom-in-95 duration-150
    ">
      {/* Header */}
      <div className="flex items-center justify-between px-6 py-4 border-b border-black/[0.07] dark:border-white/[0.07]">
        <div>
          <h2 className="text-[15px] font-semibold text-gray-800 dark:text-[#8ab4cc]">
            Crear nuevo proyecto
          </h2>
          <p className="text-[11px] text-gray-400 dark:text-[#3d5a72] mt-0.5">
            Completa la información básica para registrar el proyecto en el cronograma.
          </p>
        </div>
        <button
          onClick={onClose}
          className="w-7 h-7 rounded-lg flex items-center justify-center text-gray-400 dark:text-[#3d5a72] hover:bg-gray-100 dark:hover:bg-white/[0.06] transition-colors"
        >
          <IconX size={15} />
        </button>
      </div>

      {/* Formulario */}
      <div className="px-6 py-5 flex flex-col gap-4">
        <Field label="Nombre del proyecto" required error={errors.nombre}>
          <input
            type="text" placeholder="Ej: Monitoreo Unidad Tarma 2026"
            value={form.nombre} onChange={e => set('nombre', e.target.value)}
            className={inputCls(!!errors.nombre)}
          />
        </Field>

        <div className="grid grid-cols-2 gap-3">
          <Field label="Cliente" required error={errors.clienteId}>
            <select value={form.clienteId} onChange={e => set('clienteId', e.target.value)} className={inputCls(!!errors.clienteId)}>
              <option value="">Seleccionar...</option>
              {clientes.map(c => <option key={c.id} value={c.id}>{c.razonSocial}</option>)}
            </select>
          </Field>
          <Field label="Sede minera" required error={errors.sedeMineraId}>
            <select value={form.sedeMineraId} onChange={e => set('sedeMineraId', e.target.value)} className={inputCls(!!errors.sedeMineraId)}>
              <option value="">Seleccionar...</option>
              {sedes.map(s => <option key={s.id} value={s.id}>{s.nombre}</option>)}
            </select>
          </Field>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Field label="Fecha de inicio" required error={errors.fechaInicio}>
            <input type="date" value={form.fechaInicio} onChange={e => set('fechaInicio', e.target.value)} className={inputCls(!!errors.fechaInicio)} />
          </Field>
          <Field label="Fecha de fin" required error={errors.fechaFin}>
            <input type="date" value={form.fechaFin} onChange={e => set('fechaFin', e.target.value)} className={inputCls(!!errors.fechaFin)} />
          </Field>
        </div>

        {alertaFacturacion && (
          <div className="flex items-start gap-2 p-3 rounded-lg bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800">
            <IconAlertTriangle size={14} className="text-amber-500 mt-0.5 flex-shrink-0" />
            <p className="text-[11.5px] text-amber-700 dark:text-amber-400">
              La fecha de fin supera la primera semana de diciembre. Esto puede afectar la facturación anual.
            </p>
          </div>
        )}

        <Field label="Tipo de servicio" error={errors.tipoServicio}>
          <input
            type="text" placeholder="Ej: Monitoreo Higiene Ocupacional"
            value={form.tipoServicio} onChange={e => set('tipoServicio', e.target.value)}
            className={inputCls(false)}
          />
        </Field>

        {apiError && (
          <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 text-[12px] text-red-600 dark:text-red-400">
            {apiError}
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="flex items-center justify-end gap-2 px-6 py-4 border-t border-black/[0.07] dark:border-white/[0.07] bg-gray-50/50 dark:bg-[#0a1828]">
        <button
          onClick={onClose}
          className="px-4 py-2 rounded-lg text-[13px] text-gray-500 dark:text-[#3d5a72] hover:bg-gray-100 dark:hover:bg-white/[0.06] transition-colors"
        >
          Cancelar
        </button>
        <button
          onClick={handleSubmit} disabled={saving}
          className="flex items-center gap-2 px-4 py-2 rounded-lg bg-[#185FA5] text-white text-[13px] font-medium hover:bg-[#145089] transition-colors disabled:opacity-60"
        >
          {saving && <IconLoader2 size={13} className="animate-spin" />}
          {saving ? 'Guardando...' : 'Guardar y activar proyecto'}
        </button>
      </div>
    </div>
  );
}

// ── Helpers ───────────────────────────────────────────────────────────────────
function Field({ label, required, error, children }: {
  label: string; required?: boolean; error?: string; children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1">
      <label className="text-[11.5px] font-medium text-gray-600 dark:text-[#5a7a95]">
        {label} {required && <span className="text-red-400">*</span>}
      </label>
      {children}
      {error && <span className="text-[11px] text-red-500 dark:text-red-400">{error}</span>}
    </div>
  );
}

function inputCls(hasError: boolean) {
  return `
    w-full px-3 py-2 rounded-lg text-[13px] border outline-none transition-colors
    text-gray-700 dark:text-[#7a9ab5]
    placeholder:text-gray-300 dark:placeholder:text-[#2a4a62]
    ${hasError
      ? 'border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/30 focus:border-red-400'
      : 'border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-[#0a1828] focus:border-[#185FA5] dark:focus:border-[#5ba3d9]'
    }
  `;
}

function formatFecha(fecha: string) {
  return new Date(fecha + 'T00:00:00').toLocaleDateString('es-PE', {
    day: '2-digit', month: 'short', year: 'numeric',
  });
}