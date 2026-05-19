'use client';

import { useEffect, useState, useMemo, useCallback, useRef } from 'react';
import { useRouter } from 'next/navigation';
import dynamic from 'next/dynamic';
import { authService } from '@/modules/auth/services/auth.service';
import {
  IconAlertTriangle,
  IconBuilding,
  IconCalendar,
  IconCheck,
  IconChevronDown,
  IconClockHour4,
  IconHelmet,
  IconLoader2,
  IconMapPin,
  IconPlus,
  IconSearch,
  IconUsers,
} from '@tabler/icons-react';

const AsignarPersonalModal = dynamic(
  () => import('@/components/personal/AsignarPersonalModal'),
  { ssr: false },
);

const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

// ── Tipos ─────────────────────────────────────────────────────────────────────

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
}

interface PersonalAsignadoItem {
  asignacionId: string;
  personalId: string;
  nombres: string;
  apellidos: string;
  dni: string;
  cargo: string | null;
  rolEnProyecto: string | null;
  fechaAsignacion: string;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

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

const getToken = () =>
  typeof window !== 'undefined' ? localStorage.getItem('sigma_token') ?? '' : '';

function fmt(fecha: string) {
  return new Date(fecha + 'T12:00:00').toLocaleDateString('es-PE', {
    day: '2-digit', month: 'short', year: 'numeric',
  });
}

function getInitials(nombres = '', apellidos = '') {
  return `${nombres.charAt(0)}${apellidos.charAt(0)}`.toUpperCase();
}

// ── Componente principal ──────────────────────────────────────────────────────

export default function PersonalAsignarContent() {
  const router = useRouter();

  const [proyectos,      setProyectos]      = useState<Proyecto[]>([]);
  const [loading,        setLoading]        = useState(true);
  const [busqueda,       setBusqueda]       = useState('');
  const [selectedId,     setSelectedId]     = useState<string | null>(null);
  const [personalMap,    setPersonalMap]    = useState<Record<string, PersonalAsignadoItem[]>>({});
  const [loadingPersonal, setLoadingPersonal] = useState<Record<string, boolean>>({});
  const [modalProjectId, setModalProjectId] = useState<string | null>(null);

  const loadedIds = useRef(new Set<string>());

  useEffect(() => {
    if (!authService.isAuthenticated()) router.replace('/login');
  }, [router]);

  // Cargar proyectos al montar
  useEffect(() => {
    setLoading(true);
    const token = getToken();
    fetch(`${API}/proyectos`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    })
      .then(r => r.json())
      .then((data: unknown) => {
        const list = Array.isArray(data) ? (data as Proyecto[]) : [];
        setProyectos(list.filter(p => p.estado !== 'completado' && p.estado !== 'cerrado'));
      })
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);

  // Carga lazy del personal de un proyecto
  const cargarPersonal = useCallback(async (proyectoId: string) => {
    if (loadedIds.current.has(proyectoId)) return;
    loadedIds.current.add(proyectoId);

    setLoadingPersonal(prev => ({ ...prev, [proyectoId]: true }));
    try {
      const res = await fetch(`${API}/proyectos/${proyectoId}/personal`, {
        headers: { Authorization: `Bearer ${getToken()}` },
      });
      const json = await res.json() as { data?: PersonalAsignadoItem[] };
      setPersonalMap(prev => ({ ...prev, [proyectoId]: json.data ?? [] }));
    } catch {
      loadedIds.current.delete(proyectoId);
      setPersonalMap(prev => ({ ...prev, [proyectoId]: [] }));
    } finally {
      setLoadingPersonal(prev => ({ ...prev, [proyectoId]: false }));
    }
  }, []);

  const handleSelectProject = (id: string) => {
    if (selectedId === id) {
      setSelectedId(null);
      return;
    }
    setSelectedId(id);
    void cargarPersonal(id);
  };

  const handleAsignado = useCallback((proyectoId: string) => {
    // Invalidar caché y recargar
    loadedIds.current.delete(proyectoId);
    setPersonalMap(prev => {
      const next = { ...prev };
      delete next[proyectoId];
      return next;
    });
    setModalProjectId(null);
    void cargarPersonal(proyectoId);
  }, [cargarPersonal]);

  const displayedProyectos = useMemo(() => {
    if (!busqueda.trim()) return proyectos;
    const q = busqueda.toLowerCase();
    return proyectos.filter(p =>
      p.nombre.toLowerCase().includes(q) ||
      p.clienteRazonSocial?.toLowerCase().includes(q) ||
      p.sedeNombre?.toLowerCase().includes(q) ||
      p.codigo?.toLowerCase().includes(q),
    );
  }, [proyectos, busqueda]);

  const modalProject = modalProjectId ? proyectos.find(p => p.id === modalProjectId) ?? null : null;

  return (
    <div>
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-[18px] font-semibold text-gray-800 dark:text-[#8ab4cc]">
            Asignar personal a proyectos
          </h1>
          <p className="text-[12px] text-gray-400 dark:text-[#3d5a72] mt-0.5">
            Selecciona un proyecto para ver y gestionar el personal asignado
          </p>
        </div>
        <div className="flex items-center gap-2 text-[12px] text-gray-400 dark:text-[#3d5a72]">
          <IconUsers size={14} />
          <span>
            {loading ? '—' : `${proyectos.length} proyecto${proyectos.length !== 1 ? 's' : ''} activo${proyectos.length !== 1 ? 's' : ''}`}
          </span>
        </div>
      </div>

      {/* Búsqueda */}
      <div className="relative mb-4">
        <IconSearch size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 dark:text-[#3d5a72]" />
        <input
          type="text"
          placeholder="Buscar por nombre del proyecto, cliente o sede..."
          value={busqueda}
          onChange={e => setBusqueda(e.target.value)}
          className="w-full pl-8 pr-3 py-2 rounded-lg text-[13px] border border-black/10 dark:border-white/8 bg-white dark:bg-[#0e1c2f] text-gray-700 dark:text-[#7a9ab5] placeholder:text-gray-300 dark:placeholder:text-[#2a4a62] outline-none focus:border-[#185FA5] dark:focus:border-[#5ba3d9] transition-colors"
        />
      </div>

      {/* Estado de carga */}
      {loading && (
        <div className="flex items-center justify-center h-48 text-gray-400 dark:text-[#3d5a72]">
          <IconLoader2 size={20} className="animate-spin mr-2" /> Cargando proyectos...
        </div>
      )}

      {/* Sin resultados */}
      {!loading && displayedProyectos.length === 0 && (
        <div className="flex flex-col items-center justify-center h-48 gap-2 text-gray-400 dark:text-[#3d5a72]">
          <IconCalendar size={36} className="opacity-30" />
          <p className="text-[13px]">
            {busqueda.trim()
              ? 'No se encontraron proyectos con esa búsqueda.'
              : 'No hay proyectos activos en este momento.'}
          </p>
        </div>
      )}

      {/* Lista de proyectos */}
      {!loading && displayedProyectos.length > 0 && (
        <div className="flex flex-col gap-3">
          {displayedProyectos.map(proyecto => {
            const isSelected     = selectedId === proyecto.id;
            const personalList   = personalMap[proyecto.id];
            const isLoadingP     = loadingPersonal[proyecto.id];
            const estadoLabel    = ESTADO_LABEL[proyecto.estado] ?? proyecto.estado;
            const estadoColor    = ESTADO_COLOR[proyecto.estado] ?? 'bg-gray-100 text-gray-500';

            return (
              <div
                key={proyecto.id}
                className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] dark:border-white/[0.07] rounded-xl overflow-hidden transition-all"
              >
                {/* Fila del proyecto (botón colapsable) */}
                <button
                  onClick={() => handleSelectProject(proyecto.id)}
                  className="w-full text-left p-4 flex items-center gap-4 hover:bg-gray-50/60 dark:hover:bg-white/[0.02] transition-colors"
                >
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1 flex-wrap">
                      {proyecto.codigo && (
                        <span className="text-[10px] font-medium text-gray-400 dark:text-[#3d5a72] bg-gray-50 dark:bg-white/[0.04] border border-black/[0.06] dark:border-white/[0.06] px-2 py-[2px] rounded-full">
                          {proyecto.codigo}
                        </span>
                      )}
                      <span className={`text-[10px] font-medium px-2 py-[2px] rounded-full ${estadoColor}`}>
                        {estadoLabel}
                      </span>
                      {proyecto.alertaFacturacion && (
                        <span className="flex items-center gap-1 text-[10px] font-medium text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950 px-2 py-[2px] rounded-full">
                          <IconAlertTriangle size={10} /> Alerta facturación
                        </span>
                      )}
                    </div>

                    <h3 className="text-[14px] font-medium text-gray-800 dark:text-[#8ab4cc] truncate">
                      {proyecto.nombre}
                    </h3>

                    <div className="flex items-center gap-3 mt-1 flex-wrap">
                      <span className="flex items-center gap-1 text-[12px] text-gray-400 dark:text-[#3d5a72]">
                        <IconBuilding size={12} /> {proyecto.clienteRazonSocial}
                      </span>
                      <span className="flex items-center gap-1 text-[12px] text-gray-400 dark:text-[#3d5a72]">
                        <IconMapPin size={12} /> {proyecto.sedeNombre}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <div className="text-right">
                      <div className="flex items-center gap-1 text-[12px] text-gray-500 dark:text-[#3d5a72] justify-end">
                        <IconCalendar size={12} />
                        <span>{fmt(proyecto.fechaInicio)}</span>
                        <span className="text-gray-300 dark:text-white/10">→</span>
                        <span>{fmt(proyecto.fechaFin)}</span>
                      </div>
                      {personalList !== undefined && (
                        <div className="flex items-center gap-1 mt-0.5 justify-end text-[11px] text-gray-400 dark:text-[#3d5a72]">
                          <IconHelmet size={11} />
                          <span>
                            {personalList.length} asignado{personalList.length !== 1 ? 's' : ''}
                          </span>
                        </div>
                      )}
                    </div>
                    <IconChevronDown
                      size={15}
                      className={`text-gray-400 dark:text-[#3d5a72] transition-transform duration-200 ${isSelected ? 'rotate-180' : ''}`}
                    />
                  </div>
                </button>

                {/* Panel expandido: personal del proyecto */}
                {isSelected && (
                  <div className="border-t border-black/[0.06] dark:border-white/[0.05]">

                    {/* Cabecera de la sección */}
                    <div className="flex items-center justify-between px-5 py-3 border-b border-black/[0.04] dark:border-white/[0.04] bg-gray-50/50 dark:bg-white/[0.02]">
                      <div className="flex items-center gap-2">
                        <IconHelmet size={13} className="text-gray-400 dark:text-[#3d5a72]" />
                        <span className="text-[12px] font-semibold text-gray-600 dark:text-[#5a7a95] uppercase tracking-wide">
                          Personal asignado
                        </span>
                        {personalList && (
                          <span className="text-[11px] font-semibold text-gray-400 dark:text-[#3d5a72] bg-gray-100 dark:bg-white/[0.05] px-2 py-0.5 rounded-full">
                            {personalList.length}
                          </span>
                        )}
                      </div>
                      <button
                        onClick={() => setModalProjectId(proyecto.id)}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#185FA5] text-white text-[11.5px] font-medium hover:bg-[#145089] transition-colors"
                      >
                        <IconPlus size={12} />
                        Asignar personal
                      </button>
                    </div>

                    {/* Cuerpo */}
                    <div className="p-4">
                      {isLoadingP ? (
                        <div className="flex items-center gap-2 py-4 justify-center text-gray-400 dark:text-[#3d5a72] text-[12px]">
                          <IconLoader2 size={13} className="animate-spin" /> Cargando personal...
                        </div>
                      ) : !personalList || personalList.length === 0 ? (
                        <div className="py-6 text-center">
                          <div className="w-9 h-9 mx-auto rounded-xl bg-gray-50 dark:bg-white/[0.03] border border-black/[0.06] dark:border-white/[0.06] flex items-center justify-center mb-2.5">
                            <IconHelmet size={16} className="text-gray-300 dark:text-[#2a4a62]" />
                          </div>
                          <p className="text-[12px] text-gray-400 dark:text-[#3d5a72]">
                            No hay personal asignado a este proyecto.
                          </p>
                          <button
                            onClick={() => setModalProjectId(proyecto.id)}
                            className="text-[11.5px] text-[#185FA5] dark:text-[#5ba3d9] hover:underline mt-1.5 block mx-auto"
                          >
                            Asignar el primer trabajador →
                          </button>
                        </div>
                      ) : (
                        <div className="flex flex-col gap-2">
                          {personalList.map(p => (
                            <div
                              key={p.asignacionId}
                              className="flex items-center gap-3 p-3 rounded-xl border border-black/[0.06] dark:border-white/[0.06] bg-gray-50/30 dark:bg-white/[0.01]"
                            >
                              <div className="w-8 h-8 shrink-0 rounded-full bg-blue-50 dark:bg-blue-950/40 flex items-center justify-center text-[11px] font-semibold text-blue-600 dark:text-blue-400">
                                {getInitials(p.nombres, p.apellidos)}
                              </div>

                              <div className="flex-1 min-w-0">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="text-[12px] font-semibold text-gray-700 dark:text-[#8ab4cc]">
                                    {p.apellidos}, {p.nombres}
                                  </span>
                                  {p.rolEnProyecto && (
                                    <span className="text-[10px] bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 px-1.5 py-0.5 rounded-full font-medium">
                                      {p.rolEnProyecto}
                                    </span>
                                  )}
                                </div>
                                {p.cargo && (
                                  <p className="text-[11px] text-gray-400 dark:text-[#3d5a72] mt-0.5">{p.cargo}</p>
                                )}
                                <p className="text-[10.5px] text-gray-400 dark:text-[#3d5a72] mt-0.5">
                                  DNI {p.dni}
                                </p>
                              </div>

                              <div className="text-right shrink-0">
                                <div className="flex items-center gap-1 text-[10.5px] text-gray-400 dark:text-[#3d5a72]">
                                  <IconClockHour4 size={10} />
                                  <span>Desde {fmt(p.fechaAsignacion)}</span>
                                </div>
                                <div className="flex items-center gap-1 mt-0.5 justify-end">
                                  <IconCheck size={9} className="text-green-500" />
                                  <span className="text-[10px] text-green-600 dark:text-green-400 font-medium">
                                    Asignado
                                  </span>
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Modal de asignación */}
      {modalProjectId && modalProject && (
        <AsignarPersonalModal
          proyectoId={modalProjectId}
          proyectoNombre={modalProject.nombre}
          onClose={() => setModalProjectId(null)}
          onAsignado={() => handleAsignado(modalProjectId)}
        />
      )}
    </div>
  );
}
