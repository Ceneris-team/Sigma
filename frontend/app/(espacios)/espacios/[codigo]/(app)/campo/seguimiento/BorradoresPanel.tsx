'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  IconAlertTriangle,
  IconCircleCheck,
  IconChevronLeft,
  IconClipboardCheck,
  IconEdit,
  IconExternalLink,
  IconLoader2,
  IconPencil,
  IconSearch,
  IconSend,
  IconSignature,
  IconTrash,
  IconUser,
  IconUserCheck,
  IconUsers,
  IconX,
  IconFileText,
  IconClipboardList,
  IconInbox,
} from '@tabler/icons-react';
import { apiFetch, getErrorMessage } from '@/lib/api';
import { urlFichaCampoPdf } from '@/lib/ficha-campo-pdf';
import { getEstadoFichaBadge } from '@/modules/informes/ficha-estado.util';
import { ResumenBorradorModal } from './ResumenBorradorModal';
import { enEspacio } from '@/modules/espacios/useRutaEspacio';
import { rutaFichaDinamica } from '@/modules/campo/ficha-dinamica';
import { programaParam } from '@/lib/programa-activo';

// Este panel vive bajo (dashboard), que es el espacio de San Martín: el backend
// necesita el código explícito porque quien lo abre (líder, administrador,
// owner) no tiene programa propio y sin esto el grid mezcla monitoristas y
// fichas de Cerro Verde.

// Tarjeta sintética que el backend devuelve para agrupar las fichas que no se
// pueden atribuir a ningún monitorista (ver `SIN_MONITORISTA_ID` en
// monitoreo.service.ts). No es una persona: se pinta distinto y no cuenta en
// el KPI de monitoristas.
const SIN_MONITORISTA_ID = 'sin-monitorista';

interface BorradorFicha {
  id: string;
  proyectoId: string;
  agenteId: string;
  estado: string;
  agenteNombre: string;
  proyectoNombre: string;
  proyectoCodigo: string | null;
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
  ultimaObservacion: string | null;
  creadoPor: string | null;
  nombreMonitorista: string | null;
  /** HT-43: la ficha se edita en la ficha única (/campo/ficha). */
  formularioDisenado?: boolean;
}

interface FichaEnviada {
  id: string;
  proyectoId: string;
  agenteId: string;
  estado: string;
  agenteNombre: string;
  proyectoNombre: string;
  proyectoCodigo: string | null;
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
  creadoPor: string | null;
  nombreMonitorista: string | null;
}

interface MonitoristaConBorradores {
  usuarioId: string;
  personalId: string | null;
  nombreCompleto: string;
  nombres: string | null;
  apellidos: string | null;
  dni: string | null;
  totalBorradores: number;
  totalObservados: number;
  totalEnviadas: number;
  fichas: BorradorFicha[];
  fichasEnviadas: FichaEnviada[];
}

