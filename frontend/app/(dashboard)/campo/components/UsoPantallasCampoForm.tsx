'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { IconArrowLeft, IconLoader2 } from '@tabler/icons-react';
import { apiFetch, getErrorMessage } from '@/lib/api';
import { notificarFichaRegistrada } from '@/modules/espacios/notificar-ficha';
import { ProyectoSedeHeaderBar } from '@/components/cronograma/ProyectoSedeHeaderBar';
import { DniTrabajadorBuscador } from './DniTrabajadorBuscador';
import { cachePersonal, cargarCatalogosCampo, type EquipoProyectoCache, getPersonalCached, precargarRosterProyecto, type RosterPersonalProyecto, subscribeConnectivity } from '../campo-offline';
import { useGuardadoOfflineConFirmas } from './useGuardadoOfflineConFirmas';
import { useErrorFichaModal } from './ErrorFichaModal';
import { usePreguntaFirmasBorrador } from './usePreguntaFirmasBorrador';
import { useCargarBorrador, hhmm } from '../useCargarBorrador';

const inputCls = 'w-full px-2 py-1.5 rounded-lg text-[11px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-[#0a1828] text-gray-900 dark:text-gray-100';
const inputReadonly = 'w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.06] dark:border-white/[0.06] bg-gray-50 dark:bg-[#0a1828]/60 text-gray-700 dark:text-gray-300 outline-none cursor-default';
const textareaCls = `${inputCls} min-h-[72px] resize-y`;

type RespuestaEvaluacion = 'si' | 'no' | null;

interface Proyecto { id: string; codigo: string | null; nombre: string; }
interface Agente { id: string; nombre: string; }
interface CategoriaEvaluacion { categoria: string; items: Array<{ id: string; texto: string }>; }
interface TareaPuestoRow { item: string; descripcion: string; duracion: string; }
interface EvaluacionItem { respuesta: RespuestaEvaluacion; observacion: string; }

