'use client';

import { useState, useEffect, useCallback, useMemo, useRef, useSyncExternalStore, Suspense } from 'react';
import Link from 'next/link';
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
  const equipos = readCatalogoCache<Equipo[]>(CACHE_KEYS.equipos);
  return !agentes?.length || !proyectos?.length || !equipos?.length;
}

interface FichaCreada {
  id: string;
}

function CampoPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [agentes, setAgentes] = useState<Agente[]>([]);
  const [equipos, setEquipos] = useState<Equipo[]>([]);
  const [tiposEquipo, setTiposEquipo] = useState<TipoEquipo[]>([]);
  const [tipoEquipoId, setTipoEquipoId] = useState('');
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
  const [dniListaAbierta, setDniListaAbierta] = useState(false);
  const [sugerenciasDni, setSugerenciasDni] = useState<PersonalResult[]>([]);
  const [cargandoSugerenciasDni, setCargandoSugerenciasDni] = useState(false);
  const [errorDni, setErrorDni] = useState<string | null>(null);

  const [horaInicio, setHoraInicio] = useState('');
  const [horaFin, setHoraFin] = useState('');
  const [valorMin, setValorMin] = useState('');
  const [valorMax, setValorMax] = useState('');
  const [valorPico, setValorPico] = useState('');
  const [valorTwa, setValorTwa] = useState('');
  const [puntoMonitoreo, setPuntoMonitoreo] = useState('');
  const [serieEquipo, setSerieEquipo] = useState('');
  const [serieListaAbierta, setSerieListaAbierta] = useState(false);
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

  const equiposSugeridos = useMemo(() => {
    const q = serieEquipo.trim().toLowerCase();
    const list = q
      ? equipos.filter((e) => e.numeroSerie.toLowerCase().includes(q))
      : equipos;
    return list.slice(0, 40);
  }, [equipos, serieEquipo]);

  const tipoEquipoLabel = useMemo(() => {
    if (equipoSeleccionado?.tipoNombre) return equipoSeleccionado.tipoNombre;
    return tiposEquipo.find((t) => t.id === tipoEquipoId)?.nombre ?? '';
  }, [tipoEquipoId, tiposEquipo, equipoSeleccionado]);

  const sugerenciasDniVisibles = useMemo(() => {
    if (!apiOnline || !dniListaAbierta || esSinHeadcount) return [];
    return sugerenciasDni;
  }, [apiOnline, dniListaAbierta, esSinHeadcount, sugerenciasDni]);

  const puedeGuardar =
    !!agenteId &&
    !!equipoId &&
    !!tipoEquipoId &&
    !!proyectoId &&
    (esPuesto
      ? DNI_REGEX.test(dniEvaluado)
      : esArea
        ? !!(puntoMonitoreo.trim() || ubicacion.trim() || areaEvaluado.trim())
        : !!puntoMonitoreo.trim()) &&
    (!horaInicio || !horaFin || horaFinEsPosteriorAInicio(horaInicio, horaFin));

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
      setDniListaAbierta(false);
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
      setDniListaAbierta(false);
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
    setSerieListaAbierta(false);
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

  useEffect(() => {
    if (!apiOnline || !dniListaAbierta || esSinHeadcount || !proyectoId) {
      if (!proyectoId) queueMicrotask(() => setSugerenciasDni([]));
      return;
    }
    const q = dniEvaluado.trim();
    if (!q) return;

    const timer = window.setTimeout(() => {
      setCargandoSugerenciasDni(true);
      const qs = new URLSearchParams({ q, proyecto_id: proyectoId });
      void apiFetch<PersonalResult[]>(`/monitoreo/personal/buscar?${qs}`)
        .then(setSugerenciasDni)
        .catch(() => setSugerenciasDni([]))
        .finally(() => setCargandoSugerenciasDni(false));
    }, 250);
    return () => window.clearTimeout(timer);
  }, [dniEvaluado, apiOnline, dniListaAbierta, esSinHeadcount, proyectoId]);

  const seleccionarPersonalDni = useCallback(
    (dni: string) => {
      setDniEvaluado(dni);
      setDniListaAbierta(false);
      void buscarPersonal(dni);
    },
    [buscarPersonal],
  );

  const seleccionarEquipo = useCallback((eq: Equipo) => {
    setEquipoId(eq.id);
    setSerieEquipo(eq.numeroSerie);
    setEquipoSeleccionado(eq);
    if (eq.tipoEquipoId) setTipoEquipoId(eq.tipoEquipoId);
    setErrorSerie(null);
    setSerieListaAbierta(false);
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
    if (!apiOnline) {
      setErrorSerie('Búsqueda por serie requiere conexión');
      return;
    }
    setBuscandoSerie(true);
    setErrorSerie(null);
    try {
      const eq = await apiFetch<EquipoPorSerie>(`/equipos/serie/${encodeURIComponent(s)}`);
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
      const enLista = equipos.some((e) => e.id === eq.id);
      if (!enLista) {
        const tipoId = tipoMatch?.id ?? '';
        setEquipos((prev) => [
          ...prev,
          {
            id: eq.id,
            numeroSerie: eq.numeroSerie,
            marca: eq.marca ?? '',
            modelo: eq.modelo ?? '',
            tipoEquipoId: tipoId,
            tipoNombre: eq.tipo,
            estadoCalibracion: eq.estadoCalibracion,
            fechaProximaCalibracion: eq.fechaProximaCalibracion,
          },
        ]);
      }
    } catch {
      setEquipoId('');
      setTipoEquipoId('');
      setEquipoSeleccionado(null);
      setErrorSerie('Equipo no encontrado con esa serie');
    } finally {
      setBuscandoSerie(false);
    }
  }, [serieEquipo, apiOnline, equipos, tiposEquipo, seleccionarEquipo]);

  const handleDniChange = (value: string) => {
    const next = normalizarDniInput(value);
    setDniEvaluado(next);
    setErrorDni(null);
    setNombreEvaluado('');
    setPuestoEvaluado('');
    setPersonalId('');
    setSubAreaEvaluado('');
    setProyectoHeadcount('');
    setSugerenciasDni([]);
    if (apiOnline && next.length > 0) setDniListaAbierta(true);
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
      const [a, e, p, tipos] = await Promise.all([
        apiFetch<Agente[]>('/monitoreo/agentes'),
        apiFetch<Equipo[]>('/monitoreo/equipos'),
        apiFetch<Proyecto[]>('/monitoreo/proyectos'),
        apiFetch<TipoEquipo[]>('/equipos/tipos'),
      ]);
      setAgentes(a);
      setEquipos(e);
      setProyectos(p);
      setTiposEquipo(tipos);
      writeCatalogoCache(CACHE_KEYS.agentes, a);
      writeCatalogoCache(CACHE_KEYS.proyectos, p);
      writeCatalogoCache(CACHE_KEYS.equipos, e);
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
      const cachedEquipos = readCatalogoCache<Equipo[]>(CACHE_KEYS.equipos);
      const cachedProyectos = readCatalogoCache<Proyecto[]>(CACHE_KEYS.proyectos);
      const cachedTipos = readCatalogoCache<TipoEquipo[]>(CACHE_KEYS.tiposEquipo);
      if (cachedAgentes?.length) setAgentes(cachedAgentes);
      if (cachedEquipos?.length) setEquipos(cachedEquipos);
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
    if (esPuesto && !DNI_REGEX.test(dniEvaluado)) {
      setErrorDni('El DNI debe ser numérico y tener como máximo 8 dígitos');
      return;
    }
    if (esArea && !puntoMonitoreo.trim() && !ubicacion.trim() && !areaEvaluado.trim()) {
      setErrorCatalogo('Indique el área o ubicación evaluada');
      return;
    }
    if (esFuente && !puntoMonitoreo.trim()) {
      setErrorCatalogo('Indique el punto físico / fuente de monitoreo');
      return;
    }
    if (!agenteId || !proyectoId || !equipoId) {
      setErrorCatalogo('Seleccione agente, proyecto y equipo (requiere catálogo cargado previamente con conexión).');
      return;
    }
    if (!horaInicio || !horaFin || !horaFinEsPosteriorAInicio(horaInicio, horaFin)) {
      setErrorHoras(MSJ_HORAS_CAMPO_INVALIDAS);
      return;
    }
    setGuardando(true);
    setExito(false);
    setErrorDni(null);
    setErrorHoras(null);

    let trabajadorId = personalId;
    let trabajadorNombre = nombreEvaluado;
    let trabajadorPuesto = puestoEvaluado;

    if (esPuesto && apiOnline && !trabajadorId) {
      const p = await buscarPersonal(dniEvaluado);
      if (!p) {
        setGuardando(false);
        return;
      }
      trabajadorId = p.id;
      trabajadorNombre = p.nombreCompleto ?? `${p.nombres} ${p.apellidos}`.trim();
      trabajadorPuesto = p.puestoReal ?? p.cargo ?? '';
    }

    const datosAgente: Record<string, unknown> = {};
    if (descripcionTarea.trim()) datosAgente.descripcionTarea = descripcionTarea.trim();
    if (ubicacion.trim()) datosAgente.ubicacion = ubicacion.trim();
    if (fuenteRuido.trim()) datosAgente.fuenteRuido = fuenteRuido.trim();
    if (fuenteMaquina.trim()) datosAgente.fuenteMaquina = fuenteMaquina.trim();
    if (precalibracion.trim()) datosAgente.precalibracion = precalibracion.trim();
    if (lmp.trim()) datosAgente.lmp = Number(lmp);

    const ficha: Record<string, unknown> = {
      proyectoId,
      equipoId,
      agenteId,
      vinculacionTipo: configFicha.vinculacion,
      datosAgente,
      fechaCampo: new Date().toISOString().split('T')[0],
      horaInicio,
      horaFin,
      valorMin: valorMin ? Number(valorMin) : undefined,
      valorMax: valorMax ? Number(valorMax) : undefined,
      valorPico: valorPico ? Number(valorPico) : undefined,
      valorTwa: valorTwa ? Number(valorTwa) : undefined,
      unidad: configMedicion.unidad,
      limitePermisible: lmp ? Number(lmp) : undefined,
      puntoMonitoreo: puntoMonitoreo || fuenteMaquina || undefined,
      notasCampo: notasCampo || undefined,
      pendienteOffline: !apiOnline,
    };

    if (esPuesto) {
      ficha.dniEvaluado = dniEvaluado;
      if (apiOnline) {
        ficha.nombreEvaluado = trabajadorNombre;
        ficha.puestoEvaluado = trabajadorPuesto || undefined;
        ficha.areaEvaluado = areaEvaluado || undefined;
        ficha.personalId = trabajadorId;
      } else {
        ficha.areaEvaluado = areaEvaluado || undefined;
      }
    } else if (esArea) {
      const area = puntoMonitoreo.trim() || ubicacion.trim() || areaEvaluado.trim();
      ficha.nombreEvaluado = area;
      ficha.areaEvaluado = area;
      ficha.puntoMonitoreo = area;
    } else {
      ficha.nombreEvaluado = puntoMonitoreo.trim();
      ficha.areaEvaluado = ubicacion.trim() || areaEvaluado || undefined;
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
    setDniListaAbierta(false);
    setSugerenciasDni([]);
    setHoraInicio('');
    setHoraFin('');
    setErrorHoras(null);
    setValorMin('');
    setValorMax('');
    setValorPico('');
    setValorTwa('');
    setPuntoMonitoreo('');
    setSerieEquipo('');
    setSerieListaAbierta(false);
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

      {/* Cabecera ficha: proyecto + sede (todos los agentes de higiene) */}
      <div className="mb-6 bg-white dark:bg-[#0e1c2f] border border-gray-200 dark:border-white/10 rounded-xl p-4 space-y-3 shadow-sm">
        <div>
          <h2 className="text-[15px] font-semibold text-gray-800 dark:text-[#8ab4cc]">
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
        <div className="pt-2 border-t border-black/[0.06] dark:border-white/[0.06] space-y-3">
          <div>
            <label className="text-[10.5px] font-semibold uppercase tracking-wide text-gray-500 dark:text-[#5a7a95] block mb-1">
              Proyecto
            </label>
            <select
              value={proyectoId}
              onChange={(e) => setProyectoId(e.target.value)}
              required
              form="ficha-campo-form"
              className="w-full border border-gray-300 dark:border-white/10 rounded-xl px-4 py-2.5 text-sm bg-white dark:bg-slate-900/50 text-gray-800 dark:text-white focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
            >
              <option value="">— Seleccionar proyecto —</option>
              {proyectos.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.codigo ? `${p.codigo} - ${p.nombre}` : p.nombre}
                </option>
              ))}
            </select>
          </div>
          {proyectoId && apiOnline ? (
            <ProyectoSedeHeaderBar proyectoId={proyectoId} label="Sede San Martín" soloLectura />
          ) : proyectoId && !apiOnline ? (
            <p className="text-[10px] text-amber-700 dark:text-amber-400">
              Modo offline: la sede del proyecto no se puede cambiar sin conexión.
            </p>
          ) : (
            <p className="text-[11px] text-gray-400 dark:text-[#3d5a72]">
              Seleccione un proyecto para ver la sede asignada al proyecto.
            </p>
          )}
        </div>
      </div>

      <form id="ficha-campo-form" onSubmit={handleSubmit} className="space-y-6">
        {/* Card principal */}
        <div className="bg-white dark:bg-[#0e1c2f] border border-gray-200 dark:border-white/10 rounded-2xl p-6 space-y-6 shadow-sm">

          {/* Selección de Agente */}
          <div>
            <label className="flex items-center gap-2 text-sm font-semibold text-gray-700 dark:text-[#8ab4cc] mb-2">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>
              Seleccionar Agente de Higiene ({indiceAgenteSeleccionado ?? '—'} de {TOTAL_AGENTES_MONITOREO})
            </label>
            <select
              value={agenteId}
              onChange={(e) => handleAgenteChange(e.target.value)}
              required
              className="w-full border border-gray-300 dark:border-white/10 rounded-xl px-4 py-3 text-sm bg-white dark:bg-slate-900/50 text-gray-800 dark:text-white focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
            >
              <option value="">— Seleccionar agente —</option>
              {agentes.map(a => (
                <option key={a.id} value={a.id}>{a.nombre}</option>
              ))}
            </select>
          </div>

          {esSinHeadcount ? (
          <div>
            <h3 className="flex items-center gap-2 text-sm font-semibold text-blue-700 dark:text-blue-400 mb-3">
              {esArea ? 'Área evaluada (sin trabajador)' : 'Fuente / punto físico (sin trabajador)'}
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <label className="text-xs text-gray-500 dark:text-gray-400 mb-1 block">
                  {esArea ? 'Área o ubicación evaluada *' : 'Punto de monitoreo / máquina / fuente *'}
                </label>
                <input
                  type="text"
                  value={puntoMonitoreo}
                  onChange={e => setPuntoMonitoreo(e.target.value)}
                  required
                  placeholder={esArea ? 'Ej: Planta concentradora — Nivel 2' : 'Ej: Chancadora primaria — Nivel 1'}
                  className="w-full border border-gray-300 dark:border-white/10 rounded-xl px-4 py-2.5 text-sm bg-white dark:bg-slate-900/50 text-gray-800 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              {configFicha.camposExtra.includes('fuenteMaquina') && (
                <div>
                  <label className="text-xs text-gray-500 dark:text-gray-400 mb-1 block">Fuente / máquina</label>
                  <input
                    type="text"
                    value={fuenteMaquina}
                    onChange={e => setFuenteMaquina(e.target.value)}
                    className="w-full border border-gray-300 dark:border-white/10 rounded-xl px-4 py-2.5 text-sm bg-white dark:bg-slate-900/50 text-gray-800 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              )}
              {configFicha.camposExtra.includes('ubicacion') && (
                <div>
                  <label className="text-xs text-gray-500 dark:text-gray-400 mb-1 block">Ubicación</label>
                  <input
                    type="text"
                    value={ubicacion}
                    onChange={e => setUbicacion(e.target.value)}
                    className="w-full border border-gray-300 dark:border-white/10 rounded-xl px-4 py-2.5 text-sm bg-white dark:bg-slate-900/50 text-gray-800 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              )}
            </div>
          </div>
          ) : (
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
                {!proyectoId && (
                  <p className="text-[10px] text-amber-600 dark:text-amber-400 mb-1">
                    Seleccione el proyecto para buscar trabajadores asignados a ese proyecto.
                  </p>
                )}
                <div className="flex gap-2">
                  <input
                    type="text"
                    inputMode="numeric"
                    autoComplete="off"
                    disabled={!proyectoId}
                    value={dniEvaluado}
                    onChange={(e) => handleDniChange(e.target.value)}
                    onFocus={() => {
                      if (apiOnline) setDniListaAbierta(true);
                    }}
                    onClick={() => {
                      if (apiOnline) setDniListaAbierta(true);
                    }}
                    onBlur={() => {
                      window.setTimeout(() => setDniListaAbierta(false), 200);
                      if (apiOnline && DNI_REGEX.test(dniEvaluado) && !personalId) {
                        void buscarPersonal(dniEvaluado);
                      }
                    }}
                    placeholder={DNI_DEMO_CAMPO}
                    maxLength={DNI_MAX_DIGITOS}
                    pattern="\d{1,8}"
                    title="DNI numérico de hasta 8 dígitos"
                    required={esPuesto}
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
                {apiOnline && dniListaAbierta && !personalId && (
                  <div className="mt-2 rounded-xl border border-gray-200 dark:border-white/10 overflow-hidden">
                    <p className="px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400 bg-gray-50 dark:bg-slate-900/40">
                      DNIs encontrados ({sugerenciasDniVisibles.length})
                    </p>
                    <ul className="max-h-36 overflow-y-auto divide-y divide-gray-100 dark:divide-white/5">
                      {cargandoSugerenciasDni ? (
                        <li className="px-3 py-2 text-xs text-gray-500">Buscando…</li>
                      ) : sugerenciasDniVisibles.length === 0 ? (
                        <li className="px-3 py-2 text-xs text-gray-500">
                          {dniEvaluado.trim() ? 'Sin coincidencias' : 'Escriba para filtrar'}
                        </li>
                      ) : (
                        sugerenciasDniVisibles.map((p) => (
                          <li key={p.id}>
                            <button
                              type="button"
                              onMouseDown={(e) => {
                                e.preventDefault();
                                seleccionarPersonalDni(p.dni);
                              }}
                              className="w-full text-left px-3 py-2 text-sm hover:bg-blue-50 dark:hover:bg-blue-900/20 text-gray-800 dark:text-gray-200"
                            >
                              <span className="font-mono font-semibold text-blue-800 dark:text-blue-300">
                                {p.dni}
                              </span>
                              <span className="ml-2 text-xs text-gray-600 dark:text-gray-400">
                                {p.nombreCompleto ?? `${p.nombres} ${p.apellidos}`}
                              </span>
                            </button>
                          </li>
                        ))
                      )}
                    </ul>
                  </div>
                )}
                <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                  {apiOnline ? (
                    <>
                      Escriba el DNI y elija de la lista, o complete los 8 dígitos (ej.{' '}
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
              {apiOnline && subAreaEvaluado && (
                <div>
                  <label className="text-xs text-gray-500 dark:text-gray-400 mb-1 block">Subárea / Proyecto</label>
                  <input
                    type="text"
                    value={proyectoHeadcount || subAreaEvaluado}
                    readOnly
                    className="w-full border border-gray-300 dark:border-white/10 rounded-xl px-4 py-2.5 text-sm bg-gray-50 dark:bg-slate-900/30 text-gray-800 dark:text-white outline-none"
                  />
                </div>
              )}
            </div>
          </div>
          )}

          {/* Equipo Utilizado */}
          <div>
            <h3 className="flex items-center gap-2 text-sm font-semibold text-blue-700 dark:text-blue-400 mb-3">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="2" y="7" width="20" height="14" rx="2" ry="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/></svg>
              Equipo Utilizado
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="text-xs text-gray-500 dark:text-gray-400 mb-1 block">N° de serie *</label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={serieEquipo}
                    onFocus={() => setSerieListaAbierta(true)}
                    onClick={() => setSerieListaAbierta(true)}
                    onChange={(e) => {
                      setSerieEquipo(e.target.value);
                      setErrorSerie(null);
                      limpiarEquipoPorSerie();
                      setSerieListaAbierta(true);
                    }}
                    onBlur={() => {
                      window.setTimeout(() => setSerieListaAbierta(false), 200);
                      if (apiOnline && serieEquipo.trim()) {
                        void buscarEquipoPorSerie();
                      }
                    }}
                    placeholder="Escanear o escribir serie"
                    className="flex-1 border border-gray-300 dark:border-white/10 rounded-xl px-4 py-2.5 text-sm bg-white dark:bg-slate-900/50 text-gray-800 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  <button
                    type="button"
                    disabled={buscandoSerie || !apiOnline}
                    onClick={() => void buscarEquipoPorSerie()}
                    className="px-3 py-2 text-xs font-medium rounded-xl border border-blue-200 text-blue-700 dark:border-blue-700/50 dark:text-blue-300 disabled:opacity-40"
                  >
                    {buscandoSerie ? '…' : 'Buscar'}
                  </button>
                </div>
                {errorSerie && <p className="mt-1 text-xs text-red-600 dark:text-red-400">{errorSerie}</p>}
                {serieListaAbierta && (
                  <div className="mt-2 rounded-xl border border-gray-200 dark:border-white/10 overflow-hidden">
                    <p className="px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400 bg-gray-50 dark:bg-slate-900/40">
                      Series disponibles ({equiposSugeridos.length})
                    </p>
                    <ul className="max-h-36 overflow-y-auto divide-y divide-gray-100 dark:divide-white/5">
                      {equiposSugeridos.length === 0 ? (
                        <li className="px-3 py-2 text-xs text-gray-500">Sin coincidencias</li>
                      ) : (
                        equiposSugeridos.map((eq) => (
                          <li key={eq.id}>
                            <button
                              type="button"
                              onMouseDown={(e) => {
                                e.preventDefault();
                                seleccionarEquipo(eq);
                              }}
                              className={`w-full text-left px-3 py-2 text-sm hover:bg-blue-50 dark:hover:bg-blue-900/20 ${
                                equipoId === eq.id ? 'bg-blue-50 dark:bg-blue-900/30 font-semibold text-blue-800 dark:text-blue-300' : 'text-gray-800 dark:text-gray-200'
                              }`}
                            >
                              <span className="font-mono">{eq.numeroSerie}</span>
                            </button>
                          </li>
                        ))
                      )}
                    </ul>
                  </div>
                )}
              </div>
              <div>
                <label className="text-xs text-gray-500 dark:text-gray-400 mb-1 block">Tipo de equipo</label>
                <input
                  type="text"
                  value={tipoEquipoLabel}
                  readOnly
                  placeholder="Se detecta al ingresar la serie"
                  className="w-full border border-gray-300 dark:border-white/10 rounded-xl px-4 py-2.5 text-sm bg-gray-50 dark:bg-slate-900/30 text-gray-800 dark:text-white outline-none"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="text-xs text-gray-500 dark:text-gray-400 mb-1 block">Marca / Modelo</label>
                <input
                  type="text"
                  value={equipoSeleccionado ? `${equipoSeleccionado.marca || '—'} / ${equipoSeleccionado.modelo || '—'}` : ''}
                  readOnly
                  placeholder="Se autocompleta al elegir la serie"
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

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {configFicha.camposExtra.includes('lmp') && (
              <div>
                <label className="text-xs text-gray-500 dark:text-gray-400 mb-1 block">LMP ({configMedicion.unidad})</label>
                <input
                  type="number"
                  step={configMedicion.step}
                  value={lmp}
                  onChange={e => setLmp(e.target.value)}
                  className="w-full border border-gray-300 dark:border-white/10 rounded-xl px-4 py-2.5 text-sm bg-white dark:bg-slate-900/50 text-gray-800 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            )}
            {configFicha.camposExtra.includes('descripcionTarea') && (
              <div className="sm:col-span-2">
                <label className="text-xs text-gray-500 dark:text-gray-400 mb-1 block">Descripción de tarea</label>
                <input
                  type="text"
                  value={descripcionTarea}
                  onChange={e => setDescripcionTarea(e.target.value)}
                  className="w-full border border-gray-300 dark:border-white/10 rounded-xl px-4 py-2.5 text-sm bg-white dark:bg-slate-900/50 text-gray-800 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            )}
            {configFicha.camposExtra.includes('ubicacion') && (
              <div>
                <label className="text-xs text-gray-500 dark:text-gray-400 mb-1 block">Ubicación</label>
                <input
                  type="text"
                  value={ubicacion}
                  onChange={e => setUbicacion(e.target.value)}
                  className="w-full border border-gray-300 dark:border-white/10 rounded-xl px-4 py-2.5 text-sm bg-white dark:bg-slate-900/50 text-gray-800 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            )}
            {configFicha.camposExtra.includes('fuenteRuido') && (
              <div>
                <label className="text-xs text-gray-500 dark:text-gray-400 mb-1 block">Fuente de ruido</label>
                <input
                  type="text"
                  value={fuenteRuido}
                  onChange={e => setFuenteRuido(e.target.value)}
                  className="w-full border border-gray-300 dark:border-white/10 rounded-xl px-4 py-2.5 text-sm bg-white dark:bg-slate-900/50 text-gray-800 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            )}
            {configFicha.camposExtra.includes('precalibracion') && (
              <div>
                <label className="text-xs text-gray-500 dark:text-gray-400 mb-1 block">Precalibración</label>
                <input
                  type="text"
                  value={precalibracion}
                  onChange={e => setPrecalibracion(e.target.value)}
                  className="w-full border border-gray-300 dark:border-white/10 rounded-xl px-4 py-2.5 text-sm bg-white dark:bg-slate-900/50 text-gray-800 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            )}
          </div>

          {configFicha.importarDataEquipo && (
            <p className="text-xs text-blue-600 dark:text-cyan-400">
              Tras guardar, puede importar Min/Máx/TWA desde{' '}
              <Link href="/campo/carga-data" className="underline font-semibold">Cargar data de equipo</Link>.
            </p>
          )}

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
                  onChange={(e) => {
                    setHoraInicio(e.target.value);
                    setErrorHoras(null);
                  }}
                  required
                  className="w-full border border-gray-300 dark:border-white/10 rounded-xl px-4 py-2.5 text-sm bg-white dark:bg-slate-900/50 text-gray-800 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="text-xs text-gray-500 dark:text-gray-400 mb-1 block">Hora de Fin</label>
                <input
                  type="time"
                  value={horaFin}
                  onChange={(e) => {
                    setHoraFin(e.target.value);
                    setErrorHoras(null);
                  }}
                  required
                  className="w-full border border-gray-300 dark:border-white/10 rounded-xl px-4 py-2.5 text-sm bg-white dark:bg-slate-900/50 text-gray-800 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              {errorHoras && (
                <p className="col-span-2 text-xs text-red-600 dark:text-red-400">{errorHoras}</p>
              )}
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
            {esPuesto && (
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
            )}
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
