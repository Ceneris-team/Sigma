'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  IconAlertTriangle,
  IconExternalLink,
  IconLoader2,
  IconPencil,
  IconSearch,
  IconSend,
  IconMessage2Exclamation,
  IconClipboardCheck,
  IconX,
  IconUserCheck,
  IconChevronLeft,
  IconEdit,
  IconUsers,
} from '@tabler/icons-react';
import { apiFetch, getErrorMessage } from '@/lib/api';
import { urlFichaCampoPdf } from '@/lib/ficha-campo-pdf';
import { CampoInformesTabs } from '@/components/campo/CampoInformesTabs';
import { getAgentVisual } from '@/components/campo/agentIcons';
import { useAuth } from '@/modules/auth/hooks/useAuth';
import { authService } from '@/modules/auth/services/auth.service';

interface FichaObservada {
  id: string;
  proyectoId: string;
  agenteId: string;
  estado: string;
  fechaCampo: string;
  horaInicio: string | null;
  horaFin: string | null;
  dniEvaluado: string | null;
  nombreEvaluado: string | null;
  puestoEvaluado: string | null;
  areaEvaluado: string | null;
  puntoMonitoreo: string | null;
  codigoCadena: string | null;
  updatedAt: string;
  agenteNombre: string;
  proyectoNombre: string;
  proyectoCodigo: string | null;
  creadoPor: string | null;
  nombreMonitorista: string | null;
  ultimaObservacion: string | null;
  observadaEn: string | null;
  revisorNombre: string | null;
  editadaTrasObservacion: boolean;
}

interface MonitoristaConObservadas {
  usuarioId: string;
  personalId: string | null;
  nombreCompleto: string;
  nombres: string | null;
  apellidos: string | null;
  dni: string | null;
  totalObservadas: number;
  editadas: number;
  fichas: FichaObservada[];
}

interface MonitoristasResponse {
  totalMonitoristas: number;
  totalObservadas: number;
  totalEditadas: number;
  monitoristas: MonitoristaConObservadas[];
}

const AGENTE_A_RUTA: Record<string, string> = {
  Dosimetría: 'dosimetria',
  Sonometría: 'sonometria',
  Sílice: 'silice',
  'Partículas Respirables': 'particulas-respirables',
  'Partículas Inhalables': 'particulas-inhalables',
  'Humos Metálicos': 'humos-metalicos',
  Gases: 'gases',
  COV: 'gases',
  Biológicos: 'biologicos',
  'Estrés Térmico por Calor': 'estres-termico-calor',
  'Estrés Térmico por Frío': 'estres-termico-frio',
  'F. Disergonómicos': 'factores-disergonomicos',
  'F. Psicosociales': 'factores-psicosociales',
  Iluminación: 'iluminacion',
  'Radiación UV': 'radiacion-uv',
  'Vibración Mano Brazo': 'vibracion-mano-brazo',
  'Vibración Cuerpo Completo': 'vibracion-cuerpo-completo',
  'Uso de Pantallas': 'uso-pantallas',
};

function rutaEdicion(f: FichaObservada): string {
  const slug = AGENTE_A_RUTA[f.agenteNombre] ?? 'dosimetria';
  const params = new URLSearchParams();
  params.set('proyecto_id', f.proyectoId);
  params.set('ficha_id', f.id);
  return `/campo/${slug}?${params}`;
}

function fmtFechaHora(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('es-PE', { dateStyle: 'medium', timeStyle: 'short' });
}

function nombreTrabajador(f: FichaObservada): string {
  return f.nombreEvaluado || f.puntoMonitoreo || 'Sin nombre';
}