const CATEGORIAS_EVALUACION: CategoriaEvaluacion[] = [
  {
    categoria: 'ORDENADOR',
    items: [
      { id: 'ordenador_1', texto: 'El borde superior de la pantalla está por encima del nivel de los ojos del usuario.' },
      { id: 'ordenador_2', texto: 'La distancia visual entre la pantalla y los ojos es <40 cm.' },
      { id: 'ordenador_3', texto: 'La pantalla está situada frente al usuario.' },
      { id: 'ordenador_4', texto: 'El teclado está frente al usuario.' },
      { id: 'ordenador_5', texto: 'La inclinación del teclado es ajustable y/o permanece estable en la posición elegida.' },
      { id: 'ordenador_6', texto: 'La distancia horizontal entre el borde frontal de la mesa y el del teclado es <10 cm.' },
      { id: 'ordenador_7', texto: 'El tamaño de la pantalla (medido diagonalmente) es <35 cm. (14") para las tareas de lectura, o <42cm. (17") para las tareas con gráficos.' },
      { id: 'ordenador_8', texto: 'El accionamiento del ratón puede ser modificado para adaptarlo a las personas zurdas.' },
      { id: 'ordenador_9', texto: 'Al usar el ratón, puede apoyarse el antebrazo sobre la superficie de trabajo o se estira excesivamente el brazo.' },
      { id: 'ordenador_10', texto: 'El trabajador tiene dificultad para leer la información de la pantalla debido al pequeño tamaño de los caracteres, a la inestabilidad de la imagen o al ajuste inadecuado del brillo y el contraste entre el fondo de la pantalla y los caracteres.' },
      { id: 'ordenador_11', texto: 'El trabajador tiene dificultad para leer documentos (en papel) durante el trabajo con pantallas de visualización, debido a factores como el tamaño de los caracteres o el contraste entre los caracteres y el fondo del documento.' },
    ],
  },
  {
    categoria: 'SILLA',
    items: [
      { id: 'silla_1', texto: 'Las partes de la silla accesibles al usuario tienen rebabas, salientes o acabados que pueden producir lesiones.' },
      { id: 'silla_2', texto: 'La silla es estable y no se puede volcar al apoyarse sobre el borde del asiento, el respaldo o uno de los reposabrazos.' },
      { id: 'silla_3', texto: 'El asiento o el respaldo están acolchadas o son de material transpirable.' },
      { id: 'silla_4', texto: 'El asiento de la silla es giratorio.' },
      { id: 'silla_5', texto: 'La base de la silla tiene 5 patas con ruedas.' },
      { id: 'silla_6', texto: 'La altura del asiento es regulable estando sentado.' },
      { id: 'silla_7', texto: 'La inclinación del respaldo es regulable estando sentado.' },
      { id: 'silla_8', texto: 'La altura del borde superior del respaldo hasta el asiento es <36 cm.' },
      { id: 'silla_9', texto: 'Cuando el trabajador apoya la espalda completamente en el respaldo, el borde del asiento le presiona la parte posterior de las piernas.' },
      { id: 'silla_10', texto: 'La silla dispone de reposabrazos.' },
      { id: 'silla_11', texto: 'Los reposabrazos impiden acercarse a la mesa (al tropezar con el borde de la mesa).' },
    ],
  },
  {
    categoria: 'MESA',
    items: [
      { id: 'mesa_1', texto: 'Los bordes y esquinas están redondeados o hay salientes que pueden producir lesiones.' },
      { id: 'mesa_2', texto: 'Hay cajones o traviesas bajo la parte central del tablero.' },
      { id: 'mesa_3', texto: 'La mesa tiene un acabado mate y color suave.' },
      { id: 'mesa_4', texto: 'La altura de la mesa está aproximadamente a la altura de los codos del usuario cuando está sentado.' },
      { id: 'mesa_5', texto: 'El espacio libre bajo la mesa tiene una anchura <60 cm o una altura <65 cm.' },
      { id: 'mesa_6', texto: 'La superficie del tablero principal es suficiente para colocar todos los elementos de trabajo y realizar la tarea cómodamente.' },
    ],
  },
  {
    categoria: 'ACCESORIOS',
    items: [
      { id: 'accesorios_1', texto: 'El trabajador dispone de un reposapiés en caso necesario.' },
      { id: 'accesorios_2', texto: 'Existe un soporte especial o atril para los documentos en las tareas que requieren la lectura frecuente de documentos.' },
    ],
  },
  {
    categoria: 'ENTORNO',
    items: [
      { id: 'entorno_1', texto: 'Los trabajadores consideran que el nivel de iluminación es suficiente para realizar la tarea con comodidad.' },
      { id: 'entorno_2', texto: 'En el campo visual del trabajador hay fuentes de luz brillantes que producen deslumbramiento directo (luminaria, ventanas, lámparas, etc.)' },
      { id: 'entorno_3', texto: 'En el campo visual del trabajador hay reflejos que producen deslumbramiento indirecto (desde la pantalla, teclado, mesa, equipos, etc.)' },
      { id: 'entorno_4', texto: 'El nivel de ruido en la oficina es tan alto que altera la capacidad de comunicación o de concentración de los trabajadores.' },
      { id: 'entorno_5', texto: 'Los trabajadores consideran inadecuada la temperatura en el lugar de trabajo.' },
      { id: 'entorno_6', texto: 'En el entorno de la mesa donde está la silla del trabajador: La superficie libre mínima es <2m² o la distancia entre el borde frontal de la mesa y el obstáculo más cercano detrás del trabajador es <115 cm.' },
    ],
  },
  {
    categoria: 'ORGANIZACIONAL',
    items: [
      { id: 'organizacional_1', texto: 'El trabajo permite levantarse de vez en cuando y cambiar de actividad.' },
      { id: 'organizacional_2', texto: 'El trabajador ha sido formado sobre los riesgos derivados de su trabajo y las medidas preventivas relacionadas con estos.' },
      { id: 'organizacional_3', texto: 'El trabajador dispone de las instrucciones de uso de sus equipos de trabajo (equipo informático, silla de trabajo, etc.) para saber cómo ajustar su puesto.' },
    ],
  },
];

