'use client';

import { useEffect, useState, useMemo, useCallback } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { fichasService } from '@/modules/fichas/fichas.service';
import type { AgenteItem, FichaItem, ProyectoItem } from '@/modules/fichas/fichas.types';
import {
  IconPlus,
  IconSearch,
  IconLoader2,
  IconChevronDown,
  IconCircleCheck,
  IconCircleX,
} from '@tabler/icons-react';

const PRIORITY_AGENT_IDS = [
  'dosimetria',
  'silice',
  'vibracion-cuerpo',
  'vibracion-mano-brazo',
];

const PRIORITY_AGENT_LABELS: Record<string, string> = {
  dosimetria: 'Dosimetría',
  silice: 'Sílice',
  'vibracion-cuerpo': 'Vibración Cuerpo Completo',
  'vibracion-mano-brazo': 'Vibración Mano-Brazo',
};

function formatFecha(fecha: string) {
  if (!fecha) return '—';
  const [y, m, d] = fecha.split('T')[0].split('-');
  return `${d}/${m}/${y}`;
}

function SuperaLimiteBadge({ supera }: { supera: boolean }) {
  if (supera) {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-400">
        <IconCircleX size={11} /> SÍ
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-green-50 text-green-700 dark:bg-green-950 dark:text-green-400">
      <IconCircleCheck size={11} /> NO
    </span>
  );
}

