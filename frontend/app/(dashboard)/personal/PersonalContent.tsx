'use client';

import { useEffect, useMemo, useState, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { authService } from '@/modules/auth/services/auth.service';
import { fetchPersonalList, fetchSedes } from '@/modules/personal/api';
import type { DisponibilidadPersonal, PersonalItem, SedeMinera } from '@/modules/personal/types';
import { 
  IconCircleCheckFilled, IconHelmet, IconDesk, IconMoon, 
  IconBeach, IconFileDescription, IconSearch, IconX,
  IconGridDots, IconListDetails, IconMapPin, IconCalendar,
  IconBriefcase, IconIdBadge, IconChevronRight, IconFilterX
} from '@tabler/icons-react';

import './personal.css';

// ─── Cache utilities ─────────────────────────────────────────────
const CACHE_KEYS = {
  allWorkers: 'personal_all_workers',
  sedes: 'personal_sedes',
} as const;

const getFromCache = <T,>(key: string): T | null => {
  try {
    const data = localStorage.getItem(key);
    return data ? JSON.parse(data) : null;
  } catch {
    return null;
  }
};

const saveToCache = <T,>(key: string, data: T): void => {
  try {
    localStorage.setItem(key, JSON.stringify(data));
  } catch {
    console.warn(`Failed to save cache for key: ${key}`);
  }
};

const disponibilidadOptions: Array<{ value: string; label: string }> = [
  { value: '', label: 'Todas' },
  { value: 'disponible', label: 'Disponible' },
  { value: 'asignado', label: 'Asignado a Proyecto' },
  { value: 'gabinete', label: 'Gabinete' },
  { value: 'descanso', label: 'Descanso' },
  { value: 'vacaciones', label: 'Vacaciones' },
  { value: 'ausente', label: 'Ausente/Permiso' },
  { value: 'inactivo', label: 'Inactivo' },
];

// Configuration for colors and icons based on the state
const STATE_CONFIG: Record<string, { label: string, color: string, bg: string, glow: string, icon: any }> = {
  disponible: { label: 'Disponible', color: '#16a34a', bg: 'rgba(22,163,74,0.1)', glow: 'rgba(22,163,74,0.2)', icon: IconCircleCheckFilled },
  asignado:   { label: 'Asignado',   color: '#ca8a04', bg: 'rgba(202,138,4,0.1)', glow: 'rgba(202,138,4,0.2)', icon: IconHelmet },
  gabinete:   { label: 'Gabinete',   color: '#2563eb', bg: 'rgba(37,99,235,0.1)', glow: 'rgba(37,99,235,0.2)', icon: IconDesk },
  descanso:   { label: 'Descanso',   color: '#0ea5e9', bg: 'rgba(14,165,233,0.1)', glow: 'rgba(14,165,233,0.2)', icon: IconMoon },
  vacaciones: { label: 'Vacaciones', color: '#ea580c', bg: 'rgba(234,88,12,0.1)', glow: 'rgba(234,88,12,0.2)', icon: IconBeach },
  ausente:    { label: 'Ausente',    color: '#64748b', bg: 'rgba(100,116,139,0.1)', glow: 'rgba(100,116,139,0.2)', icon: IconFileDescription },
  inactivo:   { label: 'Inactivo',   color: '#94a3b8', bg: 'rgba(148,163,184,0.1)', glow: 'rgba(148,163,184,0.2)', icon: IconX },
};

export default function PersonalContent() {
  const router = useRouter();

  // Track if sedes have been loaded
  const sedesLoadedRef = useRef(false);

  // ── Since SSR is disabled (dynamic import), we can safely read localStorage ──
  // This eliminates hydration mismatches AND the "flash of zeros" problem
  const [allWorkersStats, setAllWorkersStats] = useState<PersonalItem[]>(
    () => getFromCache<PersonalItem[]>(CACHE_KEYS.allWorkers) ?? []
  );
  const [personal, setPersonal] = useState<PersonalItem[]>(
    () => getFromCache<PersonalItem[]>(CACHE_KEYS.allWorkers) ?? []
  );
  const [sedes, setSedes] = useState<SedeMinera[]>(
    () => getFromCache<SedeMinera[]>(CACHE_KEYS.sedes) ?? []
  );

  const [disponibilidad, setDisponibilidad] = useState('');
  const [sedeId, setSedeId] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [viewMode, setViewMode] = useState<'cards' | 'table'>('cards');

  // If we have cached data, no need to show loading
  const [loading, setLoading] = useState<boolean>(() => {
    const cached = getFromCache<PersonalItem[]>(CACHE_KEYS.allWorkers);
    return !cached || cached.length === 0;
  });
  const [error, setError] = useState('');

  const token = authService.getToken();

  const sedeLabel = useMemo(() => {
    if (!sedeId) return 'Todas las sedes';
    return sedes.find((s) => s.id === sedeId)?.nombre ?? 'Seleccionada';
  }, [sedeId, sedes]);

  // Check authentication on mount
  useEffect(() => {
    if (!authService.isAuthenticated()) {
      router.replace('/login');
    }
  }, [router]);

  // Fetch fresh data from API (background refresh)
  useEffect(() => {
    if (!authService.isAuthenticated()) return;

    async function loadData() {
      try {
        if (!sedesLoadedRef.current) {
          const sedesData = await fetchSedes(token);
          setSedes(sedesData);
          saveToCache(CACHE_KEYS.sedes, sedesData);
          sedesLoadedRef.current = true;
        }

        const personalData = await fetchPersonalList(token, {
          disponibilidad: disponibilidad as DisponibilidadPersonal | undefined,
          sedeId: sedeId || undefined,
        });
        setPersonal(personalData);

        if (!disponibilidad && !sedeId) {
          setAllWorkersStats(personalData);
          saveToCache(CACHE_KEYS.allWorkers, personalData);
        }
      } catch (err) {
        console.error('Error loading data:', err);
        setError(err instanceof Error ? err.message : 'Error al cargar los datos');
      } finally {
        setLoading(false);
      }
    }

    loadData();
  }, [token, disponibilidad, sedeId]);

  // Local filtering by search term
  const displayedWorkers = useMemo(() => {
    if (!searchTerm.trim()) return personal;
    const q = searchTerm.toLowerCase();
    return personal.filter(w => 
      (w.nombres?.toLowerCase().includes(q)) || 
      (w.apellidos?.toLowerCase().includes(q)) || 
      (w.cargo?.toLowerCase().includes(q)) ||
      (w.dni?.toLowerCase().includes(q))
    );
  }, [personal, searchTerm]);

  // Compute stats globally
  const countByState = useMemo(() => {
    const counts: Record<string, number> = {
      disponible: 0, asignado: 0, gabinete: 0, descanso: 0, vacaciones: 0, ausente: 0, inactivo: 0
    };
    allWorkersStats.forEach(w => {
      if (counts[w.disponibilidad] !== undefined) {
        counts[w.disponibilidad]++;
      }
    });
    return counts;
  }, [allWorkersStats]);

  const handleClearFilters = () => {
    setDisponibilidad('');
    setSedeId('');
    setSearchTerm('');
  };

  const getInitials = (nombres: string = '', apellidos: string = '') => {
    return `${nombres.charAt(0)}${apellidos.charAt(0)}`.toUpperCase();
  };

  return (
    <div className="premium-personal-page">
      {/* Header */}
      <header className="page-header">
        <div className="header-left">
          <h1 className="page-title">
            <IconCircleCheckFilled size={28} className="title-icon" />
            Disponibilidad del Personal
          </h1>
          <p className="page-subtitle">HU-06 · Vista en tiempo real del estado de cada monitorista</p>
        </div>
      </header>

      {/* Stats Grid */}
      <section className="stats-grid">
        {['disponible', 'asignado', 'gabinete', 'descanso', 'vacaciones', 'ausente'].map((stateKey) => {
          const cfg = STATE_CONFIG[stateKey];
          const isActive = disponibilidad === stateKey;
          const IconComp = cfg.icon;
          return (
            <div 
              key={stateKey}
              className={`stat-card ${isActive ? 'active-filter' : ''} ${stateKey === 'disponible' ? 'stat-disponible' : ''}`}
              onClick={() => setDisponibilidad(isActive ? '' : stateKey)}
              style={{ '--c': cfg.color } as React.CSSProperties}
            >
              <div className="stat-icon" style={{ background: cfg.bg, color: cfg.color }}>
                <IconComp size={22} />
              </div>
              <div className="stat-info">
                <span className="stat-count" style={{ color: cfg.color }}>{countByState[stateKey] || 0}</span>
                <span className="stat-label">{cfg.label}</span>
              </div>
              {stateKey === 'disponible' && <div className="stat-pulse"></div>}
            </div>
          );
        })}
      </section>

      {/* Filters Bar */}
      <section className="filters-bar">
        <div className="search-box">
          <IconSearch size={18} />
          <input
            type="text"
            placeholder="Buscar por nombre, cargo o DNI..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
          {searchTerm && (
            <button className="clear-search" onClick={() => setSearchTerm('')}>
              <IconX size={16} />
            </button>
          )}
        </div>

        <div className="filter-group">
          <div className="filter-select-wrapper">
            <IconFilterX size={16} className="filter-icon" />
            <select
              value={disponibilidad}
              onChange={(e) => setDisponibilidad(e.target.value)}
              className="filter-select"
            >
              {disponibilidadOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="filter-group">
          <div className="filter-select-wrapper">
            <IconMapPin size={16} className="filter-icon" />
            <select
              value={sedeId}
              onChange={(e) => setSedeId(e.target.value)}
              className="filter-select"
            >
              <option value="">Todas las sedes</option>
              {sedes.map((s) => (
                <option key={s.id} value={s.id}>{s.nombre}</option>
              ))}
            </select>
          </div>
        </div>

        <button className="btn-ghost" onClick={handleClearFilters}>
          Limpiar filtros
        </button>

        <div className="view-toggle">
          <button 
            className={`view-btn ${viewMode === 'cards' ? 'active' : ''}`}
            onClick={() => setViewMode('cards')}
            title="Vista tarjetas"
          >
            <IconGridDots size={20} />
          </button>
          <button 
            className={`view-btn ${viewMode === 'table' ? 'active' : ''}`}
            onClick={() => setViewMode('table')}
            title="Vista tabla"
          >
            <IconListDetails size={20} />
          </button>
        </div>
      </section>

      {/* Results Info */}
      <div className="results-info">
        {loading ? (
          <span>Cargando personal...</span>
        ) : (
          <span>Mostrando {displayedWorkers.length} trabajador(es) de {allWorkersStats.length} en total</span>
        )}
      </div>

      {error && <div className="state-error">{error}</div>}

      {/* Empty State */}
      {!loading && !error && displayedWorkers.length === 0 && (
        <div className="state-empty">
          <IconSearch size={48} opacity={0.3} />
          <h3>Sin resultados</h3>
          <p>No se encontraron datos para mostrar.</p>
          <button className="btn-ghost mt-4" onClick={handleClearFilters}>Recargar</button>
        </div>
      )}

      {/* Content Area */}
      {!loading && !error && displayedWorkers.length > 0 && (
        <>
          {viewMode === 'cards' ? (
            <section className="workers-grid">
              {displayedWorkers.map((w) => {
                const cfg = STATE_CONFIG[w.disponibilidad] || STATE_CONFIG.inactivo;
                const IconComp = cfg.icon;
                return (
                  <div 
                    key={w.id} 
                    className="worker-card"
                    style={{ '--card-color': cfg.color, '--card-bg': cfg.bg } as React.CSSProperties}
                  >
                    <div className="card-header">
                      <div className="card-avatar" style={{ background: cfg.bg, color: cfg.color, borderColor: cfg.color }}>
                        {getInitials(w.nombres, w.apellidos)}
                      </div>
                      <div>
                        <div className="card-name">{w.nombres} {w.apellidos}</div>
                        <div className="card-cargo">{w.cargo || 'Sin cargo'}</div>
                      </div>
                    </div>
                    <div className="card-body">
                      <div className="card-row">
                        <span className="badge" style={{ background: cfg.bg, color: cfg.color, borderColor: `${cfg.color}40` }}>
                          <IconComp size={14} /> {cfg.label}
                        </span>
                      </div>
                      {w.sedeNombre && (
                        <div className="card-row">
                          <IconMapPin size={16} />
                          <span><strong>{w.sedeNombre}</strong></span>
                        </div>
                      )}
                      {w.fechaRetornoEstimada && (
                        <div className="card-row">
                          <IconCalendar size={16} />
                          <span>Retorno: <strong>{w.fechaRetornoEstimada}</strong></span>
                        </div>
                      )}
                    </div>
                    <div className="card-footer">
                      <span className="card-dni">DNI {w.dni || '—'}</span>
                      <IconChevronRight size={16} color="var(--text-muted)" />
                    </div>
                  </div>
                );
              })}
            </section>
          ) : (
            <section className="workers-table-wrapper">
              <table className="workers-table">
                <thead>
                  <tr>
                    <th>Trabajador</th>
                    <th>Cargo</th>
                    <th>Estado</th>
                    <th>Sede</th>
                    <th>Retorno estimado</th>
                  </tr>
                </thead>
                <tbody>
                  {displayedWorkers.map((w) => {
                    const cfg = STATE_CONFIG[w.disponibilidad] || STATE_CONFIG.inactivo;
                    const IconComp = cfg.icon;
                    return (
                      <tr key={w.id}>
                        <td>
                          <div className="table-worker-info">
                            <div className="table-avatar" style={{ background: cfg.bg, color: cfg.color, borderColor: cfg.color }}>
                              {getInitials(w.nombres, w.apellidos)}
                            </div>
                            <div>
                              <div className="table-name">{w.nombres} {w.apellidos}</div>
                              <div className="table-dni">DNI {w.dni || '—'}</div>
                            </div>
                          </div>
                        </td>
                        <td>{w.cargo || 'Sin cargo'}</td>
                        <td>
                          <span className="badge" style={{ background: cfg.bg, color: cfg.color, borderColor: `${cfg.color}40` }}>
                            <IconComp size={14} /> {cfg.label}
                          </span>
                        </td>
                        <td className="table-sede">
                          {w.sedeNombre ? (
                            <><IconMapPin size={14} style={{ color: cfg.color, marginRight: '5px', display: 'inline' }} />{w.sedeNombre}</>
                          ) : (
                            <span className="table-empty-cell">—</span>
                          )}
                        </td>
                        <td>
                          {w.fechaRetornoEstimada ? w.fechaRetornoEstimada : <span className="table-empty-cell">—</span>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </section>
          )}
        </>
      )}
    </div>
  );
}
