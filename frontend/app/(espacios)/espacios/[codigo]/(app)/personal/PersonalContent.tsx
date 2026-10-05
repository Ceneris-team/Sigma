'use client';

import { useEffect, useState, useMemo, useRef } from 'react';
import Link from 'next/link';
import { fetchPersonalList, fetchSedes, fetchResumen, fetchUsuariosPanel, fetchProyectosAsignables, asignarProyectoMonitorista, descargarPersonalActivosExcel, importarPersonalDesdeExcel } from '@/modules/personal/api';
import { nombrePersonalDisplay, inicialesPersonal } from '@/modules/personal/format';
import { getErrorMessage } from '@/lib/api';
import { useDebounce } from '@/lib/use-debounce';
import type {
  DisponibilidadPersonal,
  PersonalItem,
  PersonalResumen,
  ProyectoAsignable,
  RolUsuarioPersonal,
  SedeMinera,
  UsuarioPanelItem,
} from '@/modules/personal/types';
import PersonalDetailDrawer from '@/components/personal/PersonalDetailDrawer';
import NuevoPersonalModal from '@/components/personal/NuevoPersonalModal';
import {
  IconCircleCheckFilled, IconHelmet, IconDesk, IconMoon,
  IconBeach, IconSearch, IconX, IconMapPin, IconCalendar,
  IconChevronDown, IconChevronLeft, IconChevronRight,
  IconLoader2, IconUserOff, IconUsers, IconLayoutGrid, IconList, IconBriefcaseOff,
  IconHeartRateMonitor, IconX as IconClose, IconExternalLink,
  IconClipboardList,
  IconDownload,
  IconUpload,
  IconUserPlus,
  IconUserCheck,
  IconMail,
} from '@tabler/icons-react';
import { enEspacio } from '@/modules/espacios/useRutaEspacio';

function fmtFechaProyecto(d: string | null | undefined) {
  if (!d) return '—';
  const iso = d.split('T')[0];
  const [y, m, day] = iso.split('-');
  if (!y || !m || !day) return '—';
  return `${day}/${m}/${y}`;
}

