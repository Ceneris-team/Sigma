'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { apiFetch } from '@/lib/api';
import { cacheEquiposProyecto, getEquiposProyectoCached, type EquipoProyectoCache } from '../campo-offline';

const ESTADO_CAL_LABEL: Record<string, string> = {
  vigente: 'Vigente',
  por_vencer: 'Por vencer',
  vencida: 'Vencida',
  sin_certificado: 'Sin certificado',
};

const inputReadonly =
  'w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.06] dark:border-white/[0.06] bg-gray-50 dark:bg-[#0a1828]/60 text-gray-700 dark:text-gray-300 outline-none cursor-default';
const selectCls =
  'w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-[#0a1828] text-gray-900 dark:text-gray-100';

function normTipo(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');
}

export interface EquipoSelectorProps {
  titulo: string;
  requerido?: boolean;
  proyectoId?: string;
  /**
   * Substring to match against normalised tipoNombre.
   * Examples: 'dosimet', 'calibr', 'sonomet', 'vibr', 'lux', 'bomb', 'uv', 'gas'
   * Leave undefined to show all equipment types available in the current space/project.
   */
  filtroTipo?: string;
  /** Currently selected equipoId ('') */
  value: string;
  /** External validation error shown below the selects */
  error?: string;
  onChange: (equipo: EquipoProyectoCache | null) => void;
}