export default function FichasContent() {
  const router = useRouter();
  const [agentes, setAgentes] = useState<AgenteItem[]>([]);
  const [proyectos, setProyectos] = useState<ProyectoItem[]>([]);
  const [fichas, setFichas] = useState<FichaItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingFichas, setLoadingFichas] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [proyectoId, setProyectoId] = useState<string>('');
  const [agenteId, setAgenteId] = useState<string>('');
  const [dropdownAgentes, setDropdownAgentes] = useState(false);
  const [dropdownProyectos, setDropdownProyectos] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');

  useEffect(() => {
    Promise.all([
      fichasService.fetchAgentes().catch(() => []),
      fichasService.fetchProyectos().catch(() => []),
    ]).then(([a, p]) => {
      setAgentes(a);
      setProyectos(p);
    });
  }, []);

  const priorityAgents = useMemo(
    () => agentes.filter((a) => PRIORITY_AGENT_IDS.includes(a.id.toLowerCase()) ||
      PRIORITY_AGENT_IDS.some((pa) => a.nombre.toLowerCase().includes(pa.replace('-', ' ')))),
    [agentes]
  );

  const filteredFichas = useMemo(() => {
    if (!searchTerm.trim()) return fichas;
    const q = searchTerm.toLowerCase();
    return fichas.filter(
      (f) =>
        f.nombreEvaluado?.toLowerCase().includes(q) ||
        f.dniEvaluado?.includes(q) ||
        f.puestoEvaluado?.toLowerCase().includes(q) ||
        f.puntoMonitoreo?.toLowerCase().includes(q)
    );
  }, [fichas, searchTerm]);

  const loadFichas = useCallback(
    async (pId: string, aId: string) => {
      setLoadingFichas(true);
      setError(null);
      try {
        let data: FichaItem[];
        if (aId) {
          data = await fichasService.fetchFichasPorProyectoYAgente(pId, aId);
        } else {
          data = await fichasService.fetchFichasPorProyecto(pId);
        }
        setFichas(data);
      } catch {
        setError('Error al cargar fichas');
        setFichas([]);
      } finally {
        setLoadingFichas(false);
      }
    },
    []
  );

  useEffect(() => {
    if (!proyectoId) {
      setFichas([]);
      return;
    }
    setLoading(true);
    loadFichas(proyectoId, agenteId).finally(() => setLoading(false));
  }, [proyectoId, agenteId, loadFichas]);

  const selectedProyecto = useMemo(
    () => proyectos.find((p) => p.id === proyectoId) ?? null,
    [proyectos, proyectoId]
  );

  const selectedAgent = useMemo(
    () => agentes.find((a) => a.id === agenteId) ?? null,
    [agentes, agenteId]
  );

  return (
    <div className="max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-[18px] font-semibold text-gray-800 dark:text-[#8ab4cc]">
            Fichas de campo
          </h1>
          <p className="text-[12px] text-gray-400 dark:text-[#3d5a72] mt-0.5">
            Mediciones hygiene ocupacional por proyecto y agente
          </p>
        </div>
        <Link
          href="/fichas/nueva"
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] bg-[#185FA5] text-white hover:bg-[#145089] transition-colors font-medium"
        >
          <IconPlus size={13} /> Nueva ficha
        </Link>
      </div>

      {/* Selectores */}
      <div className="grid grid-cols-2 gap-4 mb-6">
        {/* Proyecto */}
        <div className="relative">
          <label className="block text-[11px] font-medium text-gray-500 dark:text-[#3d5a72] mb-1">
            Proyecto
          </label>
          <button
            onClick={() => {
              setDropdownProyectos(!dropdownProyectos);
              setDropdownAgentes(false);
            }}
            className="w-full flex items-center justify-between px-3 py-2 rounded-lg border border-gray-200 dark:border-white/[0.08] bg-white dark:bg-[#0e1c2f] text-[13px] text-gray-700 dark:text-[#8ab4cc] transition-colors hover:border-[#185FA5] dark:hover:border-[#5ba3d9]"
          >
            <span className={!selectedProyecto ? 'text-gray-400 dark:text-[#3d5a72]' : ''}>
              {selectedProyecto ? `[${selectedProyecto.codigo ?? ''}] ${selectedProyecto.nombre}` : 'Seleccionar proyecto...'}
            </span>
            <IconChevronDown size={14} className={`transition-transform ${dropdownProyectos ? 'rotate-180' : ''}`} />
          </button>
          {dropdownProyectos && (
            <div className="absolute z-20 w-full mt-1 bg-white dark:bg-[#0e1c2f] border border-gray-200 dark:border-white/[0.08] rounded-lg shadow-lg max-h-60 overflow-y-auto">
              {proyectos.length === 0 ? (
                <div className="px-3 py-2 text-[12px] text-gray-400">Sin proyectos</div>
              ) : (
                proyectos.map((p) => (
                  <button
                    key={p.id}
                    onClick={() => {
                      setProyectoId(p.id);
                      setAgenteId('');
                      setDropdownProyectos(false);
                    }}
                    className="w-full text-left px-3 py-2 text-[13px] hover:bg-gray-50 dark:hover:bg-white/[0.05] text-gray-700 dark:text-[#8ab4cc] transition-colors"
                  >
                    [{p.codigo ?? '—'}] {p.nombre}
                  </button>
                ))
              )}
            </div>
          )}
        </div>

        {/* Agente */}
        <div className="relative">
          <label className="block text-[11px] font-medium text-gray-500 dark:text-[#3d5a72] mb-1">
            Agente (opcional)
          </label>
          <button
            onClick={() => {
              setDropdownAgentes(!dropdownAgentes);
              setDropdownProyectos(false);
            }}
            className="w-full flex items-center justify-between px-3 py-2 rounded-lg border border-gray-200 dark:border-white/[0.08] bg-white dark:bg-[#0e1c2f] text-[13px] text-gray-700 dark:text-[#8ab4cc] transition-colors hover:border-[#185FA5] dark:hover:border-[#5ba3d9]"
          >
            <span className={!selectedAgent ? 'text-gray-400 dark:text-[#3d5a72]' : ''}>
              {selectedAgent ? selectedAgent.nombre : 'Todos los agentes...'}
            </span>
            <IconChevronDown size={14} className={`transition-transform ${dropdownAgentes ? 'rotate-180' : ''}`} />
          </button>
          {dropdownAgentes && (
            <div className="absolute z-20 w-full mt-1 bg-white dark:bg-[#0e1c2f] border border-gray-200 dark:border-white/[0.08] rounded-lg shadow-lg max-h-60 overflow-y-auto">
              <button
                onClick={() => { setAgenteId(''); setDropdownAgentes(false); }}
                className="w-full text-left px-3 py-2 text-[13px] hover:bg-gray-50 dark:hover:bg-white/[0.05] text-gray-700 dark:text-[#8ab4cc] border-b border-gray-100 dark:border-white/[0.05]"
              >
                Todos los agentes
              </button>
              {agentes.map((a) => (
                <button
                  key={a.id}
                  onClick={() => { setAgenteId(a.id); setDropdownAgentes(false); }}
                  className="w-full text-left px-3 py-2 text-[13px] hover:bg-gray-50 dark:hover:bg-white/[0.05] text-gray-700 dark:text-[#8ab4cc] transition-colors"
                >
                  {a.nombre}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Priority agents cards */}
      {proyectoId && priorityAgents.length > 0 && (
        <div className="grid grid-cols-4 gap-3 mb-6">
          {priorityAgents.map((agente) => {
            const isActive = agenteId === agente.id;
            return (
              <button
                key={agente.id}
                onClick={() => setAgenteId(isActive ? '' : agente.id)}
                className={`
                  p-3 rounded-xl border text-left transition-all
                  ${isActive
                    ? 'border-[#185FA5] dark:border-[#5ba3d9] bg-blue-50 dark:bg-blue-950/30'
                    : 'border-gray-200 dark:border-white/[0.08] bg-white dark:bg-[#0e1c2f] hover:border-[#185FA5]/50 dark:hover:border-[#5ba3d9]'}
                `}
              >
                <p className="text-[12px] font-semibold text-gray-800 dark:text-[#8ab4cc] leading-tight">
                  {agente.nombre}
                </p>
                {agente.descripcion && (
                  <p className="text-[10px] text-gray-400 dark:text-[#3d5a72] mt-0.5 line-clamp-2">
                    {agente.descripcion}
                  </p>
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* Search & Table */}
      {proyectoId ? (
        <>
          {/* Search */}
          <div className="flex items-center gap-2 mb-4">
            <div className="relative flex-1">
              <IconSearch size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                placeholder="Buscar por nombre, DNI, puesto o punto de monitoreo..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-9 pr-3 py-2 rounded-lg border border-gray-200 dark:border-white/[0.08] bg-white dark:bg-[#0e1c2f] text-[13px] text-gray-700 dark:text-[#8ab4cc] placeholder:text-gray-400 dark:placeholder:text-[#3d5a72] focus:outline-none focus:border-[#185FA5] dark:focus:border-[#5ba3d9] transition-colors"
              />
            </div>
          </div>

          {/* Table */}
          {loadingFichas ? (
            <div className="flex items-center justify-center py-12">
              <IconLoader2 size={24} className="animate-spin text-[#185FA5]" />
            </div>
          ) : error ? (
            <div className="text-center py-12 text-red-600 dark:text-red-400 text-[13px]">{error}</div>
          ) : filteredFichas.length === 0 ? (
            <div className="text-center py-12 text-gray-400 dark:text-[#3d5a72] text-[13px]">
              No hay fichas para este proyecto{agenteId ? ' y agente' : ''}.
            </div>
          ) : (
            <div className="bg-white dark:bg-[#0e1c2f] rounded-xl border border-gray-200 dark:border-white/[0.08] overflow-hidden">
              <table className="w-full text-[13px]">
                <thead>
                  <tr className="border-b border-gray-100 dark:border-white/[0.05] bg-gray-50 dark:bg-[#0a1520]">
                    <th className="px-4 py-2.5 text-left text-[11px] font-medium text-gray-500 dark:text-[#3d5a72]">Fecha</th>
                    <th className="px-4 py-2.5 text-left text-[11px] font-medium text-gray-500 dark:text-[#3d5a72]">Evaluado</th>
                    <th className="px-4 py-2.5 text-left text-[11px] font-medium text-gray-500 dark:text-[#3d5a72]">Puesto</th>
                    <th className="px-4 py-2.5 text-left text-[11px] font-medium text-gray-500 dark:text-[#3d5a72]">Agente</th>
                    <th className="px-4 py-2.5 text-right text-[11px] font-medium text-gray-500 dark:text-[#3d5a72]">TWA</th>
                    <th className="px-4 py-2.5 text-right text-[11px] font-medium text-gray-500 dark:text-[#3d5a72]">Pico</th>
                    <th className="px-4 py-2.5 text-center text-[11px] font-medium text-gray-500 dark:text-[#3d5a72]">Supera</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredFichas.map((f) => (
                    <tr
                      key={f.id}
                      onClick={() => router.push(`/fichas/${f.id}`)}
                      className="border-b border-gray-100 dark:border-white/[0.05] hover:bg-blue-50 dark:hover:bg-blue-950/20 cursor-pointer transition-colors"
                    >
                      <td className="px-4 py-2.5 text-gray-700 dark:text-[#8ab4cc]">{formatFecha(f.fechaCampo)}</td>
                      <td className="px-4 py-2.5">
                        <span className="font-medium text-gray-800 dark:text-[#8ab4cc]">{f.nombreEvaluado}</span>
                        <span className="ml-2 text-[11px] text-gray-400">({f.dniEvaluado})</span>
                      </td>
                      <td className="px-4 py-2.5 text-gray-600 dark:text-[#6a9bbf]">{f.puestoEvaluado ?? '—'}</td>
                      <td className="px-4 py-2.5 text-gray-600 dark:text-[#6a9bbf]">{f.agenteNombre ?? f.agenteId}</td>
                      <td className="px-4 py-2.5 text-right font-mono text-gray-700 dark:text-[#8ab4cc]">
                        {f.valorTwa ?? '—'}
                        {f.valorTwa ? ` ${f.unidad}` : ''}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-gray-700 dark:text-[#8ab4cc]">
                        {f.valorPico ?? '—'}
                        {f.valorPico ? ` ${f.unidad}` : ''}
                      </td>
                      <td className="px-4 py-2.5 text-center">
                        <SuperaLimiteBadge supera={f.superaLimite} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      ) : (
        <div className="text-center py-16">
          <p className="text-[13px] text-gray-400 dark:text-[#3d5a72]">
            Seleccione un proyecto para ver sus fichas de campo.
          </p>
        </div>
      )}
    </div>
  );
}