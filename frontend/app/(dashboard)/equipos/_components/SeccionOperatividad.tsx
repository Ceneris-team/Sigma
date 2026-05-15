'use client';

// frontend/app/(dashboard)/equipos/_components/SeccionOperatividad.tsx
// Agregar este componente al PanelDetalle después de la sección de certificado.

import { useState, useEffect, useCallback } from 'react';
import {
  IconTool,
  IconMapPin,
  IconAlertTriangle,
  IconCircleCheck,
  IconCircleX,
  IconClock,
  IconLoader2,
  IconHistory,
  IconPencil,
  IconCalendar,
} from '@tabler/icons-react';
import type { Equipo } from '../../../../modules/equipos/types';

const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

// ── Configs visuales ──────────────────────────────────────────────────────────
const OPERATIVIDAD_CONFIG: Record<string, {
  label: string; color: string; icon: React.ReactNode;
}> = {
  operativo:          { label: 'Operativo',          color: 'bg-green-50 text-green-700 dark:bg-green-950 dark:text-green-400',   icon: <IconCircleCheck size={12} /> },
  inoperativo:        { label: 'Inoperativo',        color: 'bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-400',           icon: <IconCircleX size={12} /> },
  en_mantenimiento:   { label: 'En mantenimiento',   color: 'bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-400',   icon: <IconTool size={12} /> },
  pendiente_revision: { label: 'Pendiente revisión', color: 'bg-gray-100 text-gray-500 dark:bg-white/[0.05] dark:text-gray-400',  icon: <IconClock size={12} /> },
};

const UBICACION_CONFIG: Record<string, { label: string; color: string }> = {
  en_oficina:        { label: 'En oficina',          color: 'text-blue-600 dark:text-blue-400' },
  asignado_proyecto: { label: 'Asignado a proyecto', color: 'text-purple-600 dark:text-purple-400' },
  en_mantenimiento:  { label: 'En laboratorio',      color: 'text-amber-600 dark:text-amber-400' },
  extraviado:        { label: 'Extraviado',          color: 'text-red-600 dark:text-red-400' },
};

interface HistorialEstado {
  id: string;
  operatividadAnterior: string | null;
  operatividadNueva: string;
  ubicacionAnterior: string | null;
  ubicacionNueva: string;
  motivo: string | null;
  registradoPor: string | null;
  createdAt: string;
}

interface Props {
  equipo: Equipo;
  onActualizado: () => void;
}

function formatFechaHora(fecha: string) {
  return new Date(fecha).toLocaleDateString('es-PE', {
    day: '2-digit', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit',
  });
}

