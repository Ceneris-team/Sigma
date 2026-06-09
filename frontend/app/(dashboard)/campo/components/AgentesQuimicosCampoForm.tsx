'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  IconArrowLeft,
  IconDeviceFloppy,
  IconLoader2,
  IconX,
} from '@tabler/icons-react';
import { apiFetch, getErrorMessage } from '@/lib/api';
import { useAuth } from '@/modules/auth/hooks/useAuth';
import { ProyectoSedeHeaderBar } from '@/components/cronograma/ProyectoSedeHeaderBar';
import { SerieBuscador, type EquipoCatalogoSerie } from './SerieBuscador';
import type { AgentesQuimicosCampoConfig } from '../agentes-quimicos-campo.config';

const ESTADO_CAL_LABEL: Record<string, string> = {
  vigente: 'Vigente',
  por_vencer: 'Por vencer',
  vencida: 'Vencida',
  sin_certificado: 'Sin certificado',
};

const inputReadonly =
  'w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.06] dark:border-white/[0.06] bg-gray-50 dark:bg-[#0a1828]/60 text-gray-700 dark:text-gray-300 outline-none cursor-default';

const inputCls =
  'w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-[#0a1828]';

interface Proyecto { id: string; codigo: string | null; nombre: string; }
interface Agente { id: string; nombre: string; }
interface PersonalResult {
  id: string;
  dni: string;
  nombres: string;
  apellidos: string;
  cargo: string | null;
  nombreCompleto?: string;
  puestoReal?: string | null;
  area?: string | null;
}

interface EquipoSerie {
  id: string;
  numeroSerie: string;
  marca: string | null;
  modelo: string | null;
  tipo: string;
  categoria: string;
  estadoCalibracion: string;
  asignadoAlProyecto?: boolean;
}

const EMPRESA_DEFAULT = 'San Martin Contratistas Generales';
const MAX_CASSETTES = 5;
const MAX_TAREAS = 4;

interface CassetteRow {
  codigo: string;
  horaInicio: string;
  horaFin: string;
}

interface TareaRow {
  hora: string;
  horaInicio: string;
  horaFin: string;
  descripcion: string;
  mayorGeneracion: string;
  ubicacion: string;
}

function filasCassetteVacias(cantidad = 1): CassetteRow[] {
  return Array.from({ length: cantidad }, () => ({
    codigo: '',
    horaInicio: '07:00',
    horaFin: '19:00',
  }));
}

function filasTareaVacias(): TareaRow[] {
  return Array.from({ length: MAX_TAREAS }, () => ({
    hora: '',
    horaInicio: '',
    horaFin: '',
    descripcion: '',
    mayorGeneracion: '',
    ubicacion: '',
  }));
}

function SiNoOpciones({
  groupName,
  valor,
  onChange,
  disabled,
}: {
  groupName: string;
  valor: boolean | null;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <div className="flex items-center gap-4 text-[12px]">
      <label className="flex items-center gap-1.5 cursor-pointer">
        <input
          type="radio"
          name={groupName}
          checked={valor === true}
          onChange={() => onChange(true)}
          disabled={disabled}
        />
        Sí
      </label>
      <label className="flex items-center gap-1.5 cursor-pointer">
        <input
          type="radio"
          name={groupName}
          checked={valor === false}
          onChange={() => onChange(false)}
          disabled={disabled}
        />
        No
      </label>
    </div>
  );
}

function esBombaMuestreo(tipoNombre: string): boolean {
  const n = tipoNombre.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  return (
    n.includes('bomba') ||
    n.includes('muestreo') ||
    n.includes('partic') ||
    n.includes('ciclo') ||
    n.includes('quim')
  );
}

function esCalibrador(tipoNombre: string): boolean {
  const n = tipoNombre.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  return n.includes('calibr');
}

function promedioFlujo(...vals: string[]): string | undefined {
  const nums = vals
    .filter((val) => val.trim())
    .map((val) => Number(val.replace(',', '.')))
    .filter((n) => !Number.isNaN(n));
  if (!nums.length) return undefined;
  return (nums.reduce((a, b) => a + b, 0) / nums.length).toFixed(3);
}

const DNI_MAX_DIGITOS = 8;

