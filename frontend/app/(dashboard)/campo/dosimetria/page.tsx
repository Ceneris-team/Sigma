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
import { apiFetch, ApiError } from '@/lib/api';
import { useAuth } from '@/modules/auth/hooks/useAuth';
import { ProyectoSedeHeaderBar } from '@/components/cronograma/ProyectoSedeHeaderBar';
import { buscarEquipoCacheado, cachePersonal, cargarCatalogosCampo, construirFichaOfflinePendiente, type EquipoProyectoCache, getPersonalCached, getRosterProyectoCached, guardarFichaPendiente, precargarRosterProyecto, type RosterPersonalProyecto, subscribeConnectivity } from '../campo-offline';
import { SerieBuscador } from '../components/SerieBuscador';
import { NombreTrabajadorBuscador, type DniTrabajadorResult } from '../components/NombreTrabajadorBuscador';

const ESTADO_CAL_LABEL: Record<string, string> = {
  vigente: 'Vigente',
  por_vencer: 'Por vencer',
  vencida: 'Vencida',
  sin_certificado: 'Sin certificado',
};

const inputReadonly =
  'w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.06] dark:border-white/[0.06] bg-gray-50 dark:bg-[#0a1828]/60 text-gray-700 dark:text-gray-300 outline-none cursor-default';

interface Proyecto { id: string; codigo: string | null; nombre: string; }
interface Agente { id: string; nombre: string; }
type TareaRow = { hora: string; descripcion: string; ubicacion: string; fuente: string };
const TAREA_VACIA: TareaRow = { hora: '', descripcion: '', ubicacion: '', fuente: '' };
function categoriaEquipo(tipoNombre: string): 'dosimetro' | 'calibrador' | 'otro' {
  const n = tipoNombre.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (n.includes('dosimet')) return 'dosimetro';
  if (n.includes('calibr')) return 'calibrador';
  return 'otro';
}

interface EquipoSerie {
  id: string;
  numeroSerie: string;
  marca: string | null;
  modelo: string | null;
  categoria: string;
  estadoCalibracion: string;
  asignadoAlProyecto?: boolean;
  certificadoVigente: { numeroCertificado: string } | null;
}

