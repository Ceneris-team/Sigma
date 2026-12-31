'use client';

import { useCallback, useEffect, useRef, useState, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  IconArrowLeft,
  IconLoader2,
  IconPlus,
  IconTrash,
  IconX,
} from '@tabler/icons-react';
import { apiFetch } from '@/lib/api';
import { ProyectoSedeHeaderBar } from '@/components/cronograma/ProyectoSedeHeaderBar';
import {
  cachePersonal,
  cargarCatalogosCampo,
  type EquipoProyectoCache,
  getPersonalCached,
  getRosterProyectoCached,
  precargarRosterProyecto,
  type RosterPersonalProyecto,
  subscribeConnectivity,
} from '../campo-offline';
import { useGuardadoOfflineConFirmas } from '../components/useGuardadoOfflineConFirmas';
import { useCargarBorrador, hhmm } from '../useCargarBorrador';
import { useErrorFichaModal } from '../components/ErrorFichaModal';
import { usePreguntaFirmasBorrador } from '../components/usePreguntaFirmasBorrador';
import { EquipoSelector } from '../components/EquipoSelector';
import { NombreTrabajadorBuscador, type DniTrabajadorResult } from '../components/NombreTrabajadorBuscador';
import { enEspacio } from '@/modules/espacios/useRutaEspacio';

const inputCls =
  'w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-project-input text-gray-900 dark:text-gray-100';
const inputReadonly =
  'w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.06] dark:border-white/[0.06] bg-gray-50 dark:bg-project-input/60 text-gray-700 dark:text-gray-300 outline-none cursor-default';
const textareaCls =
  'w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-project-input text-gray-900 dark:text-gray-100 min-h-[64px] resize-y';
const selectCls = inputCls + ' cursor-pointer';

interface Proyecto { id: string; codigo: string | null; nombre: string; }
interface Agente { id: string; nombre: string; }
interface CatalogoIcl { id: string; descripcion: string; valor: number | string; }
interface CatalogoTasa { id: string; descripcion: string; valor: number; }

interface MedicionRow {
  item: string;
  actividad: string;
  tasaMetabolicaId: string | null;
  ta: string;
  tg: string;
  v: string;
  hr: string;
}

function medicionesVacias(): MedicionRow[] {
  return [{
    item: '01',
    actividad: '',
    tasaMetabolicaId: null,
    ta: '',
    tg: '',
    v: '',
    hr: '',
  }];
}

function Label({ children }: { children: React.ReactNode }) {
  return (
    <label className="text-[10.5px] text-gray-500 block mb-1">{children}</label>
  );
}