export function AgentesQuimicosCampoForm({ config }: { config: AgentesQuimicosCampoConfig }) {
  const esHumos = config.variant === 'humos_metalicos';
  const requiereLmp = config.requiereLmp !== false;
  const muestraTwa = config.muestraTwa !== false;
  const router = useRouter();
  const searchParams = useSearchParams();
  const { usuario } = useAuth();
  const proyectoIdParam = searchParams.get('proyecto_id') ?? '';

  const [proyectos, setProyectos] = useState<Proyecto[]>([]);
  const [agenteId, setAgenteId] = useState('');
  const [proyectoId, setProyectoId] = useState(proyectoIdParam);
  const [codigoCadena, setCodigoCadena] = useState('');
  const [monitoristaPrefill, setMonitoristaPrefill] = useState('');
  const monitoristaNombre = useMemo(() => {
    if (monitoristaPrefill) return monitoristaPrefill;
    if (usuario) return `${usuario.nombres} ${usuario.apellidos}`.trim();
    return '';
  }, [monitoristaPrefill, usuario]);

  const [loading, setLoading] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');
  const [fichaId, setFichaId] = useState<string | undefined>();

  const [fechaCampo, setFechaCampo] = useState('');
  const [horaInicio, setHoraInicio] = useState('07:00');
  const [horaFin, setHoraFin] = useState('19:00');
  const [dni, setDni] = useState('');
  const [nombre, setNombre] = useState('');
  const [puesto, setPuesto] = useState('');
  const [area, setArea] = useState('');
  const [personalId, setPersonalId] = useState('');
  const [ubicacion, setUbicacion] = useState('');
  const [dniListaAbierta, setDniListaAbierta] = useState(false);
  const [sugerenciasDni, setSugerenciasDni] = useState<PersonalResult[]>([]);
  const [cargandoSugerenciasDni, setCargandoSugerenciasDni] = useState(false);
  const [buscandoTrabajador, setBuscandoTrabajador] = useState(false);
  const [errorDni, setErrorDni] = useState('');

  const [serieBomba, setSerieBomba] = useState('');
  const [equipoId, setEquipoId] = useState('');
  const [marcaBomba, setMarcaBomba] = useState('');
  const [modeloBomba, setModeloBomba] = useState('');
  const [estadoCalBomba, setEstadoCalBomba] = useState('');
  const [errorBomba, setErrorBomba] = useState('');
  const [buscandoBomba, setBuscandoBomba] = useState(false);
  const [serieBombaListaAbierta, setSerieBombaListaAbierta] = useState(false);
  const [sugerenciasBomba, setSugerenciasBomba] = useState<EquipoCatalogoSerie[]>([]);
  const [cargandoSugerenciasBomba, setCargandoSugerenciasBomba] = useState(false);

  const [serieCalibrador, setSerieCalibrador] = useState('');
  const [calibradorId, setCalibradorId] = useState('');
  const [marcaCalibrador, setMarcaCalibrador] = useState('');
  const [modeloCalibrador, setModeloCalibrador] = useState('');
  const [estadoCalCalibrador, setEstadoCalCalibrador] = useState('');
  const [errorCalibrador, setErrorCalibrador] = useState('');
  const [buscandoCalibrador, setBuscandoCalibrador] = useState(false);
  const [serieCalibradorListaAbierta, setSerieCalibradorListaAbierta] = useState(false);
  const [sugerenciasCalibrador, setSugerenciasCalibrador] = useState<EquipoCatalogoSerie[]>([]);
  const [cargandoSugerenciasCalibrador, setCargandoSugerenciasCalibrador] = useState(false);

  const [lmp, setLmp] = useState(config.defaultLmp);
  const [flujoEvaluacion, setFlujoEvaluacion] = useState('2.5');
  const [tiempoExposicion, setTiempoExposicion] = useState('12h');
  const [cassettes, setCassettes] = useState<CassetteRow[]>(() => filasCassetteVacias());
  const [flujoPre1, setFlujoPre1] = useState('');
  const [flujoPre2, setFlujoPre2] = useState('');
  const [flujoPre3, setFlujoPre3] = useState('');
  const [flujoPost1, setFlujoPost1] = useState('');
  const [flujoPost2, setFlujoPost2] = useState('');
  const [flujoPost3, setFlujoPost3] = useState('');
  const [tareas, setTareas] = useState<TareaRow[]>(() => filasTareaVacias());

  const [materialAporte, setMaterialAporte] = useState('');
  const [metalBase, setMetalBase] = useState('');
  const [tareaMonitoreo, setTareaMonitoreo] = useState('');

  const [cuentaRespirador, setCuentaRespirador] = useState<boolean | null>(null);
  const [respiradorMarcaModelo, setRespiradorMarcaModelo] = useState('');
  const [respiradorFrecuencia, setRespiradorFrecuencia] = useState('');
  const [cuentaFiltro, setCuentaFiltro] = useState<boolean | null>(null);
  const [filtroTipo, setFiltroTipo] = useState('');
  const [filtroCodigo, setFiltroCodigo] = useState('');
  const [filtroFrecuencia, setFiltroFrecuencia] = useState('');
  const [cuentaMascarilla, setCuentaMascarilla] = useState<boolean | null>(null);
  const [mascarillaModelo, setMascarillaModelo] = useState('');
  const [mascarillaFrecuencia, setMascarillaFrecuencia] = useState('');
  const [cuentaCaretaSoldar, setCuentaCaretaSoldar] = useState<boolean | null>(null);
  const [caretaMarcaModelo, setCaretaMarcaModelo] = useState('');

  const [fuenteExposicion, setFuenteExposicion] = useState('');
  const [medidasControl, setMedidasControl] = useState('');
  const [valorTwa, setValorTwa] = useState('');

  const horario = `${horaInicio} / ${horaFin}`;

  const cassettesValidos = useMemo(
    () => cassettes.filter((c) => c.codigo.trim() || c.horaInicio.trim() || c.horaFin.trim()),
    [cassettes],
  );

  const actualizarCassette = (idx: number, campo: keyof CassetteRow, valor: string) => {
    setCassettes((prev) => prev.map((row, i) => (i === idx ? { ...row, [campo]: valor } : row)));
  };

  const agregarCassette = () => {
    setCassettes((prev) => (prev.length >= MAX_CASSETTES ? prev : [...prev, ...filasCassetteVacias()]));
  };

  const quitarCassette = (idx: number) => {
    setCassettes((prev) => (prev.length <= 1 ? prev : prev.filter((_, i) => i !== idx)));
  };

  const actualizarTarea = (idx: number, campo: keyof TareaRow, valor: string) => {
    setTareas((prev) => prev.map((row, i) => (i === idx ? { ...row, [campo]: valor } : row)));
  };

  const armarTareasPayload = () =>
    tareas.map((t, i) => {
      const horaRango =
        t.horaInicio.trim() && t.horaFin.trim()
          ? `${t.horaInicio} - ${t.horaFin}`
          : t.hora || horario;
      return {
        numero: i + 1,
        hora: esHumos ? horaRango : t.hora || horario,
        horaInicio: t.horaInicio || undefined,
        horaFin: t.horaFin || undefined,
        descripcion: t.descripcion || '—',
        mayorGeneracion: esHumos ? undefined : t.mayorGeneracion.trim() || '—',
        ubicacion: t.ubicacion || ubicacion || '—',
      };
    });

  const cargarPrefill = useCallback(async (pid: string, dniVal?: string) => {
    if (!pid) return;
    const qs = new URLSearchParams({ proyecto_id: pid });
    if (dniVal?.trim()) qs.set('dni', dniVal.trim());
    const data = await apiFetch<{
      agente: Agente;
      fechaCampo: string;
      codigoCadena: string;
      monitorista: { nombre: string } | null;
      trabajador: {
        personalId: string;
        dni: string;
        nombre: string;
        puesto: string | null;
        area: string | null;
      } | null;
    }>(`${config.prefillEndpoint}?${qs}`);
    setAgenteId(data.agente.id);
    setCodigoCadena(data.codigoCadena);
    setFechaCampo(data.fechaCampo);
    if (data.monitorista?.nombre) setMonitoristaPrefill(data.monitorista.nombre);
    if (data.trabajador) {
      setPersonalId(data.trabajador.personalId);
      setDni(data.trabajador.dni);
      setNombre(data.trabajador.nombre);
      setPuesto(data.trabajador.puesto ?? '');
      setArea(data.trabajador.area ?? '');
      setErrorDni('');
    } else if (dniVal?.trim()) {
      setPersonalId('');
      setNombre('');
      setPuesto('');
      setArea('');
      setErrorDni('Trabajador no encontrado o no asignado al proyecto.');
    }
  }, [config.prefillEndpoint]);

  const limpiarTrabajador = useCallback(() => {
    setPersonalId('');
    setNombre('');
    setPuesto('');
    setArea('');
    setErrorDni('');
  }, []);

  const buscarTrabajador = useCallback(
    async (dniVal?: string) => {
      const d = (dniVal ?? dni).trim();
      if (!d) {
        limpiarTrabajador();
        return;
      }
      setBuscandoTrabajador(true);
      setErrorDni('');
      try {
        if (!proyectoId) {
          setErrorDni('Seleccione el proyecto antes de buscar al trabajador.');
          return;
        }
        await cargarPrefill(proyectoId, d);
        setDniListaAbierta(false);
      } catch {
        limpiarTrabajador();
        setDni(d);
        setErrorDni('Trabajador no encontrado o no asignado al proyecto.');
      } finally {
        setBuscandoTrabajador(false);
      }
    },
    [dni, proyectoId, cargarPrefill, limpiarTrabajador],
  );

  const seleccionarDni = useCallback(
    (dniSel: string) => {
      setDni(dniSel);
      setDniListaAbierta(false);
      void buscarTrabajador(dniSel);
    },
    [buscarTrabajador],
  );

  useEffect(() => {
    if (!dniListaAbierta || !dni.trim() || !proyectoId) {
      if (!proyectoId) queueMicrotask(() => setSugerenciasDni([]));
      return;
    }
    const timer = window.setTimeout(() => {
      setCargandoSugerenciasDni(true);
      const qs = new URLSearchParams({
        q: dni.trim(),
        proyecto_id: proyectoId,
      });
      void apiFetch<PersonalResult[]>(`/monitoreo/personal/buscar?${qs}`)
        .then(setSugerenciasDni)
        .catch(() => setSugerenciasDni([]))
        .finally(() => setCargandoSugerenciasDni(false));
    }, 250);
    return () => window.clearTimeout(timer);
  }, [dni, dniListaAbierta, proyectoId]);

  useEffect(() => {
    void (async () => {
      try {
        const proys = await apiFetch<Proyecto[]>('/monitoreo/proyectos');
        setProyectos(proys);
        if (proyectoIdParam) await cargarPrefill(proyectoIdParam);
      } catch (e) {
        setError(getErrorMessage(e, 'Error al cargar datos.'));
      } finally {
        setLoading(false);
      }
    })();
  }, [proyectoIdParam, cargarPrefill]);

  const limpiarBomba = useCallback(() => {
    setEquipoId('');
    setMarcaBomba('');
    setModeloBomba('');
    setEstadoCalBomba('');
  }, []);

  const limpiarCalibrador = useCallback(() => {
    setCalibradorId('');
    setMarcaCalibrador('');
    setModeloCalibrador('');
    setEstadoCalCalibrador('');
  }, []);

  const buscarEquipo = useCallback(
    async (serie: string, tipo: 'bomba' | 'calibrador', proyectoOverride?: string) => {
      const setErr = tipo === 'bomba' ? setErrorBomba : setErrorCalibrador;
      const setBuscando = tipo === 'bomba' ? setBuscandoBomba : setBuscandoCalibrador;
      const s = serie.trim();
      if (!s) {
        setErr('');
        if (tipo === 'bomba') limpiarBomba();
        else limpiarCalibrador();
        return;
      }
      const pid = proyectoOverride ?? proyectoId;
      if (!pid) {
        setErr('Seleccione el proyecto antes de buscar por número de serie.');
        return;
      }
      setBuscando(true);
      setErr('');
      try {
        const eq = await apiFetch<EquipoSerie>(
          `/equipos/serie/${encodeURIComponent(s)}?proyecto_id=${pid}`,
        );
        if (tipo === 'bomba' && !esBombaMuestreo(eq.tipo) && eq.categoria === 'otro') {
          /* aceptar otros equipos de muestreo por tipo */
        }
        if (tipo === 'bomba' && eq.categoria === 'dosimetro') {
          setErr('El equipo no es una bomba de muestreo.');
          limpiarBomba();
          return;
        }
        if (tipo === 'calibrador' && eq.categoria !== 'calibrador' && !esCalibrador(eq.tipo)) {
          setErr('El equipo no es un calibrador.');
          limpiarCalibrador();
          return;
        }
        const avisos: string[] = [];
        if (eq.estadoCalibracion === 'vencida') avisos.push('Calibración vencida.');
        if (eq.estadoCalibracion === 'sin_certificado') avisos.push('Sin certificado vigente.');
        if (eq.asignadoAlProyecto === false) avisos.push('No asignado al proyecto.');
        setErr(avisos.join(' ') || '');
        if (tipo === 'bomba') {
          setEquipoId(eq.id);
          setMarcaBomba(eq.marca ?? '');
          setModeloBomba(eq.modelo ?? '');
          setEstadoCalBomba(ESTADO_CAL_LABEL[eq.estadoCalibracion] ?? eq.estadoCalibracion);
        } else {
          setCalibradorId(eq.id);
          setMarcaCalibrador(eq.marca ?? '');
          setModeloCalibrador(eq.modelo ?? '');
          setEstadoCalCalibrador(ESTADO_CAL_LABEL[eq.estadoCalibracion] ?? eq.estadoCalibracion);
        }
      } catch (e) {
        setErr(getErrorMessage(e, 'Equipo no encontrado.'));
        if (tipo === 'bomba') limpiarBomba();
        else limpiarCalibrador();
      } finally {
        setBuscando(false);
      }
    },
    [proyectoId, limpiarBomba, limpiarCalibrador],
  );

  const cargarSugerenciasSerie = useCallback(async (q: string, tipo: 'bomba' | 'calibrador') => {
    const setLista = tipo === 'bomba' ? setSugerenciasBomba : setSugerenciasCalibrador;
    const setCargando = tipo === 'bomba' ? setCargandoSugerenciasBomba : setCargandoSugerenciasCalibrador;
    if (!q.trim()) {
      setLista([]);
      return;
    }
    setCargando(true);
    try {
      const rows = await apiFetch<EquipoCatalogoSerie[]>(
        `/monitoreo/equipos?q=${encodeURIComponent(q.trim())}`,
      );
      setLista(
        rows
          .filter((r) => (tipo === 'bomba' ? esBombaMuestreo(r.tipoNombre) : esCalibrador(r.tipoNombre)))
          .slice(0, 20),
      );
    } catch {
      setLista([]);
    } finally {
      setCargando(false);
    }
  }, []);

  useEffect(() => {
    if (!serieBombaListaAbierta || !serieBomba.trim()) return;
    const timer = window.setTimeout(() => void cargarSugerenciasSerie(serieBomba.trim(), 'bomba'), 250);
    return () => window.clearTimeout(timer);
  }, [serieBomba, serieBombaListaAbierta, cargarSugerenciasSerie]);

  useEffect(() => {
    if (!serieCalibradorListaAbierta || !serieCalibrador.trim()) return;
    const timer = window.setTimeout(() => void cargarSugerenciasSerie(serieCalibrador.trim(), 'calibrador'), 250);
    return () => window.clearTimeout(timer);
  }, [serieCalibrador, serieCalibradorListaAbierta, cargarSugerenciasSerie]);

  const buildPayload = (accion: 'borrador' | 'firmas') => {
    const preProm = promedioFlujo(flujoPre1, flujoPre2, flujoPre3);
    const postProm = promedioFlujo(flujoPost1, flujoPost2, flujoPost3);
    const flujoPromedio =
      preProm && postProm
        ? ((Number(preProm) + Number(postProm)) / 2).toFixed(3)
        : preProm ?? postProm;

    return {
      accion,
      fichaId,
      codigoCadena,
      proyectoId,
      personalId: personalId || undefined,
      equipoId,
      calibradorEquipoId: calibradorId || undefined,
      agenteId,
      fechaCampo,
      horaInicio,
      horaFin,
      dniEvaluado: dni,
      nombreEvaluado: nombre,
      puestoEvaluado: puesto,
      areaEvaluado: area,
      puntoMonitoreo: ubicacion || undefined,
      valorTwa: valorTwa ? Number(valorTwa) : undefined,
      limitePermisible: lmp ? Number(lmp) : undefined,
      notasCampo: medidasControl || undefined,
      datosAgente: {
        empresa: EMPRESA_DEFAULT,
        monitorista: monitoristaNombre,
        ubicacion: ubicacion || undefined,
        variant: config.variant ?? 'standard',
        ...(requiereLmp && lmp ? { lmp: Number(lmp) } : {}),
        ...(esHumos
          ? {
              materialAporte: materialAporte || undefined,
              metalBase: metalBase || undefined,
              tareaMonitoreo: tareaMonitoreo || undefined,
            }
          : {}),
        flujoEvaluacion: `${flujoEvaluacion} l/min`,
        flujoMuestreo: flujoEvaluacion,
        tiempoExposicion,
        cassettes: cassettesValidos.map((c) => ({
          codigo: c.codigo.trim(),
          horaInicio: c.horaInicio,
          horaFin: c.horaFin,
        })),
        codigoCassette: cassettesValidos[0]?.codigo.trim() || undefined,
        flujoPre: {
          f1: flujoPre1 || '—',
          f2: flujoPre2 || '—',
          f3: flujoPre3 || '—',
          promedio: preProm ?? '—',
        },
        flujoPost: {
          f1: flujoPost1 || '—',
          f2: flujoPost2 || '—',
          f3: flujoPost3 || '—',
          promedio: postProm ?? '—',
        },
        flujoPromedio: flujoPromedio ?? '—',
        tareasMonitoreo: armarTareasPayload(),
        proteccionRespiratoria: {
          cuentaRespirador: cuentaRespirador === true,
          marcaModeloSerie: cuentaRespirador === true ? respiradorMarcaModelo || undefined : undefined,
          frecuenciaCambio: cuentaRespirador === true ? respiradorFrecuencia || undefined : undefined,
          cuentaFiltro: cuentaFiltro === true,
          filtroTipo: cuentaFiltro === true ? filtroTipo || undefined : undefined,
          filtroCodigo: cuentaFiltro === true ? filtroCodigo || undefined : undefined,
          filtroFrecuencia: cuentaFiltro === true ? filtroFrecuencia || undefined : undefined,
          cuentaMascarilla: cuentaMascarilla === true,
          mascarillaModelo: cuentaMascarilla === true ? mascarillaModelo || undefined : undefined,
          mascarillaFrecuencia: cuentaMascarilla === true ? mascarillaFrecuencia || undefined : undefined,
          cuentaCaretaSoldar: cuentaCaretaSoldar === true,
          caretaMarcaModeloSerie:
            cuentaCaretaSoldar === true ? caretaMarcaModelo || undefined : undefined,
        },
        fuenteExposicion: fuenteExposicion || undefined,
        medidasControl: medidasControl || undefined,
        serieBomba,
        serieCalibrador,
      },
    };
  };

  const validarAntesDeGuardar = (accion: 'borrador' | 'firmas'): string | null => {
    if (!proyectoId) return 'Seleccione un proyecto.';
    if (!agenteId) return `No se pudo cargar el agente ${config.agenteNombre}. Recargue la página.`;
    if (!fechaCampo) return 'Indique la fecha de campo.';
    if (!equipoId) return 'Registre la bomba de muestreo por número de serie.';
    if (accion === 'firmas') {
      if (!dni.trim()) return 'Ingrese el DNI del trabajador.';
      if (!nombre.trim()) return 'Busque y seleccione un trabajador válido por DNI.';
      if (requiereLmp && !lmp.trim()) return 'L.M.P. (mg/m³) es obligatorio.';
    }
    return null;
  };

  const guardar = async (accion: 'borrador' | 'firmas') => {
    const validacion = validarAntesDeGuardar(accion);
    if (validacion) {
      setError(validacion);
      return;
    }
    setError('');
    setGuardando(true);
    try {
      const res = await apiFetch<{ fichaId: string; codigoCadena: string; siguientePaso: string }>(
        config.saveEndpoint,
        { method: 'POST', body: buildPayload(accion) },
      );
      setFichaId(res.fichaId);
      setCodigoCadena(res.codigoCadena);
      if (accion === 'firmas') router.push(`/campo/firmas/${res.fichaId}`);
    } catch (e) {
      setError(getErrorMessage(e, 'Error al guardar.'));
    } finally {
      setGuardando(false);
    }
  };

  if (loading) {
    return (
      <div className="flex justify-center py-20 text-gray-400">
        <IconLoader2 className="animate-spin mr-2" size={18} /> Cargando formulario...
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto px-4 py-6 space-y-6">
      <Link href="/campo" className="flex items-center gap-1 text-[12px] text-gray-400 hover:text-gray-600">
        <IconArrowLeft size={13} /> Fichas de campo
      </Link>

      <div className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] dark:border-white/[0.07] rounded-xl p-4 space-y-3">
        <div>
          <h1 className="text-[18px] font-semibold text-gray-800 dark:text-[#8ab4cc]">
            {config.titulo}
          </h1>
          <p className="text-[12px] text-gray-500 mt-1">
            Código de evaluación:{' '}
            <span className="font-mono font-semibold text-[#185FA5]">{codigoCadena || '—'}</span>
          </p>
        </div>
        <div className="pt-2 border-t border-black/[0.06] dark:border-white/[0.06] space-y-3">
          <div>
            <label className="text-[10.5px] font-semibold uppercase tracking-wide text-gray-500 block mb-1">
              Proyecto
            </label>
            <select
              value={proyectoId}
              onChange={(e) => {
                const nextId = e.target.value;
                setProyectoId(nextId);
                if (nextId) void cargarPrefill(nextId, dni);
                else setCodigoCadena('');
              }}
              className={inputCls}
            >
              <option value="">Seleccionar proyecto...</option>
              {proyectos.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.codigo} — {p.nombre}
                </option>
              ))}
            </select>
          </div>
          {proyectoId ? (
            <ProyectoSedeHeaderBar proyectoId={proyectoId} label="Sede" soloLectura />
          ) : (
            <p className="text-[11px] text-gray-400">Seleccione un proyecto para ver la sede asignada.</p>
          )}
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-[12px] text-red-600">{error}</div>
      )}

      {/* Trabajador */}
      <section className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] rounded-xl p-5 space-y-3">
        <h2 className="text-[13px] font-semibold uppercase text-gray-500">Datos del colaborador</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="sm:col-span-2">
            <label className="text-[10.5px] text-gray-500 block mb-1">Empresa</label>
            <input readOnly value={EMPRESA_DEFAULT} className={inputReadonly} />
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Fecha de campo</label>
            <input type="date" value={fechaCampo} onChange={(e) => setFechaCampo(e.target.value)} className={inputCls} />
          </div>
          <div className="sm:col-span-2">
            <label className="text-[10.5px] text-gray-500 block mb-1">DNI trabajador *</label>
            {!proyectoId && (
              <p className="text-[10px] text-amber-600 dark:text-amber-400 mb-1">
                Seleccione el proyecto para buscar trabajadores asignados a ese proyecto.
              </p>
            )}
            <div className="relative">
              <input
                value={dni}
                disabled={!proyectoId}
                onChange={(e) => {
                  const val = e.target.value.replace(/\D/g, '').slice(0, DNI_MAX_DIGITOS);
                  setDni(val);
                  setDniListaAbierta(true);
                  setErrorDni('');
                  if (!val) {
                    limpiarTrabajador();
                    setSugerenciasDni([]);
                  }
                }}
                onFocus={() => setDniListaAbierta(true)}
                onBlur={() => {
                  window.setTimeout(() => setDniListaAbierta(false), 200);
                  if (dni.trim().length >= 1 && !personalId) {
                    void buscarTrabajador();
                  }
                }}
                placeholder="Escriba y seleccione de la lista"
                maxLength={DNI_MAX_DIGITOS}
                className={inputCls}
              />
              {(buscandoTrabajador || cargandoSugerenciasDni) && (
                <IconLoader2 size={14} className="absolute right-2 top-2.5 animate-spin text-gray-400" />
              )}
            </div>
            {errorDni && <p className="text-[10px] text-red-500 mt-1">{errorDni}</p>}
            {dniListaAbierta && dni.trim() && (
              <div className="mt-2 rounded-lg border border-black/[0.08] dark:border-white/[0.08] overflow-hidden bg-white dark:bg-[#0a1828]">
                <p className="px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wide text-gray-500 bg-gray-50 dark:bg-[#0e1c2f]">
                  DNIs encontrados ({sugerenciasDni.length})
                </p>
                <ul className="max-h-36 overflow-y-auto divide-y divide-black/[0.05] dark:divide-white/[0.05]">
                  {cargandoSugerenciasDni ? (
                    <li className="px-3 py-2 text-[11px] text-gray-500">Buscando…</li>
                  ) : sugerenciasDni.length === 0 ? (
                    <li className="px-3 py-2 text-[11px] text-gray-500">Sin coincidencias</li>
                  ) : (
                    sugerenciasDni.map((p) => (
                      <li key={p.id}>
                        <button
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            seleccionarDni(p.dni);
                          }}
                          className="w-full text-left px-3 py-2 text-[12px] hover:bg-blue-50 dark:hover:bg-blue-900/20"
                        >
                          <span className="font-mono font-semibold text-[#185FA5]">{p.dni}</span>
                          <span className="ml-2 text-gray-600 dark:text-gray-400">
                            {p.nombreCompleto ?? `${p.nombres} ${p.apellidos}`}
                          </span>
                        </button>
                      </li>
                    ))
                  )}
                </ul>
              </div>
            )}
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Nombre</label>
            <input readOnly value={nombre} className={inputReadonly} />
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Puesto</label>
            <input readOnly value={puesto} className={inputReadonly} />
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Área a la que pertenece (rol)</label>
            <input readOnly value={area} className={inputReadonly} />
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Monitorista</label>
            <input readOnly value={monitoristaNombre} className={inputReadonly} />
          </div>
          <div className="sm:col-span-2">
            <label className="text-[10.5px] text-gray-500 block mb-1">Zona donde labora</label>
            <input value={ubicacion} onChange={(e) => setUbicacion(e.target.value)} className={inputCls} />
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Hora inicio</label>
            <input type="time" value={horaInicio} onChange={(e) => setHoraInicio(e.target.value)} className={inputCls} />
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Hora fin</label>
            <input type="time" value={horaFin} onChange={(e) => setHoraFin(e.target.value)} className={inputCls} />
          </div>
        </div>
      </section>

      {/* Equipos */}
      <section className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] rounded-xl p-5 space-y-3">
        <h2 className="text-[13px] font-semibold uppercase text-gray-500">Equipos</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <SerieBuscador
            titulo="Bomba (marca / modelo) — N° serie"
            requerido
            serie={serieBomba}
            marca={marcaBomba}
            modelo={modeloBomba}
            estadoCal={estadoCalBomba}
            listaAbierta={serieBombaListaAbierta}
            sugerencias={sugerenciasBomba}
            cargandoLista={cargandoSugerenciasBomba}
            validando={buscandoBomba}
            error={errorBomba}
            onSerieChange={(v) => {
              setSerieBomba(v);
              setSerieBombaListaAbierta(true);
              limpiarBomba();
            }}
            onFocus={() => setSerieBombaListaAbierta(true)}
            onBlur={() => {
              window.setTimeout(() => setSerieBombaListaAbierta(false), 200);
              if (serieBomba.trim() && !equipoId) void buscarEquipo(serieBomba, 'bomba');
            }}
            onSeleccionar={(s) => {
              setSerieBomba(s);
              setSerieBombaListaAbierta(false);
              void buscarEquipo(s, 'bomba');
            }}
          />
          <SerieBuscador
            titulo="Calibrador — N° serie"
            serie={serieCalibrador}
            marca={marcaCalibrador}
            modelo={modeloCalibrador}
            estadoCal={estadoCalCalibrador}
            listaAbierta={serieCalibradorListaAbierta}
            sugerencias={sugerenciasCalibrador}
            cargandoLista={cargandoSugerenciasCalibrador}
            validando={buscandoCalibrador}
            error={errorCalibrador}
            onSerieChange={(v) => {
              setSerieCalibrador(v);
              setSerieCalibradorListaAbierta(true);
              limpiarCalibrador();
            }}
            onFocus={() => setSerieCalibradorListaAbierta(true)}
            onBlur={() => {
              window.setTimeout(() => setSerieCalibradorListaAbierta(false), 200);
              if (serieCalibrador.trim() && !calibradorId) void buscarEquipo(serieCalibrador, 'calibrador');
            }}
            onSeleccionar={(s) => {
              setSerieCalibrador(s);
              setSerieCalibradorListaAbierta(false);
              void buscarEquipo(s, 'calibrador');
            }}
          />
        </div>
      </section>

      {/* Muestreo */}
      <section className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] rounded-xl p-5 space-y-3">
        <h2 className="text-[13px] font-semibold uppercase text-gray-500">Muestreo — {config.agenteNombre}</h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          {esHumos && (
            <>
              <div>
                <label className="text-[10.5px] text-gray-500 block mb-1">Agente evaluado</label>
                <input readOnly value="Humos metálicos" className={inputReadonly} />
              </div>
              <div>
                <label className="text-[10.5px] text-gray-500 block mb-1">Material de aporte</label>
                <input value={materialAporte} onChange={(e) => setMaterialAporte(e.target.value)} className={inputCls} />
              </div>
              <div>
                <label className="text-[10.5px] text-gray-500 block mb-1">Metal base</label>
                <input value={metalBase} onChange={(e) => setMetalBase(e.target.value)} className={inputCls} />
              </div>
            </>
          )}
          {requiereLmp && (
            <div>
              <label className="text-[10.5px] text-gray-500 block mb-1">L.M.P. (mg/m³) *</label>
              <input type="number" step="0.001" value={lmp} onChange={(e) => setLmp(e.target.value)} className={inputCls} />
            </div>
          )}
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Flujo evaluación (l/min)</label>
            <input type="number" step="0.1" value={flujoEvaluacion} onChange={(e) => setFlujoEvaluacion(e.target.value)} className={inputCls} />
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">
              {esHumos ? 'Tiempo de exposición/día' : 'Tiempo de exposición'}
            </label>
            <input value={tiempoExposicion} onChange={(e) => setTiempoExposicion(e.target.value)} className={inputCls} />
          </div>
          {esHumos && (
            <div className="sm:col-span-2">
              <label className="text-[10.5px] text-gray-500 block mb-1">Tarea</label>
              <input value={tareaMonitoreo} onChange={(e) => setTareaMonitoreo(e.target.value)} className={inputCls} />
            </div>
          )}
          {muestraTwa && (
            <div>
              <label className="text-[10.5px] text-gray-500 block mb-1">TWA / resultado (mg/m³)</label>
              <input type="number" step="0.001" value={valorTwa} onChange={(e) => setValorTwa(e.target.value)} className={inputCls} />
            </div>
          )}
        </div>
        <div className="space-y-2 pt-2 border-t border-black/[0.06] dark:border-white/[0.06]">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-semibold text-gray-500 uppercase">Códigos de cassette y horarios (máx. {MAX_CASSETTES})</p>
            {cassettes.length < MAX_CASSETTES && (
              <button
                type="button"
                onClick={agregarCassette}
                className="text-[11px] text-[#185FA5] hover:underline cursor-pointer"
              >
                + Agregar cassette
              </button>
            )}
          </div>
          {cassettes.map((cassette, idx) => (
            <div key={idx} className="grid grid-cols-1 sm:grid-cols-[1fr_120px_120px_auto] gap-2 items-end">
              <div>
                <label className="text-[10px] text-gray-500 block mb-1">Código de cassette {idx + 1}</label>
                <input
                  value={cassette.codigo}
                  onChange={(e) => actualizarCassette(idx, 'codigo', e.target.value)}
                  placeholder="Ej. SI-8"
                  className={inputCls}
                />
              </div>
              <div>
                <label className="text-[10px] text-gray-500 block mb-1">Hora inicio</label>
                <input
                  type="time"
                  value={cassette.horaInicio}
                  onChange={(e) => actualizarCassette(idx, 'horaInicio', e.target.value)}
                  className={inputCls}
                />
              </div>
              <div>
                <label className="text-[10px] text-gray-500 block mb-1">Hora fin</label>
                <input
                  type="time"
                  value={cassette.horaFin}
                  onChange={(e) => actualizarCassette(idx, 'horaFin', e.target.value)}
                  className={inputCls}
                />
              </div>
              {cassettes.length > 1 && (
                <button
                  type="button"
                  onClick={() => quitarCassette(idx)}
                  className="px-2 py-2 text-[11px] text-red-500 hover:underline cursor-pointer"
                >
                  Quitar
                </button>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* Calibración flujo */}
      <section className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] rounded-xl p-5 space-y-3">
        <h2 className="text-[13px] font-semibold uppercase text-gray-500">Calibración de flujo (L/min)</h2>
        <p className="text-[10px] text-gray-400">Pre-calibración (F1–F3) y post-calibración (F4–F6).</p>
        <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
          {[
            ['F1', flujoPre1, setFlujoPre1],
            ['F2', flujoPre2, setFlujoPre2],
            ['F3', flujoPre3, setFlujoPre3],
            ['F4', flujoPost1, setFlujoPost1],
            ['F5', flujoPost2, setFlujoPost2],
            ['F6', flujoPost3, setFlujoPost3],
          ].map(([label, val, set]) => (
            <div key={label as string}>
              <label className="text-[10px] text-gray-500 block mb-0.5">{label as string}</label>
              <input
                type="number"
                step="0.001"
                value={val as string}
                onChange={(e) => (set as (v: string) => void)(e.target.value)}
                className={inputCls}
              />
            </div>
          ))}
        </div>
      </section>

      {/* Tareas */}
      <section className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] rounded-xl p-5 space-y-3">
        <h2 className="text-[13px] font-semibold uppercase text-gray-500">Tareas del puesto monitoreado</h2>
        <p className="text-[10px] text-gray-400">
          {esHumos
            ? 'Complete las 4 tareas con hora de inicio y fin.'
            : 'Complete las 4 tareas. Indique mayor generación como texto (ej. 7-12, 13-18).'}
        </p>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-[11px] border-collapse">
            <thead>
              <tr className="text-[10px] uppercase text-gray-500 bg-gray-50 dark:bg-[#0a1828]/60">
                <th className="p-2 border border-black/[0.08] w-10">N°</th>
                {esHumos ? (
                  <>
                    <th className="p-2 border border-black/[0.08] w-24">Inicio</th>
                    <th className="p-2 border border-black/[0.08] w-24">Fin</th>
                  </>
                ) : (
                  <th className="p-2 border border-black/[0.08] w-24">Hora</th>
                )}
                <th className="p-2 border border-black/[0.08]">Descripción</th>
                {!esHumos && <th className="p-2 border border-black/[0.08] w-32">Mayor generación</th>}
                <th className="p-2 border border-black/[0.08] w-36">Zona / ubicación</th>
              </tr>
            </thead>
            <tbody>
              {tareas.map((tarea, idx) => {
                const numero = idx + 1;
                return (
                  <tr key={numero}>
                    <td className="p-2 border border-black/[0.08] text-center font-semibold">{String(numero).padStart(2, '0')}</td>
                    {esHumos ? (
                      <>
                        <td className="p-1 border border-black/[0.08]">
                          <input
                            type="time"
                            value={tarea.horaInicio}
                            onChange={(e) => actualizarTarea(idx, 'horaInicio', e.target.value)}
                            className={inputCls}
                          />
                        </td>
                        <td className="p-1 border border-black/[0.08]">
                          <input
                            type="time"
                            value={tarea.horaFin}
                            onChange={(e) => actualizarTarea(idx, 'horaFin', e.target.value)}
                            className={inputCls}
                          />
                        </td>
                      </>
                    ) : (
                      <td className="p-1 border border-black/[0.08]">
                        <input
                          type="time"
                          value={tarea.hora}
                          onChange={(e) => actualizarTarea(idx, 'hora', e.target.value)}
                          className={inputCls}
                        />
                      </td>
                    )}
                    <td className="p-1 border border-black/[0.08]">
                      <input
                        value={tarea.descripcion}
                        onChange={(e) => actualizarTarea(idx, 'descripcion', e.target.value)}
                        placeholder="Descripción de la tarea"
                        className={inputCls}
                      />
                    </td>
                    {!esHumos && (
                      <td className="p-1 border border-black/[0.08]">
                        <input
                          value={tarea.mayorGeneracion}
                          onChange={(e) => actualizarTarea(idx, 'mayorGeneracion', e.target.value)}
                          placeholder="Ej. 7-12"
                          className={inputCls}
                        />
                      </td>
                    )}
                    <td className="p-1 border border-black/[0.08]">
                      <input
                        value={tarea.ubicacion}
                        onChange={(e) => actualizarTarea(idx, 'ubicacion', e.target.value)}
                        placeholder={ubicacion || 'Zona'}
                        className={inputCls}
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* EPP respiratoria */}
      <section className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] rounded-xl p-5 space-y-4">
        <h2 className="text-[13px] font-semibold uppercase text-gray-500">Protección respiratoria</h2>

        <div className="space-y-3 pb-3 border-b border-black/[0.06] dark:border-white/[0.06]">
          <p className="text-[11px] text-gray-600 dark:text-gray-300">
            Cuenta con respirador media cara y/o full face
          </p>
          <SiNoOpciones groupName="respirador" valor={cuentaRespirador} onChange={setCuentaRespirador} />
          {cuentaRespirador === true && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pl-1 border-l-2 border-[#185FA5]/30">
              <div>
                <label className="text-[10.5px] text-gray-500 block mb-1">Marca / modelo / N° serie</label>
                <input value={respiradorMarcaModelo} onChange={(e) => setRespiradorMarcaModelo(e.target.value)} className={inputCls} />
              </div>
              <div>
                <label className="text-[10.5px] text-gray-500 block mb-1">Frecuencia de cambio</label>
                <input value={respiradorFrecuencia} onChange={(e) => setRespiradorFrecuencia(e.target.value)} className={inputCls} />
              </div>
            </div>
          )}
        </div>

        <div className="space-y-3 pb-3 border-b border-black/[0.06] dark:border-white/[0.06]">
          <p className="text-[11px] text-gray-600 dark:text-gray-300">Filtro(s) o cartucho(s)</p>
          <SiNoOpciones groupName="filtro" valor={cuentaFiltro} onChange={setCuentaFiltro} />
          {cuentaFiltro === true && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pl-1 border-l-2 border-[#185FA5]/30">
              <div>
                <label className="text-[10.5px] text-gray-500 block mb-1">Tipo</label>
                <input value={filtroTipo} onChange={(e) => setFiltroTipo(e.target.value)} placeholder="Ej. Filtro" className={inputCls} />
              </div>
              <div>
                <label className="text-[10.5px] text-gray-500 block mb-1">Código</label>
                <input value={filtroCodigo} onChange={(e) => setFiltroCodigo(e.target.value)} placeholder="Ej. 2091" className={inputCls} />
              </div>
              <div>
                <label className="text-[10.5px] text-gray-500 block mb-1">Frecuencia de cambio</label>
                <input value={filtroFrecuencia} onChange={(e) => setFiltroFrecuencia(e.target.value)} placeholder="Ej. 6 meses" className={inputCls} />
              </div>
            </div>
          )}
        </div>

        <div className="space-y-3">
          <p className="text-[11px] text-gray-600 dark:text-gray-300">Cuenta y usa mascarilla</p>
          <SiNoOpciones groupName="mascarilla" valor={cuentaMascarilla} onChange={setCuentaMascarilla} />
          {cuentaMascarilla === true && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pl-1 border-l-2 border-[#185FA5]/30">
              <div>
                <label className="text-[10.5px] text-gray-500 block mb-1">Modelo</label>
                <input value={mascarillaModelo} onChange={(e) => setMascarillaModelo(e.target.value)} className={inputCls} />
              </div>
              <div>
                <label className="text-[10.5px] text-gray-500 block mb-1">Frecuencia de cambio</label>
                <input value={mascarillaFrecuencia} onChange={(e) => setMascarillaFrecuencia(e.target.value)} className={inputCls} />
              </div>
            </div>
          )}
        </div>

        {esHumos && (
          <div className="space-y-3 pt-3 border-t border-black/[0.06] dark:border-white/[0.06]">
            <p className="text-[11px] text-gray-600 dark:text-gray-300">Careta para soldar</p>
            <SiNoOpciones groupName="careta" valor={cuentaCaretaSoldar} onChange={setCuentaCaretaSoldar} />
            {cuentaCaretaSoldar === true && (
              <div className="pl-1 border-l-2 border-[#185FA5]/30">
                <label className="text-[10.5px] text-gray-500 block mb-1">Marca / modelo / N° serie</label>
                <input value={caretaMarcaModelo} onChange={(e) => setCaretaMarcaModelo(e.target.value)} className={inputCls} />
              </div>
            )}
          </div>
        )}
      </section>

      {/* Exposición */}
      <section className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] rounded-xl p-5 space-y-3">
        <h2 className="text-[13px] font-semibold uppercase text-gray-500">Exposición y controles</h2>
        <div>
          <label className="text-[10.5px] text-gray-500 block mb-1">Fuente de exposición</label>
          <textarea value={fuenteExposicion} onChange={(e) => setFuenteExposicion(e.target.value)} rows={2} className={inputCls} />
        </div>
        <div>
          <label className="text-[10.5px] text-gray-500 block mb-1">Medidas de control / observaciones</label>
          <textarea value={medidasControl} onChange={(e) => setMedidasControl(e.target.value)} rows={2} className={inputCls} />
        </div>
        <p className="text-[10px] text-gray-400">
          Tras guardar, capture las firmas (colaborador, monitorista y SOMA). La{' '}
          <strong>FICHA DE CAMPO PDF</strong> se descarga en{' '}
          <Link href="/informes" className="text-[#185FA5] hover:underline">Informes</Link> → {config.informesAgenteLabel} → Fichas de campo PDF.
        </p>
      </section>

      <div className="flex flex-wrap items-center justify-between gap-3 pb-8">
        <button
          type="button"
          onClick={() => router.push('/campo')}
          className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-[12px] text-gray-500 border border-black/[0.08] cursor-pointer"
        >
          <IconX size={14} /> Cancelar
        </button>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={guardando}
            onClick={() => void guardar('borrador')}
            className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-[12px] border disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
          >
            {guardando ? <IconLoader2 size={14} className="animate-spin" /> : <IconDeviceFloppy size={14} />}
            Guardar borrador
          </button>
          <button
            type="button"
            disabled={guardando}
            onClick={() => void guardar('firmas')}
            className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#185FA5] text-white text-[12px] font-medium disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
          >
            {guardando ? <IconLoader2 size={14} className="animate-spin" /> : null}
            Guardar y capturar firmas
          </button>
        </div>
      </div>
    </div>
  );
}