interface MonitoristasBorradoresResponse {
  totalMonitoristas: number;
  totalBorradores: number;
  totalObservados: number;
  totalEnviadas: number;
  monitoristas: MonitoristaConBorradores[];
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

function rutaEdicion(ficha: BorradorFicha): string {
  if (ficha.formularioDisenado)
    return enEspacio(
      rutaFichaDinamica({ agenteId: ficha.agenteId, proyectoId: ficha.proyectoId, fichaId: ficha.id }),
    );
  const slug = AGENTE_A_RUTA[ficha.agenteNombre] ?? 'dosimetria';
  const params = new URLSearchParams();
  params.set('proyecto_id', ficha.proyectoId);
  params.set('ficha_id', ficha.id);
  return enEspacio(`/campo/${slug}?${params}`);
}

function fmtFecha(fecha: string): string {
  if (!fecha) return '—';
  const d = new Date(fecha);
  if (Number.isNaN(d.getTime())) return fecha;
  return d.toLocaleDateString('es-PE', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

function fmtHora(h: string | null): string {
  if (!h) return '—';
  return String(h).slice(0, 5);
}

function iniciales(nombre: string): string {
  return (
    nombre
      .split(/[\s,]+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() ?? '')
      .join('') || 'M'
  );
}

/* ═══════════════════════════════════════════════════════════════════════════
   Tarjeta de monitorista (vista líder)
   ═══════════════════════════════════════════════════════════════════════════ */

type EstadoMonitorista = 'verde' | 'ambar' | 'azul' | 'huerfana';

function estadoMonitorista(mon: MonitoristaConBorradores): EstadoMonitorista {
  if (mon.usuarioId === SIN_MONITORISTA_ID) return 'huerfana';
  const total = mon.totalBorradores + mon.totalObservados;
  if (total === 0) return 'verde';
  if (mon.totalObservados > 0) return 'ambar';
  return 'azul';
}

const ESTILOS_ESTADO: Record<
  EstadoMonitorista,
  {
    color: string;
    colorDark: string;
    ring: string;
    glow: string;
    badge: string;
    badgeText: string;
  }
> = {
  azul: {
    color: '#185FA5',
    colorDark: '#5a9fd4',
    ring: 'ring-[#185FA5]/25 dark:ring-[#5a9fd4]/30',
    glow: 'rgba(24,95,165,0.35)',
    badge: 'bg-[#185FA5]',
    badgeText: 'text-[#185FA5] dark:text-[#5a9fd4]',
  },
  ambar: {
    color: '#F59E0B',
    colorDark: '#fbbf24',
    ring: 'ring-[#F59E0B]/30 dark:ring-[#fbbf24]/30',
    glow: 'rgba(245,158,11,0.35)',
    badge: 'bg-[#F59E0B]',
    badgeText: 'text-[#b45309] dark:text-[#fbbf24]',
  },
  verde: {
    color: '#22C55E',
    colorDark: '#4ade80',
    ring: 'ring-[#22C55E]/20 dark:ring-[#4ade80]/25',
    glow: 'rgba(34,197,94,0.30)',
    badge: 'bg-[#22C55E]',
    badgeText: 'text-[#15803d] dark:text-[#4ade80]',
  },
  huerfana: {
    color: '#64748B',
    colorDark: '#94a3b8',
    ring: 'ring-[#64748B]/25 dark:ring-[#94a3b8]/30',
    glow: 'rgba(100,116,139,0.30)',
    badge: 'bg-[#64748B]',
    badgeText: 'text-[#475569] dark:text-[#94a3b8]',
  },
};

function MonitoristaCard({
  mon,
  index,
  onAbrir,
}: {
  mon: MonitoristaConBorradores;
  index: number;
  onAbrir: () => void;
}) {
  const estado = estadoMonitorista(mon);
  const s = ESTILOS_ESTADO[estado];
  // La bolsa de huérfanas no representa a una persona: bandeja, no avatar.
  const Icono = estado === 'huerfana' ? IconInbox : IconUser;
  return (
    <button
      type="button"
      onClick={onAbrir}
      style={{ ['--i' as string]: index }}
      className="group animate-agent-card-in relative flex aspect-square flex-col items-center justify-center gap-2.5 overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0e1a2b] px-3 py-4 text-center transition-all duration-300 ease-out hover:-translate-y-1 hover:border-transparent hover:shadow-[0_16px_40px_rgba(15,23,42,0.16)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#185FA5]/40"
    >
      {/* Halo de color al hacer hover */}
      <span
        aria-hidden
        className="pointer-events-none absolute inset-x-0 -top-10 h-24 opacity-0 blur-2xl transition-opacity duration-300 group-hover:opacity-100"
        style={{ background: `radial-gradient(circle, ${s.glow}, transparent 70%)` }}
      />

      {/* Avatar de persona + halo de estado */}
      <span
        className={`relative flex h-[46%] w-[46%] shrink-0 items-center justify-center rounded-full ring-[6px] transition-transform duration-300 group-hover:scale-105 ${s.ring}`}
        style={{ backgroundColor: `${s.color}1a` }}
      >
        <Icono
          className="h-[56%] w-[56%] dark:hidden"
          style={{ color: s.color }}
          stroke={1.75}
        />
        <Icono
          className="hidden h-[56%] w-[56%] dark:block"
          style={{ color: s.colorDark }}
          stroke={1.75}
        />
        {/* Punto de estado, pulsa cuando hay pendientes */}
        <span className="absolute -right-0.5 -top-0.5 flex h-3.5 w-3.5 items-center justify-center">
          {estado !== 'verde' && (
            <span
              className="absolute inline-flex h-full w-full animate-ping rounded-full opacity-60"
              style={{ backgroundColor: s.color }}
            />
          )}
          <span
            className="relative inline-flex h-3 w-3 rounded-full border-2 border-white dark:border-[#0e1a2b]"
            style={{ backgroundColor: s.color }}
          />
        </span>
      </span>

      <span className="flex w-full flex-col items-center gap-1.5">
        <p className="text-[12.5px] font-semibold text-[#0B2341] dark:text-white leading-tight line-clamp-2 transition-colors group-hover:text-[#185FA5] dark:group-hover:text-[#5a9fd4]">
          {mon.nombreCompleto || 'Monitorista'}
        </p>
        {/* Cuenta SOLO borradores: así la suma de las tarjetas cuadra con el
            KPI "Borradores" de la cabecera. Las observadas son otro estado y
            van en su propia píldora — antes iban sumadas aquí y el total de
            arriba parecía no coincidir con lo que se veía en el grid. */}
        <span
          className={`inline-flex items-center gap-1.5 rounded-full bg-slate-50 dark:bg-black/25 px-2.5 py-1 text-[10.5px] font-bold ${s.badgeText}`}
        >
          <span className={`h-1.5 w-1.5 rounded-full ${s.badge}`} />
          {mon.totalBorradores === 0
            ? 'Sin borradores'
            : `${mon.totalBorradores} · Con borradores`}
        </span>
        {mon.totalObservados > 0 && (
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 dark:bg-amber-900/25 px-2 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
            <IconPencil size={10} />
            {mon.totalObservados} observada{mon.totalObservados === 1 ? '' : 's'}
          </span>
        )}
        {mon.totalEnviadas === 0 ? (
          <span className="inline-flex items-center gap-1 text-[10px] font-medium text-gray-400 dark:text-[#5b7a94]">
            <IconSend size={10} />
            Sin envíos a informes
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 dark:bg-emerald-900/25 px-2 py-0.5 text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
            <IconSend size={10} />
            {mon.totalEnviadas} enviada{mon.totalEnviadas === 1 ? '' : 's'} a informes
          </span>
        )}
      </span>
    </button>
  );
}

/* ═══════════════════════════════════════════════════════════════════════════
   Tabla de borradores (reutilizada por líder y monitorista)
   ═══════════════════════════════════════════════════════════════════════════ */

function TablaBorradores({
  fichas,
  eliminandoId,
  enviandoId,
  onAbrirResumen,
  onCompletarFirmas,
  onEnviarRevision,
  onEliminar,
  mostrarMonitorista,
}: {
  fichas: BorradorFicha[];
  eliminandoId: string | null;
  enviandoId: string | null;
  onAbrirResumen: (f: BorradorFicha) => void;
  onCompletarFirmas: (f: BorradorFicha) => void;
  onEnviarRevision: (id: string) => void;
  onEliminar: (id: string) => void;
  mostrarMonitorista: boolean;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-[12px]">
        <thead>
          <tr className="text-left text-[10.5px] uppercase tracking-wide text-gray-400 dark:text-gray-500 border-b border-black/[0.06] dark:border-white/[0.06]">
            <th className="py-2.5 pr-3 font-semibold">Agente</th>
            <th className="py-2.5 pr-3 font-semibold">Estado</th>
            {mostrarMonitorista && <th className="py-2.5 pr-3 font-semibold">Monitorista</th>}
            <th className="py-2.5 pr-3 font-semibold">Evaluado / Punto</th>
            <th className="py-2.5 pr-3 font-semibold">Proyecto</th>
            <th className="py-2.5 pr-3 font-semibold">Fecha campo</th>
            <th className="py-2.5 pr-3 font-semibold">Horario</th>
            <th className="py-2.5 pr-3 font-semibold">Actualizado</th>
            <th className="py-2.5 font-semibold text-right">Acciones</th>
          </tr>
        </thead>
        <tbody>
          {fichas.map((b, i) => (
            <tr
              key={b.id}
              style={{ animationDelay: `${i * 35}ms` }}
              className="animate-fade-in border-b border-black/[0.04] dark:border-white/[0.04] transition-colors hover:bg-[#185FA5]/[0.04] dark:hover:bg-white/[0.03]"
            >
              <td className="py-2.5 pr-3">
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] bg-blue-50 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400">
                  {b.agenteNombre}
                </span>
              </td>
              <td className="py-2.5 pr-3">
                <span
                  className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] ${getEstadoFichaBadge(b.estado).className}`}
                >
                  {getEstadoFichaBadge(b.estado).label}
                </span>
              </td>
              {mostrarMonitorista && (
                <td
                  className="py-2.5 pr-3 text-gray-700 dark:text-gray-300 max-w-[160px] truncate"
                  title={b.nombreMonitorista ?? undefined}
                >
                  {b.nombreMonitorista ?? <span className="text-gray-400">—</span>}
                </td>
              )}
              <td className="py-2.5 pr-3 text-gray-700 dark:text-gray-300">
                <button
                  type="button"
                  onClick={() => onAbrirResumen(b)}
                  className="text-left text-[#185FA5] dark:text-[#5a9fd4] hover:underline"
                  title="Ver resumen de campos y firmas"
                >
                  {b.nombreEvaluado || b.puntoMonitoreo || <span className="italic">Sin completar</span>}
                </button>
                {b.dniEvaluado && <span className="text-gray-400 ml-1">({b.dniEvaluado})</span>}
                {b.estado === 'observado' && b.ultimaObservacion && (
                  <p className="text-amber-600 dark:text-amber-400 text-[11px] mt-0.5" title={b.ultimaObservacion}>
                    ✎ {b.ultimaObservacion}
                  </p>
                )}
              </td>
              <td
                className="py-2.5 pr-3 text-gray-600 dark:text-gray-400 max-w-[140px] truncate"
                title={b.proyectoNombre}
              >
                {b.proyectoCodigo ?? ''} {b.proyectoNombre}
              </td>
              <td className="py-2.5 pr-3 text-gray-600 dark:text-gray-400">{fmtFecha(b.fechaCampo)}</td>
              <td className="py-2.5 pr-3 text-gray-600 dark:text-gray-400">
                {fmtHora(b.horaInicio)} – {fmtHora(b.horaFin)}
              </td>
              <td className="py-2.5 pr-3 text-gray-400">{fmtFecha(b.updatedAt)}</td>
              <td className="py-2.5 text-right">
                <div className="flex items-center justify-end gap-1">
                  <button
                    type="button"
                    onClick={() => onAbrirResumen(b)}
                    className="p-1.5 rounded-md text-[#185FA5] hover:bg-[#185FA5]/10"
                    title="Abrir borrador (resumen de campos y firmas)"
                  >
                    <IconEdit size={14} />
                  </button>
                  <button
                    type="button"
                    onClick={() => onCompletarFirmas(b)}
                    className="p-1.5 rounded-md text-amber-700 hover:bg-amber-50 dark:hover:bg-amber-900/20"
                    title="Completar firmas (monitorista, trabajador, SOMA)"
                  >
                    <IconSignature size={14} />
                  </button>
                  <button
                    type="button"
                    onClick={() => onEnviarRevision(b.id)}
                    disabled={enviandoId === b.id}
                    className="p-1.5 rounded-md text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-900/20 disabled:opacity-50"
                    title="Enviar a revisión"
                  >
                    {enviandoId === b.id ? (
                      <IconLoader2 size={14} className="animate-spin" />
                    ) : (
                      <IconSend size={14} />
                    )}
                  </button>
                  <a
                    href={urlFichaCampoPdf(b.id)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="p-1.5 rounded-md text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-900/20"
                    title="Ver PDF (borrador)"
                  >
                    <IconExternalLink size={14} />
                  </a>
                  <button
                    type="button"
                    onClick={() => onEliminar(b.id)}
                    disabled={eliminandoId === b.id}
                    className="p-1.5 rounded-md text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 disabled:opacity-50"
                    title="Eliminar borrador"
                  >
                    {eliminandoId === b.id ? (
                      <IconLoader2 size={14} className="animate-spin" />
                    ) : (
                      <IconTrash size={14} />
                    )}
                  </button>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════════════════
   Tabla de fichas ya enviadas a Informes (solo lectura, para trazabilidad)
   ═══════════════════════════════════════════════════════════════════════════ */

function TablaEnviadas({ fichas }: { fichas: FichaEnviada[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-[12px]">
        <thead>
          <tr className="text-left text-[10.5px] uppercase tracking-wide text-gray-400 dark:text-gray-500 border-b border-black/[0.06] dark:border-white/[0.06]">
            <th className="py-2.5 pr-3 font-semibold">Agente</th>
            <th className="py-2.5 pr-3 font-semibold">Estado</th>
            <th className="py-2.5 pr-3 font-semibold">Evaluado / Punto</th>
            <th className="py-2.5 pr-3 font-semibold">Proyecto</th>
            <th className="py-2.5 pr-3 font-semibold">Fecha campo</th>
            <th className="py-2.5 pr-3 font-semibold">Actualizado</th>
            <th className="py-2.5 font-semibold text-right">PDF</th>
          </tr>
        </thead>
        <tbody>
          {fichas.map((b, i) => (
            <tr
              key={b.id}
              style={{ animationDelay: `${i * 35}ms` }}
              className="animate-fade-in border-b border-black/[0.04] dark:border-white/[0.04] transition-colors hover:bg-emerald-500/[0.05] dark:hover:bg-white/[0.03]"
            >
              <td className="py-2.5 pr-3">
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] bg-blue-50 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400">
                  {b.agenteNombre}
                </span>
              </td>
              <td className="py-2.5 pr-3">
                <span
                  className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] ${getEstadoFichaBadge(b.estado).className}`}
                >
                  {getEstadoFichaBadge(b.estado).label}
                </span>
              </td>
              <td className="py-2.5 pr-3 text-gray-700 dark:text-gray-300">
                {b.nombreEvaluado || b.puntoMonitoreo || <span className="italic text-gray-400">Sin datos</span>}
                {b.dniEvaluado && <span className="text-gray-400 ml-1">({b.dniEvaluado})</span>}
              </td>
              <td
                className="py-2.5 pr-3 text-gray-600 dark:text-gray-400 max-w-[140px] truncate"
                title={b.proyectoNombre}
              >
                {b.proyectoCodigo ?? ''} {b.proyectoNombre}
              </td>
              <td className="py-2.5 pr-3 text-gray-600 dark:text-gray-400">{fmtFecha(b.fechaCampo)}</td>
              <td className="py-2.5 pr-3 text-gray-400">{fmtFecha(b.updatedAt)}</td>
              <td className="py-2.5 text-right">
                <a
                  href={urlFichaCampoPdf(b.id)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex p-1.5 rounded-md text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-900/20"
                  title="Ver PDF"
                >
                  <IconExternalLink size={14} />
                </a>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════════════════
   Página
   ═══════════════════════════════════════════════════════════════════════════ */

/**
 * Panel "Borradores" del módulo Seguimiento de campo. El shell
 * ({@link ../seguimiento/page}) resuelve el rol y renderiza la cabecera del
 * módulo; aquí solo vive el contenido de esta vista.
 */
export function BorradoresPanel({ esLider }: { esLider: boolean }) {
  const router = useRouter();

  const [fichasPropias, setFichasPropias] = useState<BorradorFicha[]>([]);
  const [equipo, setEquipo] = useState<MonitoristasBorradoresResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busqueda, setBusqueda] = useState('');
  const [mensaje, setMensaje] = useState('');
  const [eliminandoId, setEliminandoId] = useState<string | null>(null);
  const [enviandoId, setEnviandoId] = useState<string | null>(null);
  const [monitoristaAbierto, setMonitoristaAbierto] = useState<string | null>(null);
  const [tabDrilldown, setTabDrilldown] = useState<'borrador' | 'enviadas'>('borrador');
  const [borradorEnResumen, setBorradorEnResumen] = useState<BorradorFicha | null>(null);

  useEffect(() => {
    let cancelled = false;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLoading(true);

    setError('');
    const carga = esLider
      ? apiFetch<MonitoristasBorradoresResponse>(
          `/monitoreo/monitoristas-con-borradores?programa=${programaParam()}`,
        ).then((d) => {
          if (!cancelled) setEquipo(d);
        })
      : apiFetch<BorradorFicha[]>('/monitoreo/fichas/borradores').then((d) => {
          if (!cancelled) setFichasPropias(Array.isArray(d) ? d : []);
        });
    carga
      .catch((e) => {
        if (!cancelled) setError(getErrorMessage(e, 'Error al cargar borradores'));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [esLider]);

  /* ── Acciones ────────────────────────────────────────────────────── */

  const quitarFicha = (id: string) => {
    setFichasPropias((prev) => prev.filter((b) => b.id !== id));
    setEquipo((prev) => {
      if (!prev) return prev;
      const monitoristas = prev.monitoristas.map((m) => ({
        ...m,
        fichas: m.fichas.filter((f) => f.id !== id),
        totalBorradores: m.fichas.filter((f) => f.id !== id && f.estado === 'borrador').length,
        totalObservados: m.fichas.filter((f) => f.id !== id && f.estado === 'observado').length,
      }));
      return {
        ...prev,
        monitoristas,
        totalBorradores: monitoristas.reduce((n, m) => n + m.totalBorradores, 0),
        totalObservados: monitoristas.reduce((n, m) => n + m.totalObservados, 0),
      };
    });
  };

  const eliminar = async (id: string) => {
    if (!window.confirm('¿Eliminar este borrador? Esta acción no se puede deshacer.')) return;
    setEliminandoId(id);
    try {
      await apiFetch(`/monitoreo/fichas/${id}`, { method: 'DELETE' });
      quitarFicha(id);
    } catch (e) {
      setError(getErrorMessage(e, 'Error al eliminar'));
    } finally {
      setEliminandoId(null);
    }
  };

  const enviarARevision = async (id: string) => {
    if (
      !window.confirm(
        '¿Enviar esta ficha a revisión? Ya no podrá editarla hasta que el revisor la observe.',
      )
    )
      return;
    setEnviandoId(id);
    try {
      await apiFetch(`/monitoreo/fichas/${id}/enviar-revision`, { method: 'PATCH' });
      quitarFicha(id);
    } catch (e) {
      setError(getErrorMessage(e, 'Error al enviar a revisión'));
    } finally {
      setEnviandoId(null);
    }
  };

  /* ── Filtros / derivados ─────────────────────────────────────────── */

  const monitoristaSel = useMemo(
    () => equipo?.monitoristas.find((m) => m.usuarioId === monitoristaAbierto) ?? null,
    [equipo, monitoristaAbierto],
  );

  const fichasFiltradasMonitorista = useMemo(() => {
    if (esLider) return [];
    if (!busqueda.trim()) return fichasPropias;
    const q = busqueda.toLowerCase();
    return fichasPropias.filter(
      (b) =>
        (b.nombreEvaluado ?? '').toLowerCase().includes(q) ||
        (b.dniEvaluado ?? '').includes(q) ||
        (b.agenteNombre ?? '').toLowerCase().includes(q) ||
        (b.proyectoNombre ?? '').toLowerCase().includes(q) ||
        (b.puntoMonitoreo ?? '').toLowerCase().includes(q) ||
        (b.codigoCadena ?? '').toLowerCase().includes(q),
    );
  }, [esLider, fichasPropias, busqueda]);

  const monitoristasFiltrados = useMemo(() => {
    if (!esLider || !equipo) return [];
    const sinTokens = equipo.monitoristas.filter(
      (m) => !m.nombreCompleto.toLowerCase().includes('tokens'),
    );
    if (!busqueda.trim()) return sinTokens;
    const q = busqueda.toLowerCase();
    return sinTokens.filter(
      (m) => m.nombreCompleto.toLowerCase().includes(q) || (m.dni ?? '').includes(q),
    );
  }, [esLider, equipo, busqueda]);

  const fichasDelMonitoristaFiltradas = useMemo(() => {
    if (!monitoristaSel) return [];
    if (!busqueda.trim()) return monitoristaSel.fichas;
    const q = busqueda.toLowerCase();
    return monitoristaSel.fichas.filter(
      (b) =>
        (b.nombreEvaluado ?? '').toLowerCase().includes(q) ||
        (b.dniEvaluado ?? '').includes(q) ||
        (b.agenteNombre ?? '').toLowerCase().includes(q) ||
        (b.proyectoNombre ?? '').toLowerCase().includes(q) ||
        (b.puntoMonitoreo ?? '').toLowerCase().includes(q) ||
        (b.codigoCadena ?? '').toLowerCase().includes(q),
    );
  }, [monitoristaSel, busqueda]);

  const fichasEnviadasFiltradas = useMemo(() => {
    if (!monitoristaSel) return [];
    if (!busqueda.trim()) return monitoristaSel.fichasEnviadas;
    const q = busqueda.toLowerCase();
    return monitoristaSel.fichasEnviadas.filter(
      (b) =>
        (b.nombreEvaluado ?? '').toLowerCase().includes(q) ||
        (b.dniEvaluado ?? '').includes(q) ||
        (b.agenteNombre ?? '').toLowerCase().includes(q) ||
        (b.proyectoNombre ?? '').toLowerCase().includes(q) ||
        (b.puntoMonitoreo ?? '').toLowerCase().includes(q) ||
        (b.codigoCadena ?? '').toLowerCase().includes(q),
    );
  }, [monitoristaSel, busqueda]);

  const abrirResumen = (b: BorradorFicha) => setBorradorEnResumen(b);
  const irACompletarFirmas = (b: BorradorFicha) => router.push(enEspacio(`/campo/firmas/${b.id}`));

  /* ── Render ──────────────────────────────────────────────────────── */

  return (
    <div className="space-y-5">
      {/* Chips resumen (solo líder, cuando no está en drill-down) */}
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
          <div className="flex items-center gap-3 rounded-xl border border-blue-200 bg-blue-50/70 dark:border-blue-500/25 dark:bg-blue-950/20 px-3.5 py-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-white/70 dark:bg-black/25 text-blue-600 dark:text-blue-400">
              <IconFileText size={18} stroke={1.9} />
            </span>
            <div>
              <p className="text-[18px] font-bold leading-none text-gray-800 dark:text-white tabular-nums">
                {equipo.totalBorradores}
              </p>
              <p className="text-[10.5px] font-medium text-gray-500 dark:text-[#7a9ab5] mt-0.5">
                Borradores
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 dark:border-emerald-500/25 dark:bg-emerald-950/20 px-3.5 py-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-white/70 dark:bg-black/25 text-emerald-600 dark:text-emerald-400">
              <IconSend size={18} stroke={1.9} />
            </span>
            <div>
              <p className="text-[18px] font-bold leading-none text-gray-800 dark:text-white tabular-nums">
                {equipo.totalEnviadas}
              </p>
              <p className="text-[10.5px] font-medium text-gray-500 dark:text-[#7a9ab5] mt-0.5">
                Enviadas a informes
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Buscador */}
      <div className="relative">
        <IconSearch size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
        <input
          type="text"
          value={busqueda}
          onChange={(e) => setBusqueda(e.target.value)}
          placeholder={
            esLider && !monitoristaSel
              ? 'Buscar monitorista por nombre o DNI...'
              : 'Buscar por nombre, DNI, agente, proyecto...'
          }
          className="w-full pl-9 pr-8 py-2 text-[12px] rounded-lg border border-black/[0.06] dark:border-white/[0.06] bg-white dark:bg-[#0e1c2f] text-gray-700 dark:text-gray-300 outline-none focus:ring-1 focus:ring-[#185FA5]/30"
        />
        {busqueda && (
          <button
            type="button"
            onClick={() => setBusqueda('')}
            className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
          >
            <IconX size={14} />
          </button>
        )}
      </div>

      {mensaje && (
        <div className="flex items-start gap-2 text-[12px] text-emerald-800 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-700/40 px-3 py-2 rounded-lg">
          <IconCircleCheck size={16} className="shrink-0 mt-px" />
          <span className="flex-1">{mensaje}</span>
          <button type="button" onClick={() => setMensaje('')} className="text-emerald-700/70 hover:text-emerald-900">
            <IconX size={14} />
          </button>
        </div>
      )}

      {error && (
        <div className="flex items-center gap-2 text-red-600 dark:text-red-400 text-xs bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-500/30 px-3 py-2 rounded-lg">
          <IconAlertTriangle size={15} />
          <span className="flex-1">{error}</span>
          <button type="button" onClick={() => setError('')} className="underline hover:no-underline">
            Cerrar
          </button>
        </div>
      )}

      {loading ? (
        <div className="flex justify-center py-12 text-gray-400">
          <IconLoader2 className="animate-spin mr-2" size={18} /> Cargando borradores...
        </div>
      ) : esLider ? (
        /* ── Vista líder ────────────────────────────────────────────── */
        monitoristaSel ? (
          <div className="space-y-5 animate-fade-in">
            {/* Cabecera del monitorista */}
            <div className="relative overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0e1a2b] p-4">
              <span
                aria-hidden
                className="pointer-events-none absolute -right-8 -top-10 h-32 w-32 rounded-full bg-[#185FA5]/10 blur-2xl"
              />
              <div className="relative flex items-center gap-3.5">
                <button
                  type="button"
                  onClick={() => setMonitoristaAbierto(null)}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-gray-200 dark:border-white/[0.08] text-gray-500 dark:text-[#7a9ab5] hover:bg-gray-50 dark:hover:bg-[#1a3a5c] hover:text-[#185FA5] hover:-translate-x-0.5 transition-all duration-200"
                  aria-label="Volver al equipo"
                >
                  <IconChevronLeft size={17} />
                </button>
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#2f7fca] to-[#0B2341] text-white text-[14px] font-bold shadow-md ring-4 ring-[#185FA5]/15">
                  {monitoristaSel.usuarioId === SIN_MONITORISTA_ID ? (
                    <IconInbox size={22} stroke={1.75} />
                  ) : (
                    iniciales(monitoristaSel.nombreCompleto)
                  )}
                </span>
                <div className="min-w-0">
                  <h2 className="text-[16px] font-bold text-[#0B2341] dark:text-white truncate">
                    {monitoristaSel.nombreCompleto}
                  </h2>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 dark:bg-blue-900/25 px-2 py-0.5 text-[10.5px] font-semibold text-blue-700 dark:text-blue-300">
                      <IconClipboardList size={11} />
                      {monitoristaSel.totalBorradores} borrador
                      {monitoristaSel.totalBorradores === 1 ? '' : 'es'}
                    </span>
                    {monitoristaSel.totalObservados > 0 && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 dark:bg-amber-900/25 px-2 py-0.5 text-[10.5px] font-semibold text-amber-700 dark:text-amber-300">
                        <IconPencil size={11} />
                        {monitoristaSel.totalObservados} observada{monitoristaSel.totalObservados === 1 ? '' : 's'}
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 dark:bg-emerald-900/25 px-2 py-0.5 text-[10.5px] font-semibold text-emerald-700 dark:text-emerald-300">
                      <IconSend size={11} />
                      {monitoristaSel.totalEnviadas} enviada{monitoristaSel.totalEnviadas === 1 ? '' : 's'} a informes
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Segmented control Borrador / Enviadas */}
            <div className="inline-flex w-full sm:w-auto items-center gap-1 rounded-xl bg-slate-100 dark:bg-black/25 p-1">
              <button
                type="button"
                onClick={() => setTabDrilldown('borrador')}
                className={`flex flex-1 sm:flex-none items-center justify-center gap-1.5 rounded-lg px-4 py-2 text-[12.5px] font-semibold transition-all duration-200 ${
                  tabDrilldown === 'borrador'
                    ? 'bg-white dark:bg-[#16283d] text-[#185FA5] dark:text-[#5a9fd4] shadow-sm'
                    : 'text-gray-500 dark:text-[#7a9ab5] hover:text-gray-700 dark:hover:text-white'
                }`}
              >
                <IconClipboardList size={15} />
                Borrador
                <span
                  className={`ml-0.5 inline-flex min-w-[18px] items-center justify-center rounded-full px-1.5 text-[10px] font-bold ${
                    tabDrilldown === 'borrador'
                      ? 'bg-[#185FA5]/12 text-[#185FA5] dark:bg-[#5a9fd4]/20 dark:text-[#5a9fd4]'
                      : 'bg-slate-200 text-slate-500 dark:bg-white/10 dark:text-[#7a9ab5]'
                  }`}
                >
                  {monitoristaSel.fichas.length}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setTabDrilldown('enviadas')}
                className={`flex flex-1 sm:flex-none items-center justify-center gap-1.5 rounded-lg px-4 py-2 text-[12.5px] font-semibold transition-all duration-200 ${
                  tabDrilldown === 'enviadas'
                    ? 'bg-white dark:bg-[#16283d] text-emerald-600 dark:text-emerald-400 shadow-sm'
                    : 'text-gray-500 dark:text-[#7a9ab5] hover:text-gray-700 dark:hover:text-white'
                }`}
              >
                <IconSend size={15} />
                Enviadas
                <span
                  className={`ml-0.5 inline-flex min-w-[18px] items-center justify-center rounded-full px-1.5 text-[10px] font-bold ${
                    tabDrilldown === 'enviadas'
                      ? 'bg-emerald-500/12 text-emerald-600 dark:bg-emerald-400/20 dark:text-emerald-400'
                      : 'bg-slate-200 text-slate-500 dark:bg-white/10 dark:text-[#7a9ab5]'
                  }`}
                >
                  {monitoristaSel.fichasEnviadas.length}
                </span>
              </button>
            </div>

            {/* Contenido de la pestaña */}
            <div
              key={tabDrilldown}
              className="animate-slide-up-fade rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0e1a2b] p-3 sm:p-4"
            >
              {tabDrilldown === 'borrador' ? (
                fichasDelMonitoristaFiltradas.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-14 text-center">
                    <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500/10 border border-emerald-400/30 text-emerald-600 dark:text-emerald-400 mb-3">
                      <IconClipboardCheck size={26} />
                    </div>
                    <p className="text-[14px] font-medium text-gray-700 dark:text-[#8ab4cc]">
                      {monitoristaSel.fichas.length === 0
                        ? 'Sin borradores pendientes'
                        : 'Sin resultados para esa búsqueda'}
                    </p>
                    <p className="text-[12px] text-gray-400 dark:text-[#3d5a72] mt-1">
                      {monitoristaSel.fichas.length === 0
                        ? 'Este monitorista está al día: no tiene fichas en borrador ni observadas por reenviar.'
                        : 'Prueba con otro término de búsqueda.'}
                    </p>
                  </div>
                ) : (
                  <TablaBorradores
                    fichas={fichasDelMonitoristaFiltradas}
                    eliminandoId={eliminandoId}
                    enviandoId={enviandoId}
                    onAbrirResumen={abrirResumen}
                    onCompletarFirmas={irACompletarFirmas}
                    onEnviarRevision={(id) => void enviarARevision(id)}
                    onEliminar={(id) => void eliminar(id)}
                    mostrarMonitorista={false}
                  />
                )
              ) : fichasEnviadasFiltradas.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-14 text-center">
                  <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-500/10 border border-slate-400/30 text-slate-500 dark:text-slate-400 mb-3">
                    <IconInbox size={26} />
                  </div>
                  <p className="text-[14px] font-medium text-gray-700 dark:text-[#8ab4cc]">
                    {monitoristaSel.fichasEnviadas.length === 0
                      ? 'Aún no envió fichas a informes'
                      : 'Sin resultados para esa búsqueda'}
                  </p>
                  <p className="text-[12px] text-gray-400 dark:text-[#3d5a72] mt-1">
                    {monitoristaSel.fichasEnviadas.length === 0
                      ? 'Cuando envíe una ficha a revisión, aparecerá aquí para trazabilidad.'
                      : 'Prueba con otro término de búsqueda.'}
                  </p>
                </div>
              ) : (
                <TablaEnviadas fichas={fichasEnviadasFiltradas} />
              )}
            </div>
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
                onAbrir={() => {
                  setMonitoristaAbierto(mon.usuarioId);
                  setTabDrilldown('borrador');
                }}
              />
            ))}
          </div>
        )
      ) : /* ── Vista monitorista ─────────────────────────────────────── */
      fichasFiltradasMonitorista.length === 0 ? (
        <div className="text-center py-12 text-gray-400 text-sm">
          {fichasPropias.length === 0
            ? 'No hay fichas en borrador. Usa "Guardar borrador" en cualquier formulario de campo.'
            : 'No se encontraron borradores con esa búsqueda.'}
        </div>
      ) : (
        <TablaBorradores
          fichas={fichasFiltradasMonitorista}
          eliminandoId={eliminandoId}
          enviandoId={enviandoId}
          onAbrirResumen={abrirResumen}
          onCompletarFirmas={irACompletarFirmas}
          onEnviarRevision={(id) => void enviarARevision(id)}
          onEliminar={(id) => void eliminar(id)}
          mostrarMonitorista={false}
        />
      )}

      {borradorEnResumen && (
        <ResumenBorradorModal
          key={borradorEnResumen.id}
          fichaId={borradorEnResumen.id}
          titulo={
            borradorEnResumen.nombreEvaluado ||
            borradorEnResumen.puntoMonitoreo ||
            'Sin completar'
          }
          onEditar={() => router.push(rutaEdicion(borradorEnResumen))}
          onCompletarFirmas={() => router.push(enEspacio(`/campo/firmas/${borradorEnResumen.id}`))}
          onCerrar={() => setBorradorEnResumen(null)}
          onEnviadoAInformes={(msg) => {
            const id = borradorEnResumen.id;
            setBorradorEnResumen(null);
            quitarFicha(id);
            setMensaje(msg);
          }}
        />
      )}
    </div>
  );
}
