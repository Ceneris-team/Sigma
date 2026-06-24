'use client';

import { useState, useEffect, useCallback, useMemo, useRef, useSyncExternalStore, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { apiFetch, ApiError } from '@/lib/api';
import {
  configMedicionPorAgente,
  DNI_DEMO_CAMPO,
  TOTAL_AGENTES_MONITOREO,
  horaFinEsPosteriorAInicio,
  MSJ_HORAS_CAMPO_INVALIDAS,
} from './campo.constants';
import { configFichaPorAgente, SLUG_A_NOMBRE } from './ficha-campo.config';
import { ProyectoSedeHeaderBar } from '@/components/cronograma/ProyectoSedeHeaderBar';
import { CampoInformesTabs } from '@/components/campo/CampoInformesTabs';
import {
  buscarEquipoCacheado,
  CACHE_KEYS,
  cachePersonal,
  getFichasPendientes,
  getPersonalCached,
  guardarFichaPendiente,
  precargarRosterProyecto,
  pingApi,
  readCatalogoCache,
  subscribeConnectivity,
  writeCatalogoCache,
  type EquipoProyectoCache,
  type RosterPersonalProyecto,
} from './campo-offline';

interface Agente {
  id: string;
  nombre: string;
  descripcion: string | null;
  tipoReferencia?: 'puesto' | 'area' | 'fuente';
}

interface TipoEquipo {
  id: string;
  nombre: string;
}

interface Equipo {
  id: string;
  numeroSerie: string;
  marca: string;
  modelo: string;
  tipoEquipoId: string;
  tipoNombre?: string;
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
  nombreCompleto?: string;
  puestoReal?: string | null;
  area?: string | null;
  subArea?: string | null;
  proyecto?: string | null;
  proyectoId?: string | null;
  codigoEquipo?: string | null;
}

interface EquipoPorSerie {
  id: string;
  numeroSerie: string;
  marca: string | null;
  modelo: string | null;
  tipo: string;
  categoria: string;
  estadoCalibracion: string;
  fechaProximaCalibracion: string | null;
  certificadoVigente: { numeroCertificado: string; fechaVencimiento: string } | null;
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
  return !agentes?.length || !proyectos?.length;
}

function equipoCacheToEquipo(eq: EquipoProyectoCache): Equipo {
  return {
    id: eq.id,
    numeroSerie: eq.numeroSerie,
    marca: eq.marca ?? '',
    modelo: eq.modelo ?? '',
    tipoEquipoId: eq.tipoEquipoId ?? '',
    tipoNombre: eq.tipoNombre,
    estadoCalibracion: eq.estadoCalibracion,
    fechaProximaCalibracion: eq.fechaProximaCalibracion ?? null,
  };
}

interface FichaCreada {
  id: string;
}

function CampoPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [agentes, setAgentes] = useState<Agente[]>([]);
  const [tiposEquipo, setTiposEquipo] = useState<TipoEquipo[]>([]);
  const [tipoEquipoId, setTipoEquipoId] = useState('');
  const [proyectos, setProyectos] = useState<Proyecto[]>([]);
  const mounted = useSyncExternalStore(() => () => {}, () => true, () => false);
  const [apiOnline, setApiOnline] = useState(true);
  const [pendientesCount, setPendientesCount] = useState(0);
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
  const [serieEquipo, setSerieEquipo] = useState('');
  const [buscandoSerie, setBuscandoSerie] = useState(false);
  const [errorSerie, setErrorSerie] = useState<string | null>(null);
  const [errorHoras, setErrorHoras] = useState<string | null>(null);
  const [lmp, setLmp] = useState('');
  const [descripcionTarea, setDescripcionTarea] = useState('');
  const [ubicacion, setUbicacion] = useState('');
  const [fuenteRuido, setFuenteRuido] = useState('');
  const [fuenteMaquina, setFuenteMaquina] = useState('');
  const [precalibracion, setPrecalibracion] = useState('');
  const [subAreaEvaluado, setSubAreaEvaluado] = useState('');
  const [proyectoHeadcount, setProyectoHeadcount] = useState('');

  const agenteSeleccionado = agentes.find((a) => a.id === agenteId);
  const indiceAgenteSeleccionado = useMemo(() => {
    if (!agenteId) return null;
    const idx = agentes.findIndex((a) => a.id === agenteId);
    return idx >= 0 ? idx + 1 : null;
  }, [agenteId, agentes]);
  const configFicha = useMemo(
    () => configFichaPorAgente(agenteSeleccionado?.nombre, agenteSeleccionado?.tipoReferencia),
    [agenteSeleccionado?.nombre, agenteSeleccionado?.tipoReferencia],
  );
  const esPuesto = configFicha.vinculacion === 'trabajador';
  const esArea = configFicha.vinculacion === 'area';
  const esFuente = configFicha.vinculacion === 'punto_fisico';
  const esSinHeadcount = !esPuesto;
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

  useEffect(() => {
    if (!proyectoId) return;
    void precargarRosterProyecto(
      proyectoId,
      () => apiFetch<RosterPersonalProyecto[]>(`/monitoreo/personal-proyecto?proyecto_id=${proyectoId}`),
      () => apiFetch<EquipoProyectoCache[]>(`/monitoreo/equipos?proyecto_id=${proyectoId}`),
    );
  }, [proyectoId]);

  const tipoEquipoLabel = useMemo(() => {
    if (equipoSeleccionado?.tipoNombre) return equipoSeleccionado.tipoNombre;
    return tiposEquipo.find((t) => t.id === tipoEquipoId)?.nombre ?? '';
  }, [tipoEquipoId, tiposEquipo, equipoSeleccionado]);

  const puedeGuardar = !!agenteId;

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

    if (!proyectoId) {
      setErrorDni('Seleccione el proyecto antes de buscar al trabajador.');
      return null;
    }

    const cached = getPersonalCached(dni);
    if (cached && cached.proyectoId === proyectoId) {
      setNombreEvaluado(cached.nombreCompleto ?? `${cached.nombres} ${cached.apellidos}`);
      setPuestoEvaluado(cached.puestoReal ?? cached.cargo ?? '');
      setAreaEvaluado(cached.area ?? '');
      setSubAreaEvaluado(cached.subArea ?? '');
      setProyectoHeadcount(cached.proyecto ?? '');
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
      const p = await apiFetch<PersonalResult>(
        `/monitoreo/headcount/${dni}?proyecto_id=${encodeURIComponent(proyectoId)}&fecha_campo=${encodeURIComponent(new Date().toISOString().split('T')[0])}`,
      );
      setNombreEvaluado(p.nombreCompleto ?? `${p.nombres} ${p.apellidos}`);
      setPuestoEvaluado(p.puestoReal ?? p.cargo ?? '');
      setAreaEvaluado(p.area ?? '');
      setSubAreaEvaluado(p.subArea ?? '');
      setProyectoHeadcount(p.proyecto ?? '');
      setPersonalId(p.id);
      cachePersonal(p);
      setErrorDni(null);
      return p;
    } catch {
      setNombreEvaluado('');
      setPuestoEvaluado('');
      setPersonalId('');
      setErrorDni('Trabajador no encontrado o no asignado al proyecto.');
      return null;
    } finally {
      setBuscandoPersonal(false);
    }
  }, [dniEvaluado, apiOnline, proyectoId]);

  const limpiarEquipoAlCambiarAgente = useCallback(() => {
    setEquipoId('');
    setSerieEquipo('');
    setTipoEquipoId('');
    setEquipoSeleccionado(null);
    setErrorSerie(null);
  }, []);

  const handleAgenteChange = useCallback(
    (nextId: string) => {
      const ag = agentes.find((a) => a.id === nextId);
      if (ag?.nombre === 'Dosimetría') {
        const qs = proyectoId ? `?proyecto_id=${proyectoId}` : '';
        router.push(`/campo/dosimetria${qs}`);
        return;
      }
      if (ag?.nombre === 'Sonometría') {
        const qs = proyectoId ? `?proyecto_id=${proyectoId}` : '';
        router.push(`/campo/sonometria${qs}`);
        return;
      }
      if (ag?.nombre === 'Sílice') {
        const qs = proyectoId ? `?proyecto_id=${proyectoId}` : '';
        router.push(`/campo/silice${qs}`);
        return;
      }
      if (ag?.nombre === 'Partículas Respirables') {
        const qs = proyectoId ? `?proyecto_id=${proyectoId}` : '';
        router.push(`/campo/particulas-respirables${qs}`);
        return;
      }
      if (ag?.nombre === 'Partículas Inhalables') {
        const qs = proyectoId ? `?proyecto_id=${proyectoId}` : '';
        router.push(`/campo/particulas-inhalables${qs}`);
        return;
      }
      if (ag?.nombre === 'Humos Metálicos') {
        const qs = proyectoId ? `?proyecto_id=${proyectoId}` : '';
        router.push(`/campo/humos-metalicos${qs}`);
        return;
      }
      if (ag?.nombre === 'Gases') {
        const qs = proyectoId ? `?proyecto_id=${proyectoId}` : '';
        router.push(`/campo/gases${qs}`);
        return;
      }
      if (ag?.nombre === 'COV') {
        const params = new URLSearchParams();
        if (proyectoId) params.set('proyecto_id', proyectoId);
        params.set('agente', 'cov');
        router.push(`/campo/gases?${params}`);
        return;
      }
      if (ag?.nombre === 'Biológicos') {
        const qs = proyectoId ? `?proyecto_id=${proyectoId}` : '';
        router.push(`/campo/biologicos${qs}`);
        return;
      }
      if (ag?.nombre === 'Estrés Térmico por Calor') {
        const qs = proyectoId ? `?proyecto_id=${proyectoId}` : '';
        router.push(`/campo/estres-termico-calor${qs}`);
        return;
      }
      if (ag?.nombre === 'Estrés Térmico por Frío') {
        const qs = proyectoId ? `?proyecto_id=${proyectoId}` : '';
        router.push(`/campo/estres-termico-frio${qs}`);
        return;
      }
      if (ag?.nombre === 'F. Disergonómicos') {
        const qs = proyectoId ? `?proyecto_id=${proyectoId}` : '';
        router.push(`/campo/factores-disergonomicos${qs}`);
        return;
      }
      if (ag?.nombre === 'F. Psicosociales') {
        const qs = proyectoId ? `?proyecto_id=${proyectoId}` : '';
        router.push(`/campo/factores-psicosociales${qs}`);
        return;
      }
      if (ag?.nombre === 'Iluminación') {
        const qs = proyectoId ? `?proyecto_id=${proyectoId}` : '';
        router.push(`/campo/iluminacion${qs}`);
        return;
      }
      if (ag?.nombre === 'Radiación UV') {
        const qs = proyectoId ? `?proyecto_id=${proyectoId}` : '';
        router.push(`/campo/radiacion-uv${qs}`);
        return;
      }
      if (ag?.nombre === 'Vibración Mano Brazo') {
        const qs = proyectoId ? `?proyecto_id=${proyectoId}` : '';
        router.push(`/campo/vibracion-mano-brazo${qs}`);
        return;
      }
      if (ag?.nombre === 'Vibración Cuerpo Completo') {
        const qs = proyectoId ? `?proyecto_id=${proyectoId}` : '';
        router.push(`/campo/vibracion-cuerpo-completo${qs}`);
        return;
      }
      setAgenteId(nextId);
      limpiarEquipoAlCambiarAgente();
    },
    [limpiarEquipoAlCambiarAgente, agentes, proyectoId, router],
  );

  const proyectoIdUrl = searchParams.get('proyecto_id');
  const proyectoIdUrlAplicadoRef = useRef(false);

  useEffect(() => {
    if (proyectoIdUrlAplicadoRef.current) return;
    if (!proyectoIdUrl || !proyectos.length) return;
    if (proyectos.some((p) => p.id === proyectoIdUrl)) {
      queueMicrotask(() => setProyectoId(proyectoIdUrl));
    }
    proyectoIdUrlAplicadoRef.current = true;
  }, [proyectoIdUrl, proyectos]);

  const slugAgenteUrl = searchParams.get('agente');
  const slugAgenteAplicadoRef = useRef<string | null>(null);

  useEffect(() => {
    if (!slugAgenteUrl || !agentes.length) return;
    if (slugAgenteAplicadoRef.current === slugAgenteUrl) return;
    if (slugAgenteUrl === 'dosimetria') {
      slugAgenteAplicadoRef.current = slugAgenteUrl;
      const qs = proyectoId ? `?proyecto_id=${proyectoId}` : '';
      router.push(`/campo/dosimetria${qs}`);
      return;
    }
    if (slugAgenteUrl === 'sonometria') {
      slugAgenteAplicadoRef.current = slugAgenteUrl;
      const qs = proyectoId ? `?proyecto_id=${proyectoId}` : '';
      router.push(`/campo/sonometria${qs}`);
      return;
    }
    if (slugAgenteUrl === 'silice') {
      slugAgenteAplicadoRef.current = slugAgenteUrl;
      const qs = proyectoId ? `?proyecto_id=${proyectoId}` : '';
      router.push(`/campo/silice${qs}`);
      return;
    }
    if (slugAgenteUrl === 'particulas-respirables') {
      slugAgenteAplicadoRef.current = slugAgenteUrl;
      const qs = proyectoId ? `?proyecto_id=${proyectoId}` : '';
      router.push(`/campo/particulas-respirables${qs}`);
      return;
    }
    if (slugAgenteUrl === 'particulas-inhalables') {
      slugAgenteAplicadoRef.current = slugAgenteUrl;
      const qs = proyectoId ? `?proyecto_id=${proyectoId}` : '';
      router.push(`/campo/particulas-inhalables${qs}`);
      return;
    }
    if (slugAgenteUrl === 'humos-metalicos') {
      slugAgenteAplicadoRef.current = slugAgenteUrl;
      const qs = proyectoId ? `?proyecto_id=${proyectoId}` : '';
      router.push(`/campo/humos-metalicos${qs}`);
      return;
    }
    if (slugAgenteUrl === 'gases') {
      slugAgenteAplicadoRef.current = slugAgenteUrl;
      const qs = proyectoId ? `?proyecto_id=${proyectoId}` : '';
      router.push(`/campo/gases${qs}`);
      return;
    }
    if (slugAgenteUrl === 'cov') {
      slugAgenteAplicadoRef.current = slugAgenteUrl;
      const params = new URLSearchParams();
      if (proyectoId) params.set('proyecto_id', proyectoId);
      params.set('agente', 'cov');
      router.push(`/campo/gases?${params}`);
      return;
    }
    if (slugAgenteUrl === 'biologicos') {
      slugAgenteAplicadoRef.current = slugAgenteUrl;
      const qs = proyectoId ? `?proyecto_id=${proyectoId}` : '';
      router.push(`/campo/biologicos${qs}`);
      return;
    }
    if (slugAgenteUrl === 'estres-termico-calor') {
      slugAgenteAplicadoRef.current = slugAgenteUrl;
      const qs = proyectoId ? `?proyecto_id=${proyectoId}` : '';
      router.push(`/campo/estres-termico-calor${qs}`);
      return;
    }
    if (slugAgenteUrl === 'estres-termico-frio') {
      slugAgenteAplicadoRef.current = slugAgenteUrl;
      const qs = proyectoId ? `?proyecto_id=${proyectoId}` : '';
      router.push(`/campo/estres-termico-frio${qs}`);
      return;
    }
    if (slugAgenteUrl === 'factores-disergonomicos') {
      slugAgenteAplicadoRef.current = slugAgenteUrl;
      const qs = proyectoId ? `?proyecto_id=${proyectoId}` : '';
      router.push(`/campo/factores-disergonomicos${qs}`);
      return;
    }
    if (slugAgenteUrl === 'factores-psicosociales') {
      slugAgenteAplicadoRef.current = slugAgenteUrl;
      const qs = proyectoId ? `?proyecto_id=${proyectoId}` : '';
      router.push(`/campo/factores-psicosociales${qs}`);
      return;
    }
    if (slugAgenteUrl === 'iluminacion') {
      slugAgenteAplicadoRef.current = slugAgenteUrl;
      const qs = proyectoId ? `?proyecto_id=${proyectoId}` : '';
      router.push(`/campo/iluminacion${qs}`);
      return;
    }
    if (slugAgenteUrl === 'radiacion-uv') {
      slugAgenteAplicadoRef.current = slugAgenteUrl;
      const qs = proyectoId ? `?proyecto_id=${proyectoId}` : '';
      router.push(`/campo/radiacion-uv${qs}`);
      return;
    }
    if (slugAgenteUrl === 'vibracion-mano-brazo') {
      slugAgenteAplicadoRef.current = slugAgenteUrl;
      const qs = proyectoId ? `?proyecto_id=${proyectoId}` : '';
      router.push(`/campo/vibracion-mano-brazo${qs}`);
      return;
    }
    if (slugAgenteUrl === 'vibracion-cuerpo-completo') {
      slugAgenteAplicadoRef.current = slugAgenteUrl;
      const qs = proyectoId ? `?proyecto_id=${proyectoId}` : '';
      router.push(`/campo/vibracion-cuerpo-completo${qs}`);
      return;
    }
    const nombre = SLUG_A_NOMBRE[slugAgenteUrl];
    if (!nombre) return;
    const ag = agentes.find((a) => a.nombre === nombre);
    if (!ag) return;
    slugAgenteAplicadoRef.current = slugAgenteUrl;
    queueMicrotask(() => setAgenteId(ag.id));
  }, [slugAgenteUrl, agentes, proyectoId, router]);

  const seleccionarEquipo = useCallback((eq: Equipo) => {
    setEquipoId(eq.id);
    setSerieEquipo(eq.numeroSerie);
    setEquipoSeleccionado(eq);
    if (eq.tipoEquipoId) setTipoEquipoId(eq.tipoEquipoId);
    setErrorSerie(null);
  }, []);

  const limpiarEquipoPorSerie = () => {
    setEquipoId('');
    setTipoEquipoId('');
    setEquipoSeleccionado(null);
  };

  const buscarEquipoPorSerie = useCallback(async (serie?: string) => {
    const s = (serie ?? serieEquipo).trim();
    if (!s) {
      setErrorSerie('Ingrese el número de serie');
      return;
    }
    if (!proyectoId) {
      setErrorSerie('Seleccione el proyecto antes de buscar el equipo.');
      return;
    }
    setBuscandoSerie(true);
    setErrorSerie(null);
    try {
      const eq = await apiFetch<EquipoPorSerie>(
        `/equipos/serie/${encodeURIComponent(s)}?proyecto_id=${encodeURIComponent(proyectoId)}`,
      );
      const tipoMatch = tiposEquipo.find((t) => t.nombre === eq.tipo);
      if (tipoMatch) setTipoEquipoId(tipoMatch.id);
      seleccionarEquipo({
        id: eq.id,
        numeroSerie: eq.numeroSerie,
        marca: eq.marca ?? '',
        modelo: eq.modelo ?? '',
        tipoEquipoId: tipoMatch?.id ?? '',
        tipoNombre: eq.tipo,
        estadoCalibracion: eq.estadoCalibracion,
        fechaProximaCalibracion: eq.fechaProximaCalibracion,
      });
    } catch {
      const cached = buscarEquipoCacheado(proyectoId, s);
      if (cached) {
        const tipoMatch = cached.tipoEquipoId
          ? tiposEquipo.find((t) => t.id === cached.tipoEquipoId)
          : tiposEquipo.find((t) => t.nombre === cached.tipoNombre);
        if (tipoMatch) setTipoEquipoId(tipoMatch.id);
        seleccionarEquipo(equipoCacheToEquipo(cached));
      } else {
        setEquipoId('');
        setTipoEquipoId('');
        setEquipoSeleccionado(null);
        setErrorSerie('Equipo no encontrado o no asignado al proyecto.');
      }
    } finally {
      setBuscandoSerie(false);
    }
  }, [serieEquipo, proyectoId, tiposEquipo, seleccionarEquipo]);

  const handleDniChange = (value: string) => {
    const next = normalizarDniInput(value);
    setDniEvaluado(next);
    setErrorDni(null);
    setNombreEvaluado('');
    setPuestoEvaluado('');
    setPersonalId('');
    setSubAreaEvaluado('');
    setProyectoHeadcount('');
  };

  const refrescarCatalogoOnline = useCallback(async () => {
    const ok = await pingApi();
    setApiOnline(ok);
    if (!ok) return false;
    setErrorCatalogo(null);
    try {
      const [a, p, tipos] = await Promise.all([
        apiFetch<Agente[]>('/monitoreo/agentes'),
        apiFetch<Proyecto[]>('/monitoreo/proyectos'),
        apiFetch<TipoEquipo[]>('/equipos/tipos'),
      ]);
      setAgentes(a);
      setProyectos(p);
      setTiposEquipo(tipos);
      writeCatalogoCache(CACHE_KEYS.agentes, a);
      writeCatalogoCache(CACHE_KEYS.proyectos, p);
      writeCatalogoCache(CACHE_KEYS.tiposEquipo, tipos);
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
      const cachedProyectos = readCatalogoCache<Proyecto[]>(CACHE_KEYS.proyectos);
      const cachedTipos = readCatalogoCache<TipoEquipo[]>(CACHE_KEYS.tiposEquipo);
      if (cachedAgentes?.length) setAgentes(cachedAgentes);
      if (cachedProyectos?.length) setProyectos(cachedProyectos);
      if (cachedTipos?.length) setTiposEquipo(cachedTipos);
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
          void refrescarCatalogoOnline();
          const dni = dniRef.current;
          if (DNI_REGEX.test(dni) && !personalIdRef.current) {
            void buscarPersonal(dni);
          }
        });
      }
      wasOnline = ok;
    });
  }, [buscarPersonal, refrescarCatalogoOnline]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!agenteId) {
      setErrorCatalogo('Seleccione un agente de higiene');
      return;
    }
    setGuardando(true);
    setExito(false);
    setErrorCatalogo(null);

    const ficha: Record<string, unknown> = {
      agenteId,
    };

    if (!apiOnline) {
      const guardadoOk = guardarFichaPendiente(ficha);
      setGuardando(false);
      if (!guardadoOk) {
        setErrorCatalogo(
          'No se pudo guardar la ficha en este dispositivo (almacenamiento local lleno o modo privado). La ficha NO se ha guardado.',
        );
        return;
      }
      setPendientesCount(getFichasPendientes().length);
      setExito(true);
      resetForm();
      router.push('/campo/firmas-pendientes');
      return;
    }

    try {
      const creada = await apiFetch<FichaCreada>('/monitoreo/fichas', {
        method: 'POST',
        body: ficha,
      });
      resetForm();
      router.push(`/campo/firmas/${creada.id}`);
    } catch (err) {
      const msg =
        err instanceof ApiError
          ? err.message
          : 'No se pudo guardar la ficha. Verifique los datos e intente de nuevo.';
      setErrorCatalogo(msg);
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
    setErrorHoras(null);
    setValorMin('');
    setValorMax('');
    setValorPico('');
    setValorTwa('');
    setPuntoMonitoreo('');
    setSerieEquipo('');
    setTipoEquipoId('');
    setLmp('');
    setDescripcionTarea('');
    setUbicacion('');
    setFuenteRuido('');
    setFuenteMaquina('');
    setPrecalibracion('');
    setSubAreaEvaluado('');
    setProyectoHeadcount('');
    setNotasCampo('');
    setTimeout(() => setExito(false), 5000);
  };

  const calibracion = equipoSeleccionado
    ? ESTADO_CALIBRACION_LABEL[equipoSeleccionado.estadoCalibracion] ?? { label: equipoSeleccionado.estadoCalibracion, color: 'text-gray-500' }
    : null;

  return (
    <>
      <CampoInformesTabs proyectoId={proyectoId} />
      <div className="max-w-3xl mx-auto">
      {/* Header — solo visual: tipografía, jerarquía y animación de entrada */}
      <div className="flex items-center justify-between mb-6 animate-fade-in-up">
        <h1 className="text-2xl font-bold text-[#0B2341] dark:text-white tracking-tight">Registro de Fichas</h1>
        <div className="flex items-center gap-2">
          {mounted ? (
            <span className={`inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-full transition-colors duration-300 animate-fade-in ${apiOnline ? 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400' : 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400'}`}>
              <span className="relative inline-flex h-2 w-2">
                {apiOnline && (
                  <span className="absolute inline-flex h-full w-full rounded-full bg-green-500 opacity-75 animate-ping" />
                )}
                <span className={`relative inline-flex h-2 w-2 rounded-full ${apiOnline ? 'bg-green-500' : 'bg-amber-500 animate-pulse'}`} />
              </span>
              {apiOnline ? 'MODO ONLINE' : 'MODO OFFLINE — guardado local'}
              {pendientesCount > 0 && ` · ${pendientesCount} pendiente(s)`}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-full bg-gray-100 text-gray-700 dark:bg-white/10 dark:text-gray-300">
              <span className="inline-block h-2 w-2 rounded-full bg-gray-400 animate-pulse" /> Verificando conexión...
            </span>
          )}
        </div>
      </div>

      {/* solo visual: banner con acento lateral y animación de entrada */}
      {mounted && !apiOnline && (
        <div className="mb-4 rounded-xl border-l-[3px] border-l-amber-500 bg-amber-50 px-4 py-3 text-sm text-amber-900 shadow-sm dark:bg-amber-900/20 dark:text-amber-300 animate-fade-in-up">
          <p className="font-semibold tracking-tight">Modo offline activo</p>
          <p className="text-xs mt-1 text-amber-800/90 dark:text-amber-300/80">
            Solo ingrese el DNI del trabajador; nombre y puesto se completarán al sincronizar.
            No recargue la página sin conexión.
            {pendientesCount > 0 && ` ${pendientesCount} ficha(s) pendiente(s) de sincronizar.`}
          </p>
        </div>
      )}

      {/* solo visual: banner con acento lateral y animación de entrada */}
      {mounted && errorCatalogo && !apiOnline && (
        <div className="mb-4 rounded-xl border-l-[3px] border-l-red-500 bg-red-50 px-4 py-3 text-xs text-red-700 shadow-sm dark:bg-red-900/20 dark:text-red-300 animate-fade-in-up">
          {errorCatalogo}
        </div>
      )}

      {/* Cabecera ficha: proyecto + sede — solo visual: glassmorphism, acento lateral, sombra, tipografía y entrada escalonada */}
      <div
        className="mb-6 bg-white/70 dark:bg-[#0e1c2f]/60 backdrop-blur-md border border-gray-200/70 dark:border-white/10 border-l-[3px] border-l-[#185FA5] rounded-xl p-5 space-y-3 shadow-[0_1px_3px_rgba(11,35,65,0.06)] transition-all duration-300 hover:shadow-[0_4px_16px_rgba(11,35,65,0.12)] hover:-translate-y-0.5 animate-fade-in-up"
        style={{ animationDelay: '60ms' }}
      >
        <div className="flex items-start gap-2.5">
          <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#185FA5]/10 text-[#185FA5] dark:bg-[#185FA5]/20 dark:text-[#5a9fd4]">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 2h6a1 1 0 0 1 1 1v2H8V3a1 1 0 0 1 1-1z"/><rect x="5" y="4" width="14" height="18" rx="2"/><path d="M9 11h6M9 15h6M9 19h3"/></svg>
          </span>
          <div>
            <h2 className="text-base font-bold text-[#0B2341] dark:text-[#8ab4cc] tracking-tight">
              Ficha de campo
              {agenteSeleccionado ? (
                <span className="font-normal text-gray-500 dark:text-[#5a7a95]">
                  {' '}— {agenteSeleccionado.nombre}
                </span>
              ) : null}
            </h2>
            <p className="text-[11px] text-gray-400 dark:text-[#3d5a72] mt-0.5">
              Proyecto y sede San Martín (macro Excel: headcount, traslado, inducción).
            </p>
          </div>
        </div>
        <div className="pt-3 border-t border-black/[0.06] dark:border-white/[0.06] space-y-3">
          <div>
            <label className="text-[10.5px] font-semibold uppercase tracking-wider text-gray-500 dark:text-[#5a7a95] block mb-1.5">
              Proyecto
            </label>
            {/* solo visual: wrapper con key para re-disparar la animación de selección */}
            <div key={`proy-${proyectoId}`} className={proyectoId ? 'rounded-lg animate-select-pop' : ''}>
            <select
              value={proyectoId}
              onChange={(e) => {
                const nextId = e.target.value;
                setProyectoId(nextId);
                setDniEvaluado('');
                setNombreEvaluado('');
                setPuestoEvaluado('');
                setAreaEvaluado('');
                setPersonalId('');
                setErrorDni(null);
                limpiarEquipoAlCambiarAgente();
              }}
              required
              form="ficha-campo-form"
              className="w-full border border-gray-300 dark:border-white/10 rounded-lg px-4 py-2.5 text-sm bg-white/80 dark:bg-slate-900/50 text-gray-800 dark:text-white focus:ring-2 focus:ring-[#185FA5]/40 focus:border-[#185FA5] focus:scale-[1.01] outline-none hover:border-[#185FA5]/50 transition-all duration-150"
            >
              <option value="">— Seleccionar proyecto —</option>
              {proyectos.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.codigo ? `${p.codigo} - ${p.nombre}` : p.nombre}
                </option>
              ))}
            </select>
            </div>
          </div>
          {proyectoId && apiOnline ? (
            <div className="animate-fade-in">
              <ProyectoSedeHeaderBar proyectoId={proyectoId} label="Sede San Martín" soloLectura />
            </div>
          ) : proyectoId && !apiOnline ? (
            <p className="text-[10px] text-amber-700 dark:text-amber-400 animate-fade-in">
              Modo offline: la sede del proyecto no se puede cambiar sin conexión.
            </p>
          ) : (
            <p className="text-[11px] text-gray-400 dark:text-[#3d5a72]">
              Seleccione un proyecto para ver la sede asignada al proyecto.
            </p>
          )}
        </div>
      </div>

      <div className="space-y-6">
        {/* Card Agente de Higiene — solo visual: glassmorphism, acento lateral, sombra, tipografía y entrada escalonada */}
        <div
          className="bg-white/70 dark:bg-[#0e1c2f]/60 backdrop-blur-md border border-gray-200/70 dark:border-white/10 border-l-[3px] border-l-[#185FA5] rounded-2xl p-6 space-y-4 shadow-[0_1px_3px_rgba(11,35,65,0.06)] transition-all duration-300 hover:shadow-[0_4px_16px_rgba(11,35,65,0.12)] hover:-translate-y-0.5 animate-fade-in-up"
          style={{ animationDelay: '120ms' }}
        >
          <div className="flex items-start gap-2.5">
            <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#185FA5]/10 text-[#185FA5] dark:bg-[#185FA5]/20 dark:text-[#5a9fd4]">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 2h6v5.5l3.5 8.5a2 2 0 0 1-1.9 2.7H7.4a2 2 0 0 1-1.9-2.7L9 7.5z"/><path d="M9 2h6"/><path d="M7 16h10"/></svg>
            </span>
            <div>
              <h2 className="text-base font-bold text-[#0B2341] dark:text-[#8ab4cc] tracking-tight">Agente de Higiene</h2>
              <p className="text-[11px] text-gray-400 dark:text-[#3d5a72] mt-0.5">
                {indiceAgenteSeleccionado ?? '—'} de {TOTAL_AGENTES_MONITOREO} agentes disponibles
              </p>
            </div>
          </div>

          {/* Selección de Agente */}
          <div>
            <label className="text-[10.5px] font-semibold uppercase tracking-wider text-gray-500 dark:text-[#5a7a95] block mb-1.5">
              Seleccionar agente
            </label>
            {/* solo visual: wrapper con key para re-disparar la animación de selección */}
            <div key={`agente-${agenteId}`} className={agenteId ? 'rounded-lg animate-select-pop' : ''}>
            <select
              value={agenteId}
              onChange={(e) => handleAgenteChange(e.target.value)}
              required
              className="w-full border border-gray-300 dark:border-white/10 rounded-lg px-4 py-3 text-sm bg-white/80 dark:bg-slate-900/50 text-gray-800 dark:text-white focus:ring-2 focus:ring-[#185FA5]/40 focus:border-[#185FA5] focus:scale-[1.01] outline-none hover:border-[#185FA5]/50 transition-all duration-150"
            >
              <option value="">— Seleccionar agente —</option>
              {agentes.map(a => (
                <option key={a.id} value={a.id}>{a.nombre}</option>
              ))}
            </select>
            </div>
          </div>
        </div>

      </div>
      </div>
    </>
  );
}

export default function CampoPage() {
  return (
    <Suspense
      fallback={
        <div className="max-w-3xl mx-auto p-6 text-sm text-gray-500">Cargando ficha de campo…</div>
      }
    >
      <CampoPageContent />
    </Suspense>
  );
}
