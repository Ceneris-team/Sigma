'use client';

// components/proyectos/CrearProyectoModal.tsx
// Formulario de alta de un proyecto (nombre, cliente, sede, fechas, tipo de
// servicio). Lo usan Cronograma (botón "Nuevo proyecto") e Informes (opción
// "Crear nuevo proyecto…" del desplegable). Carga clientes y sedes por su
// cuenta; el proyecto queda en `en_planificacion` y el backend lo asigna al
// espacio activo (X-Programa).

import { useEffect, useState } from 'react';
import { IconAlertTriangle, IconLoader2, IconX } from '@tabler/icons-react';
import { getApiUrl } from '@/lib/api-url';

interface Cliente { id: string; razonSocial: string; ruc: string | null; }
interface Sede    { id: string; nombre: string; ubicacion: string | null; }

interface Props {
  onClose: () => void;
  onCreado: (id: string) => void;
  /** Texto del botón principal (Cronograma: "Guardar y activar proyecto"). */
  textoGuardar?: string;
}

const API = getApiUrl();

/** Valor del <select> que despliega el campo de texto para crear uno nuevo. */
const OPCION_NUEVO = '__nuevo__';

/** Lee la respuesta como JSON; si la API no responde (offline) o devuelve un
 *  cuerpo no-JSON (p.ej. error 500 de proxy), retorna [] sin lanzar excepción. */
async function fetchJsonArray<T>(res: Response): Promise<T[]> {
  if (!res.ok) return [];
  try {
    const data = await res.json();
    return Array.isArray(data) ? (data as T[]) : [];
  } catch {
    return [];
  }
}

export default function CrearProyectoModal({ onClose, onCreado, textoGuardar = 'Guardar proyecto' }: Props) {
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [sedes, setSedes]       = useState<Sede[]>([]);

  useEffect(() => {
    let cancelado = false;
    void (async () => {
      try {
        const [rc, rs] = await Promise.all([
          fetch(`${API}/clientes`).then((r) => fetchJsonArray<Cliente>(r)),
          fetch(`${API}/sedes-mineras`).then((r) => fetchJsonArray<Sede>(r)),
        ]);
        if (cancelado) return;
        setClientes(rc);
        setSedes(rs);
      } catch (e) { console.error(e); }
    })();
    return () => { cancelado = true; };
  }, []);

  // Cliente y sede se pueden crear desde aquí mismo (sin pasar por Admin
  // Clientes/Sedes): el <select> ofrece "Crear nuevo…" y el nombre viaja como
  // `clienteNombre` / `sedeNombre`; el backend lo crea o lo reutiliza si ya existe.
  const [form, setForm] = useState({
    nombre: '', clienteId: '', clienteNombre: '', sedeMineraId: '', sedeNombre: '',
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
    else if (form.clienteId === OPCION_NUEVO && form.clienteNombre.trim().length < 2)
      e.clienteId = 'Escribe el nombre del nuevo cliente.';
    if (!form.sedeMineraId)     e.sedeMineraId = 'Selecciona una sede.';
    else if (form.sedeMineraId === OPCION_NUEVO && form.sedeNombre.trim().length < 2)
      e.sedeMineraId = 'Escribe el nombre de la nueva sede.';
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
        nombre: form.nombre.trim(),
        ...(form.clienteId === OPCION_NUEVO
          ? { clienteNombre: form.clienteNombre.trim() }
          : { clienteId: form.clienteId }),
        ...(form.sedeMineraId === OPCION_NUEVO
          ? { sedeNombre: form.sedeNombre.trim() }
          : { sedeMineraId: form.sedeMineraId }),
        fechaInicio: form.fechaInicio,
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
      bg-white dark:bg-project-panel
      border border-black/[0.08] dark:border-white/[0.07]
      rounded-2xl shadow-2xl overflow-hidden
      animate-in fade-in zoom-in-95 duration-150
    ">
      {/* Header */}
      <div className="flex items-center justify-between px-6 py-4 border-b border-black/[0.07] dark:border-white/[0.07]">
        <div>
          <h2 className="text-[15px] font-semibold text-gray-800 dark:text-project-label">
            Crear nuevo proyecto
          </h2>
          <p className="text-[11px] text-gray-400 dark:text-project-muted mt-0.5">
            Completa la información básica para registrar el proyecto en el cronograma.
          </p>
        </div>
        <button
          onClick={onClose}
          className="w-7 h-7 rounded-lg flex items-center justify-center text-gray-400 dark:text-project-muted hover:bg-gray-100 dark:hover:bg-white/[0.06] transition-colors"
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
              <option value={OPCION_NUEVO}>＋ Crear nuevo cliente…</option>
            </select>
            {form.clienteId === OPCION_NUEVO && (
              <input
                type="text" placeholder="Razón social del nuevo cliente" autoFocus
                value={form.clienteNombre} onChange={e => set('clienteNombre', e.target.value)}
                className={`${inputCls(!!errors.clienteId)} mt-2`}
              />
            )}
          </Field>
          <Field label="Sede minera" required error={errors.sedeMineraId}>
            <select value={form.sedeMineraId} onChange={e => set('sedeMineraId', e.target.value)} className={inputCls(!!errors.sedeMineraId)}>
              <option value="">Seleccionar...</option>
              {sedes.map(s => <option key={s.id} value={s.id}>{s.nombre}</option>)}
              <option value={OPCION_NUEVO}>＋ Crear nueva sede…</option>
            </select>
            {form.sedeMineraId === OPCION_NUEVO && (
              <input
                type="text" placeholder="Nombre de la nueva sede" autoFocus
                value={form.sedeNombre} onChange={e => set('sedeNombre', e.target.value)}
                className={`${inputCls(!!errors.sedeMineraId)} mt-2`}
              />
            )}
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
      <div className="flex items-center justify-end gap-2 px-6 py-4 border-t border-black/[0.07] dark:border-white/[0.07] bg-gray-50/50 dark:bg-project-input">
        <button
          onClick={onClose}
          className="px-4 py-2 rounded-lg text-[13px] text-gray-500 dark:text-project-muted hover:bg-gray-100 dark:hover:bg-white/[0.06] transition-colors"
        >
          Cancelar
        </button>
        <button
          onClick={handleSubmit} disabled={saving}
          className="flex items-center gap-2 px-4 py-2 rounded-lg bg-project text-on-project text-[13px] font-medium hover:bg-project-hover transition-colors disabled:opacity-60"
        >
          {saving && <IconLoader2 size={13} className="animate-spin" />}
          {saving ? 'Guardando...' : textoGuardar}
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
      <label className="text-[11.5px] font-medium text-gray-600 dark:text-project-muted">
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
    text-gray-700 dark:text-project-muted
    placeholder:text-gray-300 dark:placeholder:text-project-muted
    ${hasError
      ? 'border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/30 focus:border-red-400'
      : 'border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-project-input focus:border-project'
    }
  `;
}
