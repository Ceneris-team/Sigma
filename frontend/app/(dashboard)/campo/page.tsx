'use client';

import { useState, useEffect, useCallback, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { apiFetch } from '@/lib/api';

interface Agente {
  id: string;
  nombre: string;
  descripcion: string | null;
}

interface Equipo {
  id: string;
  numeroSerie: string;
  marca: string;
  modelo: string;
  estadoCalibracion: string;
  fechaProximaCalibracion: string | null;
}

interface Proyecto {
  id: string;
  codigo: string | null;
  nombre: string;
}

interface PersonalResult {
  id: string;
  dni: string;
  nombres: string;
  apellidos: string;
  cargo: string | null;
}

function subscribeOnlineStatus(onStoreChange: () => void) {
  window.addEventListener('online', onStoreChange);
  window.addEventListener('offline', onStoreChange);
  return () => {
    window.removeEventListener('online', onStoreChange);
    window.removeEventListener('offline', onStoreChange);
  };
}

function getOnlineSnapshot() {
  return navigator.onLine;
}

const ESTADO_CALIBRACION_LABEL: Record<string, { label: string; color: string }> = {
  vigente: { label: 'VIGENTE', color: 'text-green-600' },
  por_vencer: { label: 'POR VENCER', color: 'text-yellow-600' },
  vencida: { label: 'VENCIDA', color: 'text-red-600' },
  sin_certificado: { label: 'SIN CERTIFICADO', color: 'text-gray-500' },
};

export default function CampoPage() {
  const [agentes, setAgentes] = useState<Agente[]>([]);
  const [equipos, setEquipos] = useState<Equipo[]>([]);
  const [proyectos, setProyectos] = useState<Proyecto[]>([]);
  const online = useSyncExternalStore(subscribeOnlineStatus, getOnlineSnapshot, () => true);
  const mounted = useSyncExternalStore(() => () => {}, () => true, () => false);
  const [guardando, setGuardando] = useState(false);
  const [exito, setExito] = useState(false);

  // Form state
  const [agenteId, setAgenteId] = useState('');
  const [proyectoId, setProyectoId] = useState('');
  const [equipoId, setEquipoId] = useState('');
  const [equipoSeleccionado, setEquipoSeleccionado] = useState<Equipo | null>(null);

  const [dniEvaluado, setDniEvaluado] = useState('');
  const [nombreEvaluado, setNombreEvaluado] = useState('');
  const [puestoEvaluado, setPuestoEvaluado] = useState('');
  const [areaEvaluado, setAreaEvaluado] = useState('');
  const [personalId, setPersonalId] = useState('');
  const [buscandoPersonal, setBuscandoPersonal] = useState(false);

  const [horaInicio, setHoraInicio] = useState('');
  const [horaFin, setHoraFin] = useState('');
  const [valorMin, setValorMin] = useState('');
  const [valorMax, setValorMax] = useState('');
  const [valorPico, setValorPico] = useState('');
  const [valorTwa, setValorTwa] = useState('');
  const [unidad] = useState('dB(A)');
  const [puntoMonitoreo, setPuntoMonitoreo] = useState('');
  const [notasCampo, setNotasCampo] = useState('');

  useEffect(() => {
    apiFetch<Agente[]>('/monitoreo/agentes').then(setAgentes).catch(() => {});
    apiFetch<Equipo[]>('/monitoreo/equipos').then(setEquipos).catch(() => {});
    apiFetch<Proyecto[]>('/monitoreo/proyectos').then(setProyectos).catch(() => {});
  }, []);

  const buscarPersonal = useCallback(async () => {
    if (!dniEvaluado || dniEvaluado.length < 6) return;
    setBuscandoPersonal(true);
    try {
      const p = await apiFetch<PersonalResult>(`/monitoreo/personal/${dniEvaluado}`);
      setNombreEvaluado(`${p.nombres} ${p.apellidos}`);
      setPuestoEvaluado(p.cargo ?? '');
      setPersonalId(p.id);
    } catch {
      setNombreEvaluado('');
      setPuestoEvaluado('');
      setPersonalId('');
    } finally {
      setBuscandoPersonal(false);
    }
  }, [dniEvaluado]);

  const handleEquipoChange = (id: string) => {
    setEquipoId(id);
    const eq = equipos.find(e => e.id === id) ?? null;
    setEquipoSeleccionado(eq);
  };

  const guardarLocal = (ficha: Record<string, unknown>) => {
    const pendientes = JSON.parse(localStorage.getItem('fichas_pendientes') ?? '[]');
    pendientes.push(ficha);
    localStorage.setItem('fichas_pendientes', JSON.stringify(pendientes));
  };

  const sincronizarPendientes = async () => {
    const pendientes = JSON.parse(localStorage.getItem('fichas_pendientes') ?? '[]');
    if (!pendientes.length) return;
    try {
      await apiFetch('/monitoreo/fichas/sync', {
        method: 'POST',
        body: { fichas: pendientes },
      });
      localStorage.removeItem('fichas_pendientes');
    } catch { /* retry later */ }
  };

  useEffect(() => {
    if (online) {
      sincronizarPendientes();
    }
     
  }, [online]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setGuardando(true);
    setExito(false);

    const ficha = {
      proyectoId,
      personalId,
      equipoId,
      agenteId,
      fechaCampo: new Date().toISOString().split('T')[0],
      horaInicio,
      horaFin,
      dniEvaluado,
      nombreEvaluado,
      puestoEvaluado: puestoEvaluado || undefined,
      areaEvaluado: areaEvaluado || undefined,
      valorMin: valorMin ? Number(valorMin) : undefined,
      valorMax: valorMax ? Number(valorMax) : undefined,
      valorPico: valorPico ? Number(valorPico) : undefined,
      valorTwa: valorTwa ? Number(valorTwa) : undefined,
      unidad,
      puntoMonitoreo: puntoMonitoreo || undefined,
      notasCampo: notasCampo || undefined,
      pendienteOffline: !online,
    };

    if (!online) {
      guardarLocal(ficha);
      setExito(true);
      setGuardando(false);
      resetForm();
      return;
    }

    try {
      await apiFetch('/monitoreo/fichas', { method: 'POST', body: ficha });
      setExito(true);
      resetForm();
    } catch { /* error */ }
    setGuardando(false);
  };

  const resetForm = () => {
    setDniEvaluado('');
    setNombreEvaluado('');
    setPuestoEvaluado('');
    setAreaEvaluado('');
    setPersonalId('');
    setHoraInicio('');
    setHoraFin('');
    setValorMin('');
    setValorMax('');
    setValorPico('');
    setValorTwa('');
    setPuntoMonitoreo('');
    setNotasCampo('');
    setTimeout(() => setExito(false), 5000);
  };

  const calibracion = equipoSeleccionado
    ? ESTADO_CALIBRACION_LABEL[equipoSeleccionado.estadoCalibracion] ?? { label: equipoSeleccionado.estadoCalibracion, color: 'text-gray-500' }
    : null;

  return (
    <div className="max-w-3xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-xl font-bold text-gray-800 dark:text-white">Registro de Monitoreo</h1>
        <div className="flex items-center gap-2">
          <Link
            href="/campo/carga-data"
            className="text-xs font-medium px-3 py-1 rounded-full border border-blue-200 text-blue-700 bg-blue-50 dark:border-cyan-700/50 dark:text-cyan-300 dark:bg-cyan-900/20 hover:bg-blue-100 dark:hover:bg-cyan-900/30"
          >
            Cargar data de equipo
          </Link>
          {mounted ? (
            <span className={`text-xs font-medium px-3 py-1 rounded-full ${online ? 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400' : 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-400'}`}>
              ● {online ? 'MODO ONLINE - Sincronizado' : 'MODO OFFLINE - Guardado local'}
            </span>
          ) : (
            <span className="text-xs font-medium px-3 py-1 rounded-full bg-gray-100 text-gray-700 dark:bg-white/10 dark:text-gray-300">
              ● Verificando conexión...
            </span>
          )}
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Card principal */}
        <div className="bg-white dark:bg-[#0e1c2f] border border-gray-200 dark:border-white/10 rounded-2xl p-6 space-y-6 shadow-sm">

          {/* Selección de Agente */}
          <div>
            <label className="flex items-center gap-2 text-sm font-semibold text-gray-700 dark:text-[#8ab4cc] mb-2">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>
              Seleccionar Agente de Higiene ({agentes.length} de 17)
            </label>
            <select
              value={agenteId}
              onChange={e => setAgenteId(e.target.value)}
              required
              className="w-full border border-gray-300 dark:border-white/10 rounded-xl px-4 py-3 text-sm bg-white dark:bg-slate-900/50 text-gray-800 dark:text-white focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
            >
              <option value="">— Seleccionar agente —</option>
              {agentes.map(a => (
                <option key={a.id} value={a.id}>{a.nombre}</option>
              ))}
            </select>
          </div>

          {/* Proyecto */}
          <div>
            <label className="flex items-center gap-2 text-sm font-semibold text-gray-700 dark:text-[#8ab4cc] mb-2">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>
              Proyecto
            </label>
            <select
              value={proyectoId}
              onChange={e => setProyectoId(e.target.value)}
              required
              className="w-full border border-gray-300 dark:border-white/10 rounded-xl px-4 py-3 text-sm bg-white dark:bg-slate-900/50 text-gray-800 dark:text-white focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
            >
              <option value="">— Seleccionar proyecto —</option>
              {proyectos.map(p => (
                <option key={p.id} value={p.id}>{p.codigo ? `${p.codigo} - ${p.nombre}` : p.nombre}</option>
              ))}
            </select>
          </div>

          {/* Datos del Trabajador */}
          <div>
            <h3 className="flex items-center gap-2 text-sm font-semibold text-blue-700 dark:text-blue-400 mb-3">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>
              Datos del Trabajador Evaluado
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="text-xs text-gray-500 dark:text-gray-400 mb-1 block">DNI o Código de Trabajador</label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={dniEvaluado}
                    onChange={e => setDniEvaluado(e.target.value)}
                    placeholder="45670001"
                    required
                    className="flex-1 border border-gray-300 dark:border-white/10 rounded-xl px-4 py-2.5 text-sm bg-white dark:bg-slate-900/50 text-gray-800 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  <button
                    type="button"
                    onClick={buscarPersonal}
                    disabled={buscandoPersonal}
                    className="px-3 py-2 bg-blue-50 dark:bg-blue-900/30 border border-blue-200 dark:border-blue-700/50 rounded-xl text-blue-600 dark:text-blue-400 hover:bg-blue-100 dark:hover:bg-blue-900/50 transition-colors"
                  >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
                  </button>
                </div>
              </div>
              <div>
                <label className="text-xs text-gray-500 dark:text-gray-400 mb-1 block">Nombre Completo</label>
                <input
                  type="text"
                  value={nombreEvaluado}
                  onChange={e => setNombreEvaluado(e.target.value)}
                  placeholder="Se autocompleta al buscar"
                  required
                  readOnly
                  className="w-full border border-gray-300 dark:border-white/10 rounded-xl px-4 py-2.5 text-sm bg-gray-50 dark:bg-slate-900/30 text-gray-800 dark:text-white outline-none"
                />
              </div>
              <div>
                <label className="text-xs text-gray-500 dark:text-gray-400 mb-1 block">Puesto de Trabajo</label>
                <input
                  type="text"
                  value={puestoEvaluado}
                  onChange={e => setPuestoEvaluado(e.target.value)}
                  placeholder="Operador de Volquete"
                  readOnly
                  className="w-full border border-gray-300 dark:border-white/10 rounded-xl px-4 py-2.5 text-sm bg-gray-50 dark:bg-slate-900/30 text-gray-800 dark:text-white outline-none"
                />
              </div>
              <div>
                <label className="text-xs text-gray-500 dark:text-gray-400 mb-1 block">Área / Sede</label>
                <input
                  type="text"
                  value={areaEvaluado}
                  onChange={e => setAreaEvaluado(e.target.value)}
                  placeholder="Operaciones - Shougang Marcona"
                  className="w-full border border-gray-300 dark:border-white/10 rounded-xl px-4 py-2.5 text-sm bg-white dark:bg-slate-900/50 text-gray-800 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>
          </div>

          {/* Equipo Utilizado */}
          <div>
            <h3 className="flex items-center gap-2 text-sm font-semibold text-blue-700 dark:text-blue-400 mb-3">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="2" y="7" width="20" height="14" rx="2" ry="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/></svg>
              Equipo Utilizado
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="text-xs text-gray-500 dark:text-gray-400 mb-1 block">Número de Serie (Solo equipos aptos)</label>
                <select
                  value={equipoId}
                  onChange={e => handleEquipoChange(e.target.value)}
                  required
                  className="w-full border border-gray-300 dark:border-white/10 rounded-xl px-4 py-2.5 text-sm bg-white dark:bg-slate-900/50 text-gray-800 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="">— Seleccionar equipo —</option>
                  {equipos.map(eq => (
                    <option key={eq.id} value={eq.id}>{eq.numeroSerie}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs text-gray-500 dark:text-gray-400 mb-1 block">Marca / Modelo</label>
                <input
                  type="text"
                  value={equipoSeleccionado ? `${equipoSeleccionado.marca} / ${equipoSeleccionado.modelo}` : ''}
                  readOnly
                  placeholder="Se autocompleta"
                  className="w-full border border-gray-300 dark:border-white/10 rounded-xl px-4 py-2.5 text-sm bg-gray-50 dark:bg-slate-900/30 text-gray-800 dark:text-white outline-none"
                />
              </div>
            </div>
            {calibracion && (
              <p className={`mt-2 text-xs font-semibold ${calibracion.color}`}>
                Estado de Calibración: ● {calibracion.label}
                {equipoSeleccionado?.fechaProximaCalibracion && ` (Vence: ${equipoSeleccionado.fechaProximaCalibracion})`}
              </p>
            )}
          </div>

          {/* Parámetros de la Medición */}
          <div>
            <h3 className="flex items-center gap-2 text-sm font-semibold text-blue-700 dark:text-blue-400 mb-3">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>
              Parámetros de la Medición
            </h3>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="text-xs text-gray-500 dark:text-gray-400 mb-1 block">Hora de Inicio</label>
                <input
                  type="time"
                  value={horaInicio}
                  onChange={e => setHoraInicio(e.target.value)}
                  required
                  className="w-full border border-gray-300 dark:border-white/10 rounded-xl px-4 py-2.5 text-sm bg-white dark:bg-slate-900/50 text-gray-800 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="text-xs text-gray-500 dark:text-gray-400 mb-1 block">Hora de Fin</label>
                <input
                  type="time"
                  value={horaFin}
                  onChange={e => setHoraFin(e.target.value)}
                  required
                  className="w-full border border-gray-300 dark:border-white/10 rounded-xl px-4 py-2.5 text-sm bg-white dark:bg-slate-900/50 text-gray-800 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="text-xs text-gray-500 dark:text-gray-400 mb-1 block">Valor Mínimo (Lmin)</label>
                <input
                  type="number"
                  step="0.0001"
                  value={valorMin}
                  onChange={e => setValorMin(e.target.value)}
                  placeholder="dB"
                  className="w-full border border-gray-300 dark:border-white/10 rounded-xl px-4 py-2.5 text-sm bg-white dark:bg-slate-900/50 text-gray-800 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="text-xs text-gray-500 dark:text-gray-400 mb-1 block">Valor Máximo (Lmax)</label>
                <input
                  type="number"
                  step="0.0001"
                  value={valorMax}
                  onChange={e => setValorMax(e.target.value)}
                  placeholder="dB"
                  className="w-full border border-gray-300 dark:border-white/10 rounded-xl px-4 py-2.5 text-sm bg-white dark:bg-slate-900/50 text-gray-800 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="text-xs text-gray-500 dark:text-gray-400 mb-1 block">Valor Pico (Lpeak)</label>
                <input
                  type="number"
                  step="0.0001"
                  value={valorPico}
                  onChange={e => setValorPico(e.target.value)}
                  placeholder="dB"
                  className="w-full border border-gray-300 dark:border-white/10 rounded-xl px-4 py-2.5 text-sm bg-white dark:bg-slate-900/50 text-gray-800 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="text-xs text-gray-500 dark:text-gray-400 mb-1 block">TWA (8 horas)</label>
                <input
                  type="number"
                  step="0.0001"
                  value={valorTwa}
                  onChange={e => setValorTwa(e.target.value)}
                  placeholder="dB"
                  className="w-full border border-gray-300 dark:border-white/10 rounded-xl px-4 py-2.5 text-sm bg-white dark:bg-slate-900/50 text-gray-800 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>
          </div>

          {/* Punto de monitoreo y notas */}
          <div className="grid grid-cols-1 gap-4">
            <div>
              <label className="text-xs text-gray-500 dark:text-gray-400 mb-1 block">Punto de Monitoreo</label>
              <input
                type="text"
                value={puntoMonitoreo}
                onChange={e => setPuntoMonitoreo(e.target.value)}
                placeholder="Ej: Zona de carga - Nivel 2"
                className="w-full border border-gray-300 dark:border-white/10 rounded-xl px-4 py-2.5 text-sm bg-white dark:bg-slate-900/50 text-gray-800 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <div>
              <label className="text-xs text-gray-500 dark:text-gray-400 mb-1 block">Notas de Campo</label>
              <textarea
                value={notasCampo}
                onChange={e => setNotasCampo(e.target.value)}
                placeholder="Observaciones adicionales..."
                rows={3}
                className="w-full border border-gray-300 dark:border-white/10 rounded-xl px-4 py-2.5 text-sm bg-white dark:bg-slate-900/50 text-gray-800 dark:text-white outline-none focus:ring-2 focus:ring-blue-500 resize-none"
              />
            </div>
          </div>
        </div>

        {/* Éxito */}
        {exito && (
          <div className="bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-700/40 rounded-xl p-4 text-sm text-green-700 dark:text-green-400">
            <p className="font-bold mb-1">✓ Ficha guardada {online ? 'y sincronizada correctamente' : 'localmente (se sincronizará al recuperar conexión)'}</p>
            <p className="text-xs text-green-600 dark:text-green-500">
              Para registrar otra ficha, completa: <span className="font-semibold">Datos del Trabajador</span>, <span className="font-semibold">Parámetros de la Medición</span> (Hora inicio/fin, valores). El agente, proyecto y equipo se mantienen.
            </p>
          </div>
        )}

        {/* Submit */}
        <button
          type="submit"
          disabled={guardando || !agenteId || !equipoId || !proyectoId || !personalId}
          className="w-full py-3.5 rounded-xl bg-gradient-to-r from-blue-600 to-cyan-500 text-white font-bold text-sm shadow-lg shadow-blue-500/20 disabled:opacity-50 disabled:cursor-not-allowed hover:shadow-blue-500/40 transition-all flex items-center justify-center gap-2"
        >
          {guardando ? (
            <>
              <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
              Guardando...
            </>
          ) : (
            <>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/></svg>
              Guardar Ficha Digital y Sincronizar
            </>
          )}
        </button>
      </form>
    </div>
  );
}