export function EquipoSelector({
  titulo,
  requerido,
  proyectoId,
  filtroTipo,
  value,
  error,
  onChange,
}: EquipoSelectorProps) {
  const [allEquipos, setAllEquipos] = useState<EquipoProyectoCache[]>([]);
  // Manual type selection — '' means "no explicit choice yet"
  const [tipoManual, setTipoManual] = useState('');
  const [cargando, setCargando] = useState(false);
  const onChangeRef = useRef(onChange);
  useEffect(() => { onChangeRef.current = onChange; });

  // Load equipment when project changes — always fetch fresh; use cache as offline fallback
  useEffect(() => {
    if (!proyectoId) return;
    let cancelled = false;
    void (async () => {
      // Show cached data immediately while the network request is in flight
      const cached = getEquiposProyectoCached(proyectoId);
      setAllEquipos(cached);

      if (!cancelled) setCargando(true);
      try {
        const data = await apiFetch<EquipoProyectoCache[]>(`/monitoreo/equipos?proyecto_id=${proyectoId}`);
        if (!cancelled) {
          cacheEquiposProyecto(proyectoId, data);
          setAllEquipos(data);
        }
      } catch {
        // Network failed — keep showing cached data if available
      } finally {
        if (!cancelled) setCargando(false);
      }
    })();
    return () => { cancelled = true; };
  }, [proyectoId]);

  // Clear parent selection when project is removed
  useEffect(() => {
    if (!proyectoId && value) onChangeRef.current(null);
  }, [proyectoId, value]);

  // La calibración se informa, pero no bloquea el registro de una ficha.
  // El backend resuelve si corresponde el catálogo del espacio o el del proyecto.
  const equiposHabilitados = useMemo(
    () => proyectoId ? allEquipos.filter(equipo => equipo.estadoOperatividad === 'operativo') : [],
    [allEquipos, proyectoId],
  );

  // Apply filtroTipo
  const equiposFiltrados = useMemo(() => {
    if (!filtroTipo) return equiposHabilitados;
    const ft = filtroTipo.toLowerCase();
    return equiposHabilitados.filter((e) => normTipo(e.tipoNombre).includes(ft));
  }, [equiposHabilitados, filtroTipo]);

  // Unique sorted types
  const tipos = useMemo(
    () => [...new Set(equiposFiltrados.map((e) => e.tipoNombre))].sort(),
    [equiposFiltrados],
  );

  const equipoSel = useMemo(
    () => equiposHabilitados.find((e) => e.id === value) ?? null,
    [equiposHabilitados, value],
  );

  // Derive effective tipo: auto-select when only one type; reset if stale manual
  // choice; si no hay elección manual, se deduce del equipo ya seleccionado (al
  // editar un borrador solo se rehidrata el `equipoId`, no el tipo).
  const tipoSel = useMemo(() => {
    if (tipos.length === 1) return tipos[0];
    if (tipos.includes(tipoManual)) return tipoManual;
    if (equipoSel && tipos.includes(equipoSel.tipoNombre)) return equipoSel.tipoNombre;
    return '';
  }, [tipos, tipoManual, equipoSel]);

  // Equipos filtered by selected type
  const equiposPorTipo = useMemo(
    () => (tipoSel ? equiposFiltrados.filter((e) => e.tipoNombre === tipoSel) : equiposFiltrados),
    [equiposFiltrados, tipoSel],
  );

  // Auto-select equipo when only one available
  const singleId = equiposPorTipo.length === 1 ? equiposPorTipo[0].id : null;
  useEffect(() => {
    if (!value && singleId) {
      onChangeRef.current(equiposPorTipo[0]);
    }
  }, [singleId, value]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleTipoChange = (tipo: string) => {
    setTipoManual(tipo);
    onChange(null);
  };

  const handleEquipoChange = (equipoId: string) => {
    if (!equipoId) { onChange(null); return; }
    const eq = equiposFiltrados.find((e) => e.id === equipoId);
    onChange(eq ?? null);
  };

  const avisosCalibracion: Record<string, string> = {
    por_vencer: 'Calibración próxima a vencer - verificar antes de usar.',
    vencida: 'Calibración vencida. Puedes registrar la ficha; se conserva este estado en el equipo.',
    sin_certificado: 'Sin certificado de calibración registrado. Puedes registrar la ficha; no se acredita una calibración vigente.',
  };
  const calWarning = equipoSel ? avisosCalibracion[equipoSel.estadoCalibracion] : null;

  return (
    <div className="space-y-1.5">
      <label className="text-[10.5px] text-gray-500 block">
        {titulo}
        {requerido && ' *'}
      </label>

      {!proyectoId && (
        <p className="text-[11px] text-amber-600 dark:text-amber-400">
          Seleccione el proyecto para ver los equipos disponibles.
        </p>
      )}

      {proyectoId && cargando && (
        <p className="text-[11px] text-gray-400">Cargando equipos…</p>
      )}

      {proyectoId && !cargando && equiposFiltrados.length === 0 && (
        <p className="text-[11px] text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-700/40 rounded-lg px-3 py-2">
          No hay equipos registrados disponibles para este tipo en el espacio o proyecto seleccionado.
        </p>
      )}

      {proyectoId && !cargando && equiposFiltrados.length > 0 && (
        <div className="space-y-2">
          {/* Tipo de equipo — solo si hay más de un tipo disponible */}
          {tipos.length > 1 && (
            <div>
              <label className="text-[10px] text-gray-400 block mb-0.5">Tipo de equipo</label>
              <select
                value={tipoSel}
                onChange={(e) => handleTipoChange(e.target.value)}
                className={selectCls}
              >
                <option value="">— Seleccionar tipo —</option>
                {tipos.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Número de serie */}
          <div>
            <label className="text-[10px] text-gray-400 block mb-0.5">N° de serie</label>
            <select
              value={value}
              onChange={(e) => handleEquipoChange(e.target.value)}
              className={selectCls}
            >
              <option value="">— Seleccionar equipo —</option>
              {equiposPorTipo.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.numeroSerie}
                  {e.marca ? ` — ${e.marca}` : ''}
                  {e.modelo ? ` ${e.modelo}` : ''}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}

      {/* Info del equipo seleccionado */}
      {equipoSel && (
        <div className="grid grid-cols-2 gap-2 pt-0.5">
          <div>
            <label className="text-[10px] text-gray-400 block mb-0.5">Marca</label>
            <input type="text" readOnly value={equipoSel.marca ?? '—'} className={inputReadonly} />
          </div>
          <div>
            <label className="text-[10px] text-gray-400 block mb-0.5">Modelo</label>
            <input type="text" readOnly value={equipoSel.modelo ?? '—'} className={inputReadonly} />
          </div>
          <div className="col-span-2">
            {equipoSel.estadoOperatividad && <p className="text-[11px] text-gray-500 mb-1">Operatividad: {({ operativo: 'Operativo', inoperativo: 'Inoperativo', en_mantenimiento: 'En mantenimiento', pendiente_revision: 'Pendiente de revisión' } as Record<string, string>)[equipoSel.estadoOperatividad] ?? equipoSel.estadoOperatividad}</p>}
            <label className="text-[10px] text-gray-400 block mb-0.5">Estado de calibración</label>
            <input
              type="text"
              readOnly
              value={ESTADO_CAL_LABEL[equipoSel.estadoCalibracion] ?? equipoSel.estadoCalibracion}
              className={inputReadonly}
            />
          </div>
        </div>
      )}

      {calWarning && (
        <p className="text-[10px] text-amber-600 dark:text-amber-400">{calWarning}</p>
      )}
      {error && <p className="text-[10px] text-red-500">{error}</p>}
    </div>
  );
}
