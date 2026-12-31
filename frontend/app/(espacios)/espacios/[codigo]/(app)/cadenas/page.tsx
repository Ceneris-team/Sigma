'use client';

import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { IconClipboardPlus, IconPencil, IconSearch, IconX } from '@tabler/icons-react';
import {
  AGENTES_PLANTILLA_EXCEL,
  AGENTES_PLANTILLA_HABILITADOS,
  type AgentePlantillaExcel,
} from '../campo/agentes-plantilla';
import { rutaFichaDinamica } from '@/modules/campo/ficha-dinamica';
import {
  CondicionesAmbientalesModal,
  type CondicionesAmbientales,
} from '@/components/fichas-plantilla/CondicionesAmbientalesModal';
import {
  FichasCampoTabsNav,
  fichasCampoTabFromSearchParams,
  tabsVisiblesParaRol,
  vistaCadenasFromSearchParams,
  vistasVisiblesParaRol,
  type VistaCadenas,
} from '@/components/fichas-plantilla/FichasCampoTabs';
import { useAuth } from '@/modules/auth/hooks/useAuth';
import { ROL_ADMINISTRADOR, ROL_OWNER, ROL_SUPERVISOR } from '@/modules/auth/roles.generated';
import { CadenasEnProcesoPanel } from '@/components/fichas-plantilla/CadenasEnProcesoPanel';
import { CadenasRevisadasPanel } from '@/components/fichas-plantilla/CadenasRevisadasPanel';
import { SincronizacionPanel } from '@/components/fichas-plantilla/SincronizacionPanel';
import { RevisionPanel } from '@/components/fichas-plantilla/RevisionPanel';
import { InformesTabContent } from '@/components/fichas-plantilla/InformesTabContent';
import { EstadoConexionBadge } from '@/components/fichas-plantilla/EstadoConexionBadge';
import { plantillaFetchCache } from '@/modules/fichas-plantilla/plantilla-offline';
import { getProgramaActivo, programaParam } from '@/lib/programa-activo';
import { apiFetch } from '@/lib/api';
import { enEspacio } from '@/modules/espacios/useRutaEspacio';
import { useEspacioActivo } from '@/modules/espacios/useEspacioActivo';
import { rutaVisibleParaTenant } from '@/lib/menu-tenant';

interface ProyectoEspacio {
  id: string;
  codigo: string | null;
  nombre: string;
}

const PLANTILLA_ACCENT = 'var(--lg-primary)';

function fechaHoyLocal(): string {
  const d = new Date();
  const offsetMs = d.getTimezoneOffset() * 60000;
  return new Date(d.getTime() - offsetMs).toISOString().slice(0, 10);
}

/**
 * Condiciones ambientales del día: se piden una sola vez (al elegir el primer
 * agente) y se reutilizan para el resto de cadenas que se armen ese mismo día
 * — pedido del cliente, para no repetir el mismo formulario en cada agente.
 * Se guardan en localStorage junto con la fecha real en que se guardaron
 * (`guardadoEn`, no la "fecha de registro" editable del formulario) para que
 * al día siguiente, con la pestaña ya abierta, se vuelvan a pedir.
 *
 * La clave incluye el `usuarioId`: es personal, no del dispositivo — dos
 * monitoristas que comparten equipo (o abren sesión de prueba en el mismo
 * navegador) no deben heredar las condiciones que registró el otro.
 */
const CLAVE_CONDICIONES_DIA_PREFIJO = 'cv_condiciones_ambientales_dia';

function claveCondicionesDia(usuarioId: string): string {
  return `${CLAVE_CONDICIONES_DIA_PREFIJO}_${usuarioId}`;
}