function tareasPuestoVacias(): TareaPuestoRow[] {
  return Array.from({ length: 5 }, (_, i) => ({ item: String(i + 1).padStart(2, '0'), descripcion: '', duracion: '' }));
}

function evaluacionVacias(): Record<string, EvaluacionItem> {
  const out: Record<string, EvaluacionItem> = {};
  for (const cat of CATEGORIAS_EVALUACION) {
    for (const item of cat.items) out[item.id] = { respuesta: null, observacion: '' };
  }
  return out;
}

function EvaluacionRespuesta({ itemId, value, onChange }: { itemId: string; value: RespuestaEvaluacion; onChange: (v: RespuestaEvaluacion) => void }) {
  return (
    <div className="flex items-center justify-center gap-3">
      <label className="flex items-center gap-1 text-[10px] cursor-pointer">
        <input type="radio" name={`eval-${itemId}`} checked={value === 'si'} onChange={() => onChange('si')} className="shrink-0" /> Sí
      </label>
      <label className="flex items-center gap-1 text-[10px] cursor-pointer">
        <input type="radio" name={`eval-${itemId}`} checked={value === 'no'} onChange={() => onChange('no')} className="shrink-0" /> No
      </label>
      <button type="button" onClick={() => onChange(null)} className="text-[9px] text-gray-400 hover:text-gray-600 underline">Limpiar</button>
    </div>
  );
}

