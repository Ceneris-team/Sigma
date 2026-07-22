'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  IconCircleCheck,
  IconEdit,
  IconExternalLink,
  IconLoader2,
  IconSearch,
  IconSend,
  IconSignature,
  IconTrash,
  IconX,
} from '@tabler/icons-react';
import { apiFetch, getErrorMessage } from '@/lib/api';
import { urlFichaCampoPdf } from '@/lib/ficha-campo-pdf';
import { CampoInformesTabs } from '@/components/campo/CampoInformesTabs';
import { getEstadoFichaBadge } from '@/modules/informes/ficha-estado.util';
import { ResumenBorradorModal } from './ResumenBorradorModal';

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
  const slug = AGENTE_A_RUTA[ficha.agenteNombre] ?? 'dosimetria';
  const params = new URLSearchParams();
  params.set('proyecto_id', ficha.proyectoId);
  params.set('ficha_id', ficha.id);
  return `/campo/${slug}?${params}`;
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

export default function BorradoresPage() {
  const router = useRouter();
  const [borradores, setBorradores] = useState<BorradorFicha[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busqueda, setBusqueda] = useState('');
  const [mensaje, setMensaje] = useState('');
  const [eliminandoId, setEliminandoId] = useState<string | null>(null);
  const [enviandoId, setEnviandoId] = useState<string | null>(null);
  // Ficha cuyo resumen (campos completos/pendientes + firmas) se está mostrando
  // antes de entrar a editarla.
  const [borradorEnResumen, setBorradorEnResumen] = useState<BorradorFicha | null>(null);

  useEffect(() => {
    let cancelled = false;
    apiFetch<BorradorFicha[]>('/monitoreo/fichas/borradores')
      .then((data) => { if (!cancelled) setBorradores(data); })
      .catch((e) => { if (!cancelled) setError(getErrorMessage(e, 'Error al cargar borradores')); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, []);

  const filtrados = useMemo(() => {
    if (!busqueda.trim()) return borradores;
    const q = busqueda.toLowerCase();
    return borradores.filter(
      (b) =>
        (b.nombreEvaluado ?? '').toLowerCase().includes(q) ||
        (b.dniEvaluado ?? '').includes(q) ||
        (b.agenteNombre ?? '').toLowerCase().includes(q) ||
        (b.proyectoNombre ?? '').toLowerCase().includes(q) ||
        (b.puntoMonitoreo ?? '').toLowerCase().includes(q) ||
        (b.codigoCadena ?? '').toLowerCase().includes(q),
    );
  }, [borradores, busqueda]);

  const eliminar = async (id: string) => {
    if (!window.confirm('¿Eliminar este borrador? Esta acción no se puede deshacer.')) return;
    setEliminandoId(id);
    try {
      await apiFetch(`/monitoreo/fichas/${id}`, { method: 'DELETE' });
      setBorradores((prev) => prev.filter((b) => b.id !== id));
    } catch (e) {
      setError(getErrorMessage(e, 'Error al eliminar'));
    } finally {
      setEliminandoId(null);
    }
  };

  const enviarARevision = async (id: string) => {
    if (!window.confirm('¿Enviar esta ficha a revisión? Ya no podrá editarla hasta que el revisor la observe.')) return;
    setEnviandoId(id);
    try {
      await apiFetch(`/monitoreo/fichas/${id}/enviar-revision`, { method: 'PATCH' });
      setBorradores((prev) => prev.filter((b) => b.id !== id));
    } catch (e) {
      setError(getErrorMessage(e, 'Error al enviar a revisión'));
    } finally {
      setEnviandoId(null);
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-4 py-6 space-y-4">
      <CampoInformesTabs />

      <div className="flex items-center justify-between gap-3">
        <h1 className="text-lg font-semibold text-gray-800 dark:text-gray-200">Borradores</h1>
        <span className="text-xs text-gray-400">{filtrados.length} borrador{filtrados.length !== 1 ? 'es' : ''}</span>
      </div>

      <div className="relative">
        <IconSearch size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
        <input
          type="text"
          value={busqueda}
          onChange={(e) => setBusqueda(e.target.value)}
          placeholder="Buscar por nombre, DNI, agente, proyecto..."
          className="w-full pl-9 pr-8 py-2 text-[12px] rounded-lg border border-black/[0.06] dark:border-white/[0.06] bg-white dark:bg-[#0e1c2f] text-gray-700 dark:text-gray-300 outline-none focus:ring-1 focus:ring-[#185FA5]/30"
        />
        {busqueda && (
          <button type="button" onClick={() => setBusqueda('')} className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600">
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
        <div className="text-red-500 text-xs bg-red-50 dark:bg-red-900/20 px-3 py-2 rounded-lg">{error}</div>
      )}

      {loading ? (
        <div className="flex justify-center py-12 text-gray-400">
          <IconLoader2 className="animate-spin mr-2" size={18} /> Cargando borradores...
        </div>
      ) : filtrados.length === 0 ? (
        <div className="text-center py-12 text-gray-400 text-sm">
          {borradores.length === 0
            ? 'No hay fichas en borrador. Usa "Guardar borrador" en cualquier formulario de campo.'
            : 'No se encontraron borradores con esa búsqueda.'}
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-[12px]">
            <thead>
              <tr className="text-left text-gray-500 dark:text-gray-400 border-b border-black/[0.06] dark:border-white/[0.06]">
                <th className="py-2 pr-3 font-medium">Agente</th>
                <th className="py-2 pr-3 font-medium">Estado</th>
                <th className="py-2 pr-3 font-medium">Evaluado / Punto</th>
                <th className="py-2 pr-3 font-medium">Proyecto</th>
                <th className="py-2 pr-3 font-medium">Fecha campo</th>
                <th className="py-2 pr-3 font-medium">Horario</th>
                <th className="py-2 pr-3 font-medium">Actualizado</th>
                <th className="py-2 font-medium text-right">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {filtrados.map((b) => (
                <tr
                  key={b.id}
                  className="border-b border-black/[0.04] dark:border-white/[0.04] hover:bg-gray-50/50 dark:hover:bg-white/[0.02]"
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
                    <button
                      type="button"
                      onClick={() => setBorradorEnResumen(b)}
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
                  <td className="py-2.5 pr-3 text-gray-600 dark:text-gray-400 max-w-[140px] truncate" title={b.proyectoNombre}>
                    {b.proyectoCodigo ?? ''} {b.proyectoNombre}
                  </td>
                  <td className="py-2.5 pr-3 text-gray-600 dark:text-gray-400">{fmtFecha(b.fechaCampo)}</td>
                  <td className="py-2.5 pr-3 text-gray-600 dark:text-gray-400">{fmtHora(b.horaInicio)} – {fmtHora(b.horaFin)}</td>
                  <td className="py-2.5 pr-3 text-gray-400">{fmtFecha(b.updatedAt)}</td>
                  <td className="py-2.5 text-right">
                    <div className="flex items-center justify-end gap-1">
                      <button
                        type="button"
                        onClick={() => setBorradorEnResumen(b)}
                        className="p-1.5 rounded-md text-[#185FA5] hover:bg-[#185FA5]/10"
                        title="Abrir borrador (resumen de campos y firmas)"
                      >
                        <IconEdit size={14} />
                      </button>
                      <button
                        type="button"
                        onClick={() => router.push(`/campo/firmas/${b.id}`)}
                        className="p-1.5 rounded-md text-amber-700 hover:bg-amber-50 dark:hover:bg-amber-900/20"
                        title="Completar firmas (monitorista, trabajador, SOMA)"
                      >
                        <IconSignature size={14} />
                      </button>
                      <button
                        type="button"
                        onClick={() => void enviarARevision(b.id)}
                        disabled={enviandoId === b.id}
                        className="p-1.5 rounded-md text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-900/20 disabled:opacity-50"
                        title="Enviar a revisión"
                      >
                        {enviandoId === b.id ? <IconLoader2 size={14} className="animate-spin" /> : <IconSend size={14} />}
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
                        onClick={() => void eliminar(b.id)}
                        disabled={eliminandoId === b.id}
                        className="p-1.5 rounded-md text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 disabled:opacity-50"
                        title="Eliminar borrador"
                      >
                        {eliminandoId === b.id ? <IconLoader2 size={14} className="animate-spin" /> : <IconTrash size={14} />}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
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
          onCompletarFirmas={() => router.push(`/campo/firmas/${borradorEnResumen.id}`)}
          onCerrar={() => setBorradorEnResumen(null)}
          onEnviadoAInformes={(mensaje) => {
            const id = borradorEnResumen.id;
            setBorradorEnResumen(null);
            setBorradores((prev) => prev.filter((b) => b.id !== id));
            setMensaje(mensaje);
          }}
        />
      )}
    </div>
  );
}
