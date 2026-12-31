'use client';

// components/equipos/AsignarEquiposModal.tsx
// HU-13: Modal para asignar equipos disponibles a un proyecto
// Consumir desde la página de detalle del proyecto.

import { useEffect, useState, useMemo } from 'react';
import {
  IconX,
  IconLoader2,
  IconCheck,
  IconAlertTriangle,
  IconSearch,
  IconDeviceLaptop,
  IconLock,
  IconCircleCheck,
} from '@tabler/icons-react';
import type { TipoUbicacion } from '@/modules/equipos/types';
import { getApiUrl } from '@/lib/api-url';

const API = getApiUrl();

// ── Tipos ─────────────────────────────────────────────────────────────────────

interface EquipoDisponibleItem {
  id:                  string;
  numeroSerie:         string;
  nombreModelo:        string | null;
  marca:               string | null;
  tipoEquipo:          string;
  estadoCalibracion:   string;
  estadoOperatividad:  string;
  ubicacion:           TipoUbicacion;
  disponible:          boolean;
  motivoBloqueo:       string | null;
  proyectoConflicto:   string | null;
}

interface AsignarEquiposModalProps {
  proyectoId:     string;
  proyectoNombre: string;
  onClose:        () => void;
  onAsignado:     () => void; // callback para refrescar la lista de asignados
}

// ── Helpers de UI ─────────────────────────────────────────────────────────────

// Cookie HttpOnly maneja el auth — solo usamos `credentials: 'include'`.

function BadgeCalibracion({ estado }: { estado: string }) {
  const cfg: Record<string, string> = {
    vigente:          'bg-green-100  text-green-700  dark:bg-green-950/60 dark:text-green-400',
    por_vencer:       'bg-amber-100  text-amber-700  dark:bg-amber-950/60 dark:text-amber-400',
    vencida:          'bg-red-100    text-red-700    dark:bg-red-950/60   dark:text-red-400',
    sin_certificado:  'bg-gray-100   text-gray-500   dark:bg-white/[0.05] dark:text-project-muted',
  };
  const label: Record<string, string> = {
    vigente:         'Calibración vigente',
    por_vencer:      'Por vencer',
    vencida:         'Calibración vencida',
    sin_certificado: 'Sin certificado',
  };
  return (
    <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${cfg[estado] ?? cfg.sin_certificado}`}>
      {label[estado] ?? estado}
    </span>
  );
}

function BadgeOperatividad({ estado }: { estado: string }) {
  const cfg: Record<string, string> = {
    operativo:          'bg-green-100  text-green-700  dark:bg-green-950/60 dark:text-green-400',
    inoperativo:        'bg-red-100    text-red-700    dark:bg-red-950/60   dark:text-red-400',
    en_mantenimiento:   'bg-blue-100   text-blue-700   dark:bg-blue-950/60  dark:text-blue-400',
    pendiente_revision: 'bg-amber-100  text-amber-700  dark:bg-amber-950/60 dark:text-amber-400',
  };
  const label: Record<string, string> = {
    operativo:          'Operativo',
    inoperativo:        'Inoperativo',
    en_mantenimiento:   'En mantenimiento',
    pendiente_revision: 'Pendiente revisión',
  };
  return (
    <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${cfg[estado] ?? ''}`}>
      {label[estado] ?? estado}
    </span>
  );
}

// ── Componente principal ──────────────────────────────────────────────────────