/** Alta de la cuenta: viene como timestamp ISO con zona, no como fecha suelta. */
function fmtFechaAlta(d: string | null | undefined) {
  if (!d) return '—';
  const fecha = new Date(d);
  if (Number.isNaN(fecha.getTime())) return '—';
  return fecha.toLocaleDateString('es-PE', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

/** Este dashboard es el del espacio San Martín; Cerro Verde tiene el suyo en
 *  `(cerro-verde)`. Sin acotar por programa, aquí salían cuentas de CV que su
 *  propio panel de Usuarios permitidos no muestra. */
const PROGRAMA_ESPACIO = 'SM';

const ROL_LABEL: Record<RolUsuarioPersonal, string> = {
  monitorista: 'Monitorista',
  gabinete: 'Gabinete',
  administrador: 'Administrador',
  lider: 'Líder de proyecto',
  owner: 'Owner',
  administrador_contrato: 'Adm. de contrato',
};

function ResumenProyecto({ w }: { w: PersonalItem }) {
  if (!w.proyectoNombre) return null;
  return (
    <div className="flex items-start gap-1.5 text-[11px] text-amber-800 dark:text-amber-300">
      <IconClipboardList size={12} className="shrink-0 mt-0.5 opacity-80" />
      <div className="min-w-0">
        <p className="font-medium truncate leading-tight">
          {w.proyectoCodigo ? `[${w.proyectoCodigo}] ` : ''}{w.proyectoNombre}
        </p>
        <p className="text-[10px] text-amber-600 dark:text-amber-500 mt-0.5">
          Inicio {fmtFechaProyecto(w.proyectoFechaInicio)} · Fin {fmtFechaProyecto(w.proyectoFechaFin)}
        </p>
      </div>
    </div>
  );
}

// ─── Configuración de estados ────────────────────────────────────────────────

const STATE_CONFIG = {
  disponible: {
    label: 'Disponible',
    pill:   'bg-green-50 text-green-700 dark:bg-green-950 dark:text-green-400',
    stripe: 'bg-green-500',
    avatar: 'bg-green-100 dark:bg-green-950 text-green-700 dark:text-green-400',
    icon: IconCircleCheckFilled,
  },
  asignado: {
    label: 'Asignado',
    pill:   'bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-400',
    stripe: 'bg-amber-500',
    avatar: 'bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-400',
    icon: IconHelmet,
  },
  gabinete: {
    label: 'Gabinete',
    pill:   'bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-400',
    stripe: 'bg-blue-500',
    avatar: 'bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-400',
    icon: IconDesk,
  },
  descanso: {
    label: 'Descanso',
    pill:   'bg-sky-50 text-sky-700 dark:bg-sky-950 dark:text-sky-400',
    stripe: 'bg-sky-500',
    avatar: 'bg-sky-100 dark:bg-sky-950 text-sky-700 dark:text-sky-400',
    icon: IconMoon,
  },
  vacaciones: {
    label: 'Vacaciones',
    pill:   'bg-orange-50 text-orange-700 dark:bg-orange-950 dark:text-orange-400',
    stripe: 'bg-orange-500',
    avatar: 'bg-orange-100 dark:bg-orange-950 text-orange-700 dark:text-orange-400',
    icon: IconBeach,
  },
  ausente: {
    label: 'Ausente',
    pill:   'bg-gray-100 text-gray-500 dark:bg-white/[0.05] dark:text-gray-500',
    stripe: 'bg-gray-400',
    avatar: 'bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-400',
    icon: IconUserOff,
  },
  inactivo: {
    label: 'Inactivo',
    pill:   'bg-gray-100 text-gray-500 dark:bg-white/[0.05] dark:text-gray-500',
    stripe: 'bg-gray-400',
    avatar: 'bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-400',
    icon: IconUserOff,
  },
} as const;

type StateKey = keyof typeof STATE_CONFIG;

const STAT_CARDS: Array<{ key: StateKey | 'inactivo_bd'; label: string; pill: string; icon: React.ElementType }> = [
  { key: 'disponible',  label: 'Disponible',  pill: STATE_CONFIG.disponible.pill,  icon: STATE_CONFIG.disponible.icon },
  { key: 'asignado',   label: 'Asignado',    pill: STATE_CONFIG.asignado.pill,    icon: STATE_CONFIG.asignado.icon },
  { key: 'gabinete',   label: 'Gabinete',    pill: STATE_CONFIG.gabinete.pill,    icon: STATE_CONFIG.gabinete.icon },
  { key: 'descanso',   label: 'Descanso',    pill: STATE_CONFIG.descanso.pill,    icon: STATE_CONFIG.descanso.icon },
  { key: 'vacaciones', label: 'Vacaciones',  pill: STATE_CONFIG.vacaciones.pill,  icon: STATE_CONFIG.vacaciones.icon },
  { key: 'inactivo_bd', label: 'Inactivo',   pill: STATE_CONFIG.inactivo.pill,    icon: IconUserOff },
];

const ITEMS_PER_PAGE = 20;

/**
 * El módulo separa dos poblaciones que se dan de alta por vías distintas: las
 * cuentas creadas en el panel del espacio (Usuarios) y el resto de la planilla,
 * que entra por la importación de Excel.
 */
type TabPersonal = 'monitoristas' | 'trabajadores';

function getInitials(w: PersonalItem) {
  return inicialesPersonal(w);
}

interface EmoItem {
  id: string;
  fechaVencimiento: string | null;
  fechaEmision?: string | null;
  estadoAptitud?: string | null;
  fuenteOrigen?: string | null;
  vigente?: boolean;
  restricciones?: string | null;
}

interface ModalEmosData {
  personal: { nombres: string; apellidos: string; dni: string };
  emos: EmoItem[];
}

// ─── Componente principal ─────────────────────────────────────────────────────

export default function PersonalContent() {
  const sedesLoadedRef = useRef(false);
  const inputImportRef = useRef<HTMLInputElement>(null);

  const [personal, setPersonal]   = useState<PersonalItem[]>([]);
  const [sedes, setSedes]         = useState<SedeMinera[]>([]);
  const [resumen, setResumen]     = useState<PersonalResumen | null>(null);
  const [usuariosPanel, setUsuariosPanel] = useState<UsuarioPanelItem[]>([]);
  const [proyectosAsignables, setProyectosAsignables] = useState<ProyectoAsignable[]>([]);
  const [guardandoProyecto, setGuardandoProyecto] = useState<string | null>(null);

  const [filtroDisp, setFiltroDisp] = useState('');
  const [filtroSede, setFiltroSede] = useState('');
  const [busqueda, setBusqueda]     = useState('');

  const [loading, setLoading] = useState(true);
  const [error, setError]     = useState('');

  const [viewMode, setViewMode]   = useState<'grid' | 'table'>('grid');
  const [page, setPage]           = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [tab, setTab]             = useState<TabPersonal>('trabajadores');

  // Restaurar modo de vista guardado
  useEffect(() => {
    try {
      const saved = localStorage.getItem('personalViewMode');
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (saved === 'table' || saved === 'grid') setViewMode(saved);
    } catch { /* localStorage no disponible */ }
  }, []);

  const [modalEmosOpen, setModalEmosOpen]     = useState(false);
  const [modalEmosData, setModalEmosData]       = useState<ModalEmosData | null>(null);
  const [modalEmosLoading, setModalEmosLoading] = useState(false);
  const [exportando, setExportando]             = useState(false);
  const [importando, setImportando]             = useState(false);
  const [modalNuevoOpen, setModalNuevoOpen]     = useState(false);
  const [avisoAlta, setAvisoAlta]               = useState('');

  // Auth: cookie HttpOnly — AuthGuard ya verificó la sesión en el layout.

  // Cargar resumen una sola vez
  useEffect(() => {
    const t = window.setTimeout(() => {
      fetchResumen()
        .then(setResumen)
        .catch((err) => {
          console.error(err);
          setError(
            err instanceof Error
              ? err.message
              : 'No se pudo cargar el resumen. ¿Está el backend en ejecución?',
          );
        });
    }, 0);
    return () => window.clearTimeout(t);
  }, []);

  // Cuentas del panel: se piden una sola vez y no dependen de los filtros de
  // planilla, que se aplican en cliente sobre la ficha enlazada.
  useEffect(() => {
    fetchUsuariosPanel(PROGRAMA_ESPACIO)
      .then(setUsuariosPanel)
      .catch((err) => console.error('No se pudieron cargar las cuentas del panel', err));
    fetchProyectosAsignables()
      .then(setProyectosAsignables)
      .catch((err) => console.error('No se pudieron cargar los proyectos', err));
  }, []);

  // Cambio de proyecto de un monitorista. Se refresca el listado en vez de
  // parchear el estado: el backend además recalcula su disponibilidad, y esa
  // columna se vería desfasada si solo tocáramos el proyecto en cliente.
  const cambiarProyecto = async (usuarioId: string, proyectoId: string | null) => {
    setGuardandoProyecto(usuarioId);
    setError('');
    try {
      await asignarProyectoMonitorista(usuarioId, proyectoId);
      setUsuariosPanel(await fetchUsuariosPanel(PROGRAMA_ESPACIO));
    } catch (err) {
      setError(getErrorMessage(err, 'No se pudo cambiar el proyecto del monitorista'));
    } finally {
      setGuardandoProyecto(null);
    }
  };

  // Cargar personal cuando cambian filtros de disponibilidad/sede
  useEffect(() => {
    const load = async () => {
      setLoading(true);
      setError('');
      try {
        if (!sedesLoadedRef.current) {
          const sedesData = await fetchSedes();
          setSedes(sedesData);
          sedesLoadedRef.current = true;
        }
        const data = await fetchPersonalList({
          disponibilidad: (filtroDisp !== 'inactivo_bd' ? filtroDisp as DisponibilidadPersonal : undefined) || undefined,
          sedeId: filtroSede || undefined,
          soloInactivos: filtroDisp === 'inactivo_bd',
        });
        setPersonal(data);
        setPage(1);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Error al cargar datos');
      } finally {
        setLoading(false);
      }
    };
    void load();
  }, [filtroDisp, filtroSede]);

  // Filtro local por búsqueda de texto (con debounce para no recalcular en cada tecla)
  const busquedaDebounced = useDebounce(busqueda, 250);

  // Planilla: se excluye solo a los monitoristas, que son los que lista la otra
  // pestaña; sin esto saldrían duplicados en ambas. Gabinete, líderes y
  // administradores con ficha enlazada siguen aquí: no están en ningún otro
  // sitio de esta pantalla.
  const trabajadores = useMemo(() => {
    const q = busquedaDebounced.trim().toLowerCase();
    return personal.filter(w =>
      w.usuarioRol !== 'monitorista' && (
        !q ||
        nombrePersonalDisplay(w).toLowerCase().includes(q) ||
        w.cargo?.toLowerCase().includes(q) ||
        w.dni?.toLowerCase().includes(q)
      ),
    );
  }, [personal, busquedaDebounced]);

  // Cuentas del panel. Los filtros de planilla se aplican aquí en cliente: una
  // cuenta sin ficha enlazada no tiene estado ni sede, así que cualquier filtro
  // de esos la deja fuera — es la lectura correcta, no está en ese estado.
  const monitoristas = useMemo(() => {
    const q = busquedaDebounced.trim().toLowerCase();
    return usuariosPanel.filter(u => {
      if (q && !(
        u.nombre.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.cargo?.toLowerCase().includes(q) ||
        u.dni?.toLowerCase().includes(q)
      )) return false;
      if (filtroDisp === 'inactivo_bd') return u.personalActivo === false;
      if (filtroDisp && u.disponibilidad !== filtroDisp) return false;
      if (filtroSede && u.sedeId !== filtroSede) return false;
      return true;
    });
  }, [usuariosPanel, busquedaDebounced, filtroDisp, filtroSede]);

  const totalItems  = tab === 'monitoristas' ? monitoristas.length : trabajadores.length;
  const totalPages  = Math.max(1, Math.ceil(totalItems / ITEMS_PER_PAGE));
  const desdeItem   = (page - 1) * ITEMS_PER_PAGE;
  const paginaMonitoristas = monitoristas.slice(desdeItem, desdeItem + ITEMS_PER_PAGE);
  const paginaTrabajadores = trabajadores.slice(desdeItem, desdeItem + ITEMS_PER_PAGE);
  const enPagina    = tab === 'monitoristas' ? paginaMonitoristas.length : paginaTrabajadores.length;

  const cambiarTab = (siguiente: TabPersonal) => { setTab(siguiente); setPage(1); };

  const limpiarFiltros = () => { setFiltroDisp(''); setFiltroSede(''); setBusqueda(''); setPage(1); };
  const hayFiltros     = !!(filtroDisp || filtroSede || busqueda);

  const getCount = (key: string): number => {
    if (key === 'inactivo_bd') return resumen?.inactivo ?? 0;
    return resumen?.porEstado[key] ?? 0;
  };

  const handleViewMode = (mode: 'grid' | 'table') => {
    setViewMode(mode);
    setPage(1);
    try { localStorage.setItem('personalViewMode', mode); } catch { /* noop */ }
  };

  const abrirModalEmos = async (personalId: string) => {
    setModalEmosOpen(true);
    setModalEmosLoading(true);
    setModalEmosData(null);
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001'}/personal/${personalId}/emos`, {
        credentials: 'include',
      });
      if (!res.ok) throw new Error('Error al cargar EMOs');
      const data = await res.json();
      setModalEmosData(data);
    } catch (e) {
      console.error(e);
    } finally {
      setModalEmosLoading(false);
    }
  };

  const exportarExcel = async () => {
    setExportando(true);
    try {
      const blob = await descargarPersonalActivosExcel();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `personal-activos-${new Date().toISOString().slice(0, 10)}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch (e) {
      alert(e instanceof Error ? e.message : 'Error al exportar personal');
    } finally {
      setExportando(false);
    }
  };

  const recargarPersonal = async () => {
    const data = await fetchPersonalList({
      disponibilidad: (filtroDisp !== 'inactivo_bd' ? filtroDisp as DisponibilidadPersonal : undefined) || undefined,
      sedeId: filtroSede || undefined,
      soloInactivos: filtroDisp === 'inactivo_bd',
    });
    setPersonal(data);
    const resumenData = await fetchResumen();
    setResumen(resumenData);
  };

  const importarExcel = async (file: File) => {
    setImportando(true);
    setError('');
    try {
      const res = await importarPersonalDesdeExcel(file);
      await recargarPersonal();
      alert(
        `Importación completada.\n` +
          `Total filas: ${res.total}\n` +
          `Nuevos: ${res.creados}\n` +
          `Actualizados: ${res.actualizados}\n` +
          `Omitidos: ${res.omitidos}`,
      );
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Error al importar personal';
      setError(msg);
      alert(msg);
    } finally {
      setImportando(false);
      if (inputImportRef.current) inputImportRef.current.value = '';
    }
  };

  // Rango de páginas a mostrar (máx 5)
  const pageNumbers = useMemo(() => {
    if (totalPages <= 5) return Array.from({ length: totalPages }, (_, i) => i + 1);
    if (page <= 3) return [1, 2, 3, 4, 5];
    if (page >= totalPages - 2) return [totalPages - 4, totalPages - 3, totalPages - 2, totalPages - 1, totalPages];
    return [page - 2, page - 1, page, page + 1, page + 2];
  }, [page, totalPages]);

  return (
    <div>
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-[18px] font-semibold text-gray-800 dark:text-[#8ab4cc]">
            Disponibilidad del Personal
          </h1>
          <p className="text-[12px] text-gray-400 dark:text-[#3d5a72] mt-0.5">
            Vista en tiempo real del estado de cada trabajador
          </p>
        </div>
        <div className="flex items-center gap-3">
          <input
            ref={inputImportRef}
            type="file"
            accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void importarExcel(file);
            }}
          />
          <button
            type="button"
            onClick={() => setModalNuevoOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] font-medium border border-emerald-600 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-600/10 transition-colors"
          >
            <IconUserPlus size={14} />
            Registrar trabajador
          </button>
          <button
            type="button"
            onClick={() => inputImportRef.current?.click()}
            disabled={importando}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] font-medium border border-[#185FA5] text-[#185FA5] hover:bg-[#185FA5]/10 disabled:opacity-60 transition-colors"
          >
            {importando ? <IconLoader2 size={14} className="animate-spin" /> : <IconUpload size={14} />}
            Importar Excel
          </button>
          <button
            type="button"
            onClick={() => void exportarExcel()}
            disabled={exportando}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] font-medium bg-[#185FA5] text-white hover:bg-[#134a85] disabled:opacity-60 transition-colors"
          >
            {exportando ? <IconLoader2 size={14} className="animate-spin" /> : <IconDownload size={14} />}
            Exportar Excel
          </button>
          <Link
            href={enEspacio("/personal/emos")}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] font-medium bg-rose-50 text-rose-700 dark:bg-rose-950 dark:text-rose-400 hover:bg-rose-100 dark:hover:bg-rose-900 transition-colors border border-rose-200 dark:border-rose-800"
          >
            <IconHeartRateMonitor size={14} />
            Ver EMOs
          </Link>
          <div className="flex items-center gap-2 text-[12px] text-gray-400 dark:text-[#3d5a72]">
            <IconUsers size={14} />
            <span>{resumen ? `${resumen.total} activos` : '—'}</span>
          </div>
        </div>
      </div>

      {/* Tarjetas de resumen */}
      <div className="grid grid-cols-3 md:grid-cols-6 gap-3 mb-6">
        {STAT_CARDS.map(({ key, label, pill, icon: Icon }) => {
          const isActive = filtroDisp === key;
          return (
            <button
              key={key}
              onClick={() => setFiltroDisp(isActive ? '' : key)}
              className={`
                p-3 rounded-xl border text-left transition-all
                cursor-pointer
                ${isActive
                  ? 'border-[#185FA5] dark:border-[#5ba3d9] bg-blue-50 dark:bg-blue-950/30'
                  : 'border-black/[0.07] dark:border-white/[0.07] bg-white dark:bg-[#0e1c2f] hover:border-black/12 dark:hover:border-white/12'
                }
              `}
            >
              <div className="text-[22px] font-semibold text-gray-800 dark:text-[#8ab4cc]">
                {resumen ? getCount(key) : '—'}
              </div>
              <div className={`flex items-center gap-1 text-[11px] font-medium mt-1 ${pill} w-fit px-2 py-0.5 rounded-full`}>
                <Icon size={11} /> {label}
              </div>
            </button>
          );
        })}
      </div>

      {/* Pestañas: cuentas del panel vs. planilla importada */}
      <div className="flex items-center gap-1 mb-4 border-b border-black/[0.07] dark:border-white/[0.07]">
        {([
          { key: 'monitoristas' as const, label: 'Monitoristas', icon: IconUserCheck, count: monitoristas.length },
          { key: 'trabajadores' as const, label: 'Trabajadores',  icon: IconUsers,     count: trabajadores.length },
        ]).map(({ key, label, icon: Icon, count }) => {
          const activa = tab === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => cambiarTab(key)}
              className={`flex items-center gap-2 px-4 py-2.5 text-[13px] font-medium border-b-2 -mb-px transition-colors ${
                activa
                  ? 'border-[#185FA5] dark:border-[#5ba3d9] text-[#185FA5] dark:text-[#5ba3d9]'
                  : 'border-transparent text-gray-400 dark:text-[#3d5a72] hover:text-gray-600 dark:hover:text-[#7a9ab5]'
              }`}
            >
              <Icon size={15} />
              {label}
              <span
                className={`text-[11px] font-semibold px-1.5 py-0.5 rounded-full ${
                  activa
                    ? 'bg-[#185FA5]/10 dark:bg-[#5ba3d9]/15'
                    : 'bg-gray-100 dark:bg-white/[0.06]'
                }`}
              >
                {loading ? '—' : count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Barra de filtros + toggle de vista */}
      <div className="flex items-center gap-3 mb-4">
        <div className="relative flex-1">
          <IconSearch size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 dark:text-[#3d5a72]" />
          <input
            type="text"
            placeholder="Buscar por nombre, cargo o DNI..."
            value={busqueda}
            onChange={e => { setBusqueda(e.target.value); setPage(1); }}
            className="w-full pl-8 pr-3 py-2 rounded-lg text-[13px] border border-black/10 dark:border-white/8 bg-white dark:bg-[#0e1c2f] text-gray-700 dark:text-[#7a9ab5] placeholder:text-gray-300 dark:placeholder:text-[#2a4a62] outline-none focus:border-[#185FA5] dark:focus:border-[#5ba3d9] transition-colors"
          />
        </div>

        <div className="relative">
          <select
            value={filtroDisp}
            onChange={e => setFiltroDisp(e.target.value)}
            className="appearance-none pl-3 pr-8 py-2 rounded-lg text-[13px] border border-black/10 dark:border-white/8 bg-white dark:bg-[#0e1c2f] text-gray-600 dark:text-[#7a9ab5] outline-none focus:border-[#185FA5] dark:focus:border-[#5ba3d9] transition-colors cursor-pointer"
          >
            <option value="">Disponibilidad</option>
            <option value="disponible">Disponible</option>
            <option value="asignado">Asignado</option>
            <option value="gabinete">Gabinete</option>
            <option value="descanso">Descanso</option>
            <option value="vacaciones">Vacaciones</option>
            <option value="ausente">Ausente</option>
          </select>
          <IconChevronDown size={12} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
        </div>

        <div className="relative">
          <select
            value={filtroSede}
            onChange={e => setFiltroSede(e.target.value)}
            className="appearance-none pl-3 pr-8 py-2 rounded-lg text-[13px] border border-black/10 dark:border-white/8 bg-white dark:bg-[#0e1c2f] text-gray-600 dark:text-[#7a9ab5] outline-none focus:border-[#185FA5] dark:focus:border-[#5ba3d9] transition-colors cursor-pointer"
          >
            <option value="">Todas las sedes</option>
            {sedes.map(s => <option key={s.id} value={s.id}>{s.nombre}</option>)}
          </select>
          <IconChevronDown size={12} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
        </div>

        {hayFiltros && (
          <button
            onClick={limpiarFiltros}
            className="flex items-center gap-1 px-3 py-2 rounded-lg text-[12px] text-gray-400 dark:text-[#3d5a72] hover:bg-gray-100 dark:hover:bg-white/6 transition-colors border border-black/[0.07] dark:border-white/[0.07]"
          >
            <IconX size={12} /> Limpiar filtros
          </button>
        )}

        {/* Toggle de vista — la pestaña de monitoristas es siempre tabla:
            proyecto, cuenta y fecha de alta no caben legibles en tarjeta. */}
        <div className={`flex items-center rounded-lg border border-black/[0.07] dark:border-white/[0.07] overflow-hidden shrink-0 ${tab === 'monitoristas' ? 'hidden' : ''}`}>
          <button
            onClick={() => handleViewMode('grid')}
            title="Vista tarjetas"
            className={`p-2 transition-colors ${
              viewMode === 'grid'
                ? 'bg-[#185FA5] text-white'
                : 'bg-white dark:bg-[#0e1c2f] text-gray-400 dark:text-[#3d5a72] hover:text-gray-600 dark:hover:text-[#5ba3d9]'
            }`}
          >
            <IconLayoutGrid size={15} />
          </button>
          <button
            onClick={() => handleViewMode('table')}
            title="Vista tabla"
            className={`p-2 transition-colors border-l border-black/[0.07] dark:border-white/[0.07] ${
              viewMode === 'table'
                ? 'bg-[#185FA5] text-white'
                : 'bg-white dark:bg-[#0e1c2f] text-gray-400 dark:text-[#3d5a72] hover:text-gray-600 dark:hover:text-[#5ba3d9]'
            }`}
          >
            <IconList size={15} />
          </button>
        </div>
      </div>

      {/* Conteo */}
      <p className="text-[12px] text-gray-400 dark:text-[#3d5a72] mb-3">
        {loading
          ? 'Cargando...'
          : tab === 'monitoristas'
            ? `Mostrando ${enPagina} monitorista${enPagina !== 1 ? 's' : ''} de ${totalItems} en total`
            : `Mostrando ${enPagina} trabajador${enPagina !== 1 ? 'es' : ''} de ${totalItems} en total`
        }
      </p>

      {/* Error */}
      {error && (
        <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 text-[12px] text-red-600 dark:text-red-400 mb-4">
          {error}
        </div>
      )}

      {avisoAlta && (
        <div className="flex items-start justify-between gap-3 p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-[12px] text-emerald-700 dark:text-emerald-400 mb-4">
          <span>{avisoAlta}</span>
          <button
            type="button"
            onClick={() => setAvisoAlta('')}
            className="shrink-0 opacity-70 hover:opacity-100"
            aria-label="Cerrar aviso"
          >
            <IconClose size={14} />
          </button>
        </div>
      )}

      {/* Cargando */}
      {loading && (
        <div className="flex items-center justify-center h-48 text-gray-400 dark:text-[#3d5a72]">
          <IconLoader2 size={20} className="animate-spin mr-2" /> Cargando personal...
        </div>
      )}

      {/* Empty state */}
      {!loading && !error && totalItems === 0 && (
        <div className="flex flex-col items-center justify-center h-48 gap-2 text-gray-400 dark:text-[#3d5a72] text-center">
          {tab === 'monitoristas' ? <IconUserCheck size={36} className="opacity-30" /> : <IconUsers size={36} className="opacity-30" />}
          <p className="text-[13px]">
            {hayFiltros
              ? `No se encontraron ${tab === 'monitoristas' ? 'monitoristas' : 'trabajadores'} con esos filtros.`
              : tab === 'monitoristas'
                ? 'Todavía no hay monitoristas con cuenta en el panel.'
                : 'No hay trabajadores registrados.'}
          </p>
          {tab === 'monitoristas' && !hayFiltros && (
            <p className="text-[11px] max-w-sm">
              Se dan de alta desde el panel del espacio, en Usuarios, con su DNI.
            </p>
          )}
        </div>
      )}

      {/* Vista monitoristas: cuentas creadas en el panel del espacio */}
      {!loading && !error && totalItems > 0 && tab === 'monitoristas' && (
        <div className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] dark:border-white/[0.07] rounded-xl overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-black/[0.07] dark:border-white/[0.07]">
                {['Monitorista', 'Cuenta', 'Proyecto asignado', 'Fecha de alta', 'Estado', 'Acciones'].map(h => (
                  <th key={h} className="text-left px-4 py-3 text-[11px] font-semibold text-gray-400 dark:text-[#3d5a72] uppercase tracking-wide whitespace-nowrap">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {paginaMonitoristas.map(u => {
                // Sin ficha de personal no hay estado de disponibilidad que
                // mostrar: ese dato vive en `personal`, no en la cuenta.
                const cfg = u.personalId
                  ? (u.personalActivo === false
                      ? STATE_CONFIG.inactivo
                      : STATE_CONFIG[u.disponibilidad as StateKey] ?? STATE_CONFIG.inactivo)
                  : null;
                const Icon = cfg?.icon;
                return (
                  <tr
                    key={u.usuarioId}
                    onClick={() => { if (u.personalId) setSelectedId(u.personalId); }}
                    className={`border-b border-black/4 dark:border-white/4 last:border-0 hover:bg-gray-50 dark:hover:bg-white/2 transition-colors ${u.personalId ? 'cursor-pointer' : ''}`}
                  >
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <div className={`w-8 h-8 rounded-full flex items-center justify-center text-[12px] font-semibold shrink-0 ${cfg?.avatar ?? 'bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-400'}`}>
                          {inicialesPersonal(u)}
                        </div>
                        <div className="min-w-0">
                          <p className="text-[13px] font-semibold text-gray-800 dark:text-[#8ab4cc] truncate">
                            {u.nombre}
                          </p>
                          <p className="text-[11px] text-gray-400 dark:text-[#3d5a72] truncate">
                            {u.dni ? `DNI ${u.dni}` : 'Sin DNI'}{u.cargo ? ` · ${u.cargo}` : ''}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 max-w-[220px]">
                      <div className="flex items-center gap-1 text-[12px] text-gray-600 dark:text-[#5a7a95] min-w-0">
                        <IconMail size={12} className="shrink-0 opacity-60" />
                        <span className="truncate">{u.email}</span>
                      </div>
                      <span className="inline-block mt-1 text-[10px] font-medium px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-400">
                        {ROL_LABEL[u.rol]}
                      </span>
                    </td>
                    <td className="px-4 py-3 max-w-[220px]" onClick={(e) => e.stopPropagation()}>
                      {u.personalId ? (
                        <>
                          <select
                            value={u.proyectoId ?? ''}
                            disabled={guardandoProyecto === u.usuarioId}
                            onChange={(e) => cambiarProyecto(u.usuarioId, e.target.value || null)}
                            className="w-full px-2 py-1.5 rounded-lg text-[11px] bg-white dark:bg-[#0e1c2f] border border-black/[0.07] dark:border-white/[0.07] text-gray-700 dark:text-[#8ab4cc] focus:outline-none focus:ring-1 focus:ring-[#185FA5] disabled:opacity-50"
                          >
                            <option value="">Sin proyecto</option>
                            {proyectosAsignables.map(p => (
                              <option key={p.id} value={p.id}>
                                {p.codigo ? `[${p.codigo}] ` : ''}{p.nombre}
                              </option>
                            ))}
                            {/* El proyecto vigente puede estar cerrado y por tanto
                                fuera de la lista: sin esta opción el select se
                                mostraría vacío como si no tuviera ninguno. */}
                            {u.proyectoId && !proyectosAsignables.some(p => p.id === u.proyectoId) && (
                              <option value={u.proyectoId}>
                                {u.proyectoCodigo ? `[${u.proyectoCodigo}] ` : ''}{u.proyectoNombre}
                              </option>
                            )}
                          </select>
                          {u.proyectoNombre && (
                            <p className="text-[10px] text-gray-500 dark:text-[#3d5a72] mt-1">
                              {fmtFechaProyecto(u.proyectoFechaInicio)} — {fmtFechaProyecto(u.proyectoFechaFin)}
                            </p>
                          )}
                        </>
                      ) : (
                        // La asignación pasa por `personal`: sin DNI no hay ficha
                        // que meter en el equipo del proyecto.
                        <span className="text-[11px] text-amber-600 dark:text-amber-400">
                          Requiere DNI
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <span className="inline-flex items-center gap-1 text-[12px] text-gray-500 dark:text-[#3d5a72] whitespace-nowrap">
                        <IconCalendar size={12} className="opacity-60" />
                        {fmtFechaAlta(u.creadoEn)}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-col items-start gap-1">
                        {cfg && Icon ? (
                          <span className={`inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded-full ${cfg.pill}`}>
                            <Icon size={10} /> {cfg.label}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-400">
                            <IconUserOff size={10} /> Sin DNI
                          </span>
                        )}
                        {/* Sin proyecto sigue pudiendo llenar y firmar fichas de
                            campo: el formulario deja elegir cualquier proyecto
                            activo. La etiqueta solo lo distingue de los que sí
                            están asignados. */}
                        {u.personalId && !u.proyectoId && (
                          <span
                            className="inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                            title="Puede llenar fichas de campo, pero no está asignado a ningún proyecto"
                          >
                            <IconBriefcaseOff size={10} /> Sin proyecto
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      {u.personalId ? (
                        <div className="flex items-center gap-2">
                          <button
                            onClick={(e) => { e.stopPropagation(); abrirModalEmos(u.personalId!); }}
                            className="inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 dark:bg-rose-950 dark:text-rose-400 hover:bg-rose-100 dark:hover:bg-rose-900 transition-colors"
                            title="Ver historial de EMOs"
                          >
                            <IconHeartRateMonitor size={10} /> EMOs
                          </button>
                          <Link
                            href={enEspacio(`/personal/${u.personalId}`)}
                            onClick={(e) => e.stopPropagation()}
                            className="inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded-full bg-blue-50 text-[#185FA5] dark:bg-blue-950 dark:text-[#5ba3d9] hover:bg-blue-100 dark:hover:bg-blue-900 transition-colors"
                            title="Ver jornadas y descanso"
                          >
                            <IconExternalLink size={10} /> Perfil
                          </Link>
                        </div>
                      ) : (
                        <span className="text-[11px] text-gray-400 dark:text-[#3d5a72]">—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Vista tarjetas */}
      {!loading && !error && totalItems > 0 && tab === 'trabajadores' && viewMode === 'grid' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {paginaTrabajadores.map(w => {
            const cfg  = !w.activo ? STATE_CONFIG.inactivo : (STATE_CONFIG[w.disponibilidad as StateKey] ?? STATE_CONFIG.inactivo);
            const Icon = cfg.icon;
            return (
              <div
                key={w.id}
                onClick={() => setSelectedId(w.id)}
                className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] dark:border-white/[0.07] rounded-xl overflow-hidden hover:shadow-md hover:border-[#185FA5]/30 dark:hover:border-[#5ba3d9]/30 transition-all cursor-pointer"
              >
                {/* Franja de color según estado */}
                <div className={`h-1 ${cfg.stripe}`} />

                <div className="p-4">
                  {/* Avatar + nombre */}
                  <div className="flex items-center gap-3 mb-3">
                    <div className={`w-10 h-10 rounded-full flex items-center justify-center text-[13px] font-semibold shrink-0 ${cfg.avatar}`}>
                      {getInitials(w)}
                    </div>
                    <div className="min-w-0">
                      <p className="text-[13px] font-semibold text-gray-800 dark:text-[#8ab4cc] leading-tight truncate">
                        {nombrePersonalDisplay(w)}
                      </p>
                      {w.cargo && (
                        <p className="text-[11px] text-gray-400 dark:text-[#3d5a72] truncate">{w.cargo}</p>
                      )}
                    </div>
                  </div>

                  {/* Badge de estado + botones */}
                  <div className="flex items-center gap-2 mb-3">
                    <span className={`inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded-full ${cfg.pill}`}>
                      <Icon size={10} /> {cfg.label}
                    </span>
                    <button
                      onClick={(e) => { e.stopPropagation(); abrirModalEmos(w.id); }}
                      className="inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 dark:bg-rose-950 dark:text-rose-400 hover:bg-rose-100 dark:hover:bg-rose-900 transition-colors"
                      title="Ver historial de EMOs"
                    >
                      <IconHeartRateMonitor size={10} /> EMOs
                    </button>
                  </div>

                  <ResumenProyecto w={w} />

                  {/* Sede */}
                  {w.sedeNombre && (
                    <div className="flex items-center gap-1 text-[11px] text-gray-400 dark:text-[#3d5a72] mb-1">
                      <IconMapPin size={11} /> {w.sedeNombre}
                    </div>
                  )}

                  {/* Retorno */}
                  {w.fechaRetornoEstimada && (
                    <div className="flex items-center gap-1 text-[11px] text-gray-400 dark:text-[#3d5a72]">
                      <IconCalendar size={11} /> Retorno: {w.fechaRetornoEstimada}
                    </div>
                  )}
                </div>

                {/* DNI al pie + acceso a perfil HU-09 */}
                <div className="px-4 py-2.5 border-t border-black/5 dark:border-white/5 flex items-center justify-between">
                  <span className="text-[11px] text-gray-400 dark:text-[#3d5a72]">DNI {w.dni || '—'}</span>
                  <Link
                    href={enEspacio(`/personal/${w.id}`)}
                    onClick={(e) => e.stopPropagation()}
                    className="flex items-center gap-1 text-[10px] font-medium text-[#185FA5] dark:text-[#5ba3d9] hover:underline"
                    title="Ver jornadas y descanso"
                  >
                    <IconExternalLink size={11} /> Perfil
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Vista tabla */}
      {!loading && !error && totalItems > 0 && tab === 'trabajadores' && viewMode === 'table' && (
        <div className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] dark:border-white/[0.07] rounded-xl overflow-hidden">
          <table className="w-full">
            <thead>
              <tr className="border-b border-black/[0.07] dark:border-white/[0.07]">
                {['Trabajador', 'Cargo', 'Proyecto', 'Estado', 'Sede', 'Retorno', 'Acciones'].map(h => (
                  <th key={h} className="text-left px-4 py-3 text-[11px] font-semibold text-gray-400 dark:text-[#3d5a72] uppercase tracking-wide">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {paginaTrabajadores.map(w => {
                const cfg  = !w.activo ? STATE_CONFIG.inactivo : (STATE_CONFIG[w.disponibilidad as StateKey] ?? STATE_CONFIG.inactivo);
                const Icon = cfg.icon;
                return (
                  <tr
                    key={w.id}
                    onClick={() => setSelectedId(w.id)}
                    className="border-b border-black/4 dark:border-white/4 last:border-0 hover:bg-gray-50 dark:hover:bg-white/2 transition-colors cursor-pointer"
                  >
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <div className={`w-8 h-8 rounded-full flex items-center justify-center text-[12px] font-semibold shrink-0 ${cfg.avatar}`}>
                          {getInitials(w)}
                        </div>
                        <div>
                          <p className="text-[13px] font-semibold text-gray-800 dark:text-[#8ab4cc]">
                            {nombrePersonalDisplay(w)}
                          </p>
                          <p className="text-[11px] text-gray-400 dark:text-[#3d5a72]">DNI {w.dni || '—'}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <span className="text-[12px] text-gray-600 dark:text-[#5a7a95]">{w.cargo || '—'}</span>
                    </td>
                    <td className="px-4 py-3 max-w-[200px]">
                      {w.proyectoNombre ? (
                        <div className="text-[11px]">
                          <p className="font-medium text-amber-800 dark:text-amber-300 truncate">
                            {w.proyectoCodigo ? `[${w.proyectoCodigo}] ` : ''}{w.proyectoNombre}
                          </p>
                          <p className="text-[10px] text-gray-500 dark:text-[#3d5a72] mt-0.5">
                            {fmtFechaProyecto(w.proyectoFechaInicio)} — {fmtFechaProyecto(w.proyectoFechaFin)}
                          </p>
                        </div>
                      ) : (
                        <span className="text-[12px] text-gray-400 dark:text-[#3d5a72]">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <span className={`inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded-full ${cfg.pill}`}>
                        <Icon size={10} /> {cfg.label}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span className="text-[12px] text-gray-500 dark:text-[#3d5a72]">{w.sedeNombre || '—'}</span>
                    </td>
                    <td className="px-4 py-3">
                      <span className="text-[12px] text-gray-500 dark:text-[#3d5a72]">{w.fechaRetornoEstimada || '—'}</span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <button
                          onClick={(e) => { e.stopPropagation(); abrirModalEmos(w.id); }}
                          className="inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 dark:bg-rose-950 dark:text-rose-400 hover:bg-rose-100 dark:hover:bg-rose-900 transition-colors"
                          title="Ver historial de EMOs"
                        >
                          <IconHeartRateMonitor size={10} /> EMOs
                        </button>
                        <Link
                          href={enEspacio(`/personal/${w.id}`)}
                          onClick={(e) => e.stopPropagation()}
                          className="inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded-full bg-blue-50 text-[#185FA5] dark:bg-blue-950 dark:text-[#5ba3d9] hover:bg-blue-100 dark:hover:bg-blue-900 transition-colors"
                          title="Ver jornadas y descanso"
                        >
                          <IconExternalLink size={10} /> Perfil
                        </Link>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Modal de historial EMOs */}
      {modalEmosOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 dark:bg-black/60" onClick={() => setModalEmosOpen(false)}>
          <div
            className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] dark:border-white/[0.07] rounded-xl shadow-xl w-full max-w-lg mx-4 max-h-[80vh] flex flex-col"
            onClick={e => e.stopPropagation()}
          >
            {/* Header del modal */}
            <div className="flex items-center justify-between px-5 py-4 border-b border-black/[0.07] dark:border-white/[0.07]">
              <div>
                <h2 className="text-[15px] font-semibold text-gray-800 dark:text-[#8ab4cc]">
                  Historial de EMOs
                </h2>
                {modalEmosData?.personal && (
                  <p className="text-[11px] text-gray-400 dark:text-[#3d5a72]">
                    {modalEmosData.personal.nombres} {modalEmosData.personal.apellidos} · DNI {modalEmosData.personal.dni}
                  </p>
                )}
              </div>
              <button
                onClick={() => setModalEmosOpen(false)}
                className="p-1.5 rounded-lg text-gray-400 dark:text-[#3d5a72] hover:bg-gray-100 dark:hover:bg-white/6 transition-colors"
              >
                <IconClose size={16} />
              </button>
            </div>

            {/* Contenido */}
            <div className="flex-1 overflow-y-auto p-5">
              {modalEmosLoading && (
                <div className="flex items-center justify-center h-32 text-gray-400 dark:text-[#3d5a72]">
                  <IconLoader2 size={20} className="animate-spin mr-2" /> Cargando EMOs...
                </div>
              )}

              {!modalEmosLoading && !modalEmosData?.emos?.length && (
                <div className="flex flex-col items-center justify-center h-32 gap-2 text-gray-400 dark:text-[#3d5a72]">
                  <IconHeartRateMonitor size={32} className="opacity-30" />
                  <p className="text-[13px]">No hay EMOs registrados para este trabajador.</p>
                </div>
              )}

              {!modalEmosLoading && (modalEmosData?.emos?.length ?? 0) > 0 && (
                <div className="space-y-3">
                  {modalEmosData?.emos.map((emo: EmoItem) => {
                    const venc = emo.fechaVencimiento ? new Date(emo.fechaVencimiento + 'T00:00:00') : null;
                    const hoy = new Date(); hoy.setHours(0,0,0,0);
                    const diff = venc ? Math.ceil((venc.getTime() - hoy.getTime()) / (1000*60*60*24)) : null;
                    const estado = diff === null ? 'sin_emo' : diff < 0 ? 'vencido' : diff <= 30 ? 'por_vencer' : 'vigente';
                    const estadoCls = estado === 'vencido'
                      ? 'bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-400'
                      : estado === 'por_vencer'
                        ? 'bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-400'
                        : 'bg-green-50 text-green-700 dark:bg-green-950 dark:text-green-400';
                    const estadoLabel = estado === 'vencido' ? 'Vencido' : estado === 'por_vencer' ? `Por vencer (${diff}d)` : 'Vigente';

                    return (
                      <div
                        key={emo.id}
                        className="p-3 rounded-lg border border-black/[0.07] dark:border-white/[0.07] bg-gray-50 dark:bg-white/[0.02]"
                      >
                        <div className="flex items-center justify-between mb-2">
                          <span className={`inline-flex items-center text-[10px] font-medium px-2 py-0.5 rounded-full ${estadoCls}`}>
                            {estadoLabel}
                          </span>
                          {emo.vigente && (
                            <span className="text-[10px] font-medium text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950 px-2 py-0.5 rounded-full">
                              Actual
                            </span>
                          )}
                        </div>
                        <div className="grid grid-cols-2 gap-2 text-[12px]">
                          <div>
                            <span className="text-gray-400 dark:text-[#3d5a72]">Emisión:</span>{' '}
                            <span className="text-gray-700 dark:text-[#7a9ab5]">
                              {emo.fechaEmision ? new Date(emo.fechaEmision + 'T00:00:00').toLocaleDateString('es-PE') : '—'}
                            </span>
                          </div>
                          <div>
                            <span className="text-gray-400 dark:text-[#3d5a72]">Vencimiento:</span>{' '}
                            <span className="text-gray-700 dark:text-[#7a9ab5]">
                              {emo.fechaVencimiento ? new Date(emo.fechaVencimiento + 'T00:00:00').toLocaleDateString('es-PE') : '—'}
                            </span>
                          </div>
                          <div>
                            <span className="text-gray-400 dark:text-[#3d5a72]">Aptitud:</span>{' '}
                            <span className="text-gray-700 dark:text-[#7a9ab5]">{emo.estadoAptitud ?? '—'}</span>
                          </div>
                          <div>
                            <span className="text-gray-400 dark:text-[#3d5a72]">Origen:</span>{' '}
                            <span className="text-gray-700 dark:text-[#7a9ab5]">{emo.fuenteOrigen === 'sistema_externo' ? 'Ceneris' : 'Manual'}</span>
                          </div>
                        </div>
                        {emo.restricciones && (
                          <p className="text-[11px] text-gray-500 dark:text-[#3d5a72] mt-2 border-t border-black/5 dark:border-white/5 pt-2">
                            Restricciones: {emo.restricciones}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="px-5 py-3 border-t border-black/[0.07] dark:border-white/[0.07] flex justify-end">
              <button
                onClick={() => setModalEmosOpen(false)}
                className="px-4 py-1.5 rounded-lg text-[12px] bg-[#185FA5] text-white hover:bg-[#145089] transition-colors"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Paginación */}
      {!loading && !error && totalPages > 1 && (
        <div className="flex items-center justify-between mt-5">
          <span className="text-[12px] text-gray-400 dark:text-[#3d5a72]">
            Página {page} de {totalPages}
          </span>

          <div className="flex items-center gap-1.5">
            <button
              onClick={() => setPage(p => Math.max(1, p - 1))}
              disabled={page === 1}
              className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-[12px] border border-black/[0.07] dark:border-white/[0.07] bg-white dark:bg-[#0e1c2f] text-gray-500 dark:text-[#5a7a95] disabled:opacity-40 disabled:cursor-not-allowed hover:border-[#185FA5] dark:hover:border-[#5ba3d9] transition-colors"
            >
              <IconChevronLeft size={13} /> Anterior
            </button>

            {pageNumbers.map(n => (
              <button
                key={n}
                onClick={() => setPage(n)}
                className={`w-8 h-8 rounded-lg text-[12px] font-medium transition-colors border ${
                  page === n
                    ? 'bg-[#185FA5] text-white border-[#185FA5]'
                    : 'bg-white dark:bg-[#0e1c2f] text-gray-500 dark:text-[#5a7a95] border-black/[0.07] dark:border-white/[0.07] hover:border-[#185FA5] dark:hover:border-[#5ba3d9]'
                }`}
              >
                {n}
              </button>
            ))}

            <button
              onClick={() => setPage(p => Math.min(totalPages, p + 1))}
              disabled={page === totalPages}
              className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-[12px] border border-black/[0.07] dark:border-white/[0.07] bg-white dark:bg-[#0e1c2f] text-gray-500 dark:text-[#5a7a95] disabled:opacity-40 disabled:cursor-not-allowed hover:border-[#185FA5] dark:hover:border-[#5ba3d9] transition-colors"
            >
              Siguiente <IconChevronRight size={13} />
            </button>
          </div>
        </div>
      )}
      {/* Drawer de detalle */}
      <PersonalDetailDrawer
        personalId={selectedId}
        onClose={() => setSelectedId(null)}
      />
      <NuevoPersonalModal
        open={modalNuevoOpen}
        sedes={sedes}
        onClose={() => setModalNuevoOpen(false)}
        onCreado={async (mensaje) => {
          setAvisoAlta(mensaje);
          // El alta cambia listado y contadores del resumen: se recargan ambos.
          await recargarPersonal();
        }}
      />
    </div>
  );
}