export function UsoPantallasCampoForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const proyectoIdParam = searchParams.get('proyecto_id') ?? '';
  const editandoBorrador = !!searchParams.get('ficha_id');

  const [proyectos, setProyectos] = useState<Proyecto[]>([]);
  const [agenteId, setAgenteId] = useState('');
  const [proyectoId, setProyectoId] = useState(proyectoIdParam);
  const [codigoCadena, setCodigoCadena] = useState('');
  const [loading, setLoading] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const guardandoRef = useRef(false); // guard síncrono anti doble-envío (evita fichas duplicadas)
  const { mostrarErrorValidacion, mostrarError, cerrarError, modalError } = useErrorFichaModal();
  const [fichaId, setFichaId] = useState<string | undefined>();
  const [apiOnline, setApiOnline] = useState(true);
  const [guardadoOffline, setGuardadoOffline] = useState(false);
  const { preguntarFirmasBorrador, modalFirmasBorrador } = usePreguntaFirmasBorrador();
  const { iniciarGuardadoOffline, modalOffline } = useGuardadoOfflineConFirmas('Cliente');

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

  const [tareasPuesto, setTareasPuesto] = useState<TareaPuestoRow[]>(() => tareasPuestoVacias());
  const [condicionesMobiliario, setCondicionesMobiliario] = useState('');
  const [observaciones, setObservaciones] = useState('');
  const [evaluacion, setEvaluacion] = useState<Record<string, EvaluacionItem>>(() => evaluacionVacias());

  const limpiarTrabajador = useCallback(() => { setPersonalId(''); setNombre(''); setPuesto(''); setArea(''); setErrorDni(''); }, []);

  const cargarPrefill = useCallback(async (pid: string, dniVal?: string) => {
    if (!pid) return;
    const qs = new URLSearchParams({ proyecto_id: pid });
    if (dniVal?.trim()) qs.set('dni', dniVal.trim());
    try {
      const data = await apiFetch<{
        agente: { id: string }; fechaCampo: string; codigoCadena: string;
        datosPorDefecto: { tareasPuesto: TareaPuestoRow[]; condicionesMobiliario: string; observaciones: string; evaluacion: Record<string, EvaluacionItem>; };
        trabajador: { personalId: string; dni: string; nombre: string; puesto: string | null; area: string | null; } | null;
      }>(`/monitoreo/uso-pantallas/prefill?${qs}`);
      setAgenteId(data.agente.id); setCodigoCadena(data.codigoCadena); setFechaCampo(data.fechaCampo);
      setTareasPuesto(data.datosPorDefecto.tareasPuesto); setCondicionesMobiliario(data.datosPorDefecto.condicionesMobiliario);
      setObservaciones(data.datosPorDefecto.observaciones); setEvaluacion(data.datosPorDefecto.evaluacion);
      if (data.trabajador) {
        setPersonalId(data.trabajador.personalId); setDni(data.trabajador.dni); setNombre(data.trabajador.nombre);
        setPuesto(data.trabajador.puesto ?? ''); setArea((prev) => (prev.trim() ? prev : data.trabajador?.area ?? '')); setErrorDni('');
        cachePersonal({ id: data.trabajador.personalId, dni: data.trabajador.dni, nombres: data.trabajador.nombre, apellidos: '', cargo: data.trabajador.puesto, nombreCompleto: data.trabajador.nombre, puestoReal: data.trabajador.puesto, area: data.trabajador.area, proyectoId: pid });
      } else if (dniVal?.trim()) { limpiarTrabajador(); setErrorDni('Trabajador no encontrado o no asignado al proyecto.'); }
    } catch {
      if (!dniVal?.trim()) return;
      const cached = getPersonalCached(dniVal.trim());
      if (cached && cached.proyectoId === pid) {
        setPersonalId(cached.id); setDni(cached.dni); setNombre(cached.nombreCompleto ?? `${cached.nombres} ${cached.apellidos}`.trim());
        setPuesto(cached.puestoReal ?? cached.cargo ?? ''); setArea(cached.area ?? ''); setErrorDni('');
      } else { limpiarTrabajador(); setErrorDni('Trabajador no encontrado o no asignado al proyecto.'); }
    }
  }, [limpiarTrabajador]);

  const buscarTrabajador = useCallback(async (dniVal?: string) => {
    const d = (dniVal ?? dni).trim();
    if (!d) { limpiarTrabajador(); return; }
    setBuscandoTrabajador(true); setErrorDni('');
    try {
      if (!proyectoId) { setErrorDni('Seleccione el proyecto antes de buscar al trabajador.'); return; }
      await cargarPrefill(proyectoId, d);
    } catch { limpiarTrabajador(); setDni(d); setErrorDni('Trabajador no encontrado o no asignado al proyecto.'); }
    finally { setBuscandoTrabajador(false); }
  }, [dni, proyectoId, cargarPrefill, limpiarTrabajador]);

  useEffect(() => subscribeConnectivity(setApiOnline), []);

  useEffect(() => {
    void (async () => {
      try {
        const { proyectos: proys, agentes, offline } = await cargarCatalogosCampo<Proyecto, Agente>(
          () => apiFetch<Proyecto[]>('/monitoreo/proyectos'),
          () => apiFetch<Agente[]>('/monitoreo/agentes'),
        );
        setProyectos(proys);
        const up = agentes.find((a) => a.nombre === 'Uso de Pantallas de Visualización');
        if (!up && !offline) console.warn('Agente Uso de Pantallas de Visualización no encontrado');
        if (proyectoIdParam) {
          setProyectoId(proyectoIdParam);
          // Al editar un borrador, `useCargarBorrador` rehidrata la ficha.
          if (!editandoBorrador) await cargarPrefill(proyectoIdParam);
          await precargarRosterProyecto(
            proyectoIdParam,
            () => apiFetch<RosterPersonalProyecto[]>(`/monitoreo/personal-proyecto?proyecto_id=${proyectoIdParam}`),
            () => apiFetch<EquipoProyectoCache[]>(`/monitoreo/equipos?proyecto_id=${proyectoIdParam}`),
          );
        }
      } catch { /* ignora */ }
      finally { setLoading(false); }
    })();
  }, [proyectoIdParam, cargarPrefill, editandoBorrador]);

  // Edición de borrador: rehidrata el formulario y fija `fichaId` para actualizar.
  useCargarBorrador((f) => {
    const str = (v: unknown): string => (typeof v === 'string' ? v : '');
    const d = f.datosAgente ?? {};
    setFichaId(f.id);
    if (f.codigoCadena) setCodigoCadena(f.codigoCadena);
    if (f.fechaCampo) setFechaCampo(f.fechaCampo);
    setHoraInicio(hhmm(f.horaInicio) || '07:00');
    setHoraFin(hhmm(f.horaFin) || '19:00');
    setDni(f.dniEvaluado ?? '');
    setNombre(f.nombreEvaluado ?? '');
    setPuesto(f.puestoEvaluado ?? '');
    setArea(f.areaEvaluado ?? '');
    setPersonalId(f.personalId ?? '');
    setZonaLabora(f.puntoMonitoreo ?? '');
    if (Array.isArray(d.tareasPuesto)) setTareasPuesto(d.tareasPuesto as TareaPuestoRow[]);
    setCondicionesMobiliario(str(d.condicionesMobiliario));
    setObservaciones(str(d.observaciones) || (f.notasCampo ?? ''));
    if (d.evaluacion && typeof d.evaluacion === 'object') setEvaluacion(d.evaluacion as Record<string, EvaluacionItem>);
  });

  const buildPayload = (accion: 'borrador' | 'firmas') => ({
    accion, fichaId, codigoCadena, proyectoId, personalId: personalId || undefined,
    agenteId, fechaCampo, horaInicio, horaFin, dniEvaluado: dni || undefined,
    nombreEvaluado: nombre || undefined, puestoEvaluado: puesto || undefined,
    areaEvaluado: area || undefined, puntoMonitoreo: zonaLabora || undefined,
    notasCampo: observaciones || undefined,
    datosAgente: { tareasPuesto, condicionesMobiliario, observaciones, evaluacion },
  });

  const guardar = async (accion: 'borrador' | 'firmas') => {
    if (!proyectoId) { mostrarErrorValidacion('Seleccione un proyecto.'); return; }
    if (!agenteId) { mostrarErrorValidacion('Agente no resuelto. Recargue la página.'); return; }
    if (guardandoRef.current) return; // ya hay un guardado en curso
    guardandoRef.current = true;
    setGuardando(true); cerrarError(); setGuardadoOffline(false);
    try {
      if (!apiOnline) {
        setGuardadoOffline(true); setGuardando(false); guardandoRef.current = false;
        iniciarGuardadoOffline(buildPayload(accion), '/monitoreo/fichas/uso-pantallas');
        return;
      }
      const res = await apiFetch<{ fichaId: string; codigoCadena: string; siguientePaso: string }>(
        '/monitoreo/fichas/uso-pantallas', { method: 'POST', body: JSON.stringify(buildPayload(accion)) }
      );
      setFichaId(res.fichaId); setCodigoCadena(res.codigoCadena);
      void notificarFichaRegistrada('Uso de Pantallas');
      if (accion === 'firmas') router.push(`/campo/firmas/${res.fichaId}`);
      else preguntarFirmasBorrador(res.fichaId);
    } catch (e) { mostrarError(getErrorMessage(e, 'Error al guardar.')); }
    finally { setGuardando(false); guardandoRef.current = false; }
  };

  if (loading) return <div className="p-8 text-center text-gray-400">Cargando ficha de uso de pantallas...</div>;

  return (
    <div className="max-w-5xl mx-auto px-4 py-6 space-y-5">
      <Link href="/campo" className="flex items-center gap-1 text-[12px] text-gray-400 hover:text-gray-600">
        <IconArrowLeft size={13} /> Fichas de campo
      </Link>

      <div className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] rounded-xl p-4 space-y-3">
        <div className="flex items-start justify-between gap-3">
          <h1 className="text-[18px] font-semibold text-gray-800 dark:text-[#8ab4cc]">Uso de Pantallas de Visualización</h1>
          <span className={`text-[10px] font-medium px-2.5 py-1 rounded-full shrink-0 ${apiOnline ? 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400' : 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-400'}`}>● {apiOnline ? 'En línea' : 'Sin conexión — guardado local'}</span>
        </div>
        <p className="text-[12px] text-gray-500">Código: <span className="font-mono font-semibold text-[#185FA5]">{codigoCadena || '—'}</span><span className="ml-3 text-[10px]">GLO-PY-PR-01-F-15</span></p>
        <div className="pt-2 border-t space-y-3">
          <select value={proyectoId} onChange={(e) => { const id = e.target.value; setProyectoId(id); if (id) { void cargarPrefill(id); void precargarRosterProyecto(id, () => apiFetch<RosterPersonalProyecto[]>(`/monitoreo/personal-proyecto?proyecto_id=${id}`), () => apiFetch<EquipoProyectoCache[]>(`/monitoreo/equipos?proyecto_id=${id}`)); } else setCodigoCadena(''); }} className={inputCls}>
            <option value="">Seleccionar proyecto...</option>
            {proyectos.map((p) => (<option key={p.id} value={p.id}>{p.codigo} — {p.nombre}</option>))}
          </select>
          {proyectoId ? <ProyectoSedeHeaderBar proyectoId={proyectoId} label="Sede" soloLectura /> : null}
        </div>
      </div>

      {modalError}

      <section className="bg-white dark:bg-[#0e1c2f] border rounded-xl p-5 space-y-3">
        <h2 className="text-[13px] font-semibold uppercase text-gray-500">Datos generales</h2>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <label className="block"><span className="text-[10px] text-gray-500 uppercase">Fecha</span><input type="date" value={fechaCampo} onChange={(e) => setFechaCampo(e.target.value)} className={inputCls} /></label>
          <label className="block"><span className="text-[10px] text-gray-500 uppercase">Hora inicio</span><input type="time" value={horaInicio} onChange={(e) => setHoraInicio(e.target.value)} className={inputCls} /></label>
          <label className="block"><span className="text-[10px] text-gray-500 uppercase">Hora fin</span><input type="time" value={horaFin} onChange={(e) => setHoraFin(e.target.value)} className={inputCls} /></label>
          <label className="block"><span className="text-[10px] text-gray-500 uppercase">Zona donde labora</span><input value={zonaLabora} onChange={(e) => setZonaLabora(e.target.value)} className={inputCls} /></label>
        </div>
        <div className="grid sm:grid-cols-2 gap-3">
          <div className="sm:col-span-2">
            <DniTrabajadorBuscador proyectoId={proyectoId} dni={dni} onDniChange={setDni} onLimpiar={limpiarTrabajador} onBuscar={(d) => void buscarTrabajador(d)} errorDni={errorDni} buscando={buscandoTrabajador} />
          </div>
          <input readOnly value={nombre} placeholder="Nombre" className={inputReadonly} />
          <input readOnly value={puesto} placeholder="Puesto" className={inputReadonly} />
          <input readOnly value={area} placeholder="Área" className={inputReadonly} />
        </div>
      </section>

      <section className="bg-white dark:bg-[#0e1c2f] border rounded-xl p-5 space-y-3">
        <h2 className="text-[13px] font-semibold uppercase text-gray-500">1. Principales tareas del puesto</h2>
        <table className="w-full text-[10px] border-collapse">
          <thead>
            <tr className="bg-gray-50 dark:bg-[#0a1828]/60 text-[9px] uppercase text-gray-500">
              <th className="p-1.5 border w-12">N°</th>
              <th className="p-1.5 border">Descripción</th>
              <th className="p-1.5 border w-24">Duración</th>
            </tr>
          </thead>
          <tbody>
            {tareasPuesto.map((row, idx) => (
              <tr key={idx}>
                <td className="p-1 border text-center font-mono">{row.item}</td>
                <td className="p-0.5 border"><input value={row.descripcion} onChange={(e) => setTareasPuesto((prev) => prev.map((r, i) => (i === idx ? { ...r, descripcion: e.target.value } : r)))} className={inputCls} /></td>
                <td className="p-0.5 border"><input value={row.duracion} onChange={(e) => setTareasPuesto((prev) => prev.map((r, i) => (i === idx ? { ...r, duracion: e.target.value } : r)))} className={inputCls} placeholder="60%" /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="bg-white dark:bg-[#0e1c2f] border rounded-xl p-5 space-y-3">
        <h2 className="text-[13px] font-semibold uppercase text-gray-500">2. Mobiliario y observaciones</h2>
        <label className="block">
          <span className="text-[10px] text-gray-500 uppercase">Condiciones de mobiliario (detallar)</span>
          <textarea value={condicionesMobiliario} onChange={(e) => setCondicionesMobiliario(e.target.value)} className={textareaCls} placeholder="Silla 5 ruedas, mesa de trabajo, laptop 14..." />
        </label>
        <label className="block">
          <span className="text-[10px] text-gray-500 uppercase">Observaciones</span>
          <textarea value={observaciones} onChange={(e) => setObservaciones(e.target.value)} className={textareaCls} />
        </label>
      </section>

      <section className="bg-white dark:bg-[#0e1c2f] border rounded-xl p-5 space-y-3">
        <h2 className="text-[13px] font-semibold uppercase text-gray-500">3. Checklist de evaluación ergonómica</h2>
        {CATEGORIAS_EVALUACION.map((cat) => (
          <div key={cat.categoria} className="space-y-2">
            <h3 className="text-[11px] font-bold uppercase text-gray-600 bg-gray-50 dark:bg-[#0a1828]/60 px-2 py-1 rounded">{cat.categoria}</h3>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-[10px] border-collapse">
                <thead>
                  <tr className="bg-gray-50 dark:bg-[#0a1828]/60 text-[9px] uppercase text-gray-500">
                    <th className="p-2 border">Consideración</th>
                    <th className="p-2 border w-28 text-center">SÍ / NO</th>
                    <th className="p-2 border w-48">Observaciones</th>
                  </tr>
                </thead>
                <tbody>
                  {cat.items.map((item) => (
                    <tr key={item.id}>
                      <td className="p-2 border align-top leading-snug">{item.texto}</td>
                      <td className="p-2 border align-middle">
                        <EvaluacionRespuesta itemId={item.id} value={evaluacion[item.id]?.respuesta ?? null} onChange={(v) => setEvaluacion((prev) => ({ ...prev, [item.id]: { ...prev[item.id], respuesta: v } }))} />
                      </td>
                      <td className="p-0.5 border align-middle">
                        <input value={evaluacion[item.id]?.observacion ?? ''} onChange={(e) => setEvaluacion((prev) => ({ ...prev, [item.id]: { ...prev[item.id], observacion: e.target.value } }))} className={inputCls} placeholder="Obs." />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ))}
      </section>

      {modalOffline}
      {modalFirmasBorrador}

      {guardadoOffline && (
        <div className="bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-700/40 rounded-xl p-4 text-sm text-green-700 dark:text-green-400">
          <p className="font-bold mb-1">✓ Ficha guardada localmente</p>
          <p className="text-xs text-green-600 dark:text-green-500">Se sincronizará automáticamente cuando haya conexión. También puede sincronizarla desde <Link href="/campo/sincronizacion" className="underline font-semibold">
              Sincronización Offline
            </Link>.</p>
        </div>
      )}

      <div className="flex flex-wrap gap-3 justify-end pb-8">
        <button type="button" disabled={guardando} onClick={() => void guardar('borrador')} className="flex items-center gap-2 px-4 py-2 rounded-lg border border-[#185FA5] text-[#185FA5] text-[12px] hover:bg-[#185FA5]/5 disabled:opacity-50">
          {guardando ? <IconLoader2 size={14} className="animate-spin" /> : null} Guardar borrador
        </button>
        <button type="button" disabled={guardando} onClick={() => void guardar('firmas')} className="flex items-center gap-2 px-4 py-2 rounded-lg bg-[#185FA5] text-white text-[12px] hover:bg-[#134a82] disabled:opacity-50">
          {guardando ? <IconLoader2 size={14} className="animate-spin" /> : null} Guardar y firmar
        </button>
      </div>
    </div>
  );
}
