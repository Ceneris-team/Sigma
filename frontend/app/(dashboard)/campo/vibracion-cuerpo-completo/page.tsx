'use client';

import { useCallback, useEffect, useMemo, useState, Suspense } from 'react';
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
import { SerieBuscador, type EquipoCatalogoSerie } from '../components/SerieBuscador';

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

const EMPRESA_DEFAULT = 'San Martin Contratistas Generales';
const DNI_MAX_DIGITOS = 8;
const MAX_FILAS = 3;

interface Proyecto {
  id: string;
  codigo: string | null;
  nombre: string;
}

interface Agente {
  id: string;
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

interface FilaTarea {
  horaInicio: string;
  horaFin: string;
  descripcion: string;
  ubicacion: string;
}

interface ResultadosEvaluacion {
  aeqx: string;
  aeqy: string;
  aeqz: string;
  aeqv: string;
  vdv: string;
  mtvv: string;
}

interface EquipoTrabajo {
  equipo: string;
  marca: string;
  modelo: string;
  codigo: string;
  fechaFabricacion: string;
  fechaFuncionamiento: string;
  frecMantenimiento: string;
  fechaUltMantenimiento: string;
}

function esVibrometro(tipoNombre: string): boolean {
  const n = tipoNombre.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  return n.includes('vibrom') || n.includes('vibrac');
}

function filasTareaVacias(): FilaTarea[] {
  return Array.from({ length: MAX_FILAS }, () => ({
    horaInicio: '',
    horaFin: '',
    descripcion: '',
    ubicacion: '',
  }));
}

function resultadosVacios(): ResultadosEvaluacion {
  return { aeqx: '', aeqy: '', aeqz: '', aeqv: '', vdv: '', mtvv: '' };
}

function equipoTrabajoVacio(): EquipoTrabajo {
  return {
    equipo: '',
    marca: '',
    modelo: '',
    codigo: '',
    fechaFabricacion: '',
    fechaFuncionamiento: '',
    frecMantenimiento: '',
    fechaUltMantenimiento: '',
  };
}

function parseNumero(valor: string): number | undefined {
  const t = valor.trim().replace(',', '.');
  if (!t) return undefined;
  const n = Number(t);
  return Number.isFinite(n) ? n : undefined;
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
    <div className="flex items-center gap-3 text-[11px]">
      <label className="flex items-center gap-1 cursor-pointer">
        <input
          type="radio"
          name={groupName}
          checked={valor === true}
          onChange={() => onChange(true)}
          disabled={disabled}
        />
        Sí, registrar
      </label>
      <label className="flex items-center gap-1 cursor-pointer">
        <input
          type="radio"
          name={groupName}
          checked={valor === false}
          onChange={() => onChange(false)}
          disabled={disabled}
        />
        No aplica
      </label>
    </div>
  );
}