function EstresTermicoFrioForm() {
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
  const { iniciarGuardadoOffline, modalOffline } = useGuardadoOfflineConFirmas();

  // Datos del trabajador
  const [fechaCampo, setFechaCampo] = useState('');
  const [horaInicio, setHoraInicio] = useState('07:00');
  const [horaFin, setHoraFin] = useState('19:00');
  const [dni, setDni] = useState('');
  const [nombre, setNombre] = useState('');
  const [puesto, setPuesto] = useState('');
  const [area, setArea] = useState('');
  const [zonaLabora, setZonaLabora] = useState('');
  const [personalId, setPersonalId] = useState('');
  const [errorNombre, setErrorNombre] = useState('');

  // Equipos
  const [equipoId, setEquipoId] = useState('');
  const [equipo2Elegido, setEquipo2Elegido] = useState('');
  // Con un solo equipo en el proyecto, ambos selectores lo eligen por defecto.
  const equipo2Id = equipo2Elegido === equipoId ? '' : equipo2Elegido;

  // Monitoreo
  const [horaInicioMonitoreo, setHoraInicioMonitoreo] = useState('');
  const [horaFinMonitoreo, setHoraFinMonitoreo] = useState('');

  // Catálogos
  const [catalogoIcl, setCatalogoIcl] = useState<CatalogoIcl[]>([]);
  const [catalogoTasa, setCatalogoTasa] = useState<CatalogoTasa[]>([]);

  // Lugar
  const [condicionesAtmosfericas, setCondicionesAtmosfericas] = useState('');
  const [lugarActividad, setLugarActividad] = useState('');
  const [condicionTecho, setCondicionTecho] = useState<'bajo_techo' | 'al_aire_libre' | ''>('');
  const [calefaccionTipo, setCalefaccionTipo] = useState('');
  const [calefaccionFrecuencia, setCalefaccionFrecuencia] = useState('');

  // Prenda
  const [descripcionPrenda, setDescripcionPrenda] = useState('');
  const [iclId, setIclId] = useState<string | null>(null);
  const [partesNoCubiertas, setPartesNoCubiertas] = useState('');
  const [prendaExteriorExterior, setPrendaExteriorExterior] = useState<'si' | 'no' | ''>('');

  // Monitoreo — tasa metabólica general
  const [tasaMetabolicaId, setTasaMetabolicaId] = useState<string | null>(null);

  // Actividades y mediciones
  const [actividadesRealizadas, setActividadesRealizadas] = useState('');
  const [mediciones, setMediciones] = useState<MedicionRow[]>(() => medicionesVacias());
  const [observaciones, setObservaciones] = useState('');

  // Derivados
  const iclValor = catalogoIcl.find((c) => c.id === iclId)?.valor ?? '';
  const tasaMetabolicaWm2 = String(
    catalogoTasa.find((c) => c.id === tasaMetabolicaId)?.valor ?? '',
  );

  // La tasa metabólica del equipo utilizado y la de cada actividad son el mismo dato:
  // al elegirla arriba, se replica en todas las filas de la tabla de resultados.
  const cambiarTasaMetabolica = (id: string | null) => {
    setTasaMetabolicaId(id);
    setMediciones((prev) => prev.map((r) => ({ ...r, tasaMetabolicaId: id })));
  };

  const limpiarTrabajador = useCallback(() => {
    setPersonalId('');
    setNombre('');
    setDni('');
    setPuesto('');
    setArea('');
    setErrorNombre('');
  }, []);

  const cargarPrefill = useCallback(
    async (pid: string, dniVal?: string) => {
      if (!pid) return;
      const qs = new URLSearchParams({ proyecto_id: pid });
      if (dniVal?.trim()) qs.set('dni', dniVal.trim());
      try {
        const data = await apiFetch<{
          agente: { id: string };
          fechaCampo: string;
          monitorista?: { nombre: string } | null;
          trabajador: {
            personalId: string;
            dni: string;
            nombre: string;
            puesto: string | null;
            area: string | null;
          } | null;
          catalogos: { iclRopa: CatalogoIcl[]; tasaMetabolica: CatalogoTasa[] };
        }>(`/monitoreo/estres-termico-frio/prefill?${qs}`);
        setAgenteId(data.agente.id);
        // Los catálogos hacen falta también al editar; la fecha es la de la ficha.
        if (!editandoBorrador) setFechaCampo(data.fechaCampo);
        if (data.catalogos?.iclRopa) setCatalogoIcl(data.catalogos.iclRopa);
        if (data.catalogos?.tasaMetabolica) setCatalogoTasa(data.catalogos.tasaMetabolica);
        if (data.trabajador) {
          setPersonalId(data.trabajador.personalId);
          setDni(data.trabajador.dni);
          setNombre(data.trabajador.nombre);
          setPuesto(data.trabajador.puesto ?? '');
          setArea((prev) => (prev.trim() ? prev : data.trabajador?.area ?? ''));
          setErrorNombre('');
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
          setErrorNombre('');
        }
      }
    },
    [editandoBorrador],
  );

  const seleccionarTrabajador = useCallback(
    (t: DniTrabajadorResult) => {
      setPersonalId(t.id);
      setDni(t.dni);
      setNombre(`${t.apellidos} ${t.nombres}`.trim());
      setPuesto(t.cargo ?? '');
      setArea(t.area ?? '');
      setErrorNombre('');
      cachePersonal({
        id: t.id,
        dni: t.dni,
        nombres: t.nombres,
        apellidos: t.apellidos,
        cargo: t.cargo,
        nombreCompleto: `${t.apellidos} ${t.nombres}`.trim(),
        puestoReal: t.cargo,
        area: t.area,
        proyectoId,
      });
    },
    [proyectoId],
  );

  useEffect(() => subscribeConnectivity(setApiOnline), []);

  useEffect(() => {
    void (async () => {
      try {
        const { proyectos: proys, agentes } = await cargarCatalogosCampo<Proyecto, Agente>(
          () => apiFetch<Proyecto[]>('/monitoreo/proyectos'),
          () => apiFetch<Agente[]>('/monitoreo/agentes'),
        );
        setProyectos(proys);
        const ag = agentes.find((a) => a.nombre === 'Estrés Térmico por Frío');
        if (ag) setAgenteId(ag.id);
        if (proyectoIdParam) {
          await cargarPrefill(proyectoIdParam);
          void precargarRosterProyecto(
            proyectoIdParam,
            () => apiFetch<RosterPersonalProyecto[]>(`/monitoreo/personal-proyecto?proyecto_id=${proyectoIdParam}`),
            () => apiFetch<EquipoProyectoCache[]>(`/monitoreo/equipos?proyecto_id=${proyectoIdParam}`),
          );
        }
      } catch (e) {
        mostrarError(e instanceof Error ? e.message : 'Error al cargar datos.');
      } finally {
        setLoading(false);
      }
    })();
  }, [proyectoIdParam, cargarPrefill]);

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
    setEquipoId(f.equipoId ?? '');
    setEquipo2Elegido(str(d.equipo2Id));
    setZonaLabora(f.puntoMonitoreo ?? '');
    setHoraInicioMonitoreo(hhmm(str(d.horaInicioMonitoreo)));
    setHoraFinMonitoreo(hhmm(str(d.horaFinMonitoreo)));
    setTasaMetabolicaId(str(d.tasaMetabolicaId) || null);
    setIclId(str(d.iclId) || null);
    setCondicionesAtmosfericas(str(d.condicionesAtmosfericas));
    setLugarActividad(str(d.lugarActividad));
    setCondicionTecho(
      d.condicionTecho === 'bajo_techo' || d.condicionTecho === 'al_aire_libre' ? d.condicionTecho : '',
    );
    setCalefaccionTipo(str(d.calefaccionTipo));
    setCalefaccionFrecuencia(str(d.calefaccionFrecuencia));
    setDescripcionPrenda(str(d.descripcionPrenda));
    setPartesNoCubiertas(str(d.partesNoCubiertas));
    setPrendaExteriorExterior(
      d.prendaExteriorExterior === 'si' || d.prendaExteriorExterior === 'no' ? d.prendaExteriorExterior : '',
    );
    setActividadesRealizadas(str(d.actividadesRealizadas));
    setObservaciones(str(d.observaciones) || (f.notasCampo ?? ''));
    const filas = Array.isArray(d.mediciones) ? (d.mediciones as Array<Record<string, unknown>>) : [];
    if (filas.length) {
      setMediciones(
        filas.map((m, i) => ({
          item: str(m.item) || String(i + 1).padStart(2, '0'),
          actividad: str(m.actividad),
          tasaMetabolicaId: str(m.tasaMetabolicaId) || null,
          ta: str(m.ta),
          tg: str(m.tg),
          v: str(m.v),
          hr: str(m.hr),
        })),
      );
    }
  });

  const handleProyectoChange = (nextId: string) => {
    setProyectoId(nextId);
    setEquipoId('');
    setEquipo2Elegido('');
    limpiarTrabajador();
    if (nextId) {
      void cargarPrefill(nextId);
      void precargarRosterProyecto(
        nextId,
        () => apiFetch<RosterPersonalProyecto[]>(`/monitoreo/personal-proyecto?proyecto_id=${nextId}`),
        () => apiFetch<EquipoProyectoCache[]>(`/monitoreo/equipos?proyecto_id=${nextId}`),
      );
    } else {
      setCodigoCadena('');
    }
  };

  const buildPayload = (accion: 'borrador' | 'firmas') => ({
    accion,
    fichaId,
    codigoCadena,
    proyectoId,
    personalId: personalId || undefined,
    agenteId,
    fechaCampo,
    horaInicio,
    horaFin,
    dniEvaluado: dni || undefined,
    nombreEvaluado: nombre || undefined,
    puestoEvaluado: puesto || undefined,
    areaEvaluado: area || undefined,
    puntoMonitoreo: zonaLabora || undefined,
    notasCampo: observaciones || undefined,
    equipoId: equipoId || undefined,
    equipoId2: equipo2Id || undefined,
    datosAgente: {
      horaInicioMonitoreo,
      horaFinMonitoreo,
      tasaMetabolicaWm2,
      tasaMetabolicaId,
      icl: String(iclValor),
      iclId,
      condicionesAtmosfericas,
      lugarActividad,
      condicionTecho,
      calefaccionTipo,
      calefaccionFrecuencia,
      descripcionPrenda,
      partesNoCubiertas,
      prendaExteriorExterior,
      actividadesRealizadas,
      mediciones: mediciones.map((m) => ({
        item: m.item,
        actividad: m.actividad,
        tasaMetabolicaId: m.tasaMetabolicaId,
        tasaMetabolica: m.tasaMetabolicaId
          ? String(catalogoTasa.find((c) => c.id === m.tasaMetabolicaId)?.valor ?? '')
          : '',
        ta: m.ta,
        tg: m.tg,
        v: m.v,
        hr: m.hr,
      })),
      observaciones,
    },
  });

  const guardar = async (accion: 'borrador' | 'firmas') => {
    if (!proyectoId) { mostrarErrorValidacion('Seleccione un proyecto.'); return; }
    if (guardandoRef.current) return; // ya hay un guardado en curso
    guardandoRef.current = true;
    setGuardando(true);
    cerrarError();
    try {
      if (!apiOnline) {
        setGuardadoOffline(true);
        setGuardando(false); guardandoRef.current = false;
        iniciarGuardadoOffline(buildPayload(accion), '/monitoreo/fichas/estres-termico-frio');
        return;
      }
      const res = await apiFetch<{ fichaId: string; codigoCadena: string }>(
        '/monitoreo/fichas/estres-termico-frio',
        { method: 'POST', body: buildPayload(accion) },
      );
      setFichaId(res.fichaId);
      setCodigoCadena(res.codigoCadena);
      if (accion === 'firmas') router.push(`/campo/firmas/${res.fichaId}`);
      else preguntarFirmasBorrador(res.fichaId);
    } catch (e) {
      mostrarError(e instanceof Error ? e.message : 'Error al guardar.');
    } finally {
      setGuardando(false); guardandoRef.current = false;
    }
  };

  const agregarFila = () =>
    setMediciones((prev) => [
      ...prev,
      { item: String(prev.length + 1).padStart(2, '0'), actividad: '', tasaMetabolicaId, ta: '', tg: '', v: '', hr: '' },
    ]);

  const eliminarFila = (idx: number) =>
    setMediciones((prev) => prev.filter((_, i) => i !== idx));

  const setMedicionField = <K extends keyof MedicionRow>(idx: number, field: K, val: MedicionRow[K]) =>
    setMediciones((prev) => prev.map((r, i) => (i === idx ? { ...r, [field]: val } : r)));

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

      {/* Cabecera */}
      <div className="bg-white dark:bg-project-panel border border-black/[0.07] dark:border-white/[0.07] rounded-xl p-4 space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h1 className="text-[18px] font-semibold text-gray-800 dark:text-project-label">
              Estrés Térmico por Frío (&lt;+10 °C)
            </h1>
            <p className="text-[12px] text-gray-500 mt-1">
              Cadena de custodia:{' '}
              <span className="font-mono font-semibold text-project">{codigoCadena || 'se asigna al guardar'}</span>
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
            <Label>Proyecto</Label>
            <select
              value={proyectoId}
              onChange={(e) => handleProyectoChange(e.target.value)}
              className={selectCls}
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
            <p className="text-[11px] text-gray-400 dark:text-project-muted">
              Seleccione un proyecto para ver la sede asignada.
            </p>
          )}
        </div>
      </div>

      {modalError}

      {/* Sección 1 — Datos del colaborador */}
      <section className="bg-white dark:bg-project-panel border border-black/[0.07] dark:border-white/[0.07] rounded-xl p-5 space-y-3">
        <h2 className="text-[13px] font-semibold uppercase text-gray-500">Datos del colaborador</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <Label>Fecha de campo</Label>
            <input type="date" value={fechaCampo} onChange={(e) => setFechaCampo(e.target.value)} className={inputCls} />
          </div>
          <div className="sm:col-span-2">
            <NombreTrabajadorBuscador
              proyectoId={proyectoId}
              nombre={nombre}
              onNombreChange={setNombre}
              onSeleccionar={seleccionarTrabajador}
              onLimpiar={limpiarTrabajador}
              errorNombre={errorNombre}
              roster={getRosterProyectoCached(proyectoId)}
              label="Apellidos y nombres del colaborador"
            />
          </div>
          <div>
            <Label>DNI / Registro</Label>
            <input type="text" readOnly value={dni} placeholder="Se autocompleta al seleccionar" className={inputReadonly} />
          </div>
          <div>
            <Label>Puesto de trabajo</Label>
            <input type="text" readOnly value={puesto} placeholder="Se autocompleta al seleccionar" className={inputReadonly} />
          </div>
          <div>
            <Label>Área a la que pertenece</Label>
            <input type="text" readOnly value={area} placeholder="Se autocompleta al seleccionar" className={inputReadonly} />
          </div>
          <div>
            <Label>Zona donde labora</Label>
            <input value={zonaLabora} onChange={(e) => setZonaLabora(e.target.value)} placeholder="Ej. DMI" className={inputCls} />
          </div>
          <div>
            <Label>Hora inicio (horario de trabajo)</Label>
            <input type="time" value={horaInicio} onChange={(e) => setHoraInicio(e.target.value)} className={inputCls} />
          </div>
          <div>
            <Label>Hora fin (horario de trabajo)</Label>
            <input type="time" value={horaFin} onChange={(e) => setHoraFin(e.target.value)} className={inputCls} />
          </div>
        </div>
      </section>

      {/* Sección 2 — Equipos utilizados */}
      <section className="bg-white dark:bg-project-panel border border-black/[0.07] dark:border-white/[0.07] rounded-xl p-5 space-y-4">
        <h2 className="text-[13px] font-semibold uppercase text-gray-500">Equipo Utilizado</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <EquipoSelector
            titulo="Equipo (Marca / Modelo)"
            requerido
            proyectoId={proyectoId}
            value={equipoId}
            onChange={(e) => setEquipoId(e?.id ?? '')}
          />
          <EquipoSelector
            titulo="Equipo 2 (Marca / Modelo) — Opcional"
            proyectoId={proyectoId}
            value={equipo2Id}
            onChange={(e) => setEquipo2Elegido(e?.id ?? '')}
          />
        </div>
        <div className="grid grid-cols-2 gap-3 pt-2 border-t border-black/[0.06]">
          <div>
            <Label>Hora inicio monitoreo</Label>
            <input type="time" value={horaInicioMonitoreo} onChange={(e) => setHoraInicioMonitoreo(e.target.value)} className={inputCls} />
          </div>
          <div>
            <Label>Hora fin monitoreo</Label>
            <input type="time" value={horaFinMonitoreo} onChange={(e) => setHoraFinMonitoreo(e.target.value)} className={inputCls} />
          </div>
        </div>
        <div>
          <Label>Tasa Metabólica (W.m-2) — Tabla N° 06</Label>
          <select
            value={tasaMetabolicaId ?? ''}
            onChange={(e) => cambiarTasaMetabolica(e.target.value || null)}
            className={selectCls}
          >
            <option value="">Seleccionar tasa metabólica...</option>
            {catalogoTasa.map((c) => (
              <option key={c.id} value={c.id}>{c.valor} W/m² — {c.descripcion}</option>
            ))}
          </select>
          {tasaMetabolicaWm2 !== '' && (
            <p className="text-[11px] text-project font-medium mt-1">Tasa metabólica: <strong>{tasaMetabolicaWm2} W/m²</strong></p>
          )}
        </div>
      </section>

      {/* Sección 3 — Descripción del lugar de trabajo */}
      <section className="bg-white dark:bg-project-panel border border-black/[0.07] dark:border-white/[0.07] rounded-xl p-5 space-y-4">
        <div>
          <h2 className="text-[13px] font-semibold uppercase text-gray-500">Descripción del lugar de trabajo</h2>
          <p className="text-[10px] text-gray-400 mt-0.5">Si es necesario, use el reverso para hacer un dibujo del lugar.</p>
        </div>
        <div>
          <Label>Condiciones atmosféricas externas</Label>
          <textarea
            value={condicionesAtmosfericas}
            onChange={(e) => setCondicionesAtmosfericas(e.target.value)}
            className={textareaCls}
            placeholder="Ej. El personal realiza labores al aire libre, cielo despejado y ligera presencia de viento"
          />
        </div>
        <div className="grid sm:grid-cols-2 gap-3">
          <div>
            <Label>Lugar donde realiza la actividad</Label>
            <input value={lugarActividad} onChange={(e) => setLugarActividad(e.target.value)} className={inputCls} placeholder="Ej. DMI Depósito de material inadecuado" />
          </div>
          <div>
            <Label>Condición del techo</Label>
            <div className="flex gap-4 mt-1">
              {(['bajo_techo', 'al_aire_libre'] as const).map((v) => (
                <label key={v} className="flex items-center gap-2 text-[12px] text-black dark:text-white cursor-pointer">
                  <input
                    type="radio"
                    name="condicionTecho"
                    checked={condicionTecho === v}
                    onChange={() => setCondicionTecho(v)}
                  />
                  {v === 'bajo_techo' ? 'BAJO TECHO' : 'AL AIRE LIBRE'}
                </label>
              ))}
            </div>
          </div>
          <div>
            <Label>Calefacción — Tipo</Label>
            <input value={calefaccionTipo} onChange={(e) => setCalefaccionTipo(e.target.value)} className={inputCls} />
          </div>
          <div>
            <Label>Calefacción — Frecuencia</Label>
            <input value={calefaccionFrecuencia} onChange={(e) => setCalefaccionFrecuencia(e.target.value)} className={inputCls} />
          </div>
        </div>
      </section>

      {/* Sección 4 — Tipo de prenda */}
      <section className="bg-white dark:bg-project-panel border border-black/[0.07] dark:border-white/[0.07] rounded-xl p-5 space-y-4">
        <div>
          <h2 className="text-[13px] font-semibold uppercase text-gray-500">
            Tipo de prenda de traje utilizada durante evaluación
          </h2>
          <p className="text-[10px] text-gray-400 mt-0.5">Ver Tabla N° 07 de CEN-PY-PR-06-I-01</p>
        </div>
        <div>
          <Label>Descripción detallada (indicar material)</Label>
          <textarea
            value={descripcionPrenda}
            onChange={(e) => setDescripcionPrenda(e.target.value)}
            className={textareaCls}
            placeholder="Medias delgadas, polo manga larga, paso montaña, calentador grueso, pantalón térmico..."
          />
        </div>
        <div className="grid sm:grid-cols-2 gap-3">
          <div>
            <Label>Código para Icl (Tabla 07)</Label>
            <select value={iclId ?? ''} onChange={(e) => setIclId(e.target.value || null)} className={selectCls}>
              <option value="">Seleccionar conjunto de ropa...</option>
              {catalogoIcl.map((c) => (
                <option key={c.id} value={c.id}>{c.valor} clo — {c.descripcion}</option>
              ))}
            </select>
            {iclValor !== '' && (
              <p className="text-[11px] text-project font-medium mt-1">Icl: <strong>{iclValor} clo</strong></p>
            )}
          </div>
          <div>
            <Label>Partes del cuerpo no cubiertas por prendas</Label>
            <input value={partesNoCubiertas} onChange={(e) => setPartesNoCubiertas(e.target.value)} className={inputCls} placeholder="Rostro (medio)" />
          </div>
          <div className="sm:col-span-2">
            <Label>¿Prenda externa diseñada para uso en exterior?</Label>
            <div className="flex gap-4 mt-1">
              {(['si', 'no'] as const).map((v) => (
                <label key={v} className="flex items-center gap-2 text-[12px] text-black dark:text-white cursor-pointer">
                  <input
                    type="radio"
                    name="prendaExterior"
                    checked={prendaExteriorExterior === v}
                    onChange={() => setPrendaExteriorExterior(v)}
                  />
                  {v.toUpperCase()}
                </label>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Sección 5 — Actividades realizadas */}
      <section className="bg-white dark:bg-project-panel border border-black/[0.07] dark:border-white/[0.07] rounded-xl p-5 space-y-3">
        <div>
          <h2 className="text-[13px] font-semibold uppercase text-gray-500">Tipo de actividades realizadas</h2>
          <p className="text-[10px] text-gray-400 mt-0.5">Ver Tabla N° 06 de CEN-PY-PR-06-I-01</p>
        </div>
        <div>
          <Label>Descripción detallada (indicar todas las actividades y su tiempo de exposición)</Label>
          <textarea
            value={actividadesRealizadas}
            onChange={(e) => setActividadesRealizadas(e.target.value)}
            className={textareaCls}
            placeholder="Ej. Controlar la descarga de material inadecuado por parte de los volquetes (2 h)"
          />
        </div>
      </section>

      {/* Sección 6 — Resultados de mediciones */}
      <section className="bg-white dark:bg-project-panel border border-black/[0.07] dark:border-white/[0.07] rounded-xl p-5 space-y-4">
        <h2 className="text-[13px] font-semibold uppercase text-gray-500">Resultados de mediciones</h2>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-[11px] border-collapse">
            <thead>
              <tr className="bg-gray-100 dark:bg-project-input text-[9px] uppercase text-gray-600 dark:text-gray-400">
                <th className="p-2 border border-black/[0.1] dark:border-white/[0.08] w-10">N°</th>
                <th className="p-2 border border-black/[0.1] dark:border-white/[0.08]">Actividades</th>
                <th className="p-2 border border-black/[0.1] dark:border-white/[0.08] w-52">
                  Código Tasa Metabólica<br />(ver Tabla 6)
                </th>
                <th className="p-2 border border-black/[0.1] dark:border-white/[0.08] w-20">TA (°C)</th>
                <th className="p-2 border border-black/[0.1] dark:border-white/[0.08] w-20">TG (°C)</th>
                <th className="p-2 border border-black/[0.1] dark:border-white/[0.08] w-20">V (m/s)</th>
                <th className="p-2 border border-black/[0.1] dark:border-white/[0.08] w-20">HR (%)</th>
                <th className="p-2 border border-black/[0.1] dark:border-white/[0.08] w-10"></th>
              </tr>
            </thead>
            <tbody>
              {mediciones.map((row, idx) => (
                <tr key={idx}>
                  <td className="p-1.5 border border-black/[0.1] dark:border-white/[0.08] text-center font-mono text-gray-500">
                    {row.item}
                  </td>
                  <td className="p-0.5 border border-black/[0.1] dark:border-white/[0.08]">
                    <input value={row.actividad} onChange={(e) => setMedicionField(idx, 'actividad', e.target.value)} className="w-full px-2 py-1.5 text-[11px] bg-transparent outline-none text-gray-900 dark:text-gray-100" />
                  </td>
                  <td className="p-0.5 border border-black/[0.1] dark:border-white/[0.08]">
                    <select
                      value={row.tasaMetabolicaId ?? ''}
                      onChange={(e) => setMedicionField(idx, 'tasaMetabolicaId', e.target.value || null)}
                      className="w-full px-1.5 py-1 text-[11px] bg-white dark:bg-project-input text-gray-900 dark:text-gray-100 outline-none cursor-pointer"
                    >
                      <option value="">—</option>
                      {catalogoTasa.map((c) => (
                        <option key={c.id} value={c.id}>{c.valor} W/m² — {c.descripcion.slice(0, 40)}{c.descripcion.length > 40 ? '…' : ''}</option>
                      ))}
                    </select>
                  </td>
                  {(['ta', 'tg', 'v', 'hr'] as const).map((field) => (
                    <td key={field} className="p-0.5 border border-black/[0.1] dark:border-white/[0.08]">
                      <input
                        type="number"
                        step="0.1"
                        value={row[field]}
                        onChange={(e) => setMedicionField(idx, field, e.target.value)}
                        className="w-full px-2 py-1.5 text-[11px] bg-transparent outline-none text-center text-gray-900 dark:text-gray-100"
                      />
                    </td>
                  ))}
                  <td className="p-1 border border-black/[0.1] dark:border-white/[0.08] text-center">
                    <button type="button" onClick={() => eliminarFila(idx)} className="text-red-400 hover:text-red-600">
                      <IconTrash size={13} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <button type="button" onClick={agregarFila} className="flex items-center gap-1 text-[11px] text-project hover:underline">
          <IconPlus size={13} /> Agregar fila
        </button>
        <div className="pt-3 border-t border-black/[0.06] dark:border-white/[0.06]">
          <Label>Observaciones y/o comentarios</Label>
          <textarea value={observaciones} onChange={(e) => setObservaciones(e.target.value)} className={textareaCls} />
        </div>
      </section>

      {modalOffline}
      {modalFirmasBorrador}

      {guardadoOffline && (
        <div className="bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-700/40 rounded-xl p-4 text-sm text-green-700 dark:text-green-400">
          <p className="font-bold mb-1">✓ Ficha guardada localmente</p>
          <p className="text-xs text-green-600 dark:text-green-500">
            Se sincronizará cuando haya conexión. Completa las firmas en{' '}
            <Link href={enEspacio('/campo/sincronizacion')} className="underline font-semibold">
              Sincronización Offline
            </Link>.
          </p>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 pb-8">
        <button
          type="button"
          onClick={() => { if (window.confirm('¿Descartar los cambios de esta ficha?')) router.push('/campo'); }}
          className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-[12px] text-gray-500 border border-black/[0.08] hover:bg-gray-50"
        >
          <IconX size={14} /> Cancelar
        </button>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={guardando}
            onClick={() => void guardar('borrador')}
            className="flex items-center gap-1.5 px-4 py-2 rounded-lg border border-project text-project text-[12px] font-medium hover:bg-project/5 disabled:opacity-50"
          >
            {guardando && <IconLoader2 size={14} className="animate-spin" />}
            Guardar borrador
          </button>
          <button
            type="button"
            disabled={guardando || !proyectoId || !equipoId}
            onClick={() => void guardar('firmas')}
            className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-project text-on-project text-[12px] font-medium disabled:opacity-50"
          >
            {guardando && <IconLoader2 size={14} className="animate-spin" />}
            Guardar y firmar
          </button>
        </div>
      </div>
    </div>
  );
}

export default function EstresTermicoFrioPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-gray-400">Cargando...</div>}>
      <EstresTermicoFrioForm />
    </Suspense>
  );
}