function iniciales(nombre: string): string {
  return nombre
    .split(/[\s,]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('') || 'M';
}

/* ═══════════════════════════════════════════════════════════════════════════
   Tarjeta de una ficha observada (reutilizable en vista de monitorista y en
   drill-down de líder)
   ═══════════════════════════════════════════════════════════════════════════ */

function FichaObservadaCard({
  ficha,
  index,
  onCorregir,
  onReenviar,
  reenviando,
  permitirAcciones,
}: {
  ficha: FichaObservada;
  index: number;
  onCorregir: () => void;
  onReenviar: () => void;
  reenviando: boolean;
  /** El líder ve las fichas de otros: solo consulta, no puede corregir/reenviar. */
  permitirAcciones: boolean;
}) {
  const { Icon, color } = getAgentVisual(ficha.agenteNombre, index);
  return (
    <div
      style={{ ['--i' as string]: index }}
      className="animate-agent-card-in flex flex-col rounded-2xl border border-amber-200/70 dark:border-amber-500/25 bg-white dark:bg-[#0e1c2f] overflow-hidden shadow-[0_1px_3px_rgba(15,23,42,0.05)] transition-all duration-200 hover:shadow-[0_10px_28px_rgba(217,119,6,0.12)]"
    >
      <div className="flex items-center gap-3 px-4 pt-4 pb-3">
        <span
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
          style={{ background: `linear-gradient(145deg, ${color}, ${color}cc)`, boxShadow: `0 5px 14px ${color}40` }}
        >
          <span className="h-5 w-5 [&>svg]:h-5 [&>svg]:w-5">
            <Icon />
          </span>
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[13.5px] font-semibold text-[#0B2341] dark:text-white truncate">
            {nombreTrabajador(ficha)}
            {ficha.dniEvaluado ? <span className="text-gray-400 font-normal"> · {ficha.dniEvaluado}</span> : null}
          </p>
          <p className="text-[11px] text-gray-500 dark:text-[#7a9ab5] truncate">
            {ficha.agenteNombre} · {ficha.proyectoCodigo ? `${ficha.proyectoCodigo} ` : ''}
            {ficha.proyectoNombre}
          </p>
        </div>
        <div className="flex flex-col items-end gap-1 shrink-0">
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-400 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide">
            <span className="h-1.5 w-1.5 rounded-full bg-amber-500 animate-pulse-dot" />
            Observada
          </span>
          {ficha.editadaTrasObservacion && (
            <span
              className="inline-flex items-center gap-1 rounded-full bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-400 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wide"
              title="El monitorista ya editó la ficha, aún no la reenvía"
            >
              <IconEdit size={10} />
              Editada
            </span>
          )}
        </div>
      </div>

      <div className="mx-4 mb-3 rounded-xl border-l-[3px] border-amber-400 bg-amber-50/70 dark:bg-amber-950/20 px-3.5 py-2.5">
        <p className="flex items-center gap-1.5 text-[10.5px] font-semibold text-amber-700 dark:text-amber-400 uppercase tracking-wide mb-1">
          <IconPencil size={12} />
          Observación {ficha.revisorNombre ? `de ${ficha.revisorNombre}` : 'del líder'}
        </p>
        <p className="text-[12.5px] text-gray-700 dark:text-[#c3d4e0] leading-snug whitespace-pre-line">
          {ficha.ultimaObservacion || 'Sin comentario registrado.'}
        </p>
        {ficha.observadaEn && (
          <p className="text-[10px] text-gray-400 dark:text-[#3d5a72] mt-1.5">{fmtFechaHora(ficha.observadaEn)}</p>
        )}
      </div>

      <div className="mt-auto flex items-center gap-2 border-t border-gray-100 dark:border-white/[0.06] px-4 py-3">
        {permitirAcciones && (
          <button
            type="button"
            onClick={onCorregir}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#185FA5] text-white text-[11.5px] font-semibold shadow-sm hover:bg-[#134a82] hover:shadow-[0_4px_12px_rgba(24,95,165,0.25)] transition-all"
          >
            <IconPencil size={13} />
            Corregir ficha
          </button>
        )}
        <a
          href={urlFichaCampoPdf(ficha.id)}
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-gray-200 dark:border-white/[0.08] text-[11.5px] font-medium text-gray-600 dark:text-[#8ab4cc] hover:bg-gray-50 dark:hover:bg-[#1a3a5c] transition-colors"
        >
          <IconExternalLink size={13} />
          Ver PDF
        </a>
        {permitirAcciones && (
          <button
            type="button"
            onClick={onReenviar}
            disabled={reenviando}
            className="ml-auto flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-[11.5px] font-semibold shadow-sm hover:bg-emerald-700 hover:shadow-[0_4px_12px_rgba(5,150,105,0.25)] transition-all disabled:opacity-50"
            title="Enviar de nuevo a revisión tras corregir"
          >
            {reenviando ? <IconLoader2 size={13} className="animate-spin" /> : <IconSend size={13} />}
            Reenviar
          </button>
        )}
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════════════════
   Headers de la página
   ═══════════════════════════════════════════════════════════════════════════ */

function HeaderMonitorista({ nombreUsuario }: { nombreUsuario: string }) {
  return (
    <div className="flex items-start gap-3.5 animate-fade-in">
      <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-amber-500/10 border border-amber-400/40 text-amber-600 dark:text-amber-400">
        <IconMessage2Exclamation size={24} />
      </div>
      <div>
        <h1 className="text-xl font-bold text-[#0B2341] dark:text-white leading-tight">
          {nombreUsuario ? `${nombreUsuario} — Mis fichas observadas` : 'Mis fichas observadas'}
        </h1>
        <p className="text-[12.5px] text-gray-500 dark:text-[#7a9ab5] mt-0.5">
          El líder de proyecto devolvió estas fichas con observaciones. Corrige lo indicado y vuelve a enviarlas a revisión.
        </p>
      </div>
    </div>
  );
}

function HeaderLider() {
  return (
    <div className="flex items-start gap-3.5 animate-fade-in">
      <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#185FA5]/10 border border-[#185FA5]/40 text-[#185FA5] dark:text-[#5a9fd4]">
        <IconUsers size={24} />
      </div>
      <div>
        <h1 className="text-xl font-bold text-[#0B2341] dark:text-white leading-tight">
          Fichas observadas por monitorista
        </h1>
        <p className="text-[12.5px] text-gray-500 dark:text-[#7a9ab5] mt-0.5">
          Panorama del equipo: cada tarjeta muestra las fichas que ese monitorista debe corregir y reenviar.
        </p>
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════════════════
   Tarjeta de monitorista (vista del líder)
   ═══════════════════════════════════════════════════════════════════════════ */

type EstadoMonitorista = 'azul' | 'naranja' | 'amarillo' | 'verde';

/**
 * Estado agregado del monitorista según sus fichas observadas:
 * - verde: no tiene ninguna ficha observada pendiente (al día / ya reenvió todo).
 * - naranja: tiene al menos una ficha observada sin editar todavía.
 * - amarillo: ya editó todas las pendientes pero aún no reenvía ninguna.
 * - azul: color por defecto, no debería alcanzarse con los datos actuales.
 */
function estadoMonitorista(mon: MonitoristaConObservadas): EstadoMonitorista {
  if (mon.totalObservadas === 0) return 'verde';
  if (mon.editadas < mon.totalObservadas) return 'naranja';
  if (mon.editadas === mon.totalObservadas) return 'amarillo';
  return 'azul';
}

const ESTILOS_ESTADO: Record<
  EstadoMonitorista,
  { bgColor: string; badge: string; badgeText: string; texto: string }
> = {
  azul: {
    bgColor: '#EF4444',
    badge: 'bg-[#EF4444]',
    badgeText: 'text-[#EF4444] dark:text-[#f87171]',
    texto: 'Sin novedades',
  },
  naranja: {
    bgColor: '#F59E0B',
    badge: 'bg-[#F59E0B]',
    badgeText: 'text-[#b45309] dark:text-[#fbbf24]',
    texto: 'Por corregir',
  },
  amarillo: {
    bgColor: '#3B82F6',
    badge: 'bg-[#3B82F6]',
    badgeText: 'text-[#3B82F6] dark:text-[#60a5fa]',
    texto: 'Editada, sin reenviar',
  },
  verde: {
    bgColor: '#22C55E',
    badge: 'bg-[#22C55E]',
    badgeText: 'text-[#15803d] dark:text-[#4ade80]',
    texto: 'Al día',
  },
};

function MonitoristaIconSvg({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
    >
      {/* Head */}
      <circle cx="32" cy="18" r="8" stroke="currentColor" strokeWidth="3.5" fill="none" />
      {/* Right arcs */}
      <path d="M44 14a10 10 0 0 1 0 16" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" />
      <path d="M50 10a16 16 0 0 1 0 24" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" />
      {/* Left arcs */}
      <path d="M20 14a10 10 0 0 0 0 16" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" />
      <path d="M14 10a16 16 0 0 0 0 24" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" />
      {/* Body */}
      <path d="M22 54v-4a10 10 0 0 1 20 0v4" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function MonitoristaCard({
  mon,
  index,
  onAbrir,
}: {
  mon: MonitoristaConObservadas;
  index: number;
  onAbrir: () => void;
}) {
  const estado = estadoMonitorista(mon);
  const s = ESTILOS_ESTADO[estado];
  return (
    <button
      type="button"
      onClick={onAbrir}
      style={{ ['--i' as string]: index }}
      className="group animate-agent-card-in relative flex aspect-square flex-col overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0e1a2b] text-center transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_10px_28px_rgba(15,23,42,0.14)]"
    >
      <span
        className="flex flex-1 w-full items-center justify-center rounded-t-2xl transition-colors duration-200"
        style={{ background: `linear-gradient(145deg, ${s.bgColor}, ${s.bgColor}dd)` }}
      >
        <MonitoristaIconSvg className="h-[65%] w-[65%] text-white drop-shadow-sm" />
      </span>

      <span className="flex w-full flex-col items-center gap-1.5 border-t border-slate-100 dark:border-slate-800 px-2 py-2.5">
        <p className="text-[12.5px] font-semibold text-[#0B2341] dark:text-white leading-tight line-clamp-2">
          {mon.nombreCompleto || 'Monitorista'}
        </p>

        <span className={`inline-flex items-center gap-1.5 rounded-full bg-slate-50 dark:bg-black/25 px-2.5 py-1 text-[10.5px] font-bold ${s.badgeText}`}>
          <span className={`h-1.5 w-1.5 rounded-full ${s.badge}`} />
          {estado === 'verde' ? s.texto : `${mon.totalObservadas} · ${s.texto}`}
        </span>
      </span>
    </button>
  );
}

/* ═══════════════════════════════════════════════════════════════════════════
   Página
   ═══════════════════════════════════════════════════════════════════════════ */

export default function ObservadasPage() {
  const router = useRouter();
  const { usuario } = useAuth();
  const nombreUsuario = usuario ? `${usuario.nombres ?? ''} ${usuario.apellidos ?? ''}`.trim() : '';

  // El flag `esLider` depende de localStorage (permisos): en SSR sale `null`,
  // en el cliente se resuelve tras montar. Renderizar directo provoca
  // hydration mismatch al elegir Header/vista distinta en cada fase.
  const [esLider, setEsLider] = useState<boolean | null>(null);
  useEffect(() => {
    // localStorage no existe en SSR; leer authService en un inicializador
    // perezoso provocaría hydration mismatch (mismo patrón que useAuth).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setEsLider(authService.tienePermiso('campo', 'fichas_revisar'));
  }, []);

  const [fichasPropias, setFichasPropias] = useState<FichaObservada[]>([]);
  const [equipo, setEquipo] = useState<MonitoristasResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busqueda, setBusqueda] = useState('');
  const [reenviandoId, setReenviandoId] = useState<string | null>(null);
  const [monitoristaAbierto, setMonitoristaAbierto] = useState<string | null>(null);

  useEffect(() => {
    if (esLider === null) return; // esperando a resolver el rol
    let cancelled = false;
    // Reset de loading al pivotar entre vista líder / vista monitorista.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLoading(true);
    const carga = esLider
      ? apiFetch<MonitoristasResponse>('/monitoreo/monitoristas-con-observadas').then((data) => {
          if (!cancelled) setEquipo(data);
        })
      : apiFetch<FichaObservada[]>('/monitoreo/fichas/observadas').then((data) => {
          if (!cancelled) setFichasPropias(Array.isArray(data) ? data : []);
        });
    carga
      .catch((e) => { if (!cancelled) setError(getErrorMessage(e, 'Error al cargar las fichas observadas')); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [esLider]);

  /* ── Búsqueda ─────────────────────────────────────────────────────── */

  const fichasFiltradasMonitorista = useMemo(() => {
    if (esLider !== false) return [];
    if (!busqueda.trim()) return fichasPropias;
    const q = busqueda.toLowerCase();
    return fichasPropias.filter(
      (f) =>
        nombreTrabajador(f).toLowerCase().includes(q) ||
        (f.dniEvaluado ?? '').includes(q) ||
        f.agenteNombre.toLowerCase().includes(q) ||
        f.proyectoNombre.toLowerCase().includes(q) ||
        (f.ultimaObservacion ?? '').toLowerCase().includes(q),
    );
  }, [esLider, fichasPropias, busqueda]);

  const monitoristasFiltrados = useMemo(() => {
    if (esLider !== true || !equipo) return [];
    const sinTokens = equipo.monitoristas.filter(
      (m) => !m.nombreCompleto.toLowerCase().includes('tokens'),
    );
    if (!busqueda.trim()) return sinTokens;
    const q = busqueda.toLowerCase();
    return sinTokens.filter(
      (m) =>
        m.nombreCompleto.toLowerCase().includes(q) ||
        (m.dni ?? '').includes(q),
    );
  }, [esLider, equipo, busqueda]);

  const monitoristaSel = useMemo(
    () => equipo?.monitoristas.find((m) => m.usuarioId === monitoristaAbierto) ?? null,
    [equipo, monitoristaAbierto],
  );

  /* ── Reenvío ──────────────────────────────────────────────────────── */

  const reenviar = async (f: FichaObservada) => {
    if (!window.confirm('¿Reenviar esta ficha a revisión? Confirma que ya aplicaste las correcciones solicitadas.')) return;
    setReenviandoId(f.id);
    try {
      await apiFetch(`/monitoreo/fichas/${f.id}/enviar-revision`, { method: 'PATCH' });
      setFichasPropias((prev) => prev.filter((x) => x.id !== f.id));
    } catch (e) {
      setError(getErrorMessage(e, 'Error al reenviar la ficha'));
    } finally {
      setReenviandoId(null);
    }
  };

  /* ── Render ───────────────────────────────────────────────────────── */

  return (
    <div className="max-w-5xl mx-auto px-4 py-6 space-y-5">
      <CampoInformesTabs />

      {esLider === null ? null : esLider ? <HeaderLider /> : <HeaderMonitorista nombreUsuario={nombreUsuario} />}

      {/* Chips resumen (solo líder) */}
      {esLider && equipo && !monitoristaSel && (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
          <div className="flex items-center gap-3 rounded-xl border border-[#185FA5]/20 bg-[#185FA5]/[0.06] dark:border-[#2f6ea8]/30 dark:bg-[#0e2438] px-3.5 py-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-white/70 dark:bg-black/25 text-[#185FA5] dark:text-[#5a9fd4]">
              <IconUsers size={18} stroke={1.9} />
            </span>
            <div>
              <p className="text-[18px] font-bold leading-none text-gray-800 dark:text-white tabular-nums">
                {equipo.totalMonitoristas}
              </p>
              <p className="text-[10.5px] font-medium text-gray-500 dark:text-[#7a9ab5] mt-0.5">
                Monitoristas
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3 rounded-xl border border-amber-200 bg-amber-50/70 dark:border-amber-500/25 dark:bg-amber-950/20 px-3.5 py-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-white/70 dark:bg-black/25 text-amber-600 dark:text-amber-400">
              <IconMessage2Exclamation size={18} stroke={1.9} />
            </span>
            <div>
              <p className="text-[18px] font-bold leading-none text-gray-800 dark:text-white tabular-nums">
                {equipo.totalObservadas}
              </p>
              <p className="text-[10.5px] font-medium text-gray-500 dark:text-[#7a9ab5] mt-0.5">
                Observadas pendientes
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3 rounded-xl border border-blue-200 bg-blue-50/70 dark:border-blue-500/25 dark:bg-blue-950/20 px-3.5 py-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-white/70 dark:bg-black/25 text-blue-600 dark:text-blue-400">
              <IconEdit size={18} stroke={1.9} />
            </span>
            <div>
              <p className="text-[18px] font-bold leading-none text-gray-800 dark:text-white tabular-nums">
                {equipo.totalEditadas}
              </p>
              <p className="text-[10.5px] font-medium text-gray-500 dark:text-[#7a9ab5] mt-0.5">
                Ya editadas, sin reenviar
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Buscador */}
      {!monitoristaSel && (
        <div className="relative">
          <IconSearch size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            placeholder={
              esLider
                ? 'Buscar monitorista por nombre o DNI...'
                : 'Buscar por trabajador, DNI, agente, proyecto o mensaje...'
            }
            className="w-full pl-9 pr-8 py-2 text-[12px] rounded-lg border border-black/[0.06] dark:border-white/[0.06] bg-white dark:bg-[#0e1c2f] text-gray-700 dark:text-gray-300 outline-none focus:ring-1 focus:ring-[#185FA5]/30"
          />
          {busqueda && (
            <button type="button" onClick={() => setBusqueda('')} className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600">
              <IconX size={14} />
            </button>
          )}
        </div>
      )}

      {error && (
        <div className="flex items-center gap-2 text-red-600 dark:text-red-400 text-xs bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-500/30 px-3 py-2 rounded-lg">
          <IconAlertTriangle size={15} />
          <span className="flex-1">{error}</span>
          <button type="button" onClick={() => setError('')} className="underline hover:no-underline">Cerrar</button>
        </div>
      )}

      {loading || esLider === null ? (
        <div className="flex justify-center py-16 text-gray-400">
          <IconLoader2 className="animate-spin mr-2" size={18} /> Cargando...
        </div>
      ) : esLider ? (
        /* ── Vista líder ───────────────────────────────────────────── */
        monitoristaSel ? (
          <div className="space-y-4 animate-fade-in">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setMonitoristaAbierto(null)}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-gray-200 dark:border-white/[0.08] text-gray-500 dark:text-[#7a9ab5] hover:bg-gray-50 dark:hover:bg-[#1a3a5c] hover:text-[#185FA5] transition-colors"
                aria-label="Volver al equipo"
              >
                <IconChevronLeft size={17} />
              </button>
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#185FA5] to-[#0B2341] text-white text-[13px] font-bold">
                {iniciales(monitoristaSel.nombreCompleto)}
              </span>
              <div className="min-w-0">
                <h2 className="text-[15px] font-bold text-[#0B2341] dark:text-white truncate">
                  {monitoristaSel.nombreCompleto}
                </h2>
                <p className="text-[11.5px] text-gray-500 dark:text-[#7a9ab5]">
                  {monitoristaSel.totalObservadas} ficha
                  {monitoristaSel.totalObservadas === 1 ? '' : 's'} observada
                  {monitoristaSel.totalObservadas === 1 ? '' : 's'} · {monitoristaSel.editadas} ya editada
                  {monitoristaSel.editadas === 1 ? '' : 's'}
                </p>
              </div>
            </div>
            {monitoristaSel.fichas.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-14 text-center animate-fade-in">
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500/10 border border-emerald-400/30 text-emerald-600 dark:text-emerald-400 mb-3">
                  <IconClipboardCheck size={26} />
                </div>
                <p className="text-[14px] font-medium text-gray-700 dark:text-[#8ab4cc]">Sin observadas pendientes</p>
                <p className="text-[12px] text-gray-400 dark:text-[#3d5a72] mt-1">
                  Este monitorista está al día con las correcciones.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {monitoristaSel.fichas.map((f, index) => (
                  <FichaObservadaCard
                    key={f.id}
                    ficha={f}
                    index={index}
                    onCorregir={() => router.push(rutaEdicion(f))}
                    onReenviar={() => void reenviar(f)}
                    reenviando={reenviandoId === f.id}
                    permitirAcciones={false}
                  />
                ))}
              </div>
            )}
          </div>
        ) : monitoristasFiltrados.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-center animate-fade-in">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#185FA5]/10 border border-[#185FA5]/25 text-[#185FA5] dark:text-[#5a9fd4] mb-3">
              <IconUserCheck size={26} />
            </div>
            <p className="text-[14px] font-medium text-gray-700 dark:text-[#8ab4cc]">
              {equipo && equipo.totalMonitoristas === 0
                ? 'No hay monitoristas asignados a tus proyectos'
                : 'Sin resultados para esa búsqueda'}
            </p>
            <p className="text-[12px] text-gray-400 dark:text-[#3d5a72] mt-1">
              {equipo && equipo.totalMonitoristas === 0
                ? 'Cuando se asigne un monitorista a un proyecto, aparecerá aquí.'
                : 'Prueba con otro nombre o DNI.'}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3">
            {monitoristasFiltrados.map((mon, index) => (
              <MonitoristaCard
                key={mon.usuarioId}
                mon={mon}
                index={index}
                onAbrir={() => setMonitoristaAbierto(mon.usuarioId)}
              />
            ))}
          </div>
        )
      ) : (
        /* ── Vista monitorista ─────────────────────────────────────── */
        fichasFiltradasMonitorista.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-center animate-fade-in">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500/10 border border-emerald-400/30 text-emerald-600 dark:text-emerald-400 mb-3">
              <IconClipboardCheck size={26} />
            </div>
            <p className="text-[14px] font-medium text-gray-700 dark:text-[#8ab4cc]">
              {fichasPropias.length === 0 ? 'No tienes fichas observadas' : 'Sin resultados para esa búsqueda'}
            </p>
            <p className="text-[12px] text-gray-400 dark:text-[#3d5a72] mt-1">
              {fichasPropias.length === 0
                ? 'Cuando el líder observe una de tus fichas, aparecerá aquí para que la corrijas.'
                : 'Prueba con otro término de búsqueda.'}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {fichasFiltradasMonitorista.map((f, index) => (
              <FichaObservadaCard
                key={f.id}
                ficha={f}
                index={index}
                onCorregir={() => router.push(rutaEdicion(f))}
                onReenviar={() => void reenviar(f)}
                reenviando={reenviandoId === f.id}
                permitirAcciones={true}
              />
            ))}
          </div>
        )
      )}
    </div>
  );
}