function DosimetriaForm() {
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
  const [apiOnline, setApiOnline] = useState(true);
  const [guardadoOffline, setGuardadoOffline] = useState(false);

  const [fechaCampo, setFechaCampo] = useState('');
  const [horaInicio, setHoraInicio] = useState('08:00');
  const [horaFin, setHoraFin] = useState('17:00');
  const [dni, setDni] = useState('');
  const [nombre, setNombre] = useState('');
  const [puesto, setPuesto] = useState('');
  const [area, setArea] = useState('');
  const [personalId, setPersonalId] = useState('');
  const [errorDni, setErrorDni] = useState('');

  const [serieDosimetro, setSerieDosimetro] = useState('');
  const [equipoId, setEquipoId] = useState('');
  const [marcaDosimetro, setMarcaDosimetro] = useState('');
  const [modeloDosimetro, setModeloDosimetro] = useState('');
  const [estadoCalDosimetro, setEstadoCalDosimetro] = useState('');
  const [errorDosimetro, setErrorDosimetro] = useState('');
  const [buscandoDosimetro, setBuscandoDosimetro] = useState(false);

  const [serieCalibrador, setSerieCalibrador] = useState('');
  const [calibradorId, setCalibradorId] = useState('');
  const [marcaCalibrador, setMarcaCalibrador] = useState('');
  const [modeloCalibrador, setModeloCalibrador] = useState('');
  const [estadoCalCalibrador, setEstadoCalCalibrador] = useState('');
  const [errorCalibrador, setErrorCalibrador] = useState('');
  const [buscandoCalibrador, setBuscandoCalibrador] = useState(false);

  const [respuesta, setRespuesta] = useState<'SLOW' | 'FAST'>('SLOW');
  const [tasaCambio, setTasaCambio] = useState('1');
  const [ponderacion, setPonderacion] = useState('A');
  const [precalibracionDb, setPrecalibracionDb] = useState('');
  const [postcalibracionDb, setPostcalibracionDb] = useState('');
  const [periodoEvaluacion, setPeriodoEvaluacion] = useState('');
  const [estrategiaMuestreo, setEstrategiaMuestreo] = useState('');
  const [lmp, setLmp] = useState('85');

  const [valorMin, setValorMin] = useState('');
  const [valorMax, setValorMax] = useState('');
  const [valorPico, setValorPico] = useState('');
  const [valorTwa, setValorTwa] = useState('');
  const [dosisPorcentaje, setDosisPorcentaje] = useState('');
  const [twa12DbA, setTwa12DbA] = useState('');
  const [lpAeqT, setLpAeqT] = useState('');
  const [ubicacion, setUbicacion] = useState('');
  const [tareasRows, setTareasRows] = useState<TareaRow[]>(() =>
    Array.from({ length: 8 }, () => ({ ...TAREA_VACIA }))
  );
  const setTareaField = useCallback((i: number, field: keyof TareaRow, val: string) => {
    setTareasRows((prev) => prev.map((row, idx) => (idx === i ? { ...row, [field]: val } : row)));
  }, []);
  const [descripcionAmbiente, setDescripcionAmbiente] = useState('');
  const [puestosLaboresConjuntas, setPuestosLaboresConjuntas] = useState('');
  const [informacionAdicional, setInformacionAdicional] = useState('');
  const [protDescripcion, setProtDescripcion] = useState('');
  const [protOrejeras, setProtOrejeras] = useState(false);
  const [protTapones, setProtTapones] = useState(false);
  const [protMarca, setProtMarca] = useState('');
  const [protModelo, setProtModelo] = useState('');
  const [protNrr, setProtNrr] = useState('');
  const [protUsoConstante, setProtUsoConstante] = useState(false);

  const limpiarTrabajador = useCallback(() => {
    setPersonalId('');
    setNombre('');
    setPuesto('');
    setArea('');
    setErrorDni('');
  }, []);

  const cargarPrefill = useCallback(async (pid: string, dniVal?: string) => {
    if (!pid) return;
    const qs = new URLSearchParams({ proyecto_id: pid });
    if (dniVal?.trim()) qs.set('dni', dniVal.trim());
    try {
      const data = await apiFetch<{
        agente: Agente;
        proyecto: Proyecto;
        sede: { nombre: string };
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
      }>(`/monitoreo/dosimetria/prefill?${qs}`);
      setAgenteId(data.agente.id);
      setCodigoCadena(data.codigoCadena);
      setFechaCampo(data.fechaCampo);
      if (data.monitorista?.nombre) {
        setMonitoristaPrefill(data.monitorista.nombre);
      }
      if (data.trabajador) {
        setPersonalId(data.trabajador.personalId);
        setDni(data.trabajador.dni);
        setNombre(data.trabajador.nombre);
        setPuesto(data.trabajador.puesto ?? '');
        setArea(data.trabajador.area ?? '');
        setErrorDni('');
        cachePersonal({
          id: data.trabajador.personalId,
          dni: data.trabajador.dni,
          nombres: data.trabajador.nombre,
          apellidos: '',
          cargo: data.trabajador.puesto,
          nombreCompleto: data.trabajador.nombre,
          puestoReal: data.trabajador.puesto,
          area: data.trabajador.area,
          proyectoId: pid,
        });
      } else if (dniVal?.trim()) {
        setPersonalId('');
        setNombre('');
        setPuesto('');
        setArea('');
        setErrorDni('Trabajador no encontrado o no asignado al proyecto.');
      }
    } catch {
      if (!dniVal?.trim()) return;
      const cached = getPersonalCached(dniVal.trim());
      if (cached && cached.proyectoId === pid) {
        setPersonalId(cached.id);
        setDni(cached.dni);
        setNombre(cached.nombreCompleto ?? `${cached.nombres} ${cached.apellidos}`.trim());
        setPuesto(cached.puestoReal ?? cached.cargo ?? '');
        setArea(cached.area ?? '');
        setErrorDni('');
      } else {
        limpiarTrabajador();
        setErrorDni('Trabajador no encontrado o no asignado al proyecto.');
      }
    }
  }, [limpiarTrabajador]);

  const seleccionarTrabajador = useCallback((trabajador: DniTrabajadorResult) => {
    setPersonalId(trabajador.id);
    setDni(trabajador.dni);
    setNombre(`${trabajador.apellidos} ${trabajador.nombres}`.trim());
    setPuesto(trabajador.cargo ?? '');
    setArea(trabajador.area ?? '');
    setErrorDni('');
    cachePersonal({
      id: trabajador.id,
      dni: trabajador.dni,
      nombres: trabajador.nombres,
      apellidos: trabajador.apellidos,
      cargo: trabajador.cargo,
      nombreCompleto: `${trabajador.apellidos} ${trabajador.nombres}`.trim(),
      puestoReal: trabajador.cargo,
      area: trabajador.area,
      proyectoId: proyectoId,
    });
  }, [proyectoId]);

  useEffect(() => subscribeConnectivity(setApiOnline), []);

  useEffect(() => {
    void (async () => {
      try {
        const { proyectos: proys, agentes, offline } = await cargarCatalogosCampo<Proyecto, Agente>(
          () => apiFetch<Proyecto[]>('/monitoreo/proyectos'),
          () => apiFetch<Agente[]>('/monitoreo/agentes'),
        );
        setProyectos(proys);
        const dos = agentes.find((a) => a.nombre === 'Dosimetría');
        if (dos) setAgenteId(dos.id);
        if (proyectoIdParam) {
          if (offline) setProyectoId(proyectoIdParam);
          else await cargarPrefill(proyectoIdParam);
          void precargarRosterProyecto(
            proyectoIdParam,
            () => apiFetch<RosterPersonalProyecto[]>(`/monitoreo/personal-proyecto?proyecto_id=${proyectoIdParam}`),
            () => apiFetch<EquipoProyectoCache[]>(`/monitoreo/equipos?proyecto_id=${proyectoIdParam}`),
          );
        }
      } catch (e) {
        setError(e instanceof ApiError ? e.message : 'Error al cargar datos.');
      } finally {
        setLoading(false);
      }
    })();
  }, [proyectoIdParam, cargarPrefill]);

  const limpiarDosimetro = useCallback(() => {
    setEquipoId('');
    setMarcaDosimetro('');
    setModeloDosimetro('');
    setEstadoCalDosimetro('');
  }, []);

  const limpiarCalibrador = useCallback(() => {
    setCalibradorId('');
    setMarcaCalibrador('');
    setModeloCalibrador('');
    setEstadoCalCalibrador('');
  }, []);

  const buscarEquipo = useCallback(async (
    serie: string,
    tipo: 'dosimetro' | 'calibrador',
    proyectoOverride?: string,
  ) => {
    const setErr = tipo === 'dosimetro' ? setErrorDosimetro : setErrorCalibrador;
    const setBuscando = tipo === 'dosimetro' ? setBuscandoDosimetro : setBuscandoCalibrador;
    const s = serie.trim();
    if (!s) {
      setErr('');
      if (tipo === 'dosimetro') limpiarDosimetro();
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
      if (tipo === 'dosimetro' && eq.categoria !== 'dosimetro') {
        setErr('El equipo no es un dosímetro.');
        limpiarDosimetro();
        return;
      }
      if (tipo === 'calibrador' && eq.categoria !== 'calibrador') {
        setErr('El equipo no es un calibrador.');
        limpiarCalibrador();
        return;
      }
      const avisos: string[] = [];
      if (eq.estadoCalibracion === 'vencida') avisos.push('Calibración vencida.');
      if (eq.estadoCalibracion === 'sin_certificado') avisos.push('Sin certificado de calibración vigente.');
      if (eq.asignadoAlProyecto === false) avisos.push('No asignado al proyecto.');
      setErr(avisos.join(' ') || '');
      if (tipo === 'dosimetro') {
        setEquipoId(eq.id);
        setMarcaDosimetro(eq.marca ?? '');
        setModeloDosimetro(eq.modelo ?? '');
        setEstadoCalDosimetro(ESTADO_CAL_LABEL[eq.estadoCalibracion] ?? eq.estadoCalibracion);
      } else {
        setCalibradorId(eq.id);
        setMarcaCalibrador(eq.marca ?? '');
        setModeloCalibrador(eq.modelo ?? '');
        setEstadoCalCalibrador(ESTADO_CAL_LABEL[eq.estadoCalibracion] ?? eq.estadoCalibracion);
      }
    } catch (e) {
      const cached = buscarEquipoCacheado(pid, s);
      if (cached) {
        const cat = categoriaEquipo(cached.tipoNombre);
        if (tipo === 'dosimetro' && cat !== 'dosimetro') {
          setErr('El equipo no es un dosímetro.');
          limpiarDosimetro();
        } else if (tipo === 'calibrador' && cat !== 'calibrador') {
          setErr('El equipo no es un calibrador.');
          limpiarCalibrador();
        } else {
          const avisos: string[] = [];
          if (cached.estadoCalibracion === 'vencida') avisos.push('Calibración vencida.');
          if (cached.estadoCalibracion === 'sin_certificado') avisos.push('Sin certificado de calibración vigente.');
          setErr(avisos.join(' ') || '');
          if (tipo === 'dosimetro') {
            setEquipoId(cached.id);
            setMarcaDosimetro(cached.marca ?? '');
            setModeloDosimetro(cached.modelo ?? '');
            setEstadoCalDosimetro(ESTADO_CAL_LABEL[cached.estadoCalibracion] ?? cached.estadoCalibracion);
          } else {
            setCalibradorId(cached.id);
            setMarcaCalibrador(cached.marca ?? '');
            setModeloCalibrador(cached.modelo ?? '');
            setEstadoCalCalibrador(ESTADO_CAL_LABEL[cached.estadoCalibracion] ?? cached.estadoCalibracion);
          }
        }
      } else {
        setErr(e instanceof ApiError ? e.message : 'Equipo no encontrado.');
        if (tipo === 'dosimetro') limpiarDosimetro();
        else limpiarCalibrador();
      }
    } finally {
      setBuscando(false);
    }
  }, [proyectoId, limpiarDosimetro, limpiarCalibrador]);

  const buildPayload = (accion: 'borrador' | 'generar') => ({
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
    valorMin: valorMin ? Number(valorMin) : undefined,
    valorMax: valorMax ? Number(valorMax) : undefined,
    valorPico: valorPico ? Number(valorPico) : undefined,
    valorTwa: valorTwa ? Number(valorTwa) : undefined,
    limitePermisible: lmp ? Number(lmp) : undefined,
    notasCampo: descripcionAmbiente || undefined,
    datosAgente: {
      respuesta,
      tasaCambio: Number(tasaCambio) || 1,
      ponderacion,
      precalibracionDb: precalibracionDb ? Number(precalibracionDb) : undefined,
      postcalibracionDb: postcalibracionDb ? Number(postcalibracionDb) : undefined,
      periodoEvaluacion,
      estrategiaMuestreo,
      lmp: lmp ? Number(lmp) : undefined,
      dosisPorcentaje: dosisPorcentaje ? Number(dosisPorcentaje) : undefined,
      twa12DbA: twa12DbA ? Number(twa12DbA) : undefined,
      lpAeqT: lpAeqT ? Number(lpAeqT) : undefined,
      tareasMonitoreo: tareasRows
        .map((r, i) => ({ numero: i + 1, hora: r.hora, descripcion: r.descripcion, ubicacion: r.ubicacion, fuente: r.fuente }))
        .filter((r) => r.hora || r.descripcion || r.fuente || r.ubicacion),
      ubicacion: ubicacion || undefined,
      descripcionAmbiente: descripcionAmbiente || undefined,
      puestosLaboresConjuntas: puestosLaboresConjuntas || undefined,
      informacionAdicional: informacionAdicional || undefined,
      proteccionAuditiva: {
        descripcionUso: protDescripcion || undefined,
        orejeras: protOrejeras,
        tapones: protTapones,
        marca: protMarca || undefined,
        modelo: protModelo || undefined,
        nrr: protNrr ? Number(protNrr) : undefined,
        usoConstante: protUsoConstante,
      },
      monitorista: monitoristaNombre,
      serieDosimetro,
      serieCalibrador,
    },
  });

  const guardar = async (accion: 'borrador' | 'generar') => {
    setError('');

    if (!apiOnline) {
      if (!dni.trim()) {
        setError('Ingrese el DNI del trabajador antes de guardar sin conexión.');
        return;
      }
      guardarFichaPendiente(construirFichaOfflinePendiente(buildPayload(accion)));
      setGuardadoOffline(true);
      setTimeout(() => setGuardadoOffline(false), 8000);
      return;
    }

    setGuardando(true);
    try {
      const res = await apiFetch<{
        fichaId: string;
        codigoCadena: string;
        cadena?: { id: string; archivoPdfUrl?: string };
        siguientePaso: string;
      }>('/monitoreo/fichas/dosimetria', {
        method: 'POST',
        body: buildPayload(accion),
      });
      setFichaId(res.fichaId);
      setCodigoCadena(res.codigoCadena);
      if (accion === 'generar') {
        router.push(`/campo/firmas/${res.fichaId}`);
      }
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Error al guardar.');
    } finally {
      setGuardando(false);
    }
  };

  const cancelar = () => {
    if (window.confirm('¿Descartar los cambios de esta ficha de Dosimetría?')) {
      router.push('/campo');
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
        <div className="flex items-start justify-between gap-3">
          <div>
            <h1 className="text-[18px] font-semibold text-gray-800 dark:text-[#8ab4cc]">
              Dosimetría de Ruido
            </h1>
            <p className="text-[12px] text-gray-500 mt-1">
              Cadena de custodia:{' '}
              <span className="font-mono font-semibold text-[#185FA5]">{codigoCadena || '—'}</span>
            </p>
          </div>
          <span
            className={`text-[10px] font-medium px-2.5 py-1 rounded-full shrink-0 ${
              apiOnline
                ? 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400'
                : 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-400'
            }`}
          >
            ● {apiOnline ? 'En línea' : 'Sin conexión — guardado local'}
          </span>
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
                if (!nextId) {
                  setCodigoCadena('');
                } else {
                  void cargarPrefill(nextId, dni);
                }
                if (nextId && serieDosimetro.trim()) {
                  void buscarEquipo(serieDosimetro, 'dosimetro', nextId);
                }
                if (nextId && serieCalibrador.trim()) {
                  void buscarEquipo(serieCalibrador, 'calibrador', nextId);
                }
                if (nextId) {
                  void precargarRosterProyecto(
                    nextId,
                    () => apiFetch<RosterPersonalProyecto[]>(`/monitoreo/personal-proyecto?proyecto_id=${nextId}`),
                    () => apiFetch<EquipoProyectoCache[]>(`/monitoreo/equipos?proyecto_id=${nextId}`),
                  );
                }
              }}
              className="w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-[#0a1828]"
            >
              <option value="">Seleccionar proyecto...</option>
              {proyectos.map((p) => (
                <option key={p.id} value={p.id}>{p.codigo} — {p.nombre}</option>
              ))}
            </select>
          </div>
          {proyectoId ? (
            <ProyectoSedeHeaderBar proyectoId={proyectoId} label="Sede San Martín" soloLectura />
          ) : (
            <p className="text-[11px] text-gray-400 dark:text-[#3d5a72]">
              Seleccione un proyecto para ver la sede asignada al proyecto.
            </p>
          )}
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-[12px] text-red-600">{error}</div>
      )}

      <section className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] dark:border-white/[0.07] rounded-xl p-5 space-y-3">
        <h2 className="text-[13px] font-semibold uppercase text-gray-500">Trabajador</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Fecha de campo</label>
            <input type="date" value={fechaCampo} onChange={(e) => setFechaCampo(e.target.value)}
              className="w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-[#0a1828]" />
          </div>
          <div className="sm:col-span-2">
            <NombreTrabajadorBuscador
              proyectoId={proyectoId}
              nombre={nombre}
              onNombreChange={setNombre}
              onSeleccionar={seleccionarTrabajador}
              onLimpiar={limpiarTrabajador}
              errorNombre={errorDni}
              roster={getRosterProyectoCached(proyectoId)}
            />
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">DNI</label>
            <input
              type="text"
              readOnly
              value={dni}
              placeholder="Se autocompleta al seleccionar trabajador"
              className={inputReadonly}
            />
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Puesto</label>
            <input
              type="text"
              readOnly
              value={puesto}
              placeholder="Se autocompleta al seleccionar trabajador"
              className={inputReadonly}
            />
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Área</label>
            <input
              type="text"
              readOnly
              value={area}
              placeholder="Se autocompleta al seleccionar trabajador"
              className={inputReadonly}
            />
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Monitorista</label>
            <input value={monitoristaNombre} readOnly
              placeholder="Se autocompleta al cargar el formulario"
              className={inputReadonly}
            />
          </div>
          <div className="sm:col-span-2">
            <label className="text-[10.5px] text-gray-500 block mb-1">Zona donde labora</label>
            <input value={ubicacion} onChange={(e) => setUbicacion(e.target.value)}
              placeholder="Ej. Tajo Atocongo"
              className="w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-[#0a1828]" />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[10.5px] text-gray-500 block mb-1">Hora inicio</label>
              <input type="time" value={horaInicio} onChange={(e) => setHoraInicio(e.target.value)}
                className="w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-[#0a1828]" />
            </div>
            <div>
              <label className="text-[10.5px] text-gray-500 block mb-1">Hora fin</label>
              <input type="time" value={horaFin} onChange={(e) => setHoraFin(e.target.value)}
                className="w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-[#0a1828]" />
            </div>
          </div>
        </div>
      </section>

      <section className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] dark:border-white/[0.07] rounded-xl p-5 space-y-3">
        <h2 className="text-[13px] font-semibold uppercase text-gray-500">Equipos</h2>
        {!proyectoId && (
          <p className="text-[11px] text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-700/40 rounded-lg px-3 py-2">
            Seleccione el proyecto arriba antes de buscar equipos por serie.
          </p>
        )}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <SerieBuscador
            titulo="Dosímetro — N° de serie"
            requerido
            serie={serieDosimetro}
            marca={marcaDosimetro}
            modelo={modeloDosimetro}
            estadoCal={estadoCalDosimetro}
            validando={buscandoDosimetro}
            error={errorDosimetro}
            onSerieChange={(v) => {
              setSerieDosimetro(v);
              setErrorDosimetro('');
              limpiarDosimetro();
            }}
            proyectoId={proyectoId}
            filtroTipo="dosimet"
            onSerieSelect={(s) => void buscarEquipo(s, 'dosimetro')}
            onBlur={() => {
              if (serieDosimetro.trim()) void buscarEquipo(serieDosimetro, 'dosimetro');
            }}
          />
          <SerieBuscador
            titulo="Calibrador — N° de serie"
            requerido
            serie={serieCalibrador}
            marca={marcaCalibrador}
            modelo={modeloCalibrador}
            estadoCal={estadoCalCalibrador}
            validando={buscandoCalibrador}
            error={errorCalibrador}
            onSerieChange={(v) => {
              setSerieCalibrador(v);
              setErrorCalibrador('');
              limpiarCalibrador();
            }}
            proyectoId={proyectoId}
            filtroTipo="calibr"
            onSerieSelect={(s) => void buscarEquipo(s, 'calibrador')}
            onBlur={() => {
              if (serieCalibrador.trim()) void buscarEquipo(serieCalibrador, 'calibrador');
            }}
          />
        </div>
      </section>

      <section className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] dark:border-white/[0.07] rounded-xl p-5 space-y-3">
        <h2 className="text-[13px] font-semibold uppercase text-gray-500">Criterios técnicos</h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Respuesta</label>
            <select value={respuesta} onChange={(e) => setRespuesta(e.target.value as 'SLOW' | 'FAST')}
              className="w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-[#0a1828]">
              <option value="SLOW">SLOW</option>
              <option value="FAST">FAST</option>
            </select>
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Tasa de cambio</label>
            <input type="number" step="0.1" value={tasaCambio} onChange={(e) => setTasaCambio(e.target.value)}
              className="w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-[#0a1828]" />
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Ponderación</label>
            <select value={ponderacion} onChange={(e) => setPonderacion(e.target.value)}
              className="w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-[#0a1828]">
              <option value="A">A</option>
              <option value="C">C</option>
              <option value="Z">Z</option>
            </select>
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Pre-calibración dB(A)</label>
            <input type="number" step="0.1" value={precalibracionDb} onChange={(e) => setPrecalibracionDb(e.target.value)}
              className="w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-[#0a1828]" />
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Post-calibración dB(A)</label>
            <input type="number" step="0.1" value={postcalibracionDb} onChange={(e) => setPostcalibracionDb(e.target.value)}
              className="w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-[#0a1828]" />
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">LMP dB(A)</label>
            <input type="number" step="0.1" value={lmp} onChange={(e) => setLmp(e.target.value)}
              className="w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-[#0a1828]" />
          </div>
        </div>
        <div>
          <label className="text-[10.5px] text-gray-500 block mb-1">Horas de exposición</label>
          <input value={periodoEvaluacion} onChange={(e) => setPeriodoEvaluacion(e.target.value)}
            placeholder="Ej. 12h"
            className="w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-[#0a1828]" />
        </div>
        <div>
          <label className="text-[10.5px] text-gray-500 block mb-1">Tiempo de evaluación</label>
          <input value={estrategiaMuestreo} onChange={(e) => setEstrategiaMuestreo(e.target.value)}
            placeholder="Ej. 2h"
            className="w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-[#0a1828]" />
        </div>
      </section>

      <section className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] dark:border-white/[0.07] rounded-xl p-5 space-y-3">
        <h2 className="text-[13px] font-semibold uppercase text-gray-500">Resultados</h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          {[
            ['L mín', valorMin, setValorMin],
            ['L máx', valorMax, setValorMax],
            ['L pico', valorPico, setValorPico],
            ['TWA dB(A)', valorTwa, setValorTwa],
            ['LpAeqT', lpAeqT, setLpAeqT],
            ['DOSIS (%)', dosisPorcentaje, setDosisPorcentaje],
            ['TWA(12) dB(A)', twa12DbA, setTwa12DbA],
          ].map(([label, val, set]) => (
            <div key={label as string}>
              <label className="text-[10.5px] text-gray-500 block mb-1">{label as string}</label>
              <input type="number" step="0.1" value={val as string}
                onChange={(e) => (set as (v: string) => void)(e.target.value)}
                className="w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-[#0a1828]" />
            </div>
          ))}
        </div>
        <div>
          <label className="text-[10.5px] text-gray-500 block mb-2">Descripción de tareas durante la medición</label>
          <div className="overflow-x-auto">
            <table className="w-full text-[11px] border-collapse">
              <thead>
                <tr className="bg-gray-100 dark:bg-[#0a1828]">
                  {['N°', 'Hora', 'Descripción de tarea', 'Ubicación', 'Fuentes de ruido'].map((h) => (
                    <th key={h} className="px-2 py-1.5 text-left font-semibold text-gray-600 dark:text-gray-400 border border-black/[0.1] dark:border-white/[0.08] whitespace-nowrap">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {tareasRows.map((row, i) => (
                  <tr key={i}>
                    <td className="px-2 py-1 border border-black/[0.1] dark:border-white/[0.08] text-center text-gray-500 w-8">{i + 1}</td>
                    <td className="border border-black/[0.1] dark:border-white/[0.08] p-0">
                      <input type="time" value={row.hora} onChange={(e) => setTareaField(i, 'hora', e.target.value)}
                        className="w-full px-2 py-1 text-[11px] bg-transparent outline-none" />
                    </td>
                    <td className="border border-black/[0.1] dark:border-white/[0.08] p-0">
                      <input value={row.descripcion} onChange={(e) => setTareaField(i, 'descripcion', e.target.value)}
                        className="w-full px-2 py-1 text-[11px] bg-transparent outline-none min-w-[160px]" />
                    </td>
                    <td className="border border-black/[0.1] dark:border-white/[0.08] p-0">
                      <input value={row.ubicacion} onChange={(e) => setTareaField(i, 'ubicacion', e.target.value)}
                        className="w-full px-2 py-1 text-[11px] bg-transparent outline-none min-w-[120px]" />
                    </td>
                    <td className="border border-black/[0.1] dark:border-white/[0.08] p-0">
                      <input value={row.fuente} onChange={(e) => setTareaField(i, 'fuente', e.target.value)}
                        className="w-full px-2 py-1 text-[11px] bg-transparent outline-none min-w-[120px]" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] dark:border-white/[0.07] rounded-xl p-5 space-y-3">
        <h2 className="text-[13px] font-semibold uppercase text-gray-500">Protección auditiva</h2>
        <div>
          <label className="text-[10.5px] text-gray-500 block mb-1">Descripción de uso (frecuencia de cambio)</label>
          <input value={protDescripcion} onChange={(e) => setProtDescripcion(e.target.value)}
            placeholder="Ej. Uso de orejeras, cambio 2-3 años aprox."
            className="w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-[#0a1828]" />
        </div>
        <div className="flex flex-wrap gap-4 text-[12px]">
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={protOrejeras} onChange={(e) => setProtOrejeras(e.target.checked)} />
            Orejeras
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={protTapones} onChange={(e) => setProtTapones(e.target.checked)} />
            Tapones
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={protUsoConstante} onChange={(e) => setProtUsoConstante(e.target.checked)} />
            Uso constante
          </label>
        </div>
        <div className="grid grid-cols-3 gap-3">
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Marca</label>
            <input value={protMarca} onChange={(e) => setProtMarca(e.target.value)}
              className="w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-[#0a1828]" />
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Modelo</label>
            <input value={protModelo} onChange={(e) => setProtModelo(e.target.value)}
              className="w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-[#0a1828]" />
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">NRR (dB)</label>
            <input type="number" step="0.1" value={protNrr} onChange={(e) => setProtNrr(e.target.value)}
              className="w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-[#0a1828]" />
          </div>
        </div>
      </section>

      <section className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] dark:border-white/[0.07] rounded-xl p-5 space-y-3">
        <h2 className="text-[13px] font-semibold uppercase text-gray-500">Página 2 — Observaciones</h2>
        <div>
          <label className="text-[10.5px] text-gray-500 block mb-1">Descripción del ambiente / observaciones</label>
          <textarea value={descripcionAmbiente} onChange={(e) => setDescripcionAmbiente(e.target.value)} rows={3}
            className="w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-[#0a1828]" />
        </div>
        <div>
          <label className="text-[10.5px] text-gray-500 block mb-1">Puestos de labores conjuntas</label>
          <textarea value={puestosLaboresConjuntas} onChange={(e) => setPuestosLaboresConjuntas(e.target.value)} rows={2}
            className="w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-[#0a1828]" />
        </div>
        <div>
          <label className="text-[10.5px] text-gray-500 block mb-1">Información adicional</label>
          <textarea value={informacionAdicional} onChange={(e) => setInformacionAdicional(e.target.value)} rows={2}
            className="w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-[#0a1828]" />
        </div>
        <p className="text-[10px] text-gray-400">
          Tras generar el reporte, completa las firmas del trabajador y SOMA. Carga el archivo del dosímetro en{' '}
          <Link href="/campo/carga-data" className="text-[#185FA5] hover:underline">Carga de data</Link>.
          La <strong>FICHA DE CAMPO (PDF)</strong> se descarga en{' '}
          <Link href="/informes" className="text-[#185FA5] hover:underline">Informes</Link> → botón{' '}
          <strong>Fichas de campo PDF</strong> en la tarjeta Dosimetría.
        </p>
      </section>

      {guardadoOffline && (
        <div className="bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-700/40 rounded-xl p-4 text-sm text-green-700 dark:text-green-400">
          <p className="font-bold mb-1">✓ Ficha guardada localmente</p>
          <p className="text-xs text-green-600 dark:text-green-500">
            Se sincronizará automáticamente cuando haya conexión. Luego complete las firmas en{' '}
            <Link href="/campo/firmas-pendientes" className="underline font-semibold">
              Firmas pendientes
            </Link>
            .
          </p>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 pb-8">
        <button type="button" onClick={cancelar}
          className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-[12px] text-gray-500 border border-black/[0.08] hover:bg-gray-50">
          <IconX size={14} /> Cancelar
        </button>
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={guardando || !proyectoId || !equipoId}
            onClick={() => void guardar('borrador')}
            className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-[12px] border border-black/[0.08] disabled:opacity-50">
            {guardando ? <IconLoader2 size={14} className="animate-spin" /> : <IconDeviceFloppy size={14} />}
            Guardar borrador
          </button>
          <button type="button" disabled={guardando || !proyectoId || !equipoId || !dni || !nombre}
            onClick={() => void guardar('generar')}
            className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#185FA5] text-white text-[12px] font-medium disabled:opacity-50">
            {guardando && <IconLoader2 size={14} className="animate-spin" />}
            Guardar y generar reporte
          </button>
        </div>
      </div>
    </div>
  );
}

export default function DosimetriaPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-gray-400">Cargando...</div>}>
      <DosimetriaForm />
    </Suspense>
  );
}
