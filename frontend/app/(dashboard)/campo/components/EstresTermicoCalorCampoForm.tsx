'use client';

import { useCallback, useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { IconArrowLeft, IconDeviceFloppy, IconLoader2 } from '@tabler/icons-react';
import { apiFetch, getErrorMessage } from '@/lib/api';
import { ProyectoSedeHeaderBar } from '@/components/cronograma/ProyectoSedeHeaderBar';
import { SerieBuscador } from './SerieBuscador';
import { DniTrabajadorBuscador } from './DniTrabajadorBuscador';
import { buscarEquipoCacheado, cargarCatalogosCampo, construirFichaOfflinePendiente, type EquipoProyectoCache, guardarFichaPendiente, precargarRosterProyecto, type RosterPersonalProyecto, subscribeConnectivity } from '../campo-offline';

const inputCls =
  'w-full px-2 py-1.5 rounded-lg text-[11px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-[#0a1828]';
const inputReadonly =
  'w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.06] dark:border-white/[0.06] bg-gray-50 dark:bg-[#0a1828]/60 text-gray-700 dark:text-gray-300 outline-none cursor-default';
const textareaCls = `${inputCls} min-h-[64px] resize-y`;

const EMPRESA_DEFAULT = 'San Martin Contratistas Generales';

interface Proyecto {
  id: string;
  codigo: string | null;
  nombre: string;
}

interface Agente {
  id: string;
  nombre: string;
}

interface MedidaTermica {
  tg: string;
  tbh: string;
  ta: string;
  humedad: string;
  viento: string;
}

interface ZonaMediciones {
  dePie: { cabeza: MedidaTermica; abdomen: MedidaTermica; tobillos: MedidaTermica };
  sentado: { cabeza: MedidaTermica; abdomen: MedidaTermica; tobillos: MedidaTermica };
}

interface ActividadRow {
  descripcion: string;
  ubicacion: string;
  tiempo: string;
}

function medidaVacia(): MedidaTermica {
  return { tg: '', tbh: '', ta: '', humedad: '', viento: '' };
}

function zonaVacia(): ZonaMediciones {
  return {
    dePie: { cabeza: medidaVacia(), abdomen: medidaVacia(), tobillos: medidaVacia() },
    sentado: { cabeza: medidaVacia(), abdomen: medidaVacia(), tobillos: medidaVacia() },
  };
}

function actividadesVacias(): ActividadRow[] {
  return Array.from({ length: 4 }, () => ({ descripcion: '', ubicacion: '', tiempo: '' }));
}

function Checkbox({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="flex items-start gap-1.5 text-[11px] cursor-pointer leading-snug">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 shrink-0" />
      <span>{label}</span>
    </label>
  );
}

function CampoLabel({ children }: { children: ReactNode }) {
  return (
    <span className="text-[9px] font-semibold uppercase tracking-wide text-gray-500 block mb-1">
      {children}
    </span>
  );
}

function BloqueFormulario({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <div className="border border-black/[0.08] dark:border-white/[0.08] rounded-lg overflow-hidden">
      <div className="px-3 py-1.5 bg-gray-50 dark:bg-[#0a1828]/80 border-b border-black/[0.06] dark:border-white/[0.06]">
        <span className="text-[10px] font-bold uppercase tracking-wide text-gray-600 dark:text-gray-400">
          {titulo}
        </span>
      </div>
      <div className="p-3 space-y-2">{children}</div>
    </div>
  );
}

function TablaMediciones({
  titulo,
  zona,
  onChange,
}: {
  titulo: string;
  zona: ZonaMediciones;
  onChange: (z: ZonaMediciones) => void;
}) {
  const filas: Array<{
    key: 'dePie' | 'sentado';
    sub: 'cabeza' | 'abdomen' | 'tobillos';
    pos: string;
    altura: string;
  }> = [
    { key: 'dePie', sub: 'cabeza', pos: 'DE PIE', altura: 'Cabeza 1.7 m' },
    { key: 'dePie', sub: 'abdomen', pos: '', altura: 'Abdomen 1.1 m' },
    { key: 'dePie', sub: 'tobillos', pos: '', altura: 'Tobillos 0.1 m' },
    { key: 'sentado', sub: 'cabeza', pos: 'SENTADO', altura: 'Cabeza 1.7 m' },
    { key: 'sentado', sub: 'abdomen', pos: '', altura: 'Abdomen 1.1 m' },
    { key: 'sentado', sub: 'tobillos', pos: '', altura: 'Tobillos 0.1 m' },
  ];

  const actualizar = (key: 'dePie' | 'sentado', sub: 'cabeza' | 'abdomen' | 'tobillos', campo: keyof MedidaTermica, valor: string) => {
    onChange({
      ...zona,
      [key]: {
        ...zona[key],
        [sub]: { ...zona[key][sub], [campo]: valor },
      },
    });
  };

  return (
    <div className="space-y-2">
      <h3 className="text-[11px] font-semibold uppercase text-gray-500">{titulo}</h3>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] text-[10px] border-collapse">
          <thead>
            <tr className="bg-gray-50 dark:bg-[#0a1828]/60 text-[9px] uppercase text-gray-500">
              <th className="p-1.5 border w-16">Posición</th>
              <th className="p-1.5 border w-24">Altura</th>
              <th className="p-1.5 border">TG (°C)</th>
              <th className="p-1.5 border">TBH (°C)</th>
              <th className="p-1.5 border">TA (°C)</th>
              <th className="p-1.5 border">Humedad %</th>
              <th className="p-1.5 border">Viento m/s</th>
            </tr>
          </thead>
          <tbody>
            {filas.map((f, idx) => {
              const m = zona[f.key][f.sub];
              return (
                <tr key={idx}>
                  <td className="p-1 border text-center font-semibold">{f.pos}</td>
                  <td className="p-1 border">{f.altura}</td>
                  {(['tg', 'tbh', 'ta', 'humedad', 'viento'] as const).map((campo) => (
                    <td key={campo} className="p-0.5 border">
                      <input
                        value={m[campo]}
                        onChange={(e) => actualizar(f.key, f.sub, campo, e.target.value)}
                        className={inputCls}
                      />
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function EstresTermicoCalorCampoForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const proyectoIdParam = searchParams.get('proyecto_id') ?? '';

  const [proyectos, setProyectos] = useState<Proyecto[]>([]);
  const [agenteId, setAgenteId] = useState('');
  const [proyectoId, setProyectoId] = useState(proyectoIdParam);
  const [codigoCadena, setCodigoCadena] = useState('');
  const [loading, setLoading] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');
  const [fichaId, setFichaId] = useState<string | undefined>();
  const [apiOnline, setApiOnline] = useState(true);
  const [guardadoOffline, setGuardadoOffline] = useState(false);

  const [fechaCampo, setFechaCampo] = useState('');
  const [horaInicio, setHoraInicio] = useState('07:00');
  const [horaFin, setHoraFin] = useState('19:00');
  const [dni, setDni] = useState('');
  const [nombre, setNombre] = useState('');
  const [puesto, setPuesto] = useState('');
  const [area, setArea] = useState('');
  const [zonaLabora, setZonaLabora] = useState('');
  const [personalId, setPersonalId] = useState('');
  const [errorDni, setErrorDni] = useState('');
  const [buscandoTrabajador, setBuscandoTrabajador] = useState(false);

  const [serieEquipo, setSerieEquipo] = useState('');
  const [equipoId, setEquipoId] = useState('');
  const [marcaEquipo, setMarcaEquipo] = useState('');
  const [modeloEquipo, setModeloEquipo] = useState('');
  const [estadoCalEquipo, setEstadoCalEquipo] = useState('');
  const [errorEquipo, setErrorEquipo] = useState('');
  const [buscandoEquipo, setBuscandoEquipo] = useState(false);

  const [horaMonitoreoInicio, setHoraMonitoreoInicio] = useState('');
  const [horaMonitoreoFin, setHoraMonitoreoFin] = useState('');
  const [aclimatado, setAclimatado] = useState(true);
  const [posSentado, setPosSentado] = useState(false);
  const [posAndando, setPosAndando] = useState(false);
  const [posDePie, setPosDePie] = useState(false);
  const [posSubida, setPosSubida] = useState(false);
  const [trabajoManual, setTrabajoManual] = useState(false);
  const [trabajoUnBrazo, setTrabajoUnBrazo] = useState(false);
  const [trabajoDosBrazos, setTrabajoDosBrazos] = useState(false);
  const [trabajoCuerpo, setTrabajoCuerpo] = useState(false);
  const [prendaMangaLarga, setPrendaMangaLarga] = useState(false);
  const [prendaMamelucos, setPrendaMamelucos] = useState(false);
  const [prendaDobleTejido, setPrendaDobleTejido] = useState(false);
  const [prendaBarreraVapor, setPrendaBarreraVapor] = useState(false);
  const [prendaPocoPoroso, setPrendaPocoPoroso] = useState(false);
  const [prendaOtros, setPrendaOtros] = useState('');
  const [prendasAdicionales, setPrendasAdicionales] = useState('');
  const [bajoTecho, setBajoTecho] = useState(true);
  const [cargaSolar, setCargaSolar] = useState(false);
  const [hidratacionTipo, setHidratacionTipo] = useState('');
  const [hidratacionFrecuencia, setHidratacionFrecuencia] = useState('');
  const [actividades, setActividades] = useState<ActividadRow[]>(() => actividadesVacias());
  const [descripcionAmbiente, setDescripcionAmbiente] = useState('');
  const [trabajoDescansoPct, setTrabajoDescansoPct] = useState('');
  const [zonaDescanso, setZonaDescanso] = useState('');
  const [medicionesLabor, setMedicionesLabor] = useState<ZonaMediciones>(() => zonaVacia());
  const [medicionesDescanso, setMedicionesDescanso] = useState<ZonaMediciones>(() => zonaVacia());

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
    const data = await apiFetch<{
      agente: { id: string };
      fechaCampo: string;
      codigoCadena: string;
      trabajador: {
        personalId: string;
        dni: string;
        nombre: string;
        puesto: string | null;
        area: string | null;
      } | null;
    }>(`/monitoreo/estres-termico-calor/prefill?${qs}`);
    setAgenteId(data.agente.id);
    setCodigoCadena(data.codigoCadena);
    setFechaCampo(data.fechaCampo);
    if (data.trabajador) {
      setPersonalId(data.trabajador.personalId);
      setDni(data.trabajador.dni);
      setNombre(data.trabajador.nombre);
      setPuesto(data.trabajador.puesto ?? '');
      setArea(data.trabajador.area ?? '');
      setErrorDni('');
    } else if (dniVal?.trim()) {
      limpiarTrabajador();
      setErrorDni('Trabajador no encontrado o no asignado al proyecto.');
    }
  }, [limpiarTrabajador]);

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

  const limpiarEquipo = useCallback(() => {
    setEquipoId('');
    setMarcaEquipo('');
    setModeloEquipo('');
    setEstadoCalEquipo('');
  }, []);

  const buscarEquipo = useCallback(
    async (serie: string) => {
      const s = serie.trim();
      if (!s) {
        setErrorEquipo('');
        limpiarEquipo();
        return;
      }
      if (!proyectoId) {
        setErrorEquipo('Seleccione el proyecto antes de buscar por número de serie.');
        return;
      }
      setBuscandoEquipo(true);
      setErrorEquipo('');
      try {
        const eq = await apiFetch<{
          id: string;
          marca: string | null;
          modelo: string | null;
          estadoCalibracion: string;
          asignadoAlProyecto?: boolean;
        }>(`/equipos/serie/${encodeURIComponent(s)}?proyecto_id=${proyectoId}`);
        const avisos: string[] = [];
        if (eq.estadoCalibracion === 'vencida') avisos.push('Calibración vencida.');
        if (eq.estadoCalibracion === 'sin_certificado') avisos.push('Sin certificado vigente.');
        if (eq.asignadoAlProyecto === false) avisos.push('No asignado al proyecto.');
        setErrorEquipo(avisos.join(' ') || '');
        setEquipoId(eq.id);
        setMarcaEquipo(eq.marca ?? '');
        setModeloEquipo(eq.modelo ?? '');
        setEstadoCalEquipo(eq.estadoCalibracion);
      } catch (e) {
        const cached = buscarEquipoCacheado(proyectoId, s);
        if (cached) {
          const avisos: string[] = [];
          if (cached.estadoCalibracion === 'vencida') avisos.push('Calibración vencida.');
          if (cached.estadoCalibracion === 'sin_certificado') avisos.push('Sin certificado vigente.');
          setErrorEquipo(avisos.join(' ') || '');
          setEquipoId(cached.id);
          setMarcaEquipo(cached.marca ?? '');
          setModeloEquipo(cached.modelo ?? '');
          setEstadoCalEquipo(cached.estadoCalibracion);
        } else {
          setErrorEquipo(getErrorMessage(e, 'Equipo no encontrado.'));
          limpiarEquipo();
        }
      } finally {
        setBuscandoEquipo(false);
      }
    },
    [proyectoId, limpiarEquipo],
  );

  useEffect(() => subscribeConnectivity(setApiOnline), []);

  useEffect(() => {
    void (async () => {
      try {
        const { proyectos: proys, agentes, offline } = await cargarCatalogosCampo<Proyecto, Agente>(
          () => apiFetch<Proyecto[]>('/monitoreo/proyectos'),
          () => apiFetch<Agente[]>('/monitoreo/agentes'),
        );
        setProyectos(proys);
        const etc = agentes.find((a) => a.nombre === 'Estrés Térmico por Calor');
        if (etc) setAgenteId(etc.id);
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
        setError(getErrorMessage(e, 'Error al cargar datos.'));
      } finally {
        setLoading(false);
      }
    })();
  }, [proyectoIdParam, cargarPrefill]);

  const buildPayload = (accion: 'borrador' | 'firmas') => ({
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
    puntoMonitoreo: zonaLabora || undefined,
    datosAgente: {
      empresa: EMPRESA_DEFAULT,
      zonaLabora: zonaLabora || undefined,
      horaMonitoreoInicio: horaMonitoreoInicio || undefined,
      horaMonitoreoFin: horaMonitoreoFin || undefined,
      aclimatado,
      posicionMovimiento: {
        sentado: posSentado,
        andando: posAndando,
        dePie: posDePie,
        subidaPendiente: posSubida,
      },
      tipoTrabajo: {
        manual: trabajoManual,
        unBrazo: trabajoUnBrazo,
        dosBrazos: trabajoDosBrazos,
        cuerpo: trabajoCuerpo,
      },
      tipoPrenda: {
        mangaLarga: prendaMangaLarga,
        mamelucos: prendaMamelucos,
        dobleTejido: prendaDobleTejido,
        barreraVapor: prendaBarreraVapor,
        pocoPoroso: prendaPocoPoroso,
        otros: prendaOtros || undefined,
      },
      prendasAdicionales: prendasAdicionales || undefined,
      lugarActividad: { bajoTecho, cargaSolar },
      hidratacion: {
        tipo: hidratacionTipo || undefined,
        frecuencia: hidratacionFrecuencia || undefined,
      },
      actividades: actividades.map((a, i) => ({
        numero: i + 1,
        descripcion: a.descripcion || undefined,
        ubicacion: a.ubicacion || undefined,
        tiempo: a.tiempo || undefined,
      })),
      descripcionAmbiente: descripcionAmbiente || undefined,
      observaciones: {
        trabajoDescansoPct: trabajoDescansoPct || undefined,
        zonaDescanso: zonaDescanso || undefined,
      },
      medicionesLabor,
      medicionesDescanso,
      serieEquipo,
    },
  });

  const guardar = async (accion: 'borrador' | 'firmas') => {
    if (!proyectoId) {
      setError('Seleccione un proyecto.');
      return;
    }
    if (!agenteId) {
      setError('No se pudo cargar el agente. Recargue la página.');
      return;
    }
    if (!fechaCampo) {
      setError('Indique la fecha de campo.');
      return;
    }
    if (!equipoId) {
      setError('Registre el equipo por número de serie.');
      return;
    }
    if (accion === 'firmas' && (!dni.trim() || !nombre.trim())) {
      setError('Complete el colaborador evaluado.');
      return;
    }
    setError('');

    if (!apiOnline) {
      if (!area.trim() && !zonaLabora.trim()) {
        setError('Indique el área o la zona de labor antes de guardar sin conexión.');
        return;
      }
      guardarFichaPendiente(
        construirFichaOfflinePendiente({
          ...buildPayload(accion),
          areaEvaluado: area || zonaLabora || undefined,
          puntoMonitoreo: zonaLabora || area || undefined,
        }),
      );
      setGuardadoOffline(true);
      setTimeout(() => setGuardadoOffline(false), 8000);
      return;
    }

    setGuardando(true);
    try {
      const res = await apiFetch<{ fichaId: string; codigoCadena: string }>(
        '/monitoreo/fichas/estres-termico-calor',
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
    return <div className="p-8 text-center text-gray-400">Cargando ficha de estrés térmico...</div>;
  }

  return (
    <div className="max-w-5xl mx-auto px-4 py-6 space-y-5">
      <Link href="/campo" className="flex items-center gap-1 text-[12px] text-gray-400 hover:text-gray-600">
        <IconArrowLeft size={13} /> Fichas de campo
      </Link>

      <div className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] rounded-xl p-4 space-y-3">
        <div className="flex items-start justify-between gap-3">
          <h1 className="text-[18px] font-semibold text-gray-800 dark:text-[#8ab4cc]">Estrés Térmico</h1>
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
        <p className="text-[12px] text-gray-500">
          Código: <span className="font-mono font-semibold text-[#185FA5]">{codigoCadena || '—'}</span>
          <span className="ml-3 text-[10px]">GLO-PY-PR-01-F-06</span>
        </p>
        <div className="pt-2 border-t space-y-3">
          <select
            value={proyectoId}
            onChange={(e) => {
              const id = e.target.value;
              setProyectoId(id);
              if (id) {
                void cargarPrefill(id);
                void precargarRosterProyecto(
                  id,
                  () => apiFetch<RosterPersonalProyecto[]>(`/monitoreo/personal-proyecto?proyecto_id=${id}`),
                  () => apiFetch<EquipoProyectoCache[]>(`/monitoreo/equipos?proyecto_id=${id}`),
                );
              } else {
                setCodigoCadena('');
              }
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
          {proyectoId ? <ProyectoSedeHeaderBar proyectoId={proyectoId} label="Sede" soloLectura /> : null}
        </div>
      </div>

      {error && <div className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-4 py-2">{error}</div>}

      <section className="bg-white dark:bg-[#0e1c2f] border rounded-xl p-5 space-y-3">
        <h2 className="text-[13px] font-semibold uppercase text-gray-500">Colaborador</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <input readOnly value={EMPRESA_DEFAULT} className={inputReadonly} />
          <input type="date" value={fechaCampo} onChange={(e) => setFechaCampo(e.target.value)} className={inputCls} />
          <div className="sm:col-span-2">
            <DniTrabajadorBuscador
              proyectoId={proyectoId}
              dni={dni}
              onDniChange={setDni}
              onLimpiar={limpiarTrabajador}
              onBuscar={(d) => void buscarTrabajador(d)}
              errorDni={errorDni}
              buscando={buscandoTrabajador}
            />
          </div>
          <input readOnly value={nombre} placeholder="Nombre" className={inputReadonly} />
          <input readOnly value={puesto} placeholder="Puesto" className={inputReadonly} />
          <input readOnly value={area} placeholder="Área" className={inputReadonly} />
          <input value={zonaLabora} onChange={(e) => setZonaLabora(e.target.value)} placeholder="Zona donde labora" className={inputCls} />
          <input type="time" value={horaInicio} onChange={(e) => setHoraInicio(e.target.value)} className={inputCls} />
          <input type="time" value={horaFin} onChange={(e) => setHoraFin(e.target.value)} className={inputCls} />
        </div>
      </section>

      <section className="bg-white dark:bg-[#0e1c2f] border rounded-xl p-5 space-y-4">
        <h2 className="text-[13px] font-semibold uppercase text-gray-500">Equipo de medición</h2>
        <SerieBuscador
          titulo="Equipo (marca / modelo) — N° serie"
          requerido
          serie={serieEquipo}
          marca={marcaEquipo}
          modelo={modeloEquipo}
          estadoCal={estadoCalEquipo}
          validando={buscandoEquipo}
          error={errorEquipo}
          onSerieChange={(v) => {
            setSerieEquipo(v);
            setErrorEquipo('');
            limpiarEquipo();
          }}
          onBlur={() => {
            if (serieEquipo.trim()) void buscarEquipo(serieEquipo);
          }}
        />
      </section>

      <section className="bg-white dark:bg-[#0e1c2f] border rounded-xl p-5 space-y-4">
        <h2 className="text-[13px] font-semibold uppercase text-gray-500">Condiciones de exposición</h2>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 border border-black/[0.08] dark:border-white/[0.08] rounded-lg p-3">
          <div>
            <CampoLabel>Hora de inicio</CampoLabel>
            <input
              type="time"
              value={horaMonitoreoInicio}
              onChange={(e) => setHoraMonitoreoInicio(e.target.value)}
              className={inputCls}
            />
          </div>
          <div>
            <CampoLabel>Hora de finalización</CampoLabel>
            <input
              type="time"
              value={horaMonitoreoFin}
              onChange={(e) => setHoraMonitoreoFin(e.target.value)}
              className={inputCls}
            />
          </div>
          <div>
            <CampoLabel>Consideración</CampoLabel>
            <div className="space-y-1.5 pt-0.5">
              <Checkbox
                label="Aclimatado (mayor de 7 días)"
                checked={aclimatado}
                onChange={(v) => { if (v) setAclimatado(true); }}
              />
              <Checkbox
                label="No Aclimatado"
                checked={!aclimatado}
                onChange={(v) => { if (v) setAclimatado(false); }}
              />
            </div>
          </div>
        </div>

        <BloqueFormulario titulo="Posición y movimiento">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <Checkbox label="Sentado" checked={posSentado} onChange={setPosSentado} />
            <Checkbox label="Andando" checked={posAndando} onChange={setPosAndando} />
            <Checkbox label="De pie" checked={posDePie} onChange={setPosDePie} />
            <Checkbox label="Subida de una pendiente andando" checked={posSubida} onChange={setPosSubida} />
          </div>
        </BloqueFormulario>

        <BloqueFormulario titulo="Tipo de trabajo">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <Checkbox label="Trabajo Manual" checked={trabajoManual} onChange={setTrabajoManual} />
            <Checkbox label="Trabajo con un brazo" checked={trabajoUnBrazo} onChange={setTrabajoUnBrazo} />
            <Checkbox label="Trabajo con dos brazos" checked={trabajoDosBrazos} onChange={setTrabajoDosBrazos} />
            <Checkbox label="Trabajo con el cuerpo" checked={trabajoCuerpo} onChange={setTrabajoCuerpo} />
          </div>
        </BloqueFormulario>

        <BloqueFormulario titulo="Tipo de prenda de trabajo">
          <div className="space-y-2">
            <Checkbox
              label="Ropa de trabajo (manga larga en camisa y pantalón)"
              checked={prendaMangaLarga}
              onChange={setPrendaMangaLarga}
            />
            <Checkbox label="Mamelucos (material tejido)" checked={prendaMamelucos} onChange={setPrendaMamelucos} />
            <Checkbox label="Ropa de doble tejido" checked={prendaDobleTejido} onChange={setPrendaDobleTejido} />
            <Checkbox
              label="Ropa de trabajo de uso limitado que sirve de barrera al paso del vapor"
              checked={prendaBarreraVapor}
              onChange={setPrendaBarreraVapor}
            />
            <Checkbox label="Ropa térmica poco poroso" checked={prendaPocoPoroso} onChange={setPrendaPocoPoroso} />
            <div className="flex flex-col sm:flex-row sm:items-center gap-2 pt-1">
              <Checkbox
                label="Otros:"
                checked={!!prendaOtros.trim()}
                onChange={(v) => { if (!v) setPrendaOtros(''); }}
              />
              <input
                value={prendaOtros}
                onChange={(e) => setPrendaOtros(e.target.value)}
                placeholder="Especifique otras prendas"
                className={`${inputCls} sm:flex-1`}
              />
            </div>
          </div>
        </BloqueFormulario>

        <div>
          <CampoLabel>Prendas adicionales — EPP&apos;s</CampoLabel>
          <textarea
            value={prendasAdicionales}
            onChange={(e) => setPrendasAdicionales(e.target.value)}
            placeholder="Ej. Traje de cuero (pantalón y chaleco)"
            className={textareaCls}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <BloqueFormulario titulo="Lugar donde realiza la actividad">
            <div className="space-y-2">
              <Checkbox label="Bajo techo" checked={bajoTecho} onChange={setBajoTecho} />
              <Checkbox label="Con carga solar" checked={cargaSolar} onChange={setCargaSolar} />
            </div>
          </BloqueFormulario>
          <BloqueFormulario titulo="Hidratación">
            <div className="space-y-2">
              <div>
                <CampoLabel>Tipo</CampoLabel>
                <input
                  value={hidratacionTipo}
                  onChange={(e) => setHidratacionTipo(e.target.value)}
                  placeholder="Ej. Agua mineral"
                  className={inputCls}
                />
              </div>
              <div>
                <CampoLabel>Frecuencia</CampoLabel>
                <input
                  value={hidratacionFrecuencia}
                  onChange={(e) => setHidratacionFrecuencia(e.target.value)}
                  placeholder="Ej. 1,5 litros al día"
                  className={inputCls}
                />
              </div>
            </div>
          </BloqueFormulario>
        </div>
      </section>

      <section className="bg-white dark:bg-[#0e1c2f] border rounded-xl p-5 space-y-3">
        <h2 className="text-[13px] font-semibold uppercase text-gray-500">Actividades monitoreadas</h2>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[520px] text-[11px] border-collapse">
            <thead>
              <tr className="text-[10px] uppercase text-gray-500 bg-gray-50">
                <th className="p-2 border w-10">N°</th>
                <th className="p-2 border">Descripción</th>
                <th className="p-2 border w-28">Ubicación</th>
                <th className="p-2 border w-20">Tiempo</th>
              </tr>
            </thead>
            <tbody>
              {actividades.map((a, idx) => (
                <tr key={idx}>
                  <td className="p-2 border text-center">{String(idx + 1).padStart(2, '0')}</td>
                  <td className="p-1 border">
                    <input value={a.descripcion} onChange={(e) => setActividades((prev) => prev.map((r, i) => (i === idx ? { ...r, descripcion: e.target.value } : r)))} className={inputCls} />
                  </td>
                  <td className="p-1 border">
                    <input value={a.ubicacion} onChange={(e) => setActividades((prev) => prev.map((r, i) => (i === idx ? { ...r, ubicacion: e.target.value } : r)))} className={inputCls} />
                  </td>
                  <td className="p-1 border">
                    <input value={a.tiempo} onChange={(e) => setActividades((prev) => prev.map((r, i) => (i === idx ? { ...r, tiempo: e.target.value } : r)))} className={inputCls} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <textarea value={descripcionAmbiente} onChange={(e) => setDescripcionAmbiente(e.target.value)} placeholder="Descripción del ambiente" className={textareaCls} />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <input value={trabajoDescansoPct} onChange={(e) => setTrabajoDescansoPct(e.target.value)} placeholder="Tiempo trabajo – descanso (%)" className={inputCls} />
          <input value={zonaDescanso} onChange={(e) => setZonaDescanso(e.target.value)} placeholder="Zona de descanso" className={inputCls} />
        </div>
      </section>

      <section className="bg-white dark:bg-[#0e1c2f] border rounded-xl p-5 space-y-4">
        <h2 className="text-[13px] font-semibold uppercase text-gray-500">Mediciones (página 2 del PDF)</h2>
        <TablaMediciones titulo="Zona de labor" zona={medicionesLabor} onChange={setMedicionesLabor} />
        <TablaMediciones titulo="Zona de descanso" zona={medicionesDescanso} onChange={setMedicionesDescanso} />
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

      <div className="flex flex-wrap gap-3 justify-end pb-8">
        <button type="button" disabled={guardando} onClick={() => void guardar('borrador')} className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border text-sm">
          {guardando ? <IconLoader2 size={16} className="animate-spin" /> : <IconDeviceFloppy size={16} />}
          Guardar borrador
        </button>
        <button type="button" disabled={guardando} onClick={() => void guardar('firmas')} className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0B2341] text-white text-sm">
          Guardar y firmas
        </button>
      </div>
    </div>
  );
}
