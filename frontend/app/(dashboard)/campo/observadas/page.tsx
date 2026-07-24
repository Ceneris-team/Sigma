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
} from '@tabler/icons-react';
import { apiFetch, getErrorMessage } from '@/lib/api';
import { urlFichaCampoPdf } from '@/lib/ficha-campo-pdf';
import { CampoInformesTabs } from '@/components/campo/CampoInformesTabs';
import { getAgentVisual } from '@/components/campo/agentIcons';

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
  ultimaObservacion: string | null;
  observadaEn: string | null;
  revisorNombre: string | null;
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

export default function ObservadasPage() {
  const router = useRouter();
  const [fichas, setFichas] = useState<FichaObservada[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busqueda, setBusqueda] = useState('');
  const [reenviandoId, setReenviandoId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    apiFetch<FichaObservada[]>('/monitoreo/fichas/observadas')
      .then((data) => { if (!cancelled) setFichas(Array.isArray(data) ? data : []); })
      .catch((e) => { if (!cancelled) setError(getErrorMessage(e, 'Error al cargar las fichas observadas')); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, []);

  const filtradas = useMemo(() => {
    if (!busqueda.trim()) return fichas;
    const q = busqueda.toLowerCase();
    return fichas.filter(
      (f) =>
        nombreTrabajador(f).toLowerCase().includes(q) ||
        (f.dniEvaluado ?? '').includes(q) ||
        f.agenteNombre.toLowerCase().includes(q) ||
        f.proyectoNombre.toLowerCase().includes(q) ||
        (f.ultimaObservacion ?? '').toLowerCase().includes(q),
    );
  }, [fichas, busqueda]);

  const reenviar = async (f: FichaObservada) => {
    if (!window.confirm('¿Reenviar esta ficha a revisión? Confirma que ya aplicaste las correcciones solicitadas.')) return;
    setReenviandoId(f.id);
    try {
      await apiFetch(`/monitoreo/fichas/${f.id}/enviar-revision`, { method: 'PATCH' });
      setFichas((prev) => prev.filter((x) => x.id !== f.id));
    } catch (e) {
      setError(getErrorMessage(e, 'Error al reenviar la ficha'));
    } finally {
      setReenviandoId(null);
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-4 py-6 space-y-5">
      <CampoInformesTabs />

      {/* Encabezado */}
      <div className="flex items-start gap-3.5 animate-fade-in">
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-amber-500/10 border border-amber-400/40 text-amber-600 dark:text-amber-400">
          <IconMessage2Exclamation size={24} />
        </div>
        <div>
          <h1 className="text-xl font-bold text-[#0B2341] dark:text-white leading-tight">Fichas observadas</h1>
          <p className="text-[12.5px] text-gray-500 dark:text-[#7a9ab5] mt-0.5">
            El líder de proyecto devolvió estas fichas con observaciones. Corrige lo indicado y vuelve a enviarlas a revisión.
          </p>
        </div>
      </div>

      {/* Buscador */}
      <div className="relative">
        <IconSearch size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
        <input
          type="text"
          value={busqueda}
          onChange={(e) => setBusqueda(e.target.value)}
          placeholder="Buscar por trabajador, DNI, agente, proyecto o mensaje..."
          className="w-full pl-9 pr-8 py-2 text-[12px] rounded-lg border border-black/[0.06] dark:border-white/[0.06] bg-white dark:bg-[#0e1c2f] text-gray-700 dark:text-gray-300 outline-none focus:ring-1 focus:ring-[#185FA5]/30"
        />
        {busqueda && (
          <button type="button" onClick={() => setBusqueda('')} className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600">
            <IconX size={14} />
          </button>
        )}
      </div>

      {error && (
        <div className="flex items-center gap-2 text-red-600 dark:text-red-400 text-xs bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-500/30 px-3 py-2 rounded-lg">
          <IconAlertTriangle size={15} />
          <span className="flex-1">{error}</span>
          <button type="button" onClick={() => setError('')} className="underline hover:no-underline">Cerrar</button>
        </div>
      )}

      {loading ? (
        <div className="flex justify-center py-16 text-gray-400">
          <IconLoader2 className="animate-spin mr-2" size={18} /> Cargando fichas observadas...
        </div>
      ) : filtradas.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-16 text-center animate-fade-in">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500/10 border border-emerald-400/30 text-emerald-600 dark:text-emerald-400 mb-3">
            <IconClipboardCheck size={26} />
          </div>
          <p className="text-[14px] font-medium text-gray-700 dark:text-[#8ab4cc]">
            {fichas.length === 0 ? 'No tienes fichas observadas' : 'Sin resultados para esa búsqueda'}
          </p>
          <p className="text-[12px] text-gray-400 dark:text-[#3d5a72] mt-1">
            {fichas.length === 0
              ? 'Cuando el líder observe una de tus fichas, aparecerá aquí para que la corrijas.'
              : 'Prueba con otro término de búsqueda.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filtradas.map((f, index) => {
            const { Icon, color } = getAgentVisual(f.agenteNombre, index);
            const reenviando = reenviandoId === f.id;
            return (
              <div
                key={f.id}
                style={{ ['--i' as string]: index }}
                className="animate-agent-card-in flex flex-col rounded-2xl border border-amber-200/70 dark:border-amber-500/25 bg-white dark:bg-[#0e1c2f] overflow-hidden shadow-[0_1px_3px_rgba(15,23,42,0.05)] transition-all duration-200 hover:shadow-[0_10px_28px_rgba(217,119,6,0.12)]"
              >
                {/* Cabecera de la tarjeta */}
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
                      {nombreTrabajador(f)}
                      {f.dniEvaluado ? <span className="text-gray-400 font-normal"> · {f.dniEvaluado}</span> : null}
                    </p>
                    <p className="text-[11px] text-gray-500 dark:text-[#7a9ab5] truncate">
                      {f.agenteNombre} · {f.proyectoCodigo ? `${f.proyectoCodigo} ` : ''}{f.proyectoNombre}
                    </p>
                  </div>
                  <span className="shrink-0 inline-flex items-center gap-1 rounded-full bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-400 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide">
                    <span className="h-1.5 w-1.5 rounded-full bg-amber-500 animate-pulse-dot" />
                    Observada
                  </span>
                </div>

                {/* Mensaje del revisor */}
                <div className="mx-4 mb-3 rounded-xl border-l-[3px] border-amber-400 bg-amber-50/70 dark:bg-amber-950/20 px-3.5 py-2.5">
                  <p className="flex items-center gap-1.5 text-[10.5px] font-semibold text-amber-700 dark:text-amber-400 uppercase tracking-wide mb-1">
                    <IconPencil size={12} />
                    Observación {f.revisorNombre ? `de ${f.revisorNombre}` : 'del líder'}
                  </p>
                  <p className="text-[12.5px] text-gray-700 dark:text-[#c3d4e0] leading-snug whitespace-pre-line">
                    {f.ultimaObservacion || 'Sin comentario registrado.'}
                  </p>
                  {f.observadaEn && (
                    <p className="text-[10px] text-gray-400 dark:text-[#3d5a72] mt-1.5">{fmtFechaHora(f.observadaEn)}</p>
                  )}
                </div>

                {/* Acciones */}
                <div className="mt-auto flex items-center gap-2 border-t border-gray-100 dark:border-white/[0.06] px-4 py-3">
                  <button
                    type="button"
                    onClick={() => router.push(rutaEdicion(f))}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#185FA5] text-white text-[11.5px] font-semibold shadow-sm hover:bg-[#134a82] hover:shadow-[0_4px_12px_rgba(24,95,165,0.25)] transition-all"
                  >
                    <IconPencil size={13} />
                    Corregir ficha
                  </button>
                  <a
                    href={urlFichaCampoPdf(f.id)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-gray-200 dark:border-white/[0.08] text-[11.5px] font-medium text-gray-600 dark:text-[#8ab4cc] hover:bg-gray-50 dark:hover:bg-[#1a3a5c] transition-colors"
                  >
                    <IconExternalLink size={13} />
                    Ver PDF
                  </a>
                  <button
                    type="button"
                    onClick={() => void reenviar(f)}
                    disabled={reenviando}
                    className="ml-auto flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-[11.5px] font-semibold shadow-sm hover:bg-emerald-700 hover:shadow-[0_4px_12px_rgba(5,150,105,0.25)] transition-all disabled:opacity-50"
                    title="Enviar de nuevo a revisión tras corregir"
                  >
                    {reenviando ? <IconLoader2 size={13} className="animate-spin" /> : <IconSend size={13} />}
                    Reenviar
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