function VibracionCuerpoCompletoForm() {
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
  const [dni, setDni] = useState('');
  const [nombre, setNombre] = useState('');
  const [puesto, setPuesto] = useState('');
  const [area, setArea] = useState('');
  const [personalId, setPersonalId] = useState('');
  const [zonaLabora, setZonaLabora] = useState('');
  const [jornadaLaboral, setJornadaLaboral] = useState('');
  const [horarioTrabajo, setHorarioTrabajo] = useState('');
  const [dniListaAbierta, setDniListaAbierta] = useState(false);
  const [sugerenciasDni, setSugerenciasDni] = useState<PersonalResult[]>([]);
  const [cargandoSugerenciasDni, setCargandoSugerenciasDni] = useState(false);
  const [buscandoTrabajador, setBuscandoTrabajador] = useState(false);
  const [errorDni, setErrorDni] = useState('');

  const [serieVibrometro, setSerieVibrometro] = useState('');
  const [equipoId, setEquipoId] = useState('');
  const [marcaVibrometro, setMarcaVibrometro] = useState('');
  const [modeloVibrometro, setModeloVibrometro] = useState('');
  const [estadoCalVibrometro, setEstadoCalVibrometro] = useState('');
  const [errorVibrometro, setErrorVibrometro] = useState('');
  const [buscandoVibrometro, setBuscandoVibrometro] = useState(false);
  const [serieVibrometroListaAbierta, setSerieVibrometroListaAbierta] = useState(false);
  const [sugerenciasVibrometro, setSugerenciasVibrometro] = useState<EquipoCatalogoSerie[]>([]);
  const [cargandoSugerenciasVibrometro, setCargandoSugerenciasVibrometro] = useState(false);

  const [horaInicio, setHoraInicio] = useState('08:00');
  const [horaFin, setHoraFin] = useState('17:00');
  const [posicionAsiento, setPosicionAsiento] = useState(false);
  const [posicionPies, setPosicionPies] = useState(false);
  const [posicionRespaldar, setPosicionRespaldar] = useState(false);
  const [coefX, setCoefX] = useState('');
  const [coefY, setCoefY] = useState('');
  const [coefZ, setCoefZ] = useState('');
  const [factorKX, setFactorKX] = useState('1.4');
  const [factorKY, setFactorKY] = useState('1.4');
  const [factorKZ, setFactorKZ] = useState('1.0');
  const [tiempoExpCont, setTiempoExpCont] = useState('');
  const [tiempoExpDiaria, setTiempoExpDiaria] = useState('');

  const [filasTareas, setFilasTareas] = useState<FilaTarea[]>(() => filasTareaVacias());
  const [resultados, setResultados] = useState<ResultadosEvaluacion>(() => resultadosVacios());
  const [descripcionCondicionesAsiento, setDescripcionCondicionesAsiento] = useState('');
  const [equipoTrabajo, setEquipoTrabajo] = useState<EquipoTrabajo>(() => equipoTrabajoVacio());
  const [aplicaCodigo, setAplicaCodigo] = useState<boolean | null>(null);
  const [aplicaFechaFabricacion, setAplicaFechaFabricacion] = useState<boolean | null>(null);
  const [aplicaFechaFuncionamiento, setAplicaFechaFuncionamiento] = useState<boolean | null>(null);
  const [aplicaFechaUltMantenimiento, setAplicaFechaUltMantenimiento] = useState<boolean | null>(null);
  const [zonaTransito, setZonaTransito] = useState('');
  const [tipoSuperficie, setTipoSuperficie] = useState('');
  const [descripcionAmbiente, setDescripcionAmbiente] = useState('');
  const [observaciones, setObservaciones] = useState('');

  const horarioTrabajoCalculado = useMemo(
    () => `${horaInicio} - ${horaFin}`,
    [horaInicio, horaFin],
  );

  const cargarPrefill = useCallback(async (pid: string, dniVal?: string) => {
    if (!pid) return;
    const qs = new URLSearchParams({ proyecto_id: pid });
    if (dniVal?.trim()) qs.set('dni', dniVal.trim());
    const data = await apiFetch<{
      agente: Agente;
      empresa: string;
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
    }>(`/monitoreo/vibracion-cuerpo-completo/prefill?${qs}`);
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
  }, []);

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

  const limpiarVibrometro = useCallback(() => {
    setEquipoId('');
    setMarcaVibrometro('');
    setModeloVibrometro('');
    setEstadoCalVibrometro('');
  }, []);

  const buscarEquipo = useCallback(
    async (serie: string, proyectoOverride?: string) => {
      const s = serie.trim();
      if (!s) {
        setErrorVibrometro('');
        limpiarVibrometro();
        return;
      }
      const pid = proyectoOverride ?? proyectoId;
      if (!pid) {
        setErrorVibrometro('Seleccione el proyecto antes de buscar por número de serie.');
        return;
      }
      setBuscandoVibrometro(true);
      setErrorVibrometro('');
      try {
        const eq = await apiFetch<EquipoSerie>(
          `/equipos/serie/${encodeURIComponent(s)}?proyecto_id=${pid}`,
        );
        if (!esVibrometro(eq.tipo)) {
          setErrorVibrometro('El equipo no es un vibrómetro.');
          limpiarVibrometro();
          return;
        }
        const avisos: string[] = [];
        if (eq.estadoCalibracion === 'vencida') avisos.push('Calibración vencida.');
        if (eq.estadoCalibracion === 'sin_certificado') avisos.push('Sin certificado vigente.');
        if (eq.asignadoAlProyecto === false) avisos.push('No asignado al proyecto.');
        setErrorVibrometro(avisos.join(' ') || '');
        setEquipoId(eq.id);
        setMarcaVibrometro(eq.marca ?? '');
        setModeloVibrometro(eq.modelo ?? '');
        setEstadoCalVibrometro(ESTADO_CAL_LABEL[eq.estadoCalibracion] ?? eq.estadoCalibracion);
      } catch (e) {
        setErrorVibrometro(getErrorMessage(e, 'Equipo no encontrado.'));
        limpiarVibrometro();
      } finally {
        setBuscandoVibrometro(false);
      }
    },
    [proyectoId, limpiarVibrometro],
  );

  const cargarSugerenciasSerie = useCallback(async (q: string) => {
    if (!q.trim()) {
      setSugerenciasVibrometro([]);
      return;
    }
    setCargandoSugerenciasVibrometro(true);
    try {
      const rows = await apiFetch<EquipoCatalogoSerie[]>(
        `/monitoreo/equipos?q=${encodeURIComponent(q.trim())}`,
      );
      setSugerenciasVibrometro(
        rows.filter((r) => esVibrometro(r.tipoNombre)).slice(0, 20),
      );
    } catch {
      setSugerenciasVibrometro([]);
    } finally {
      setCargandoSugerenciasVibrometro(false);
    }
  }, []);

  useEffect(() => {
    if (!serieVibrometroListaAbierta || !serieVibrometro.trim()) return;
    const timer = window.setTimeout(() => void cargarSugerenciasSerie(serieVibrometro.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [serieVibrometro, serieVibrometroListaAbierta, cargarSugerenciasSerie]);

  const actualizarFilaTarea = (idx: number, campo: keyof FilaTarea, valor: string) => {
    setFilasTareas((prev) => prev.map((row, i) => (i === idx ? { ...row, [campo]: valor } : row)));
  };

  const actualizarResultado = (campo: keyof ResultadosEvaluacion, valor: string) => {
    setResultados((prev) => ({ ...prev, [campo]: valor }));
  };

  const actualizarEquipoTrabajo = (campo: keyof EquipoTrabajo, valor: string) => {
    setEquipoTrabajo((prev) => ({ ...prev, [campo]: valor }));
  };

  const buildPayload = (accion: 'borrador' | 'firmas') => {
    const valorMin = parseNumero(resultados.aeqx);
    const valorMax = parseNumero(resultados.aeqv);
    const valorPico = parseNumero(resultados.vdv);
    const valorTwa = parseNumero(resultados.mtvv);

    return {
      accion,
      fichaId,
      codigoCadena,
      proyectoId,
      personalId: personalId || undefined,
      equipoId,
      agenteId,
      fechaCampo,
      horaInicio,
      horaFin,
      dniEvaluado: dni,
      nombreEvaluado: nombre,
      puestoEvaluado: puesto,
      areaEvaluado: area,
      valorMin,
      valorMax,
      valorPico,
      valorTwa,
      notasCampo: observaciones || undefined,
      datosAgente: {
        empresa: EMPRESA_DEFAULT,
        monitorista: monitoristaNombre,
        zonaLabora: zonaLabora.trim() || undefined,
        jornadaLaboral: jornadaLaboral.trim() || undefined,
        horarioTrabajo: (horarioTrabajo.trim() || horarioTrabajoCalculado) || undefined,
        posicionSensor: {
          asiento: posicionAsiento,
          pies: posicionPies,
          respaldar: posicionRespaldar,
        },
        coefFrecuencia: {
          x: coefX.trim() || undefined,
          y: coefY.trim() || undefined,
          z: coefZ.trim() || undefined,
        },
        factorK: {
          x: factorKX.trim() || undefined,
          y: factorKY.trim() || undefined,
          z: factorKZ.trim() || undefined,
        },
        tiempoExpCont: tiempoExpCont.trim() || undefined,
        tiempoExpDiaria: tiempoExpDiaria.trim() || undefined,
        filasTareas: filasTareas.map((f) => {
          const hi = f.horaInicio.trim();
          const hf = f.horaFin.trim();
          return {
            horaInicio: hi || '—',
            horaFin: hf || '—',
            hora: hi && hf ? `${hi} - ${hf}` : hi || hf || '—',
            descripcion: f.descripcion.trim() || '—',
            ubicacion: f.ubicacion.trim() || zonaLabora.trim() || '—',
          };
        }),
        resultados: {
          aeqx: resultados.aeqx.trim() || '—',
          aeqy: resultados.aeqy.trim() || '—',
          aeqz: resultados.aeqz.trim() || '—',
          aeqv: resultados.aeqv.trim() || '—',
          vdv: resultados.vdv.trim() || '—',
          mtvv: resultados.mtvv.trim() || '—',
        },
        descripcionCondicionesAsiento: descripcionCondicionesAsiento.trim() || undefined,
        equipoTrabajo: {
          equipo: equipoTrabajo.equipo.trim() || undefined,
          marca: equipoTrabajo.marca.trim() || undefined,
          modelo: equipoTrabajo.modelo.trim() || undefined,
          codigo:
            aplicaCodigo === false
              ? 'NO APLICA'
              : equipoTrabajo.codigo.trim() || undefined,
          codigoAplica: aplicaCodigo ?? undefined,
          fechaFabricacion:
            aplicaFechaFabricacion === false
              ? 'NO APLICA'
              : equipoTrabajo.fechaFabricacion.trim() || undefined,
          fechaFabricacionAplica: aplicaFechaFabricacion ?? undefined,
          fechaFuncionamiento:
            aplicaFechaFuncionamiento === false
              ? 'NO APLICA'
              : equipoTrabajo.fechaFuncionamiento.trim() || undefined,
          fechaFuncionamientoAplica: aplicaFechaFuncionamiento ?? undefined,
          frecMantenimiento: equipoTrabajo.frecMantenimiento.trim() || undefined,
          fechaUltMantenimiento:
            aplicaFechaUltMantenimiento === false
              ? 'NO APLICA'
              : equipoTrabajo.fechaUltMantenimiento.trim() || undefined,
          fechaUltMantenimientoAplica: aplicaFechaUltMantenimiento ?? undefined,
        },
        zonaTransito: zonaTransito.trim() || undefined,
        tipoSuperficie: tipoSuperficie.trim() || undefined,
        descripcionAmbiente: descripcionAmbiente.trim() || undefined,
        observaciones: observaciones.trim() || undefined,
        serieVibrometro,
      },
    };
  };

  const validarAntesDeGuardar = (accion: 'borrador' | 'firmas'): string | null => {
    if (!proyectoId) return 'Seleccione un proyecto.';
    if (!agenteId) return 'No se pudo cargar el agente Vibración Cuerpo Completo. Recargue la página.';
    if (!fechaCampo) return 'Indique la fecha de campo.';
    if (!equipoId) return 'Registre el vibrómetro por número de serie.';
    if (horaFin <= horaInicio) return 'La hora de fin debe ser posterior a la de inicio.';
    if (accion === 'firmas') {
      if (!dni.trim()) return 'Ingrese el DNI del trabajador.';
      if (!nombre.trim()) return 'Busque y seleccione un trabajador válido por DNI.';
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
        '/monitoreo/fichas/vibracion-cuerpo-completo',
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
            Vibración Cuerpo Completo
          </h1>
          <p className="text-[12px] text-gray-500 mt-1">
            Código de evaluación:{' '}
            <span className="font-mono font-semibold text-[#185FA5]">{codigoCadena || '—'}</span>
          </p>
          <p className="text-[10px] text-gray-400 mt-0.5">Formulario GLO-PY-PR-01-F-04 · VIBRACIÓN CUERPO ENTERO</p>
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
                if (nextId && serieVibrometro.trim()) void buscarEquipo(serieVibrometro, nextId);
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
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Monitorista</label>
            <input readOnly value={monitoristaNombre} className={inputReadonly} />
          </div>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-[12px] text-red-600">{error}</div>
      )}

      <section className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] rounded-xl p-5 space-y-3">
        <h2 className="text-[13px] font-semibold uppercase text-gray-500">Datos del trabajador</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="sm:col-span-2">
            <label className="text-[10.5px] text-gray-500 block mb-1">Empresa</label>
            <input readOnly value={EMPRESA_DEFAULT} className={inputReadonly} />
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Fecha de campo</label>
            <input
              type="date"
              value={fechaCampo}
              onChange={(e) => setFechaCampo(e.target.value)}
              className={inputCls}
            />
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
            <label className="text-[10.5px] text-gray-500 block mb-1">Zona donde labora</label>
            <input
              value={zonaLabora}
              onChange={(e) => setZonaLabora(e.target.value)}
              placeholder="Ej. Operaciones mina"
              className={inputCls}
            />
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Jornada laboral</label>
            <input
              value={jornadaLaboral}
              onChange={(e) => setJornadaLaboral(e.target.value)}
              placeholder="Ej. 12 horas"
              className={inputCls}
            />
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Horario de trabajo</label>
            <input
              value={horarioTrabajo}
              onChange={(e) => setHorarioTrabajo(e.target.value)}
              placeholder={horarioTrabajoCalculado}
              className={inputCls}
            />
          </div>
        </div>
      </section>

      <section className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] rounded-xl p-5 space-y-3">
        <h2 className="text-[13px] font-semibold uppercase text-gray-500">Vibrómetro</h2>
        {!proyectoId && (
          <p className="text-[11px] text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-700/40 rounded-lg px-3 py-2">
            Seleccione el proyecto arriba antes de buscar equipos por serie.
          </p>
        )}
        <SerieBuscador
          titulo="Vibrómetro — N° serie"
          requerido
          serie={serieVibrometro}
          marca={marcaVibrometro}
          modelo={modeloVibrometro}
          estadoCal={estadoCalVibrometro}
          listaAbierta={serieVibrometroListaAbierta}
          sugerencias={sugerenciasVibrometro}
          cargandoLista={cargandoSugerenciasVibrometro}
          validando={buscandoVibrometro}
          error={errorVibrometro}
          onSerieChange={(v) => {
            setSerieVibrometro(v);
            setSerieVibrometroListaAbierta(true);
            limpiarVibrometro();
          }}
          onFocus={() => setSerieVibrometroListaAbierta(true)}
          onBlur={() => {
            window.setTimeout(() => setSerieVibrometroListaAbierta(false), 200);
            if (serieVibrometro.trim() && !equipoId) void buscarEquipo(serieVibrometro);
          }}
          onSeleccionar={(s) => {
            setSerieVibrometro(s);
            setSerieVibrometroListaAbierta(false);
            void buscarEquipo(s);
          }}
        />
      </section>

      <section className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] rounded-xl p-5 space-y-3">
        <h2 className="text-[13px] font-semibold uppercase text-gray-500">Medición</h2>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Hora inicio medición</label>
            <input
              type="time"
              value={horaInicio}
              onChange={(e) => setHoraInicio(e.target.value)}
              className={inputCls}
            />
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Hora fin medición</label>
            <input
              type="time"
              value={horaFin}
              onChange={(e) => setHoraFin(e.target.value)}
              className={inputCls}
            />
          </div>
        </div>
        <div>
          <label className="text-[10.5px] text-gray-500 block mb-2">Posición del sensor</label>
          <div className="flex flex-wrap gap-4 text-[12px]">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={posicionAsiento}
                onChange={(e) => setPosicionAsiento(e.target.checked)}
              />
              Asiento
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={posicionPies}
                onChange={(e) => setPosicionPies(e.target.checked)}
              />
              Pies
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={posicionRespaldar}
                onChange={(e) => setPosicionRespaldar(e.target.checked)}
              />
              Respaldar
            </label>
          </div>
        </div>
        <div className="grid grid-cols-3 gap-3">
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">
              Coef. frecuencia X <span className="text-gray-400">(Wd)</span>
            </label>
            <input value={coefX} onChange={(e) => setCoefX(e.target.value)} className={inputCls} />
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">
              Coef. frecuencia Y <span className="text-gray-400">(Wd)</span>
            </label>
            <input value={coefY} onChange={(e) => setCoefY(e.target.value)} className={inputCls} />
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">
              Coef. frecuencia Z <span className="text-gray-400">(Wk)</span>
            </label>
            <input value={coefZ} onChange={(e) => setCoefZ(e.target.value)} className={inputCls} />
          </div>
        </div>
        <div className="grid grid-cols-3 gap-3">
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Factor K X</label>
            <input value={factorKX} onChange={(e) => setFactorKX(e.target.value)} className={inputCls} />
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Factor K Y</label>
            <input value={factorKY} onChange={(e) => setFactorKY(e.target.value)} className={inputCls} />
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Factor K Z</label>
            <input value={factorKZ} onChange={(e) => setFactorKZ(e.target.value)} className={inputCls} />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Tiempo exp. continua</label>
            <input
              value={tiempoExpCont}
              onChange={(e) => setTiempoExpCont(e.target.value)}
              placeholder="Ej. 4 h"
              className={inputCls}
            />
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Tiempo exp. diaria</label>
            <input
              value={tiempoExpDiaria}
              onChange={(e) => setTiempoExpDiaria(e.target.value)}
              placeholder="Ej. 8 h"
              className={inputCls}
            />
          </div>
        </div>
      </section>

      <section className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] rounded-xl p-5 space-y-3">
        <h2 className="text-[13px] font-semibold uppercase text-gray-500">Tareas del puesto monitoreado</h2>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] text-[11px] border-collapse">
            <thead>
              <tr className="text-[10px] uppercase text-gray-500 bg-gray-50 dark:bg-[#0a1828]/60">
                <th className="p-2 border border-black/[0.08] w-10">N°</th>
                <th className="p-2 border border-black/[0.08] w-28">Hora inicio</th>
                <th className="p-2 border border-black/[0.08] w-28">Hora fin</th>
                <th className="p-2 border border-black/[0.08]">Descripción</th>
                <th className="p-2 border border-black/[0.08] w-36">Ubicación</th>
              </tr>
            </thead>
            <tbody>
              {filasTareas.map((fila, idx) => (
                <tr key={idx}>
                  <td className="p-2 border border-black/[0.08] text-center font-semibold">
                    {String(idx + 1).padStart(2, '0')}
                  </td>
                  <td className="p-1 border border-black/[0.08]">
                    <input
                      type="time"
                      value={fila.horaInicio}
                      onChange={(e) => actualizarFilaTarea(idx, 'horaInicio', e.target.value)}
                      className={inputCls}
                    />
                  </td>
                  <td className="p-1 border border-black/[0.08]">
                    <input
                      type="time"
                      value={fila.horaFin}
                      onChange={(e) => actualizarFilaTarea(idx, 'horaFin', e.target.value)}
                      className={inputCls}
                    />
                  </td>
                  <td className="p-1 border border-black/[0.08]">
                    <input
                      value={fila.descripcion}
                      onChange={(e) => actualizarFilaTarea(idx, 'descripcion', e.target.value)}
                      className={inputCls}
                    />
                  </td>
                  <td className="p-1 border border-black/[0.08]">
                    <input
                      value={fila.ubicacion}
                      onChange={(e) => actualizarFilaTarea(idx, 'ubicacion', e.target.value)}
                      placeholder={zonaLabora || 'Zona'}
                      className={inputCls}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] rounded-xl p-5 space-y-3">
        <h2 className="text-[13px] font-semibold uppercase text-gray-500">Resultados de evaluación</h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Aeq X (m/s²)</label>
            <input
              value={resultados.aeqx}
              onChange={(e) => actualizarResultado('aeqx', e.target.value)}
              className={inputCls}
            />
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Aeq Y (m/s²)</label>
            <input
              value={resultados.aeqy}
              onChange={(e) => actualizarResultado('aeqy', e.target.value)}
              className={inputCls}
            />
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Aeq Z (m/s²)</label>
            <input
              value={resultados.aeqz}
              onChange={(e) => actualizarResultado('aeqz', e.target.value)}
              className={inputCls}
            />
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Aeq V (m/s²)</label>
            <input
              value={resultados.aeqv}
              onChange={(e) => actualizarResultado('aeqv', e.target.value)}
              className={inputCls}
            />
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">VDV (m/s^1.75)</label>
            <input
              value={resultados.vdv}
              onChange={(e) => actualizarResultado('vdv', e.target.value)}
              className={inputCls}
            />
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">MTVV (m/s²)</label>
            <input
              value={resultados.mtvv}
              onChange={(e) => actualizarResultado('mtvv', e.target.value)}
              className={inputCls}
            />
          </div>
        </div>
      </section>

      <section className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] rounded-xl p-5 space-y-3">
        <h2 className="text-[13px] font-semibold uppercase text-gray-500">Condiciones del asiento</h2>
        <div>
          <label className="text-[10.5px] text-gray-500 block mb-1">Descripción de condiciones del asiento</label>
          <textarea
            value={descripcionCondicionesAsiento}
            onChange={(e) => setDescripcionCondicionesAsiento(e.target.value)}
            rows={3}
            className={inputCls}
          />
        </div>
      </section>

      <section className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] rounded-xl p-5 space-y-3">
        <h2 className="text-[13px] font-semibold uppercase text-gray-500">Equipo fuente de vibración</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Equipo</label>
            <input
              value={equipoTrabajo.equipo}
              onChange={(e) => actualizarEquipoTrabajo('equipo', e.target.value)}
              className={inputCls}
            />
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Marca</label>
            <input
              value={equipoTrabajo.marca}
              onChange={(e) => actualizarEquipoTrabajo('marca', e.target.value)}
              className={inputCls}
            />
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Modelo</label>
            <input
              value={equipoTrabajo.modelo}
              onChange={(e) => actualizarEquipoTrabajo('modelo', e.target.value)}
              className={inputCls}
            />
          </div>
          <div className="sm:col-span-2 space-y-1.5">
            <label className="text-[10.5px] text-gray-500 block">Código</label>
            <SiNoOpciones
              groupName="vc-aplica-codigo"
              valor={aplicaCodigo}
              onChange={(v) => {
                setAplicaCodigo(v);
                if (!v) actualizarEquipoTrabajo('codigo', '');
              }}
            />
            <input
              value={equipoTrabajo.codigo}
              onChange={(e) => actualizarEquipoTrabajo('codigo', e.target.value)}
              disabled={aplicaCodigo === false}
              placeholder={aplicaCodigo === false ? 'NO APLICA' : 'Código del equipo'}
              className={aplicaCodigo === false ? inputReadonly : inputCls}
            />
          </div>
          <div className="sm:col-span-2 space-y-1.5">
            <label className="text-[10.5px] text-gray-500 block">Fecha de fabricación</label>
            <SiNoOpciones
              groupName="vc-aplica-fecha-fab"
              valor={aplicaFechaFabricacion}
              onChange={(v) => {
                setAplicaFechaFabricacion(v);
                if (!v) actualizarEquipoTrabajo('fechaFabricacion', '');
              }}
            />
            <input
              type="date"
              value={equipoTrabajo.fechaFabricacion}
              onChange={(e) => actualizarEquipoTrabajo('fechaFabricacion', e.target.value)}
              disabled={aplicaFechaFabricacion === false}
              className={aplicaFechaFabricacion === false ? inputReadonly : inputCls}
            />
          </div>
          <div className="sm:col-span-2 space-y-1.5">
            <label className="text-[10.5px] text-gray-500 block">Fecha de funcionamiento</label>
            <SiNoOpciones
              groupName="vc-aplica-fecha-func"
              valor={aplicaFechaFuncionamiento}
              onChange={(v) => {
                setAplicaFechaFuncionamiento(v);
                if (!v) actualizarEquipoTrabajo('fechaFuncionamiento', '');
              }}
            />
            <input
              type="date"
              value={equipoTrabajo.fechaFuncionamiento}
              onChange={(e) => actualizarEquipoTrabajo('fechaFuncionamiento', e.target.value)}
              disabled={aplicaFechaFuncionamiento === false}
              className={aplicaFechaFuncionamiento === false ? inputReadonly : inputCls}
            />
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Frecuencia de mantenimiento</label>
            <input
              value={equipoTrabajo.frecMantenimiento}
              onChange={(e) => actualizarEquipoTrabajo('frecMantenimiento', e.target.value)}
              placeholder="Ej. Mensual"
              className={inputCls}
            />
          </div>
          <div className="sm:col-span-2 space-y-1.5">
            <label className="text-[10.5px] text-gray-500 block">Fecha último mantenimiento</label>
            <SiNoOpciones
              groupName="vc-aplica-fecha-mant"
              valor={aplicaFechaUltMantenimiento}
              onChange={(v) => {
                setAplicaFechaUltMantenimiento(v);
                if (!v) actualizarEquipoTrabajo('fechaUltMantenimiento', '');
              }}
            />
            <input
              type="date"
              value={equipoTrabajo.fechaUltMantenimiento}
              onChange={(e) => actualizarEquipoTrabajo('fechaUltMantenimiento', e.target.value)}
              disabled={aplicaFechaUltMantenimiento === false}
              className={aplicaFechaUltMantenimiento === false ? inputReadonly : inputCls}
            />
          </div>
        </div>
      </section>

      <section className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] rounded-xl p-5 space-y-3">
        <h2 className="text-[13px] font-semibold uppercase text-gray-500">Tránsito y vías</h2>
        <div>
          <label className="text-[10.5px] text-gray-500 block mb-1">Zona de tránsito</label>
          <input
            value={zonaTransito}
            onChange={(e) => setZonaTransito(e.target.value)}
            className={inputCls}
          />
        </div>
        <div>
          <label className="text-[10.5px] text-gray-500 block mb-1">Tipo de superficie y condiciones de vías</label>
          <textarea
            value={tipoSuperficie}
            onChange={(e) => setTipoSuperficie(e.target.value)}
            rows={3}
            className={inputCls}
          />
        </div>
      </section>

      <section className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] rounded-xl p-5 space-y-3">
        <h2 className="text-[13px] font-semibold uppercase text-gray-500">Observaciones</h2>
        <div>
          <label className="text-[10.5px] text-gray-500 block mb-1">Descripción del ambiente</label>
          <textarea
            value={descripcionAmbiente}
            onChange={(e) => setDescripcionAmbiente(e.target.value)}
            rows={3}
            className={inputCls}
          />
        </div>
        <div>
          <label className="text-[10.5px] text-gray-500 block mb-1">Observaciones</label>
          <textarea
            value={observaciones}
            onChange={(e) => setObservaciones(e.target.value)}
            rows={2}
            className={inputCls}
          />
        </div>
        <p className="text-[10px] text-gray-400">
          Tras guardar, capture las firmas (colaborador, monitorista y SOMA). La{' '}
          <strong>FICHA DE CAMPO PDF</strong> se descarga en{' '}
          <Link href="/informes" className="text-[#185FA5] hover:underline">Informes</Link>
          {' '}→ Vibración Cuerpo Completo → Fichas de campo PDF.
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

export default function VibracionCuerpoCompletoPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-gray-400">Cargando...</div>}>
      <VibracionCuerpoCompletoForm />
    </Suspense>
  );
}