function leerCondicionesHoy(usuarioId: string): CondicionesAmbientales | null {
  try {
    const raw = window.localStorage.getItem(claveCondicionesDia(usuarioId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { guardadoEn?: string; datos?: CondicionesAmbientales };
    if (parsed.guardadoEn !== fechaHoyLocal() || !parsed.datos) return null;
    return parsed.datos;
  } catch {
    return null;
  }
}

function guardarCondicionesHoy(usuarioId: string, datos: CondicionesAmbientales): void {
  try {
    window.localStorage.setItem(
      claveCondicionesDia(usuarioId),
      JSON.stringify({ guardadoEn: fechaHoyLocal(), datos }),
    );
  } catch {
    // localStorage no disponible (privado/bloqueado): se volverá a pedir por agente, no rompe nada.
  }
}

/** Proyectos del espacio activo (la clave de la caché offline incluye su código). */
function rutaProyectosDelEspacio(): string {
  return `/monitoreo/proyectos?programa=${programaParam()}`;
}

const SIN_PROYECTO_OFFLINE =
  'Sin conexión y sin el proyecto del espacio guardado en este dispositivo. Abra esta pantalla una vez con internet y después podrá crear fichas sin conexión.';

/**
 * La familia excel_plantilla no pide elegir/crear un proyecto para armar una
 * cadena (decisión del cliente, confirmada por la ingeniera Jenny: "que vaya
 * directamente a crear cadenas"). El campo `proyectoId` sigue existiendo en el
 * backend (fichas_monitoreo.proyecto_id es obligatorio), así que se resuelve
 * solo, en silencio: se reutiliza el primer proyecto activo del programa del
 * espacio si existe, o se crea uno con datos por defecto la primera vez que no
 * hay ninguno (p. ej. un programa recién dado de alta).
 *
 * La lectura va por `plantillaFetchCache` —igual que en las 12 pantallas de agente—
 * porque en la mina esta pantalla es el paso previo a llenar una ficha offline:
 * con `fetch` pelado, sin red la lista fallaba, se caía al POST de creación
 * (que también falla) y el monitorista veía "No se pudo preparar el proyecto"
 * con el botón Continuar deshabilitado. El programa suele tener un único
 * proyecto, y ya cacheado alcanza para seguir trabajando sin conexión.
 */
async function resolverProyectoPorDefecto(): Promise<string> {
  let proyectos: ProyectoEspacio[];
  try {
    proyectos = await plantillaFetchCache<ProyectoEspacio[]>(rutaProyectosDelEspacio());
  } catch {
    // Ni API ni copia local: es la primera vez que se abre esta pantalla y
    // encima sin red. No hay nada que inventar (crear el proyecto exige API).
    throw new Error(SIN_PROYECTO_OFFLINE);
  }

  if (proyectos.length > 0) return proyectos[0].id;

  const hoy = fechaHoyLocal();
  const fechaFin = `${Number(hoy.slice(0, 4)) + 5}${hoy.slice(4)}`;
  try {
    const espacio = getProgramaActivo();
    const creado = await apiFetch<{ id: string }>(`/proyectos/programa/${programaParam()}`, {
      method: 'POST',
      body: {
        nombre: 'Monitoreo',
        // La sede por defecto lleva el nombre del programa: es un dato suyo.
        sedeNombre: espacio?.nombre || espacio?.codigo || 'Sede principal',
        fechaInicio: hoy,
        fechaFin,
      },
    });
    return creado.id;
  } catch {
    // Sin proyecto en la base: sin red no se puede sembrar el primero.
    const sinRed = typeof navigator !== 'undefined' && !navigator.onLine;
    throw new Error(sinRed ? SIN_PROYECTO_OFFLINE : 'No se pudo preparar el proyecto del espacio.');
  }
}

interface RippleData {
  id: number;
  x: number;
  y: number;
  size: number;
}

/**
 * HT-43-T04 (SIG-345): los agentes diseñados en el editor no están en
 * `AGENTES_PLANTILLA_EXCEL` (no tienen pantalla propia): se cargan del API y su
 * tarjeta lleva este prefijo en el id. Siempre tienen formulario: la ficha única.
 */
const PREFIJO_DISENADO = 'disenado:';
const esDisenado = (id: string) => id.startsWith(PREFIJO_DISENADO);
const estaDisponible = (id: string) => esDisenado(id) || AGENTES_PLANTILLA_HABILITADOS.has(id);

/** Tarjeta de agente con ripple, tooltip y badge de disponibilidad. */
function AgenteCard({
  agente,
  activo,
  index,
  onToggle,
}: {
  agente: AgentePlantillaExcel;
  activo: boolean;
  index: number;
  onToggle: () => void;
}) {
  const [ripples, setRipples] = useState<RippleData[]>([]);
  const disponible = estaDisponible(agente.id);

  const lanzarRipple = (e: React.MouseEvent<HTMLButtonElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const size = Math.max(rect.width, rect.height);
    const ripple: RippleData = {
      id: Date.now(),
      x: e.clientX - rect.left - size / 2,
      y: e.clientY - rect.top - size / 2,
      size,
    };
    setRipples((prev) => [...prev, ripple]);
    setTimeout(() => setRipples((prev) => prev.filter((r) => r.id !== ripple.id)), 500);
  };

  return (
    <button
      type="button"
      onClick={onToggle}
      onMouseDown={lanzarRipple}
      className={`group relative flex flex-col items-center justify-center gap-2.5 overflow-hidden rounded-xl border p-4 min-h-[128px] text-center transition-all duration-300 ease-out animate-agent-card-in ${
        activo
          ? 'border-project/70 bg-project/8 shadow-[0_8px_28px_color-mix(in_srgb,_var(--lg-primary)_18%,_transparent)]'
          : 'border-[var(--lg-overlay-border)] bg-[var(--lg-overlay-soft)] hover:-translate-y-1 hover:border-project/40 hover:bg-[var(--lg-overlay-medium)] hover:shadow-[0_12px_32px_rgba(0,0,0,0.12),0_4px_12px_color-mix(in_srgb,_var(--lg-primary)_10%,_transparent)]'
      }`}
      style={{ ['--i' as string]: index }}
    >
      {ripples.map((r) => (
        <span
          key={r.id}
          className="card-ripple"
          style={{ left: r.x, top: r.y, width: r.size, height: r.size }}
        />
      ))}

      {activo && (
        <span
          className="animate-check-pop absolute right-2 top-2 flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-bold text-black"
          style={{ backgroundColor: PLANTILLA_ACCENT, color: 'var(--lg-on-primary)', boxShadow: '0 0 12px color-mix(in srgb, var(--lg-primary) 60%, transparent)' }}
        >
          ✓
        </span>
      )}

      {/* Badge de disponibilidad */}
      <span
        className={`absolute left-2 top-2 flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide ${
          disponible ? 'text-emerald-500' : 'text-[var(--lg-on-surface-variant)]'
        }`}
        style={{
          background: disponible ? 'rgba(16,185,129,0.10)' : 'var(--lg-overlay-medium)',
          border: `1px solid ${disponible ? 'rgba(16,185,129,0.30)' : 'var(--lg-overlay-border)'}`,
        }}
      >
        <span
          className={`h-1 w-1 rounded-full ${disponible ? 'animate-pulse-dot bg-emerald-500' : 'bg-[var(--lg-on-surface-variant)]'}`}
        />
        {disponible ? 'Disponible' : 'Pronto'}
      </span>

      <span
        className="flex h-11 w-11 items-center justify-center rounded-full transition-transform duration-300 ease-out group-hover:scale-110"
        style={{
          background: `linear-gradient(145deg, ${agente.color}30, rgba(255,255,255,0.06))`,
          color: agente.color,
          border: `1px solid ${agente.color}55`,
        }}
      >
        <span className="material-symbols-outlined">{agente.icono}</span>
      </span>
      <span
        className={`text-[13px] leading-tight ${
          activo
            ? 'font-bold text-[var(--lg-on-surface)]'
            : 'font-medium text-[var(--lg-on-surface-variant)] group-hover:text-[var(--lg-on-surface)]'
        }`}
      >
        {agente.nombre}
      </span>

      {/* Tooltip con descripción */}
      <span
        className="pointer-events-none absolute bottom-full left-1/2 z-20 mb-2 w-max max-w-[180px] -translate-x-1/2 translate-y-1 rounded-lg border border-[var(--lg-overlay-border)] bg-[var(--lg-surface-container)] px-2.5 py-1.5 text-[11px] text-[var(--lg-on-surface)] opacity-0 shadow-lg transition-all duration-200 ease-out group-hover:translate-y-0 group-hover:opacity-100"
      >
        {agente.descripcion}
      </span>
    </button>
  );
}

function FichasTabContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { usuario } = useAuth();
  // El proyecto ya no lo elige el monitorista (ver resolverProyectoPorDefecto):
  // se resuelve solo, en silencio, para poder armar la URL del formulario.
  // Si el proyectoId ya viene en la URL no hay nada que resolver, así que el
  // estado arranca directamente en "listo" en vez de apagar la carga desde un
  // efecto (eso provocaba un render intermedio con el botón deshabilitado).
  const [cargandoProyecto, setCargandoProyecto] = useState(() => !searchParams.get('proyectoId'));
  const [proyectoId, setProyectoId] = useState(() => searchParams.get('proyectoId') ?? '');
  const [errorProyecto, setErrorProyecto] = useState<string | null>(null);
  const [agenteId, setAgenteId] = useState('');
  const [busqueda, setBusqueda] = useState('');
  const [mostrarCondiciones, setMostrarCondiciones] = useState(false);
  // Condiciones ambientales ya confirmadas hoy (ver leerCondicionesHoy):
  // null hasta la primera vez que se elige un agente en el día.
  const [condicionesHoy, setCondicionesHoy] = useState<CondicionesAmbientales | null>(null);
  // Agente que disparó el modal (para saber a dónde navegar al confirmar). Si
  // el modal se abrió desde el botón "Editar" en vez de un agente, queda null
  // y confirmar solo actualiza las condiciones guardadas, sin navegar.
  const [agentePendiente, setAgentePendiente] = useState<AgentePlantillaExcel | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  /** HT-43-T04: agentes con formulario diseñado activos en el espacio. */
  const [disenados, setDisenados] = useState<AgentePlantillaExcel[]>([]);
  const catalogo = useMemo(() => [...AGENTES_PLANTILLA_EXCEL, ...disenados], [disenados]);

  useEffect(() => {
    let vigente = true;
    void (async () => {
      try {
        const lista = await apiFetch<
          { id: string; nombre: string; descripcion: string | null; formularioDisenado?: boolean }[]
        >('/monitoreo/agentes');
        if (!vigente) return;
        setDisenados(
          lista
            .filter((a) => a.formularioDisenado)
            .map((a) => ({
              id: `${PREFIJO_DISENADO}${a.id}`,
              nombre: a.nombre,
              icono: 'dynamic_form',
              color: '#a16207',
              descripcion: a.descripcion ?? 'Formulario diseñado en el editor de agentes',
            })),
        );
      } catch {
        // Sin conexión o sin permiso: quedan solo los agentes de siempre.
      }
    })();
    return () => {
      vigente = false;
    };
  }, []);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const usuarioId = usuario?.id;
  // Usuario cuyas condiciones ya se leyeron de localStorage. Sin usuario
  // todavía (useAuth resuelve la sesión de forma asíncrona) no hay a nombre de
  // quién leer, así que `condicionesHoy` se queda en null hasta que llegue.
  // Es un ajuste durante el render y no un useEffect a propósito: el efecto
  // provocaba un render en cascada (react-hooks/set-state-in-effect).
  const [usuarioCondicionesLeidas, setUsuarioCondicionesLeidas] = useState<string | null>(null);
  if (usuarioId && usuarioId !== usuarioCondicionesLeidas) {
    setUsuarioCondicionesLeidas(usuarioId);
    setCondicionesHoy(leerCondicionesHoy(usuarioId));
  }

  const mostrarToast = (mensaje: string) => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast(mensaje);
    toastTimer.current = setTimeout(() => setToast(null), 2600);
  };

  useEffect(() => {
    return () => {
      if (toastTimer.current) clearTimeout(toastTimer.current);
    };
  }, []);

  useEffect(() => {
    // Si ya llegó un proyectoId por la URL (p. ej. al volver de un formulario),
    // no hace falta resolver nada de nuevo.
    if (proyectoId) return;
    let activo = true;
    void (async () => {
      try {
        const id = await resolverProyectoPorDefecto();
        if (activo) setProyectoId(id);
      } catch (e) {
        if (activo) setErrorProyecto(e instanceof Error ? e.message : 'No se pudo preparar el proyecto del espacio.');
      } finally {
        if (activo) setCargandoProyecto(false);
      }
    })();
    return () => {
      activo = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const agenteSeleccionado = useMemo<AgentePlantillaExcel | undefined>(
    () => catalogo.find((a) => a.id === agenteId),
    [agenteId, catalogo],
  );

  const q = busqueda.trim().toLowerCase();
  const agentesFiltrados = useMemo(
    () =>
      q
        ? catalogo.filter(
            (a) => a.nombre.toLowerCase().includes(q) || a.descripcion.toLowerCase().includes(q),
          )
        : catalogo,
    [q, catalogo],
  );

  const irAFormulario = (agente: AgentePlantillaExcel, condiciones?: CondicionesAmbientales) => {
    const params = new URLSearchParams({ proyectoId });
    if (condiciones) {
      if (condiciones.fecha) params.set('caFecha', condiciones.fecha);
      if (condiciones.temperatura) params.set('caTemperatura', condiciones.temperatura);
      if (condiciones.presion) params.set('caPresion', condiciones.presion);
      if (condiciones.humedad) params.set('caHumedad', condiciones.humedad);
      if (condiciones.clima) params.set('caClima', condiciones.clima);
      if (condiciones.supervisorCeneris) params.set('caSupervisorCeneris', condiciones.supervisorCeneris);
    }
    if (esDisenado(agente.id)) {
      // Ficha única: las condiciones viajan igual por la URL; usa la fecha.
      const ruta = rutaFichaDinamica({ agenteId: agente.id.slice(PREFIJO_DISENADO.length), proyectoId });
      params.delete('proyectoId');
      router.push(enEspacio(`${ruta}&${params.toString()}`));
      return;
    }
    router.push(enEspacio(`/campo/${agente.id}?${params.toString()}`));
  };

  // Los agentes disponibles van directo a la ficha con un solo clic. La
  // primera vez del día piden condiciones ambientales (modal); de ahí en
  // adelante reutilizan las ya guardadas (condicionesHoy) y no vuelven a
  // preguntar. Los que aún están en construcción solo se marcan como
  // seleccionados, para mostrar el aviso de "Pronto" — no hay a dónde navegar.
  const seleccionarAgente = (agente: AgentePlantillaExcel) => {
    if (estaDisponible(agente.id)) {
      setAgenteId(agente.id);
      if (cargandoProyecto || !proyectoId) {
        mostrarToast(errorProyecto ?? 'Preparando el proyecto, intenta de nuevo en un momento…');
        return;
      }
      if (condicionesHoy) {
        irAFormulario(agente, condicionesHoy);
      } else {
        setAgentePendiente(agente);
        setMostrarCondiciones(true);
      }
      return;
    }
    const activo = agente.id === agenteId;
    setAgenteId(activo ? '' : agente.id);
    if (!activo) mostrarToast(`Agente seleccionado: ${agente.nombre}`);
  };

  // Las condiciones ambientales son el paso previo de TODA ficha de campo, sin
  // excepciones (pedido del cliente): se toman una vez al día y viajan por
  // query string hacia el formulario del agente, que prellena con ellas sus
  // propios campos (temperatura/presión/humedad/clima, fecha de monitoreo y
  // supervisor responsable). Ningún agente habilitado las descarta.
  const abrirEditarCondiciones = () => {
    setAgentePendiente(null);
    setMostrarCondiciones(true);
  };

  return (
    <div className="mx-auto w-full max-w-4xl flex flex-col gap-8">

          {/* Toast de selección */}
          {toast && (
            <div className="fixed right-6 top-24 z-50 animate-toast-in rounded-xl border px-4 py-3 text-sm font-medium text-[var(--lg-on-surface)] shadow-[0_12px_32px_rgba(0,0,0,0.18)]"
              style={{ borderColor: 'color-mix(in srgb, var(--lg-primary) 45%, transparent)', background: 'var(--lg-surface-container)' }}
            >
              <span className="mr-2 inline-flex h-4 w-4 items-center justify-center rounded-full text-[10px] font-bold text-black" style={{ background: PLANTILLA_ACCENT, color: 'var(--lg-on-primary)' }}>✓</span>
              {toast}
            </div>
          )}

          {/* Hero */}
          <div className="flex items-start gap-4">
            <div
              className="w-14 h-14 rounded-2xl flex items-center justify-center shrink-0 animate-fade-in"
              style={{
                border: `1px solid color-mix(in srgb, var(--lg-primary) 45%, transparent)`,
                color: PLANTILLA_ACCENT,
                boxShadow: `0 0 24px color-mix(in srgb, var(--lg-primary) 25%, transparent)`,
                background: 'color-mix(in srgb, var(--lg-primary) 6%, transparent)',
              }}
            >
              <IconClipboardPlus size={26} />
            </div>
            <div className="animate-title-in flex-1 min-w-0">
              <div className="flex items-center gap-3 flex-wrap">
                <h1 className="text-2xl md:text-3xl font-semibold text-[var(--lg-on-surface)] leading-tight">
                  Nueva ficha de campo
                </h1>
                <EstadoConexionBadge />
              </div>
              <p className="text-sm text-[var(--lg-on-surface-variant)] mt-1">
                Seleccione el agente de higiene a monitorear
              </p>
            </div>
          </div>

          {errorProyecto && (
            <div className="rounded-xl border border-red-400/40 bg-red-400/10 px-4 py-3 text-sm text-red-300">
              {errorProyecto}
            </div>
          )}

          {/* Condiciones ambientales del día — se piden una sola vez, al
              elegir el primer agente, y de ahí en adelante solo se actualizan
              desde aquí en vez de volver a preguntarse por cada cadena. El
              botón está siempre visible: también sirve para fijarlas de una
              vez sin tener que elegir un agente primero. */}
          <section className="glass-card rounded-2xl p-5 flex items-center justify-between gap-4 flex-wrap animate-fade-in-up">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--lg-on-surface-variant)]">
                Condiciones ambientales
              </p>
              {condicionesHoy ? (
                <p className="text-sm text-[var(--lg-on-surface)] mt-1">
                  {condicionesHoy.temperatura ? `${condicionesHoy.temperatura}°C` : '—'}
                  {' · '}
                  {condicionesHoy.presion ? `${condicionesHoy.presion} hPa` : '—'}
                  {' · '}
                  {condicionesHoy.humedad ? `${condicionesHoy.humedad}%` : '—'}
                  {' · '}
                  {condicionesHoy.clima || '—'}
                  {' · '}
                  {condicionesHoy.supervisorCeneris || 'Sin supervisor'}
                </p>
              ) : (
                <p className="text-[13px] text-[var(--lg-on-surface-variant)] mt-1">
                  Se piden al elegir el primer agente de hoy y se reutilizan en el resto de cadenas del día.
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={abrirEditarCondiciones}
              className="flex shrink-0 items-center gap-1.5 rounded-xl border border-[var(--lg-overlay-border-strong)] px-4 h-10 text-sm font-semibold text-[var(--lg-on-surface)] transition-colors hover:bg-[var(--lg-overlay-soft)]"
            >
              <IconPencil size={16} />
              Actualizar condiciones ambientales
            </button>
          </section>

          {/* Agentes de higiene */}
          <section className="glass-card rounded-2xl p-6 animate-fade-in-up">
            <div className="flex items-center justify-between gap-4 mb-5 flex-wrap">
              <div>
                <h2 className="text-base font-semibold text-[var(--lg-on-surface)]">Agente de higiene</h2>
                <p className="text-[11px] text-[var(--lg-on-surface-variant)] mt-0.5">
                  {agenteSeleccionado
                    ? agenteSeleccionado.nombre
                    : `${AGENTES_PLANTILLA_HABILITADOS.size + disenados.length} de ${catalogo.length} agentes con formulario disponible`}
                </p>
              </div>

              {/* Buscador con expansión al enfocar */}
              <div className="relative">
                <IconSearch
                  size={15}
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--lg-on-surface-variant)]"
                />
                <input
                  value={busqueda}
                  onChange={(e) => setBusqueda(e.target.value)}
                  placeholder="Buscar agente..."
                  className="h-10 w-44 rounded-xl border border-[var(--lg-overlay-border)] bg-[var(--lg-surface-container)] pl-9 pr-8 text-[13px] text-[var(--lg-on-surface)] outline-none transition-all duration-300 ease-out placeholder:text-[var(--lg-on-surface-variant)] focus:w-64 focus:border-project/60 focus:shadow-[0_0_0_3px_color-mix(in_srgb,_var(--lg-primary)_12%,_transparent)]"
                />
                {busqueda && (
                  <button
                    type="button"
                    onClick={() => setBusqueda('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--lg-on-surface-variant)] hover:text-[var(--lg-on-surface)] transition-colors"
                    aria-label="Limpiar búsqueda"
                  >
                    <IconX size={14} />
                  </button>
                )}
              </div>
            </div>

            {agentesFiltrados.length === 0 ? (
              <div className="animate-fade-in rounded-xl border border-dashed border-[var(--lg-overlay-border-strong)] bg-[var(--lg-overlay-soft)] px-4 py-6 text-center text-sm text-[var(--lg-on-surface-variant)]">
                Ningún agente coincide con &ldquo;{busqueda}&rdquo;.
              </div>
            ) : (
              <div key={q} className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
                {agentesFiltrados.map((agente, index) => (
                  <AgenteCard
                    key={agente.id}
                    agente={agente}
                    index={index}
                    activo={agente.id === agenteId}
                    onToggle={() => seleccionarAgente(agente)}
                  />
                ))}
              </div>
            )}
          </section>

          {/* Agentes disponibles van directo a condiciones ambientales al hacer
              clic (ver seleccionarAgente) — esta sección solo avisa cuando el
              agente elegido todavía está en construcción. */}
          {agenteSeleccionado && !estaDisponible(agenteSeleccionado.id) && (
            <section key={agenteSeleccionado.id} className="glass-card rounded-2xl p-6 flex items-start gap-4 animate-slide-up-fade">
              <span
                className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
                style={{
                  backgroundColor: `${agenteSeleccionado.color}22`,
                  color: agenteSeleccionado.color,
                  border: `1px solid ${agenteSeleccionado.color}55`,
                }}
              >
                <span className="material-symbols-outlined">{agenteSeleccionado.icono}</span>
              </span>
              <div>
                <p className="text-sm font-medium text-[var(--lg-on-surface)]">
                  Ficha de {agenteSeleccionado.nombre}
                </p>
                <p className="text-[13px] text-[var(--lg-on-surface-variant)] mt-1">
                  El formulario de campo de este agente está en construcción. Se habilitará próximamente, iterando agente por agente.
                </p>
              </div>
            </section>
          )}

          <CondicionesAmbientalesModal
            abierto={mostrarCondiciones}
            agenteNombre={agentePendiente?.nombre ?? 'Condiciones ambientales del día'}
            valoresIniciales={agentePendiente ? null : condicionesHoy}
            onCancelar={() => {
              setMostrarCondiciones(false);
              setAgentePendiente(null);
            }}
            onConfirmar={(datos) => {
              setMostrarCondiciones(false);
              setCondicionesHoy(datos);
              if (usuarioId) guardarCondicionesHoy(usuarioId, datos);
              if (agentePendiente) irAFormulario(agentePendiente, datos);
              setAgentePendiente(null);
            }}
          />
    </div>
  );
}

/** Contenido de la sub-vista activa dentro de Seguimiento o Revisión. */
function VistaCadenasContent({ vista }: { vista: VistaCadenas }) {
  switch (vista) {
    case 'borradores':
      return <CadenasEnProcesoPanel modo="borradores" />;
    case 'por-completar':
      return <CadenasEnProcesoPanel modo="por-completar" />;
    case 'revisadas':
      return <CadenasRevisadasPanel />;
    case 'sincronizacion':
      return <SincronizacionPanel />;
    case 'pendientes':
      return <RevisionPanel vista="pendientes" />;
    case 'aprobadas':
      return <RevisionPanel vista="aprobadas" />;
    case 'informes':
      return <InformesTabContent />;
  }
}

function NuevaFichaContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { usuario } = useAuth();
  const espacio = useEspacioActivo();
  const tabParam = searchParams.get('tab');
  const tab = fichasCampoTabFromSearchParams(tabParam);
  const vistaSolicitada = vistaCadenasFromSearchParams(tab, tabParam, searchParams.get('vista'));

  const capturaHabilitada = rutaVisibleParaTenant(espacio, '/campo');
  const tabPermitido = !usuario || tabsVisiblesParaRol(usuario.rol?.nombre, usuario.hibrido, capturaHabilitada).includes(tab);
  const vistasPermitidas = vistasVisiblesParaRol(tab, usuario?.rol?.nombre, usuario?.hibrido, rutaVisibleParaTenant(espacio, '/informes'));
  // Si el rol no alcanza la sub-vista pedida (p. ej. gabinete entrando por URL
  // a ?vista=sincronizacion), cae a la primera que sí tiene en vez de quedar en
  // blanco.
  const vista =
    vistaSolicitada && vistasPermitidas.some((v) => v.id === vistaSolicitada)
      ? vistaSolicitada
      : (vistasPermitidas[0]?.id ?? null);

  // Si el rol no tiene esta pestaña habilitada (p. ej. un monitorista llegó
  // por URL directa a ?tab=revision, o un gabinetista a ?tab=fichas), lo
  // mandamos a la primera pestaña que sí tiene — nunca a la URL sin `tab`,
  // que por defecto resuelve a "fichas" (`fichasCampoTabFromSearchParams`) y
  // volvería a rebotar en bucle para un rol que no incluye esa pestaña.
  useEffect(() => {
    if (!espacio.resuelta || tabPermitido) return;
    const primeraPermitida = tabsVisiblesParaRol(usuario?.rol?.nombre, usuario?.hibrido, capturaHabilitada)[0];
    router.replace(primeraPermitida ? enEspacio(`/cadenas?tab=${primeraPermitida}`) : enEspacio('/cadenas'));
  }, [tabPermitido, router, usuario, capturaHabilitada, espacio.resuelta]);

  /** Cambiar de sub-vista no ensucia el historial: es navegación lateral. */
  const irAVista = (v: VistaCadenas) => {
    const params = new URLSearchParams(searchParams.toString());
    params.set('tab', tab);
    params.set('vista', v);
    router.replace(enEspacio(`/cadenas?${params.toString()}`), { scroll: false });
  };

  return (
    <div className="mx-auto w-full max-w-6xl flex flex-col gap-6">
      <FichasCampoTabsNav active={tab} vista={vista} onVista={irAVista} />
      {capturaHabilitada && (usuario?.rol?.nombre === ROL_ADMINISTRADOR || usuario?.rol?.nombre === ROL_OWNER) && (
        <Link href={enEspacio('/campo/plantillas-pdf')} className="self-end rounded-lg border px-3 py-1.5 text-sm font-semibold text-project">
          Plantillas de extracción PDF
        </Link>
      )}
      {capturaHabilitada && usuario?.rol?.nombre === ROL_SUPERVISOR && (
        <Link href={enEspacio('/campo/conflictos')} className="self-end rounded-lg border px-3 py-1.5 text-sm font-semibold text-project">
          Conflictos de sincronización
        </Link>
      )}
      {/* La `key` remonta el panel al cambiar de vista, para que cada uno
          arranque con su propia carga en limpio. */}
      {tabPermitido && vista && (
        <div key={vista}>
          <VistaCadenasContent vista={vista} />
        </div>
      )}
      {tabPermitido && !vista && tab === 'fichas' && <FichasTabContent />}
    </div>
  );
}

export default function NuevaFichaPage() {
  return (
    <Suspense fallback={<div className="mx-auto w-full max-w-6xl h-24 rounded-2xl animate-pulse" style={{ background: 'var(--lg-skeleton)' }} />}>
      <NuevaFichaContent />
    </Suspense>
  );
}
