'use client';

import { useState, useEffect, useCallback, useMemo, useRef, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { apiFetch, ApiError } from '@/lib/api';
import {
  configMedicionPorAgente,
  DNI_DEMO_CAMPO,
  TOTAL_AGENTES_MONITOREO,
} from './campo.constants';
import {
  CACHE_KEYS,
  cachePersonal,
  getFichasPendientes,
  getPersonalCached,
  guardarFichaPendiente,
  limpiarFichasPendientes,
  prepararFichasParaSync,
  pingApi,
  readCatalogoCache,
  subscribeConnectivity,
  writeCatalogoCache,
} from './campo-offline';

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

const DNI_MAX_DIGITOS = 8;
const DNI_REGEX = /^\d{1,8}$/;

function normalizarDniInput(value: string): string {
  return value.replace(/\D/g, '').slice(0, DNI_MAX_DIGITOS);
}

const ESTADO_CALIBRACION_LABEL: Record<string, { label: string; color: string }> = {
  vigente: { label: 'VIGENTE', color: 'text-green-600' },
  por_vencer: { label: 'POR VENCER', color: 'text-yellow-600' },
  vencida: { label: 'VENCIDA', color: 'text-red-600' },
  sin_certificado: { label: 'SIN CERTIFICADO', color: 'text-gray-500' },
};

function catalogoOfflineIncompleto(): boolean {
  const agentes = readCatalogoCache<Agente[]>(CACHE_KEYS.agentes);
  const proyectos = readCatalogoCache<Proyecto[]>(CACHE_KEYS.proyectos);
  const equipos = readCatalogoCache<Equipo[]>(CACHE_KEYS.equipos);
  return !agentes?.length || !proyectos?.length || !equipos?.length;
}

interface FichaCreada {
  id: string;
}

export default function CampoPage() {
  const router = useRouter();
  const [agentes, setAgentes] = useState<Agente[]>([]);
  const [equipos, setEquipos] = useState<Equipo[]>([]);
  const [proyectos, setProyectos] = useState<Proyecto[]>([]);
  const mounted = useSyncExternalStore(() => () => {}, () => true, () => false);
  const [apiOnline, setApiOnline] = useState(true);
  const [pendientesCount, setPendientesCount] = useState(0);
  const [syncMsg, setSyncMsg] = useState<string | null>(null);
  const [errorCatalogo, setErrorCatalogo] = useState<string | null>(null);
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
  const [errorDni, setErrorDni] = useState<string | null>(null);

  const [horaInicio, setHoraInicio] = useState('');
  const [horaFin, setHoraFin] = useState('');
  const [valorMin, setValorMin] = useState('');
  const [valorMax, setValorMax] = useState('');
  const [valorPico, setValorPico] = useState('');
  const [valorTwa, setValorTwa] = useState('');
  const [puntoMonitoreo, setPuntoMonitoreo] = useState('');

  const agenteSeleccionado = agentes.find((a) => a.id === agenteId);
  const configMedicion = useMemo(
    () => configMedicionPorAgente(agenteSeleccionado?.nombre),
    [agenteSeleccionado?.nombre],
  );
  const [notasCampo, setNotasCampo] = useState('');
  const dniRef = useRef(dniEvaluado);
  const personalIdRef = useRef(personalId);

  useEffect(() => {
    dniRef.current = dniEvaluado;
    personalIdRef.current = personalId;
  }, [dniEvaluado, personalId]);

  const puedeGuardar =
    !!agenteId &&
    !!equipoId &&
    !!proyectoId &&
    DNI_REGEX.test(dniEvaluado);

  const buscarPersonal = useCallback(async (dniOverride?: string): Promise<PersonalResult | null> => {
    const dni = (dniOverride ?? dniEvaluado).trim();
    if (!dni) {
      setErrorDni('Ingrese el DNI del trabajador');
      return null;
    }
    if (!DNI_REGEX.test(dni)) {
      setErrorDni('El DNI debe ser numérico y tener como máximo 8 dígitos');
      return null;
    }

    const cached = getPersonalCached(dni);
    if (cached) {
      setNombreEvaluado(`${cached.nombres} ${cached.apellidos}`);
      setPuestoEvaluado(cached.cargo ?? '');
      setPersonalId(cached.id);
      setErrorDni(null);
      return cached;
    }

    if (!apiOnline) {
      setPersonalId('');
      setNombreEvaluado('');
      setPuestoEvaluado('');
      setErrorDni(null);
      return null;
    }

    setErrorDni(null);
    setBuscandoPersonal(true);
    try {
      const p = await apiFetch<PersonalResult>(`/monitoreo/personal/${dni}`);
      setNombreEvaluado(`${p.nombres} ${p.apellidos}`);
      setPuestoEvaluado(p.cargo ?? '');
      setPersonalId(p.id);
      cachePersonal(p);
      setErrorDni(null);
      return p;
    } catch {
      setNombreEvaluado('');
      setPuestoEvaluado('');
      setPersonalId('');
      setErrorDni('No se encontró personal activo con ese DNI');
      return null;
    } finally {
      setBuscandoPersonal(false);
    }
  }, [dniEvaluado, apiOnline]);

  const handleDniChange = (value: string) => {
    const next = normalizarDniInput(value);
    setDniEvaluado(next);
    setErrorDni(null);
    setNombreEvaluado('');
    setPuestoEvaluado('');
    setPersonalId('');
    if (apiOnline && next.length === DNI_MAX_DIGITOS && DNI_REGEX.test(next)) {
      void buscarPersonal(next);
    }
  };

  const handleEquipoChange = (id: string) => {
    setEquipoId(id);
    const eq = equipos.find(e => e.id === id) ?? null;
    setEquipoSeleccionado(eq);
  };

  const sincronizarPendientes = useCallback(async () => {
    const pendientes = getFichasPendientes();
    if (!pendientes.length) {
      setPendientesCount(0);
      return;
    }
    const ok = await pingApi();
    if (!ok) return;
    try {
      const payload = prepararFichasParaSync(pendientes);
      await apiFetch('/monitoreo/fichas/sync', {
        method: 'POST',
        body: { fichas: payload },
      });
      limpiarFichasPendientes();
      setPendientesCount(0);
      setSyncMsg(`${pendientes.length} ficha(s) sincronizada(s) correctamente.`);
      setTimeout(() => setSyncMsg(null), 6000);
    } catch (err) {
      const msg =
        err instanceof ApiError
          ? err.message
          : err instanceof Error && err.message
            ? err.message
            : 'Hay fichas pendientes; se reintentará al recuperar conexión.';
      setSyncMsg(msg);
    }
  }, []);

  const refrescarCatalogoOnline = useCallback(async () => {
    const ok = await pingApi();
    setApiOnline(ok);
    if (!ok) return false;
    setErrorCatalogo(null);
    try {
      const [a, e, p] = await Promise.all([
        apiFetch<Agente[]>('/monitoreo/agentes'),
        apiFetch<Equipo[]>('/monitoreo/equipos'),
        apiFetch<Proyecto[]>('/monitoreo/proyectos'),
      ]);
      setAgentes(a);
      setEquipos(e);
      setProyectos(p);
      writeCatalogoCache(CACHE_KEYS.agentes, a);
      writeCatalogoCache(CACHE_KEYS.proyectos, p);
      writeCatalogoCache(CACHE_KEYS.equipos, e);
      try {
        const demo = await apiFetch<PersonalResult>(`/monitoreo/personal/${DNI_DEMO_CAMPO}`);
        cachePersonal(demo);
      } catch {
        /* demo opcional */
      }
      return true;
    } catch {
      return false;
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const cachedAgentes = readCatalogoCache<Agente[]>(CACHE_KEYS.agentes);
      const cachedEquipos = readCatalogoCache<Equipo[]>(CACHE_KEYS.equipos);
      const cachedProyectos = readCatalogoCache<Proyecto[]>(CACHE_KEYS.proyectos);
      if (cachedAgentes?.length) setAgentes(cachedAgentes);
      if (cachedEquipos?.length) setEquipos(cachedEquipos);
      if (cachedProyectos?.length) setProyectos(cachedProyectos);
      setPendientesCount(getFichasPendientes().length);
      if (catalogoOfflineIncompleto()) {
        setErrorCatalogo(
          'Sin catálogo local. Abra esta página con conexión al menos una vez antes de trabajar offline.',
        );
      }
      void pingApi().then((ok) => {
        setApiOnline(ok);
        if (ok) void refrescarCatalogoOnline();
      });
    }, 0);
    return () => window.clearTimeout(timer);
  }, [refrescarCatalogoOnline]);

  useEffect(() => {
    let wasOnline = false;
    return subscribeConnectivity((ok) => {
      setApiOnline(ok);
      if (ok && !wasOnline) {
        queueMicrotask(() => {
          void refrescarCatalogoOnline().then((loaded) => {
            if (loaded) void sincronizarPendientes();
          });
          const dni = dniRef.current;
          if (DNI_REGEX.test(dni) && !personalIdRef.current) {
            void buscarPersonal(dni);
          }
        });
      }
      wasOnline = ok;
    });
  }, [buscarPersonal, refrescarCatalogoOnline, sincronizarPendientes]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!DNI_REGEX.test(dniEvaluado)) {
      setErrorDni('El DNI debe ser numérico y tener como máximo 8 dígitos');
      return;
    }
    if (!agenteId || !proyectoId || !equipoId) {
      setErrorCatalogo('Seleccione agente, proyecto y equipo (requiere catálogo cargado previamente con conexión).');
      return;
    }
    setGuardando(true);
    setExito(false);
    setErrorDni(null);

    let trabajadorId = personalId;
    let trabajadorNombre = nombreEvaluado;
    let trabajadorPuesto = puestoEvaluado;

    if (apiOnline && !trabajadorId) {
      const p = await buscarPersonal(dniEvaluado);
      if (!p) {
        setGuardando(false);
        return;
      }
      trabajadorId = p.id;
      trabajadorNombre = `${p.nombres} ${p.apellidos}`.trim();
      trabajadorPuesto = p.cargo ?? '';
    }

    const ficha: Record<string, unknown> = {
      proyectoId,
      equipoId,
      agenteId,
      fechaCampo: new Date().toISOString().split('T')[0],
      horaInicio,
      horaFin,
      dniEvaluado,
      valorMin: valorMin ? Number(valorMin) : undefined,
      valorMax: valorMax ? Number(valorMax) : undefined,
      valorPico: valorPico ? Number(valorPico) : undefined,
      valorTwa: valorTwa ? Number(valorTwa) : undefined,
      unidad: configMedicion.unidad,
      puntoMonitoreo: puntoMonitoreo || undefined,
      notasCampo: notasCampo || undefined,
      pendienteOffline: !apiOnline,
    };

    if (apiOnline) {
      ficha.nombreEvaluado = trabajadorNombre;
      ficha.puestoEvaluado = trabajadorPuesto || undefined;
      ficha.areaEvaluado = areaEvaluado || undefined;
      ficha.personalId = trabajadorId;
    } else {
      ficha.areaEvaluado = areaEvaluado || undefined;
    }

    if (!apiOnline) {
      guardarFichaPendiente(ficha);
      setPendientesCount(getFichasPendientes().length);
      setExito(true);
      setGuardando(false);
      resetForm();
      return;
    }

    try {
      const creada = await apiFetch<FichaCreada>('/monitoreo/fichas', {
        method: 'POST',
        body: { ...ficha, personalId: trabajadorId, pendienteOffline: false },
      });
      resetForm();
      router.push(`/campo/firmas/${creada.id}`);
    } catch {
      /* error */
    }
    setGuardando(false);
  };

  const resetForm = () => {
    setDniEvaluado('');
    setNombreEvaluado('');
    setPuestoEvaluado('');
    setAreaEvaluado('');
    setErrorDni(null);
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
            href="/campo/firmas-pendientes"
            className="text-xs font-medium px-3 py-1 rounded-full border border-amber-200 text-amber-800 bg-amber-50 dark:border-amber-700/50 dark:text-amber-300 dark:bg-amber-900/20 hover:bg-amber-100 dark:hover:bg-amber-900/30"
          >
            Firmas pendientes
          </Link>
          <Link
            href="/campo/carga-data"
            className="text-xs font-medium px-3 py-1 rounded-full border border-blue-200 text-blue-700 bg-blue-50 dark:border-cyan-700/50 dark:text-cyan-300 dark:bg-cyan-900/20 hover:bg-blue-100 dark:hover:bg-cyan-900/30"
          >
            Cargar data de equipo
          </Link>
          {mounted ? (
            <span className={`text-xs font-medium px-3 py-1 rounded-full ${apiOnline ? 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400' : 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-400'}`}>
              ● {apiOnline ? 'MODO ONLINE' : 'MODO OFFLINE — guardado local'}
              {pendientesCount > 0 && ` · ${pendientesCount} pendiente(s)`}
            </span>
          ) : (
            <span className="text-xs font-medium px-3 py-1 rounded-full bg-gray-100 text-gray-700 dark:bg-white/10 dark:text-gray-300">
              ● Verificando conexión...
            </span>
          )}
        </div>
      </div>

      {mounted && !apiOnline && (
        <div className="mb-4 rounded-xl border border-yellow-200 bg-yellow-50 px-4 py-3 text-sm text-yellow-800 dark:border-yellow-700/40 dark:bg-yellow-900/20 dark:text-yellow-300">
          <p className="font-semibold">Modo offline activo</p>
          <p className="text-xs mt-1">
            Solo ingrese el DNI del trabajador; nombre y puesto se completarán al sincronizar.
            No recargue la página sin conexión.
            {pendientesCount > 0 && ` ${pendientesCount} ficha(s) pendiente(s) de sincronizar.`}
          </p>
        </div>
      )}

      {mounted && errorCatalogo && !apiOnline && (
        <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700 dark:border-red-700/40 dark:bg-red-900/20 dark:text-red-300">
          {errorCatalogo}
        </div>
      )}

      {syncMsg && (
        <div className="mb-4 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-800 dark:border-blue-700/40 dark:bg-blue-900/20 dark:text-blue-300">
          {syncMsg}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Card principal */}
        <div className="bg-white dark:bg-[#0e1c2f] border border-gray-200 dark:border-white/10 rounded-2xl p-6 space-y-6 shadow-sm">

          {/* Selección de Agente */}
          <div>
            <label className="flex items-center gap-2 text-sm font-semibold text-gray-700 dark:text-[#8ab4cc] mb-2">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>
              Seleccionar Agente de Higiene ({agentes.length} de {TOTAL_AGENTES_MONITOREO})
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
                <label className="text-xs text-gray-500 dark:text-gray-400 mb-1 block">
                  DNI del trabajador <span className="text-gray-400">(máx. 8 dígitos)</span>
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    inputMode="numeric"
                    autoComplete="off"
                    value={dniEvaluado}
                    onChange={e => handleDniChange(e.target.value)}
                    onBlur={() => {
                      if (apiOnline && DNI_REGEX.test(dniEvaluado) && !personalId) {
                        void buscarPersonal(dniEvaluado);
                      }
                    }}
                    placeholder={DNI_DEMO_CAMPO}
                    maxLength={DNI_MAX_DIGITOS}
                    pattern="\d{1,8}"
                    title="DNI numérico de hasta 8 dígitos"
                    required
                    className="flex-1 border border-gray-300 dark:border-white/10 rounded-xl px-4 py-2.5 text-sm bg-white dark:bg-slate-900/50 text-gray-800 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  <button
                    type="button"
                    onClick={() => void buscarPersonal()}
                    disabled={buscandoPersonal || !apiOnline}
                    title={apiOnline ? 'Buscar trabajador' : 'Disponible con conexión'}
                    className="px-3 py-2 bg-blue-50 dark:bg-blue-900/30 border border-blue-200 dark:border-blue-700/50 rounded-xl text-blue-600 dark:text-blue-400 hover:bg-blue-100 dark:hover:bg-blue-900/50 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
                  </button>
                </div>
                {errorDni && (
                  <p className="mt-1 text-xs text-red-600 dark:text-red-400">{errorDni}</p>
                )}
                <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                  {apiOnline ? (
                    <>
                      Al ingresar el DNI se valida automáticamente (ej.{' '}
                      <span className="font-mono">{DNI_DEMO_CAMPO}</span>).
                    </>
                  ) : (
                    <>Offline: ingrese solo el DNI. Nombre y puesto se cargarán al sincronizar.</>
                  )}
                </p>
              </div>
              {apiOnline && (
              <>
              <div>
                <label className="text-xs text-gray-500 dark:text-gray-400 mb-1 block">Nombre Completo</label>
                <input
                  type="text"
                  value={nombreEvaluado}
                  readOnly
                  placeholder="Se autocompleta al buscar"
                  required
                  className="w-full border border-gray-300 dark:border-white/10 rounded-xl px-4 py-2.5 text-sm bg-gray-50 dark:bg-slate-900/30 text-gray-800 dark:text-white outline-none"
                />
              </div>
              <div>
                <label className="text-xs text-gray-500 dark:text-gray-400 mb-1 block">Puesto de Trabajo</label>
                <input
                  type="text"
                  value={puestoEvaluado}
                  readOnly
                  placeholder="Se autocompleta al buscar"
                  className="w-full border border-gray-300 dark:border-white/10 rounded-xl px-4 py-2.5 text-sm bg-gray-50 dark:bg-slate-900/30 text-gray-800 dark:text-white outline-none"
                />
              </div>
              </>
              )}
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
                <label className="text-xs text-gray-500 dark:text-gray-400 mb-1 block">
                  Valor Mínimo (Lmin) <span className="text-gray-400">({configMedicion.unidad})</span>
                </label>
                <input
                  type="number"
                  step={configMedicion.step}
                  value={valorMin}
                  onChange={e => setValorMin(e.target.value)}
                  placeholder={configMedicion.placeholder}
                  className="w-full border border-gray-300 dark:border-white/10 rounded-xl px-4 py-2.5 text-sm bg-white dark:bg-slate-900/50 text-gray-800 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="text-xs text-gray-500 dark:text-gray-400 mb-1 block">
                  Valor Máximo (Lmax) <span className="text-gray-400">({configMedicion.unidad})</span>
                </label>
                <input
                  type="number"
                  step={configMedicion.step}
                  value={valorMax}
                  onChange={e => setValorMax(e.target.value)}
                  placeholder={configMedicion.placeholder}
                  className="w-full border border-gray-300 dark:border-white/10 rounded-xl px-4 py-2.5 text-sm bg-white dark:bg-slate-900/50 text-gray-800 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="text-xs text-gray-500 dark:text-gray-400 mb-1 block">
                  Valor Pico (Lpeak) <span className="text-gray-400">({configMedicion.unidad})</span>
                </label>
                <input
                  type="number"
                  step={configMedicion.step}
                  value={valorPico}
                  onChange={e => setValorPico(e.target.value)}
                  placeholder={configMedicion.placeholder}
                  className="w-full border border-gray-300 dark:border-white/10 rounded-xl px-4 py-2.5 text-sm bg-white dark:bg-slate-900/50 text-gray-800 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="text-xs text-gray-500 dark:text-gray-400 mb-1 block">
                  TWA (8 horas) <span className="text-gray-400">({configMedicion.unidad})</span>
                </label>
                <input
                  type="number"
                  step={configMedicion.step}
                  value={valorTwa}
                  onChange={e => setValorTwa(e.target.value)}
                  placeholder={configMedicion.placeholder}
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
        {exito && !apiOnline && (
          <div className="bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-700/40 rounded-xl p-4 text-sm text-green-700 dark:text-green-400">
            <p className="font-bold mb-1">✓ Ficha guardada localmente</p>
            <p className="text-xs text-green-600 dark:text-green-500">
              Sincronice con conexión y complete firmas en{' '}
              <Link href="/campo/firmas-pendientes" className="underline font-semibold">
                Firmas pendientes
              </Link>
              .
            </p>
          </div>
        )}

        {/* Submit */}
        <button
          type="submit"
          disabled={guardando || !puedeGuardar}
          className="w-full py-3.5 rounded-xl bg-linear-to-r from-blue-600 to-cyan-500 text-white font-bold text-sm shadow-lg shadow-blue-500/20 disabled:opacity-50 disabled:cursor-not-allowed hover:shadow-blue-500/40 transition-all flex items-center justify-center gap-2"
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