// ── Modal actualizar estado ───────────────────────────────────────────────────
function ModalActualizarEstado({
  equipo,
  onClose,
  onActualizado,
}: {
  equipo: Equipo;
  onClose: () => void;
  onActualizado: () => void;
}) {
  const [estadoOper, setEstadoOper] = useState(equipo.estadoOperatividad);
  const [ubicacion,  setUbicacion]  = useState(equipo.ubicacion);
  const [motivo,     setMotivo]     = useState('');
  const [fechaRet,   setFechaRet]   = useState(equipo.fechaRetornoEstimada ?? '');
  const [loading,    setLoading]    = useState(false);
  const [error,      setError]      = useState<string | null>(null);

  const handleGuardar = async () => {
    setLoading(true);
    setError(null);
    try {
      const body: Record<string, unknown> = {};
      if (estadoOper !== equipo.estadoOperatividad) body.estadoOperatividad = estadoOper;
      if (ubicacion  !== equipo.ubicacion)          body.ubicacion          = ubicacion;
      if (motivo.trim())                            body.motivo             = motivo.trim();
      if (fechaRet)                                 body.fechaRetornoEstimada = fechaRet;
      else                                          body.fechaRetornoEstimada = null;

      if (Object.keys(body).length <= 1 && !body.estadoOperatividad && !body.ubicacion) {
        setError('Modifica al menos el estado o la ubicación para guardar.');
        return;
      }

      const res = await fetch(`${API}/equipos/${equipo.id}/estado`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.message ?? 'Error al actualizar el estado');
      }

      onActualizado();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Error inesperado');
    } finally {
      setLoading(false);
    }
  };

  const mostrarFechaRetorno = estadoOper === 'en_mantenimiento' || ubicacion === 'en_mantenimiento';

  return (
    <div className="absolute inset-x-4 top-1/4 z-50 bg-white dark:bg-[#0e1c2f] border border-black/[0.08] dark:border-white/[0.07] rounded-2xl shadow-2xl overflow-hidden">
      <div className="flex items-center justify-between px-5 py-4 border-b border-black/[0.07] dark:border-white/[0.07]">
        <h3 className="text-[14px] font-semibold text-gray-800 dark:text-[#8ab4cc]">
          Actualizar estado del equipo
        </h3>
        <button onClick={onClose} className="w-6 h-6 flex items-center justify-center text-gray-400 hover:bg-gray-100 dark:hover:bg-white/[0.06] rounded-lg transition-colors">
          ✕
        </button>
      </div>

      <div className="px-5 py-4 flex flex-col gap-4">
        {/* Estado operativo */}
        <div>
          <label className="text-[11px] font-semibold text-gray-500 dark:text-[#5a7a95] uppercase tracking-wide mb-2 block">
            Estado operativo
          </label>
          <div className="grid grid-cols-2 gap-2">
            {Object.entries(OPERATIVIDAD_CONFIG).map(([key, cfg]) => (
              <button
                key={key}
                onClick={() => setEstadoOper(key)}
                className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-[12px] font-medium transition-all text-left
                  ${estadoOper === key
                    ? 'border-[#185FA5] dark:border-[#5ba3d9] bg-blue-50 dark:bg-blue-950/30 text-[#185FA5] dark:text-[#5ba3d9]'
                    : 'border-black/[0.08] dark:border-white/[0.07] text-gray-600 dark:text-[#5a7a95] hover:bg-gray-50 dark:hover:bg-white/[0.04]'
                  }`}
              >
                {cfg.icon} {cfg.label}
              </button>
            ))}
          </div>
        </div>

        {/* Ubicación */}
        <div>
          <label className="text-[11px] font-semibold text-gray-500 dark:text-[#5a7a95] uppercase tracking-wide mb-2 block">
            Ubicación
          </label>
          <select
            value={ubicacion}
            onChange={e => setUbicacion(e.target.value)}
            className="w-full px-3 py-2 rounded-lg text-[13px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-[#0a1828] text-gray-700 dark:text-[#7a9ab5] outline-none focus:border-[#185FA5] dark:focus:border-[#5ba3d9] transition-colors"
          >
            <option value="en_oficina">En oficina</option>
            <option value="asignado_proyecto">Asignado a proyecto</option>
            <option value="en_mantenimiento">En laboratorio de calibración</option>
            <option value="extraviado">Extraviado</option>
          </select>
        </div>

        {/* Fecha retorno estimada */}
        {mostrarFechaRetorno && (
          <div>
            <label className="text-[11px] font-semibold text-gray-500 dark:text-[#5a7a95] uppercase tracking-wide mb-1 block">
              Fecha estimada de retorno
            </label>
            <input
              type="date"
              value={fechaRet}
              onChange={e => setFechaRet(e.target.value)}
              className="w-full px-3 py-2 rounded-lg text-[13px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-[#0a1828] text-gray-700 dark:text-[#7a9ab5] outline-none focus:border-[#185FA5] transition-colors"
            />
          </div>
        )}

        {/* Motivo */}
        <div>
          <label className="text-[11px] font-semibold text-gray-500 dark:text-[#5a7a95] uppercase tracking-wide mb-1 block">
            Motivo del cambio <span className="font-normal text-gray-300 dark:text-[#2a4a62] normal-case">(opcional)</span>
          </label>
          <textarea
            value={motivo}
            onChange={e => setMotivo(e.target.value)}
            rows={2}
            placeholder="Ej: Falla en el micrófono, en espera de repuesto..."
            className="w-full px-3 py-2 rounded-lg text-[13px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-[#0a1828] text-gray-700 dark:text-[#7a9ab5] placeholder:text-gray-300 dark:placeholder:text-[#2a4a62] outline-none focus:border-[#185FA5] transition-colors resize-none"
          />
        </div>

        {error && (
          <div className="flex items-center gap-2 p-3 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 text-[12px] text-red-600 dark:text-red-400">
            <IconAlertTriangle size={13} /> {error}
          </div>
        )}
      </div>

      <div className="flex justify-end gap-2 px-5 py-4 border-t border-black/[0.07] dark:border-white/[0.07] bg-gray-50/50 dark:bg-[#0a1828]">
        <button onClick={onClose} className="px-3 py-1.5 rounded-lg text-[12px] text-gray-500 dark:text-[#3d5a72] hover:bg-gray-100 dark:hover:bg-white/[0.06] transition-colors">
          Cancelar
        </button>
        <button
          onClick={handleGuardar}
          disabled={loading}
          className="flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-[#185FA5] text-white text-[12px] font-medium hover:bg-[#145089] transition-colors disabled:opacity-60"
        >
          {loading ? <><IconLoader2 size={12} className="animate-spin" /> Guardando...</> : 'Guardar cambios'}
        </button>
      </div>
    </div>
  );
}

// ── Componente principal ──────────────────────────────────────────────────────
export function SeccionOperatividad({ equipo, onActualizado }: Props) {
  const [historial,       setHistorial]       = useState<HistorialEstado[]>([]);
  const [loadingHist,     setLoadingHist]     = useState(false);
  const [mostrarHist,     setMostrarHist]     = useState(false);
  const [modalAbierto,    setModalAbierto]    = useState(false);

  const cargarHistorial = useCallback(async () => {
    setLoadingHist(true);
    try {
      const res = await fetch(`${API}/equipos/${equipo.id}/historial-estado`);
      if (res.ok) setHistorial(await res.json());
    } catch (e) { console.error(e); }
    finally { setLoadingHist(false); }
  }, [equipo.id]);

  useEffect(() => {
    if (mostrarHist) void cargarHistorial();
  }, [mostrarHist, cargarHistorial]);

  const oper  = OPERATIVIDAD_CONFIG[equipo.estadoOperatividad] ?? OPERATIVIDAD_CONFIG.pendiente_revision;
  const ubic  = UBICACION_CONFIG[equipo.ubicacion]             ?? { label: equipo.ubicacion, color: 'text-gray-500' };
  const disponible = equipo.estadoOperatividad === 'operativo' &&
    equipo.estadoCalibracion === 'vigente' &&
    equipo.ubicacion === 'en_oficina';

  const handleActualizado = () => {
    setModalAbierto(false);
    onActualizado();
    if (mostrarHist) void cargarHistorial();
  };

  return (
    <section className="relative">
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-[11px] font-semibold text-gray-400 dark:text-[#3d5a72] uppercase tracking-wider">
          Operatividad y ubicación
        </h3>
        {/* Solo soporte_tecnico verá este botón en producción */}
        <button
          onClick={() => setModalAbierto(true)}
          className="flex items-center gap-1 text-[11px] text-[#185FA5] dark:text-[#5ba3d9] hover:underline"
        >
          <IconPencil size={11} /> Actualizar
        </button>
      </div>

      {/* Tarjeta de estado */}
      <div className="rounded-xl border border-black/[0.07] dark:border-white/[0.07] bg-white dark:bg-[#0a1828] p-4 flex flex-col gap-3">

        {/* Disponibilidad general */}
        <div className={`flex items-center gap-2 text-[12px] font-semibold px-3 py-2 rounded-lg w-fit
          ${disponible
            ? 'bg-green-50 text-green-700 dark:bg-green-950/30 dark:text-green-400'
            : 'bg-red-50 text-red-700 dark:bg-red-950/30 dark:text-red-400'
          }`}
        >
          {disponible ? <IconCircleCheck size={14} /> : <IconCircleX size={14} />}
          {disponible ? 'Disponible para asignación' : 'No disponible para asignación'}
        </div>

        {/* Estado operativo */}
        <div className="flex items-center justify-between">
          <span className="text-[11.5px] text-gray-500 dark:text-[#5a7a95]">Estado operativo</span>
          <span className={`flex items-center gap-1 text-[11px] font-medium px-2.5 py-1 rounded-full ${oper.color}`}>
            {oper.icon} {oper.label}
          </span>
        </div>

        {/* Ubicación */}
        <div className="flex items-center justify-between">
          <span className="text-[11.5px] text-gray-500 dark:text-[#5a7a95] flex items-center gap-1">
            <IconMapPin size={12} /> Ubicación
          </span>
          <span className={`text-[12px] font-medium ${ubic.color}`}>
            {equipo.ubicacion === 'asignado_proyecto' && equipo.proyectoNombre
              ? equipo.proyectoNombre
              : ubic.label
            }
          </span>
        </div>

        {/* Fecha retorno estimada */}
        {equipo.fechaRetornoEstimada ? (
          <div className="flex items-center justify-between pt-2 border-t border-black/[0.05] dark:border-white/[0.05]">
            <span className="text-[11px] text-gray-400 dark:text-[#3d5a72] flex items-center gap-1">
              <IconCalendar size={11} /> Retorno estimado
            </span>
            <span className="text-[11.5px] font-medium text-gray-600 dark:text-[#7a9ab5]">
              {new Date(equipo.fechaRetornoEstimada + 'T00:00:00').toLocaleDateString('es-PE', {
                day: '2-digit', month: 'short', year: 'numeric',
              })}
            </span>
          </div>
        ) : (equipo.estadoOperatividad === 'en_mantenimiento' || equipo.ubicacion === 'en_mantenimiento') ? (
          <div className="flex items-center justify-between pt-2 border-t border-black/[0.05] dark:border-white/[0.05]">
            <span className="text-[11px] text-gray-400 dark:text-[#3d5a72]">Retorno estimado</span>
            <span className="text-[11px] text-gray-300 dark:text-[#2a4a62]">Fecha de retorno no registrada</span>
          </div>
        ) : null}

        {/* Alerta si no disponible */}
        {!disponible && (
          <div className="flex items-start gap-2 pt-2 border-t border-black/[0.05] dark:border-white/[0.05]">
            <IconAlertTriangle size={12} className="text-amber-500 flex-shrink-0 mt-0.5" />
            <p className="text-[11px] text-amber-600 dark:text-amber-400">
              Este equipo no está disponible.{' '}
              {equipo.estadoOperatividad !== 'operativo'
                ? `Estado actual: ${oper.label}.`
                : equipo.estadoCalibracion !== 'vigente'
                  ? 'Calibración no vigente.'
                  : 'Ubicación: ' + ubic.label + '.'}
            </p>
          </div>
        )}
      </div>

      {/* Historial de cambios */}
      <button
        onClick={() => setMostrarHist(!mostrarHist)}
        className="flex items-center gap-1.5 mt-3 text-[11px] text-gray-400 dark:text-[#3d5a72] hover:text-gray-600 dark:hover:text-[#5a7a95] transition-colors"
      >
        <IconHistory size={12} />
        {mostrarHist ? 'Ocultar historial de estado' : 'Ver historial de cambios'}
      </button>

      {mostrarHist && (
        <div className="mt-2 rounded-xl border border-black/[0.07] dark:border-white/[0.07] overflow-hidden">
          {loadingHist ? (
            <div className="flex items-center justify-center h-12 text-gray-400 dark:text-[#3d5a72]">
              <IconLoader2 size={14} className="animate-spin mr-1.5" />
              <span className="text-[12px]">Cargando...</span>
            </div>
          ) : historial.length === 0 ? (
            <p className="text-[12px] text-gray-400 dark:text-[#3d5a72] text-center py-4">
              Sin cambios de estado registrados.
            </p>
          ) : (
            historial.map((h, i) => (
              <div key={h.id} className={`px-3 py-2.5 ${i < historial.length - 1 ? 'border-b border-black/[0.04] dark:border-white/[0.04]' : ''}`}>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[11.5px] font-medium text-gray-700 dark:text-[#7a9ab5]">
                      {OPERATIVIDAD_CONFIG[h.operatividadNueva]?.label ?? h.operatividadNueva}
                      {h.operatividadAnterior && h.operatividadAnterior !== h.operatividadNueva && (
                        <span className="text-gray-400 dark:text-[#3d5a72] font-normal ml-1">
                          ← {OPERATIVIDAD_CONFIG[h.operatividadAnterior]?.label ?? h.operatividadAnterior}
                        </span>
                      )}
                    </p>
                    {h.motivo && (
                      <p className="text-[11px] text-gray-400 dark:text-[#3d5a72] mt-0.5 truncate">{h.motivo}</p>
                    )}
                  </div>
                  <span className="text-[10.5px] text-gray-300 dark:text-[#2a4a62] whitespace-nowrap flex-shrink-0">
                    {formatFechaHora(h.createdAt)}
                  </span>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Modal actualizar */}
      {modalAbierto && (
        <ModalActualizarEstado
          equipo={equipo}
          onClose={() => setModalAbierto(false)}
          onActualizado={handleActualizado}
        />
      )}
    </section>
  );
}
