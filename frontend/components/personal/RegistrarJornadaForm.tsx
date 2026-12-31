'use client';

import { useState, useEffect } from 'react';
import { IconLoader2, IconCircleCheck, IconHelmet, IconAlertTriangle } from '@tabler/icons-react';
import { apiFetch, ApiError } from '@/lib/api';
import type { CreateJornadaCampoPayload } from '@/modules/personal/types';

interface Proyecto {
  id: string;
  nombre: string;
  codigo: string | null;
  fechaInicio: string;
  fechaFin: string;
}

interface RegistrarJornadaFormProps {
  personalId: string;
  token?: string;
  onJornadaRegistrada: () => void;
}

function hoy(): string {
  return new Date().toISOString().split('T')[0];
}

function diasEnRango(inicio: string, fin: string): string[] {
  const dias: string[] = [];
  const d = new Date(inicio + 'T00:00:00');
  const last = new Date(fin + 'T00:00:00');
  while (d <= last) {
    dias.push(d.toISOString().split('T')[0]);
    d.setDate(d.getDate() + 1);
  }
  return dias;
}

export default function RegistrarJornadaForm({ personalId, token, onJornadaRegistrada }: RegistrarJornadaFormProps) {
  const [proyectos, setProyectos] = useState<Proyecto[]>([]);
  const [cargando, setCargando] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const [progreso, setProgreso] = useState<{ actual: number; total: number } | null>(null);
  const [resultado, setResultado] = useState<{ registradas: number } | null>(null);
  const [error, setError] = useState('');

  const [proyectoId, setProyectoId] = useState('');
  const [fechaInicio, setFechaInicio] = useState(hoy());
  const [fechaFin, setFechaFin] = useState(hoy());
  const [horasJornada, setHorasJornada] = useState<8 | 10 | 12>(12);
  const [generaDescanso, setGeneraDescanso] = useState(true);
  const [notas, setNotas] = useState('');

  useEffect(() => {
    apiFetch<Proyecto[]>('/proyectos', { token })
      .then((data) => {
        setProyectos(Array.isArray(data) ? data : []);
        if (Array.isArray(data) && data.length > 0) setProyectoId(data[0].id);
      })
      .catch(() => setProyectos([]))
      .finally(() => setCargando(false));
  }, [token]);

  const totalDias = fechaInicio && fechaFin && fechaFin >= fechaInicio
    ? diasEnRango(fechaInicio, fechaFin).length
    : 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!proyectoId || !fechaInicio || !fechaFin || fechaFin < fechaInicio) return;

    const dias = diasEnRango(fechaInicio, fechaFin);
    setGuardando(true);
    setError('');
    setResultado(null);
    setProgreso({ actual: 0, total: dias.length });

    try {
      await apiFetch(`/personal/${personalId}/jornadas/${proyectoId}`, { method: 'DELETE', token });
    } catch {
      // Si no había jornadas previas, ignorar el error
    }

    let registradas = 0;

    for (let i = 0; i < dias.length; i++) {
      setProgreso({ actual: i + 1, total: dias.length });
      const payload: CreateJornadaCampoPayload = {
        personalId,
        proyectoId,
        fecha: dias[i],
        horasJornada,
        generaDescanso,
        notas: notas.trim() || undefined,
      };
      try {
        await apiFetch('/jornadas-campo', { method: 'POST', token, body: payload });
        registradas++;
      } catch (err) {
        setError(err instanceof ApiError ? err.message : 'Error al registrar jornadas.');
        break;
      }
    }

    setGuardando(false);
    setProgreso(null);
    if (registradas > 0) {
      setResultado({ registradas });
      onJornadaRegistrada();
      setNotas('');
      setTimeout(() => setResultado(null), 5000);
    }
  };

  return (
    <div className="rounded-xl border border-black/[0.06] dark:border-white/[0.06] bg-white dark:bg-project-panel overflow-hidden">
      <div className="px-5 py-3.5 border-b border-black/[0.04] dark:border-white/[0.04] flex items-center gap-2">
        <IconHelmet size={15} className="text-yellow-500" />
        <h3 className="text-[13px] font-semibold text-gray-700 dark:text-project-label">
          Registrar jornadas de campo
        </h3>
      </div>

      <form onSubmit={handleSubmit} className="px-5 py-4 space-y-4">
        {/* Proyecto */}
        <div>
          <label className="block text-[11px] font-medium text-gray-500 dark:text-[#5a8ca8] mb-1">
            Proyecto
          </label>
          {cargando ? (
            <div className="h-8 bg-gray-100 dark:bg-white/[0.04] rounded-lg animate-pulse" />
          ) : (
            <select
              value={proyectoId}
              onChange={(e) => setProyectoId(e.target.value)}
              required
              className="w-full h-8 px-2.5 rounded-lg border border-black/[0.08] dark:border-white/[0.08] bg-transparent text-[12px] text-gray-700 dark:text-project-label focus:outline-none focus:ring-1 focus:ring-project"
            >
              <option value="">— Selecciona un proyecto —</option>
              {proyectos.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.codigo ? `[${p.codigo}] ` : ''}{p.nombre}
                </option>
              ))}
            </select>
          )}
        </div>

        {/* Rango de fechas */}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] font-medium text-gray-500 dark:text-[#5a8ca8] mb-1">
              Fecha inicio
            </label>
            <input
              type="date"
              value={fechaInicio}
              onChange={(e) => {
                setFechaInicio(e.target.value);
                if (e.target.value > fechaFin) setFechaFin(e.target.value);
              }}
              required
              className="w-full h-8 px-2.5 rounded-lg border border-black/[0.08] dark:border-white/[0.08] bg-transparent text-[12px] text-gray-700 dark:text-project-label focus:outline-none focus:ring-1 focus:ring-project"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-gray-500 dark:text-[#5a8ca8] mb-1">
              Fecha fin
            </label>
            <input
              type="date"
              value={fechaFin}
              min={fechaInicio}
              onChange={(e) => setFechaFin(e.target.value)}
              required
              className="w-full h-8 px-2.5 rounded-lg border border-black/[0.08] dark:border-white/[0.08] bg-transparent text-[12px] text-gray-700 dark:text-project-label focus:outline-none focus:ring-1 focus:ring-project"
            />
          </div>
        </div>

        {/* Indicador de días */}
        {totalDias > 0 && (
          <p className="text-[11px] text-project">
            {totalDias === 1 ? '1 jornada a registrar' : `${totalDias} jornadas a registrar`}
          </p>
        )}

        {/* Horas jornada */}
        <div>
          <label className="block text-[11px] font-medium text-gray-500 dark:text-[#5a8ca8] mb-1">
            Horas de jornada
          </label>
          <select
            value={horasJornada}
            onChange={(e) => setHorasJornada(Number(e.target.value) as 8 | 10 | 12)}
            className="w-full h-8 px-2.5 rounded-lg border border-black/[0.08] dark:border-white/[0.08] bg-transparent text-[12px] text-gray-700 dark:text-project-label focus:outline-none focus:ring-1 focus:ring-project"
          >
            <option value={8}>8 horas</option>
            <option value={10}>10 horas</option>
            <option value={12}>12 horas (genera 0.5 día descanso)</option>
          </select>
        </div>

        {/* Genera descanso */}
        <label className="flex items-center gap-2.5 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={generaDescanso}
            onChange={(e) => setGeneraDescanso(e.target.checked)}
            className="w-3.5 h-3.5 rounded border-gray-300 text-project focus:ring-project"
          />
          <span className="text-[12px] text-gray-600 dark:text-project-label">
            Genera descanso (0.5 días por jornada de 12h)
          </span>
        </label>

        {/* Notas */}
        <div>
          <label className="block text-[11px] font-medium text-gray-500 dark:text-[#5a8ca8] mb-1">
            Notas <span className="font-normal">(opcional)</span>
          </label>
          <textarea
            value={notas}
            onChange={(e) => setNotas(e.target.value)}
            rows={2}
            placeholder="Observaciones aplicables a todas las jornadas..."
            className="w-full px-2.5 py-1.5 rounded-lg border border-black/[0.08] dark:border-white/[0.08] bg-transparent text-[12px] text-gray-700 dark:text-project-label resize-none focus:outline-none focus:ring-1 focus:ring-project placeholder:text-gray-300 dark:placeholder:text-[#1e3a50]"
          />
        </div>

        {/* Progreso */}
        {guardando && progreso && (
          <div className="space-y-1.5">
            <div className="flex justify-between text-[10px] text-gray-400 dark:text-project-muted">
              <span>Registrando jornadas...</span>
              <span>{progreso.actual} / {progreso.total}</span>
            </div>
            <div className="h-1.5 bg-gray-100 dark:bg-white/[0.06] rounded-full overflow-hidden">
              <div
                className="h-full bg-project rounded-full transition-all duration-300"
                style={{ width: `${(progreso.actual / progreso.total) * 100}%` }}
              />
            </div>
          </div>
        )}

        {/* Error */}
        {error && (
          <p className="flex items-center gap-1.5 text-[11px] text-red-600 dark:text-red-400">
            <IconAlertTriangle size={12} /> {error}
          </p>
        )}

        {/* Resultado */}
        {resultado && !guardando && (
          <p className="flex items-center gap-1.5 text-[11px] text-green-600 dark:text-green-400">
            <IconCircleCheck size={13} />
            {resultado.registradas} jornada{resultado.registradas !== 1 ? 's' : ''} guardada{resultado.registradas !== 1 ? 's' : ''}
          </p>
        )}

        <button
          type="submit"
          disabled={guardando || !proyectoId || totalDias === 0}
          className="w-full h-8 rounded-lg bg-project hover:bg-project-hover disabled:opacity-50 disabled:cursor-not-allowed text-on-project text-[12px] font-semibold transition-colors flex items-center justify-center gap-1.5"
        >
          {guardando ? <IconLoader2 size={13} className="animate-spin" /> : null}
          {guardando
            ? `Registrando ${progreso?.actual ?? 0} de ${progreso?.total ?? totalDias}...`
            : totalDias <= 1
              ? 'Registrar jornada'
              : `Registrar ${totalDias} jornadas`}
        </button>
      </form>
    </div>
  );
}