export default function AsignarEquiposModal({
  proyectoId,
  proyectoNombre,
  onClose,
  onAsignado,
}: AsignarEquiposModalProps) {
  const [equipos, setEquipos]               = useState<EquipoDisponibleItem[]>([]);
  const [loading, setLoading]               = useState(true);
  const [loadError, setLoadError]           = useState('');
  const [busqueda, setBusqueda]             = useState('');
  const [seleccionados, setSeleccionados]   = useState<Set<string>>(new Set());
  const [guardando, setGuardando]           = useState(false);
  const [apiError, setApiError]             = useState<string | string[]>('');
  const [exito, setExito]                   = useState(false);

  // ── Cargar equipos disponibles ──────────────────────────────────────────────
  useEffect(() => {
    let cancelled = false;

    void (async () => {
      try {
        const r = await fetch(`${API}/proyectos/${proyectoId}/equipos/disponibles`, {
          credentials: 'include',
        });
        if (cancelled) return;
        if (!r.ok) throw new Error('Error al cargar equipos.');
        const json: { data: EquipoDisponibleItem[] } = await r.json();
        if (cancelled) return;
        setEquipos(json.data);
        setLoadError('');
      } catch (e) {
        if (cancelled) return;
        setLoadError(e instanceof Error ? e.message : 'No se pudo cargar el listado.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => { cancelled = true; };
  }, [proyectoId]);

  // ── Filtrar por búsqueda ────────────────────────────────────────────────────
  const equiposFiltrados = useMemo(() => {
    const q = busqueda.toLowerCase().trim();
    if (!q) return equipos;
    return equipos.filter(
      (e) =>
        e.numeroSerie.toLowerCase().includes(q) ||
        e.tipoEquipo.toLowerCase().includes(q)  ||
        (e.nombreModelo?.toLowerCase().includes(q) ?? false) ||
        (e.marca?.toLowerCase().includes(q) ?? false),
    );
  }, [equipos, busqueda]);

  const disponibles = equiposFiltrados.filter((e) => e.disponible);
  const bloqueados  = equiposFiltrados.filter((e) => !e.disponible);

  // ── Selección ───────────────────────────────────────────────────────────────
  const toggleEquipo = (id: string, disponible: boolean) => {
    if (!disponible) return;
    setSeleccionados((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleTodos = () => {
    if (seleccionados.size === disponibles.length && disponibles.length > 0) {
      setSeleccionados(new Set());
    } else {
      setSeleccionados(new Set(disponibles.map((e) => e.id)));
    }
  };

  // ── Guardar asignación ──────────────────────────────────────────────────────
  const handleAsignar = async () => {
    if (seleccionados.size === 0) return;
    setGuardando(true);
    setApiError('');
    console.log('equipoIds a enviar:', Array.from(seleccionados));
    try {
      const res = await fetch(`${API}/proyectos/${proyectoId}/equipos`, {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ equipoIds: Array.from(seleccionados) }),
      });

      if (!res.ok) {
        const err = await res.json();
        if (Array.isArray(err.errores)) {
          setApiError(err.errores);
        } else {
          setApiError(
            Array.isArray(err.message) ? err.message.join(' · ') : err.message ?? 'Error al asignar.',
          );
        }
        return;
      }

      setExito(true);
      setSeleccionados(new Set());
      setTimeout(() => {
        onAsignado();
        onClose();
      }, 1200);
    } catch {
      setApiError('No se pudo conectar con el servidor.');
    } finally {
      setGuardando(false);
    }
  };

  // ── Fila de equipo ──────────────────────────────────────────────────────────
  const FilaEquipo = ({ equipo }: { equipo: EquipoDisponibleItem }) => {
    const seleccionado = seleccionados.has(equipo.id);
    return (
      <button
        type="button"
        onClick={() => toggleEquipo(equipo.id, equipo.disponible)}
        disabled={!equipo.disponible}
        className={`
          w-full text-left flex items-start gap-3 px-4 py-3 transition-colors border-b
          border-black/[0.04] dark:border-white/[0.04] last:border-0
          ${equipo.disponible
            ? seleccionado
              ? 'bg-blue-50 dark:bg-[#0d2238] hover:bg-blue-50/80'
              : 'hover:bg-gray-50 dark:hover:bg-white/[0.02] cursor-pointer'
            : 'opacity-50 cursor-not-allowed bg-gray-50/50 dark:bg-white/[0.01]'
          }
        `}
      >
        {/* Checkbox / candado */}
        <div className={`
          w-4 h-4 mt-0.5 flex-shrink-0 rounded border transition-colors
          ${equipo.disponible
            ? seleccionado
              ? 'bg-project border-project flex items-center justify-center'
              : 'border-gray-300 dark:border-white/[0.15]'
            : 'border-gray-200 dark:border-white/[0.08] flex items-center justify-center'
          }
        `}>
          {equipo.disponible && seleccionado && <IconCheck size={10} className="text-on-project" />}
          {!equipo.disponible && <IconLock size={9} className="text-gray-400 dark:text-project-muted" />}
        </div>

        {/* Ícono tipo */}
        <div className="w-7 h-7 flex-shrink-0 rounded-lg bg-gray-100 dark:bg-white/[0.05] flex items-center justify-center">
          <IconDeviceLaptop size={14} className="text-gray-400 dark:text-project-muted" />
        </div>

        {/* Info principal */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-[12px] font-semibold text-gray-700 dark:text-project-label">
              {equipo.numeroSerie}
            </span>
            <span className="text-[11px] text-gray-400 dark:text-project-muted">
              {equipo.tipoEquipo}
            </span>
          </div>
          {equipo.nombreModelo && (
            <p className="text-[11px] text-gray-400 dark:text-project-muted mt-0.5">
              {equipo.marca ? `${equipo.marca} · ` : ''}{equipo.nombreModelo}
            </p>
          )}
          <div className="flex items-center gap-1.5 mt-1.5 flex-wrap">
            <BadgeCalibracion   estado={equipo.estadoCalibracion} />
            <BadgeOperatividad  estado={equipo.estadoOperatividad} />
          </div>
          {/* Motivo de bloqueo */}
          {!equipo.disponible && equipo.motivoBloqueo && (
            <div className="flex items-center gap-1 mt-1.5">
              <IconAlertTriangle size={10} className="text-amber-500 flex-shrink-0" />
              <span className="text-[10.5px] text-amber-600 dark:text-amber-400 font-medium">
                {equipo.motivoBloqueo}
              </span>
            </div>
          )}
        </div>
      </button>
    );
  };

  // ── Render ──────────────────────────────────────────────────────────────────
  return (
    /* Backdrop */
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="
        w-full max-w-xl max-h-[88vh] flex flex-col
        bg-white dark:bg-project-panel
        border border-black/[0.07] dark:border-white/[0.07]
        rounded-2xl shadow-2xl overflow-hidden
      ">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-black/[0.06] dark:border-white/[0.05] flex-shrink-0">
          <div>
            <h2 className="text-[14px] font-semibold text-gray-800 dark:text-project-label">
              Asignar equipos
            </h2>
            <p className="text-[11px] text-gray-400 dark:text-project-muted mt-0.5 truncate max-w-[280px]">
              {proyectoNombre}
            </p>
          </div>
          <button
            onClick={onClose}
            className="w-7 h-7 rounded-lg flex items-center justify-center text-gray-400 hover:bg-gray-100 dark:hover:bg-white/[0.06] transition-colors"
          >
            <IconX size={15} />
          </button>
        </div>

        {/* Búsqueda */}
        <div className="px-5 pt-4 pb-3 flex-shrink-0">
          <div className="relative">
            <IconSearch size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 dark:text-project-muted" />
            <input
              type="text"
              placeholder="Buscar por serie, tipo o modelo..."
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              className="
                w-full pl-8 pr-3 py-2 rounded-lg text-[12px] border outline-none transition-colors
                text-gray-700 dark:text-project-muted
                placeholder:text-gray-300 dark:placeholder:text-project-muted
                border-black/[0.1] dark:border-white/[0.08]
                bg-white dark:bg-project-input
                focus:border-project
              "
            />
          </div>
        </div>

        {/* Cuerpo — lista */}
        <div className="flex-1 overflow-y-auto">
          {loading ? (
            <div className="flex items-center justify-center py-12 gap-2 text-gray-400 dark:text-project-muted text-[12px]">
              <IconLoader2 size={14} className="animate-spin" /> Cargando equipos...
            </div>
          ) : loadError ? (
            <div className="py-10 text-center text-[12px] text-red-500 dark:text-red-400 px-5">
              {loadError}
            </div>
          ) : equiposFiltrados.length === 0 ? (
            <div className="py-10 text-center text-[12px] text-gray-400 dark:text-project-muted">
              No se encontraron equipos.
            </div>
          ) : (
            <>
              {/* Equipos disponibles */}
              {disponibles.length > 0 && (
                <div>
                  {/* Seleccionar todos */}
                  <button
                    onClick={toggleTodos}
                    className="
                      w-full flex items-center gap-2 px-4 py-2.5
                      bg-gray-50 dark:bg-white/[0.02]
                      border-b border-black/[0.04] dark:border-white/[0.04]
                      text-[11px] text-gray-500 dark:text-project-muted
                      hover:bg-gray-100 dark:hover:bg-white/[0.04] transition-colors
                    "
                  >
                    <div className={`
                      w-3.5 h-3.5 rounded border flex items-center justify-center flex-shrink-0
                      ${seleccionados.size === disponibles.length && disponibles.length > 0
                        ? 'bg-project border-project'
                        : seleccionados.size > 0
                          ? 'bg-project/30 border-project/50'
                          : 'border-gray-300 dark:border-white/[0.15]'
                      }
                    `}>
                      {(seleccionados.size === disponibles.length && disponibles.length > 0) && (
                        <IconCheck size={9} className="text-on-project" />
                      )}
                    </div>
                    <span className="font-medium text-project">
                      Disponibles ({disponibles.length})
                    </span>
                    {seleccionados.size > 0 && (
                      <span className="ml-auto text-project">
                        {seleccionados.size} seleccionado{seleccionados.size > 1 ? 's' : ''}
                      </span>
                    )}
                  </button>
                  {disponibles.map((e) => <FilaEquipo key={e.id} equipo={e} />)}
                </div>
              )}

              {/* Equipos bloqueados */}
              {bloqueados.length > 0 && (
                <div>
                  <div className="px-4 py-2.5 bg-gray-50 dark:bg-white/[0.02] border-b border-t border-black/[0.04] dark:border-white/[0.04]">
                    <span className="text-[11px] font-medium text-gray-400 dark:text-project-muted">
                      No disponibles ({bloqueados.length})
                    </span>
                  </div>
                  {bloqueados.map((e) => <FilaEquipo key={e.id} equipo={e} />)}
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-4 border-t border-black/[0.06] dark:border-white/[0.05] flex-shrink-0">
          {/* Errores de API */}
          {apiError && (
            <div className="mb-3 p-3 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800">
              {Array.isArray(apiError) ? (
                <ul className="text-[11px] text-red-600 dark:text-red-400 space-y-0.5 list-disc list-inside">
                  {apiError.map((e, i) => <li key={i}>{e}</li>)}
                </ul>
              ) : (
                <p className="text-[11px] text-red-600 dark:text-red-400">{apiError}</p>
              )}
            </div>
          )}

          {/* Éxito */}
          {exito && (
            <div className="mb-3 flex items-center gap-2 p-3 rounded-lg bg-green-50 dark:bg-green-950/50 border border-green-200 dark:border-green-800">
              <IconCircleCheck size={14} className="text-green-600 dark:text-green-400 flex-shrink-0" />
              <p className="text-[11px] text-green-700 dark:text-green-400 font-medium">
                Equipos asignados correctamente.
              </p>
            </div>
          )}

          <div className="flex items-center justify-between gap-3">
            <button
              onClick={onClose}
              className="text-[12px] text-gray-400 dark:text-project-muted hover:text-gray-600 dark:hover:text-project-label transition-colors"
            >
              Cancelar
            </button>
            <button
              onClick={handleAsignar}
              disabled={seleccionados.size === 0 || guardando || exito}
              className="
                flex items-center gap-2 px-4 py-2 rounded-lg
                bg-project text-on-project text-[12px] font-medium
                hover:bg-project-hover transition-colors
                disabled:opacity-50 disabled:cursor-not-allowed
              "
            >
              {guardando && <IconLoader2 size={12} className="animate-spin" />}
              {exito
                ? <><IconCheck size={12} /> Asignado</>
                : guardando
                  ? 'Asignando...'
                  : `Asignar ${seleccionados.size > 0 ? `(${seleccionados.size})` : ''}`
              }
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}