'use client';

// components/personal/AsignarPersonalModal.tsx
// HU-14 / SM120: Modal para asignar personal disponible a un proyecto.

import { useEffect, useState, useMemo, useCallback, useRef } from 'react';
import {
  IconX,
  IconLoader2,
  IconCheck,
  IconAlertTriangle,
  IconSearch,
  IconLock,
  IconCircleCheck,
  IconHelmet,
  IconShieldCheck,
  IconShieldOff,
} from '@tabler/icons-react';
import type { PersonalElegibilidadItem } from '@/modules/personal/types';
import { useDebounce } from '@/lib/use-debounce';

const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

// Cantidad de filas renderizadas inicialmente y por cada carga adicional al hacer scroll.
const LOTE_RENDER = 50;

// ── Tipos ─────────────────────────────────────────────────────────────────────

interface AsignarPersonalModalProps {
  proyectoId:     string;
  proyectoNombre: string;
  onClose:        () => void;
  onAsignado:     () => void;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

// Cookie HttpOnly maneja el auth — solo usamos `credentials: 'include'`.

function getInitials(nombres = '', apellidos = '') {
  return `${nombres.charAt(0)}${apellidos.charAt(0)}`.toUpperCase();
}

function FilaTrabajador({
  trabajador,
  seleccionado,
  onToggle,
}: {
  trabajador: PersonalElegibilidadItem;
  seleccionado: boolean;
  onToggle: (id: string, elegible: boolean) => void;
}) {
  const enDescanso = trabajador.enDescansoRegimen;

  return (
    <button
      type="button"
      onClick={() => onToggle(trabajador.personalId, trabajador.elegible)}
      disabled={!trabajador.elegible}
      className={`
        w-full text-left flex items-start gap-3 px-4 py-3 transition-colors border-b
        border-black/[0.04] dark:border-white/[0.04] last:border-0
        ${trabajador.elegible
          ? seleccionado
            ? 'bg-blue-50 dark:bg-[#0d2238] hover:bg-blue-50/80'
            : enDescanso
              ? 'bg-amber-50/30 dark:bg-amber-950/10 hover:bg-amber-50/50 cursor-pointer'
              : 'hover:bg-gray-50 dark:hover:bg-white/[0.02] cursor-pointer'
          : 'opacity-50 cursor-not-allowed bg-gray-50/50 dark:bg-white/[0.01]'
        }
      `}
    >
      <div className={`
        w-4 h-4 mt-1 flex-shrink-0 rounded border transition-colors
        ${trabajador.elegible
          ? seleccionado
            ? 'bg-[#185FA5] border-[#185FA5] flex items-center justify-center'
            : 'border-gray-300 dark:border-white/[0.15]'
          : 'border-gray-200 dark:border-white/[0.08] flex items-center justify-center'
        }
      `}>
        {trabajador.elegible && seleccionado && <IconCheck size={10} className="text-white" />}
        {!trabajador.elegible && <IconLock size={9} className="text-gray-400 dark:text-[#3d5a72]" />}
      </div>

      <div className={`
        w-8 h-8 flex-shrink-0 rounded-full flex items-center justify-center text-[12px] font-semibold
        ${trabajador.elegible
          ? enDescanso
            ? 'bg-amber-100 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400'
            : 'bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400'
          : 'bg-gray-100 dark:bg-white/[0.05] text-gray-400 dark:text-[#3d5a72]'
        }
      `}>
        {getInitials(trabajador.nombres, trabajador.apellidos)}
      </div>

      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="text-[12px] font-semibold text-gray-700 dark:text-[#8ab4cc]">
            {trabajador.apellidos}, {trabajador.nombres}
          </span>
          {trabajador.cargo && (
            <span className="text-[11px] text-gray-400 dark:text-[#3d5a72]">
              · {trabajador.cargo}
            </span>
          )}
        </div>

        <p className="text-[11px] text-gray-400 dark:text-[#3d5a72] mt-0.5">
          DNI {trabajador.dni}
        </p>

        <div className="flex items-center gap-1.5 mt-1.5 flex-wrap">
          {trabajador.estadoEmo && (
            <span className={`
              inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded-full
              ${trabajador.elegible
                ? 'bg-green-100 text-green-700 dark:bg-green-950/60 dark:text-green-400'
                : 'bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-400'
              }
            `}>
              {trabajador.elegible ? <IconShieldCheck size={9} /> : <IconShieldOff size={9} />}
              {trabajador.estadoEmo}
            </span>
          )}

          {enDescanso && trabajador.elegible && (
            <span className="inline-flex items-center gap-1 text-[10px] font-medium text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40 px-1.5 py-0.5 rounded-full">
              <IconAlertTriangle size={9} /> En descanso
            </span>
          )}
        </div>

        {!trabajador.elegible && trabajador.motivoBloqueo && (
          <div className="flex items-center gap-1 mt-1.5">
            <IconAlertTriangle size={10} className="text-amber-500 flex-shrink-0" />
            <span className="text-[10.5px] text-amber-600 dark:text-amber-400 font-medium">
              {trabajador.motivoBloqueo}
            </span>
          </div>
        )}
      </div>
    </button>
  );
}

// ── Componente principal ──────────────────────────────────────────────────────

export default function AsignarPersonalModal({
  proyectoId,
  proyectoNombre,
  onClose,
  onAsignado,
}: AsignarPersonalModalProps) {
  const [personal, setPersonal]             = useState<PersonalElegibilidadItem[]>([]);
  const [loading, setLoading]               = useState(true);
  const [loadError, setLoadError]           = useState('');
  const [busqueda, setBusqueda]             = useState('');
  const [seleccionados, setSeleccionados]   = useState<Set<string>>(new Set());
  const [guardando, setGuardando]           = useState(false);
  const [apiError, setApiError]             = useState('');
  const [advertencias, setAdvertencias]     = useState<Array<{ tipo: string; mensaje: string; periodoDescanso?: { fechaInicio: string; fechaFin: string } }>>([]);
  const [exito, setExito]                   = useState(false);
  const [renderLimit, setRenderLimit]       = useState(LOTE_RENDER);
  const listaRef = useRef<HTMLDivElement>(null);

  // ── Cargar personal elegible ────────────────────────────────────────────────
  useEffect(() => {
    let cancelled = false;

    void (async () => {
      try {
        const r = await fetch(`${API}/proyectos/${proyectoId}/personal/disponible`, {
          credentials: 'include',
        });
        if (cancelled) return;
        if (!r.ok) throw new Error('Error al cargar personal.');
        const json: { data: PersonalElegibilidadItem[] } = await r.json();
        if (cancelled) return;
        setPersonal(json.data);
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

  // ── Filtrar por búsqueda (con debounce para no recalcular en cada tecla) ─────
  const busquedaDebounced = useDebounce(busqueda, 250);

  const filtrados = useMemo(() => {
    const q = busquedaDebounced.toLowerCase().trim();
    if (!q) return personal;
    return personal.filter(
      (p) =>
        p.nombres.toLowerCase().includes(q) ||
        p.apellidos.toLowerCase().includes(q) ||
        p.dni.toLowerCase().includes(q) ||
        (p.cargo?.toLowerCase().includes(q) ?? false),
    );
  }, [personal, busquedaDebounced]);

  const elegibles  = useMemo(() => filtrados.filter((p) => p.elegible), [filtrados]);
  const bloqueados = useMemo(() => filtrados.filter((p) => !p.elegible), [filtrados]);

  // Renderizado incremental: solo se montan las primeras filas; el resto se
  // agrega a medida que el usuario hace scroll (evita ~2000 nodos de golpe).
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setRenderLimit(LOTE_RENDER);
    if (listaRef.current) listaRef.current.scrollTop = 0;
  }, [busquedaDebounced]);

  const elegiblesVisibles  = elegibles.slice(0, renderLimit);
  const restanteParaBloqueados = Math.max(0, renderLimit - elegibles.length);
  const bloqueadosVisibles = bloqueados.slice(0, restanteParaBloqueados);
  const hayMasPorRenderizar = renderLimit < elegibles.length + bloqueados.length;

  const handleScrollLista = useCallback(() => {
    const el = listaRef.current;
    if (!el || !hayMasPorRenderizar) return;
    if (el.scrollHeight - el.scrollTop - el.clientHeight < 200) {
      setRenderLimit((prev) => prev + LOTE_RENDER);
    }
  }, [hayMasPorRenderizar]);

  // ── Selección ───────────────────────────────────────────────────────────────
  const togglePersonal = useCallback((id: string, elegible: boolean) => {
    if (!elegible) return;
    const scrollTop = listaRef.current?.scrollTop ?? 0;
    setSeleccionados((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    requestAnimationFrame(() => {
      if (listaRef.current) listaRef.current.scrollTop = scrollTop;
    });
  }, []);

  const toggleTodos = () => {
    if (seleccionados.size === elegibles.length && elegibles.length > 0) {
      setSeleccionados(new Set());
    } else {
      setSeleccionados(new Set(elegibles.map((p) => p.personalId)));
    }
  };

  // ── Guardar asignación ──────────────────────────────────────────────────────
  const handleAsignar = async () => {
    if (seleccionados.size === 0) return;
    setGuardando(true);
    setApiError('');
    setAdvertencias([]);

    try {
      const res = await fetch(`${API}/proyectos/${proyectoId}/personal`, {
        method:      'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          personalIds: Array.from(seleccionados),
          rolEnProyecto: 'Monitorista de campo',
        }),
      });

      if (!res.ok) {
        const err = await res.json() as { message?: string | string[] };
        setApiError(
          Array.isArray(err.message) ? err.message.join(' · ') : err.message ?? 'Error al asignar.',
        );
        return;
      }

      const resultado = await res.json() as { asignados: number; advertencias: Array<{ tipo: string; mensaje: string; periodoDescanso?: { fechaInicio: string; fechaFin: string } }> };

      if (resultado.advertencias?.length > 0) {
        setAdvertencias(resultado.advertencias);
      }

      setExito(true);
      setSeleccionados(new Set());
      setTimeout(() => {
        onAsignado();
        onClose();
      }, resultado.advertencias?.length > 0 ? 3000 : 1200);
    } catch {
      setApiError('No se pudo conectar con el servidor.');
    } finally {
      setGuardando(false);
    }
  };

  // ── Render ──────────────────────────────────────────────────────────────────
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="
        w-full max-w-xl max-h-[88vh] flex flex-col
        bg-white dark:bg-[#0e1c2f]
        border border-black/[0.07] dark:border-white/[0.07]
        rounded-2xl shadow-2xl overflow-hidden
      ">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-black/[0.06] dark:border-white/[0.05] flex-shrink-0">
          <div>
            <h2 className="text-[14px] font-semibold text-gray-800 dark:text-[#8ab4cc]">
              Asignar personal
            </h2>
            <p className="text-[11px] text-gray-400 dark:text-[#3d5a72] mt-0.5 truncate max-w-[280px]">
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
            <IconSearch size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 dark:text-[#3d5a72]" />
            <input
              type="text"
              placeholder="Buscar por nombre, cargo o DNI..."
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              className="
                w-full pl-8 pr-3 py-2 rounded-lg text-[12px] border outline-none transition-colors
                text-gray-700 dark:text-[#7a9ab5]
                placeholder:text-gray-300 dark:placeholder:text-[#2a4a62]
                border-black/[0.1] dark:border-white/[0.08]
                bg-white dark:bg-[#0a1828]
                focus:border-[#185FA5] dark:focus:border-[#5ba3d9]
              "
            />
          </div>
        </div>

        {/* Cuerpo — lista */}
        <div ref={listaRef} onScroll={handleScrollLista} className="flex-1 overflow-y-auto">
          {loading ? (
            <div className="flex items-center justify-center py-12 gap-2 text-gray-400 dark:text-[#3d5a72] text-[12px]">
              <IconLoader2 size={14} className="animate-spin" /> Cargando personal...
            </div>
          ) : loadError ? (
            <div className="py-10 text-center text-[12px] text-red-500 dark:text-red-400 px-5">
              {loadError}
            </div>
          ) : filtrados.length === 0 ? (
            <div className="py-10 text-center text-[12px] text-gray-400 dark:text-[#3d5a72]">
              {busqueda ? 'No se encontraron trabajadores.' : 'No hay personal activo registrado.'}
            </div>
          ) : (
            <>
              {/* Elegibles */}
              {elegibles.length > 0 && (
                <div>
                  <button
                    onClick={toggleTodos}
                    className="
                      w-full flex items-center gap-2 px-4 py-2.5
                      bg-gray-50 dark:bg-white/[0.02]
                      border-b border-black/[0.04] dark:border-white/[0.04]
                      text-[11px] text-gray-500 dark:text-[#5a7a95]
                      hover:bg-gray-100 dark:hover:bg-white/[0.04] transition-colors
                    "
                  >
                    <div className={`
                      w-3.5 h-3.5 rounded border flex items-center justify-center flex-shrink-0
                      ${seleccionados.size === elegibles.length && elegibles.length > 0
                        ? 'bg-[#185FA5] border-[#185FA5]'
                        : seleccionados.size > 0
                          ? 'bg-[#185FA5]/30 border-[#185FA5]/50'
                          : 'border-gray-300 dark:border-white/[0.15]'
                      }
                    `}>
                      {(seleccionados.size === elegibles.length && elegibles.length > 0) && (
                        <IconCheck size={9} className="text-white" />
                      )}
                    </div>
                    <IconHelmet size={12} className="text-[#185FA5] dark:text-[#5ba3d9]" />
                    <span className="font-medium text-[#185FA5] dark:text-[#5ba3d9]">
                      Elegibles ({elegibles.length})
                    </span>
                    {seleccionados.size > 0 && (
                      <span className="ml-auto text-[#185FA5] dark:text-[#5ba3d9]">
                        {seleccionados.size} seleccionado{seleccionados.size > 1 ? 's' : ''}
                      </span>
                    )}
                  </button>
                  {elegiblesVisibles.map((p) => (
                    <FilaTrabajador
                      key={p.personalId}
                      trabajador={p}
                      seleccionado={seleccionados.has(p.personalId)}
                      onToggle={togglePersonal}
                    />
                  ))}
                </div>
              )}

              {/* No elegibles */}
              {bloqueados.length > 0 && (
                <div>
                  <div className="px-4 py-2.5 bg-gray-50 dark:bg-white/[0.02] border-b border-t border-black/[0.04] dark:border-white/[0.04]">
                    <span className="text-[11px] font-medium text-gray-400 dark:text-[#3d5a72]">
                      No elegibles ({bloqueados.length})
                    </span>
                  </div>
                  {bloqueadosVisibles.map((p) => (
                    <FilaTrabajador
                      key={p.personalId}
                      trabajador={p}
                      seleccionado={seleccionados.has(p.personalId)}
                      onToggle={togglePersonal}
                    />
                  ))}
                </div>
              )}

              {hayMasPorRenderizar && (
                <div className="flex items-center justify-center gap-2 py-3 text-[11px] text-gray-400 dark:text-[#3d5a72]">
                  <IconLoader2 size={12} className="animate-spin" /> Cargando más...
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-4 border-t border-black/[0.06] dark:border-white/[0.05] flex-shrink-0">
          {/* Error de API */}
          {apiError && (
            <div className="mb-3 p-3 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800">
              <p className="text-[11px] text-red-600 dark:text-red-400">{apiError}</p>
            </div>
          )}

          {/* Advertencias (descanso régimen) */}
          {advertencias.length > 0 && (
            <div className="mb-3 p-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800">
              {advertencias.map((adv, i) => (
                <p key={i} className="text-[11px] text-amber-700 dark:text-amber-400 flex items-start gap-1.5">
                  <IconAlertTriangle size={11} className="flex-shrink-0 mt-0.5" />
                  {adv.mensaje}
                </p>
              ))}
            </div>
          )}

          {/* Éxito */}
          {exito && (
            <div className="mb-3 flex items-center gap-2 p-3 rounded-lg bg-green-50 dark:bg-green-950/50 border border-green-200 dark:border-green-800">
              <IconCircleCheck size={14} className="text-green-600 dark:text-green-400 flex-shrink-0" />
              <p className="text-[11px] text-green-700 dark:text-green-400 font-medium">
                Personal asignado correctamente.
              </p>
            </div>
          )}

          <div className="flex items-center justify-between gap-3">
            <button
              onClick={onClose}
              className="text-[12px] text-gray-400 dark:text-[#3d5a72] hover:text-gray-600 dark:hover:text-[#5a7a95] transition-colors"
            >
              Cancelar
            </button>
            <button
              onClick={handleAsignar}
              disabled={seleccionados.size === 0 || guardando || exito}
              className="
                flex items-center gap-2 px-4 py-2 rounded-lg
                bg-[#185FA5] text-white text-[12px] font-medium
                hover:bg-[#145089] transition-colors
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
