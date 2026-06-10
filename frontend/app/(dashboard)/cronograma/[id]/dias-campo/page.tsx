'use client';

// app/(dashboard)/cronograma/[id]/dias-campo/page.tsx
// HU-15: Registrar días de campo — restringido al bloque Campo

import { useEffect, useState, useCallback, use, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import {
  IconArrowLeft,
  IconChevronRight,
  IconLoader2,
  IconCheck,
  IconAlertTriangle,
  IconInfoCircle,
  IconPick,
  IconTrash,
  IconX,
  IconSelectAll,
} from '@tabler/icons-react';

const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

// ── Tipos ─────────────────────────────────────────────────────────────────────

interface Proyecto {
  id: string;
  nombre: string;
  fechaInicio: string;
  fechaFin: string;
  cliente: { razonSocial: string };
  sede: { nombre: string };
}

interface BloqueProyectado {
  tipo_bloque: 'traslado' | 'induccion' | 'campo';
  fecha_inicio: string;
  fecha_fin: string;
  orden: number;
  duracion_dias: number;
}

interface DiaCampo {
  id: string;
  proyecto_id: string;
  fecha: string;
  tipo_dia: string;
  notas: string | null;
  registrado_por: string | null;
  created_at: string;
}

interface RegistrarResponse {
  insertados: number;
  duplicados: string[];
  dias: DiaCampo[];
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function fmtCorto(fecha: string) {
  return new Date(fecha + 'T12:00:00').toLocaleDateString('es-PE', {
    day: '2-digit', month: 'short', year: 'numeric',
  });
}

function fmtLargo(fecha: string) {
  const s = new Date(fecha + 'T12:00:00').toLocaleDateString('es-PE', {
    weekday: 'long', day: '2-digit', month: 'long',
  });
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function nombreMes(year: number, month: number) {
  const s = new Date(year, month, 1).toLocaleDateString('es-PE', {
    month: 'long', year: 'numeric',
  });
  return s.charAt(0).toUpperCase() + s.slice(1);
}

// Celdas del mes: null = vacía (offset), string = 'YYYY-MM-DD'
function celdasMes(year: number, month: number): (string | null)[] {
  const primerDia = new Date(year, month, 1).getDay();
  const offset    = primerDia === 0 ? 6 : primerDia - 1;
  const totalDias = new Date(year, month + 1, 0).getDate();
  const celdas: (string | null)[] = Array(offset).fill(null);
  for (let d = 1; d <= totalDias; d++) {
    celdas.push(
      `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
    );
  }
  while (celdas.length % 7 !== 0) celdas.push(null);
  return celdas;
}

// Todas las fechas dentro de un rango inclusive
function fechasEnRango(inicio: string, fin: string): string[] {
  const result: string[] = [];
  const cur = new Date(inicio + 'T12:00:00');
  const end = new Date(fin + 'T12:00:00');
  while (cur <= end) {
    result.push(cur.toISOString().slice(0, 10));
    cur.setDate(cur.getDate() + 1);
  }
  return result;
}

// ── Tipos de estado de cada celda del calendario ──────────────────────────────

type EstadoCelda =
  | 'confirmada'    // ya en BD — azul sólido
  | 'pendiente'     // seleccionada sin confirmar — azul claro con anillo
  | 'disponible'    // dentro del bloque campo, libre — hover azul
  | 'traslado'      // dentro del rango proyecto pero en bloque traslado — gris con label
  | 'induccion'     // ídem para inducción
  | 'fuera';        // fuera del rango del proyecto — casi invisible

function getEstadoCelda(
  fecha: string,
  bloqueCampo: { inicio: string; fin: string } | null,
  bloquesOtros: { tipo: string; inicio: string; fin: string }[],
  rangoProyecto: { inicio: string; fin: string },
  confirmadas: Set<string>,
  pendientes: Set<string>,
): EstadoCelda {
  // Fuera del proyecto
  if (fecha < rangoProyecto.inicio || fecha > rangoProyecto.fin) return 'fuera';

  // Confirmada en BD
  if (confirmadas.has(fecha)) return 'confirmada';

  // Pendiente de confirmar
  if (pendientes.has(fecha)) return 'pendiente';

  // Bloque campo
  if (bloqueCampo && fecha >= bloqueCampo.inicio && fecha <= bloqueCampo.fin) {
    return 'disponible';
  }

  // Otros bloques (traslado / induccion)
  for (const b of bloquesOtros) {
    if (fecha >= b.inicio && fecha <= b.fin) {
      return b.tipo as EstadoCelda;
    }
  }

  return 'fuera';
}

// ── Estilos visuales por tipo de bloque ───────────────────────────────────────

const CELDA_ESTILOS: Record<
  EstadoCelda,
  {
    wrapper: string;
    inner?: string;
    label?: string;
    title: (fecha: string) => string;
  }
> = {
  confirmada: {
    wrapper: 'bg-[#185FA5] text-white shadow-sm cursor-default',
    title: (f) => `Campo confirmado: ${fmtCorto(f)}`,
  },
  pendiente: {
    wrapper:
      'bg-[#185FA5]/15 dark:bg-[#185FA5]/25 text-[#185FA5] dark:text-[#5ba3d9] ring-2 ring-[#185FA5]/60 cursor-pointer hover:bg-[#185FA5]/25',
    title: (f) => `Campo por confirmar: ${fmtCorto(f)}`,
  },
  disponible: {
    wrapper:
      'bg-amber-50 dark:bg-amber-950/25 text-amber-800 dark:text-amber-300 border border-amber-200/80 dark:border-amber-800/60 cursor-pointer hover:bg-amber-100 dark:hover:bg-amber-950/40 hover:border-amber-300',
    title: (f) => `Campo disponible: ${fmtCorto(f)}`,
  },
  traslado: {
    wrapper:
      'bg-orange-100 dark:bg-orange-950/40 text-orange-800 dark:text-orange-200 border-2 border-orange-300 dark:border-orange-700 cursor-not-allowed',
    inner:
      'absolute inset-[18%] rounded-md bg-orange-500 dark:bg-orange-500/90 shadow-inner',
    label: 'T',
    title: (f) => `Traslado: ${fmtCorto(f)}`,
  },
  induccion: {
    wrapper:
      'bg-violet-100 dark:bg-violet-950/40 text-violet-800 dark:text-violet-200 border-2 border-violet-300 dark:border-violet-700 cursor-not-allowed',
    inner:
      'absolute inset-[18%] rounded-md bg-violet-500 dark:bg-violet-500/90 shadow-inner',
    label: 'I',
    title: (f) => `Inducción: ${fmtCorto(f)}`,
  },
  fuera: {
    wrapper: 'text-gray-200 dark:text-[#1a2e40] cursor-not-allowed',
    title: (f) => f,
  },
};

// ── Componente calendario ─────────────────────────────────────────────────────

function CalendarioInteractivo({
  year,
  month,
  bloqueCampo,
  bloquesOtros,
  rangoProyecto,
  confirmadas,
  pendientes,
  onToggle,
}: {
  year: number;
  month: number;
  bloqueCampo: { inicio: string; fin: string } | null;
  bloquesOtros: { tipo: string; inicio: string; fin: string }[];
  rangoProyecto: { inicio: string; fin: string };
  confirmadas: Set<string>;
  pendientes: Set<string>;
  onToggle: (fecha: string) => void;
}) {
  const celdas = celdasMes(year, month);

  return (
    <div>
      {/* Cabecera días semana */}
      <div className="grid grid-cols-7 mb-1">
        {['L', 'M', 'M', 'J', 'V', 'S', 'D'].map((d, i) => (
          <div key={i} className="text-center text-[11px] font-semibold text-gray-400 dark:text-[#3d5a72] py-1">
            {d}
          </div>
        ))}
      </div>

      {/* Celdas */}
      <div className="grid grid-cols-7 gap-1">
        {celdas.map((fecha, i) => {
          if (!fecha) return <div key={i} />;

          const estado = getEstadoCelda(
            fecha, bloqueCampo, bloquesOtros, rangoProyecto, confirmadas, pendientes,
          );

          const esClickeable = estado === 'disponible' || estado === 'pendiente';
          const estilo = CELDA_ESTILOS[estado];
          const dia = fecha.slice(8);

          return (
            <button
              key={i}
              type="button"
              disabled={!esClickeable}
              onClick={() => esClickeable && onToggle(fecha)}
              className={`relative w-full aspect-square flex items-center justify-center rounded-lg text-[13px] font-semibold select-none transition-all duration-100 overflow-hidden ${estilo.wrapper}`}
              title={estilo.title(fecha)}
            >
              {estilo.inner && <span className={estilo.inner} aria-hidden />}
              <span
                className={`relative z-10 leading-none ${
                  estilo.inner ? 'text-white drop-shadow-sm' : ''
                }`}
              >
                {dia}
              </span>
              {estilo.label && (
                <span className="absolute top-[3px] right-[4px] z-10 text-[7px] font-bold opacity-80 leading-none">
                  {estilo.label}
                </span>
              )}
              {estado === 'confirmada' && (
                <span className="absolute bottom-[3px] left-1/2 -translate-x-1/2 z-10 w-[3px] h-[3px] rounded-full bg-white/80" />
              )}
            </button>
          );
        })}
      </div>

      {/* Leyenda */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 mt-3 pt-3 border-t border-black/[0.06] dark:border-white/[0.05]">
        <LeyendaItem
          swatch={
            <span className="relative w-4 h-4 rounded border-2 border-orange-300 bg-orange-100 overflow-hidden">
              <span className="absolute inset-[18%] rounded-sm bg-orange-500" />
            </span>
          }
          label="Traslado"
        />
        <LeyendaItem
          swatch={
            <span className="relative w-4 h-4 rounded border-2 border-violet-300 bg-violet-100 overflow-hidden">
              <span className="absolute inset-[18%] rounded-sm bg-violet-500" />
            </span>
          }
          label="Inducción"
        />
        <LeyendaItem
          swatch={<span className="w-4 h-4 rounded bg-amber-100 dark:bg-amber-950/40 border border-amber-200" />}
          label="Campo disponible"
        />
        <LeyendaItem
          swatch={<span className="w-4 h-4 rounded bg-[#185FA5]/20 ring-2 ring-[#185FA5]/50" />}
          label="Por confirmar"
        />
        <LeyendaItem
          swatch={<span className="w-4 h-4 rounded bg-[#185FA5]" />}
          label="Campo confirmado"
        />
      </div>
    </div>
  );
}

function LeyendaItem({ swatch, label }: { swatch: ReactNode; label: string }) {
  return (
    <div className="flex items-center gap-1.5">
      {swatch}
      <span className="text-[10px] text-gray-400 dark:text-[#3d5a72]">{label}</span>
    </div>
  );
}

// ── Página principal ──────────────────────────────────────────────────────────

export default function DiasCampoPage({ params }: { params: Promise<{ id: string }> }) {
  const { id: proyectoId } = use(params);
  const router = useRouter();

  const [proyecto, setProyecto]               = useState<Proyecto | null>(null);
  const [bloques, setBloques]                 = useState<BloqueProyectado[]>([]);
  const [cargando, setCargando]               = useState(true);
  const [diasRegistrados, setDiasRegistrados] = useState<DiaCampo[]>([]);
  const [pendientes, setPendientes]           = useState<Set<string>>(new Set());
  const [guardando, setGuardando]             = useState(false);
  const [feedback, setFeedback]               = useState<{
    tipo: 'success' | 'warning' | 'error';
    mensaje: string;
  } | null>(null);

  const ahora = new Date();
  const [calMes, setCalMes]   = useState(ahora.getMonth());
  const [calAnio, setCalAnio] = useState(ahora.getFullYear());

  // ── Carga inicial ───────────────────────────────────────────────────────────

  useEffect(() => {
    const init = async () => {
      try {
        const [rProy, rBloques, rDias] = await Promise.all([
          fetch(`${API}/proyectos/${proyectoId}`, { credentials: 'include' }),
          fetch(`${API}/cronograma/proyectos/${proyectoId}/bloques`, { credentials: 'include' }),
          fetch(`${API}/cronograma/proyectos/${proyectoId}/dias-campo`, { credentials: 'include' }),
        ]);

        if (!rProy.ok) throw new Error('No se pudo cargar el proyecto');
        const proy    = await rProy.json();
        const bloques = await rBloques.json();
        const dias    = await rDias.json();

        setProyecto(proy);
        setBloques(Array.isArray(bloques) ? bloques : []);
        setDiasRegistrados(dias.dias ?? []);

        // Posicionar el calendario en el mes de inicio del bloque campo
        const bloqueCampo = (Array.isArray(bloques) ? bloques : [])
          .find((b: BloqueProyectado) => b.tipo_bloque === 'campo');

        const fechaRef = bloqueCampo?.fecha_inicio ?? proy?.fechaInicio;
        if (fechaRef) {
          const [y, m] = fechaRef.split('-').map(Number);
          setCalAnio(y);
          setCalMes(m - 1);
        }
      } catch (e) {
        console.error(e);
      } finally {
        setCargando(false);
      }
    };
    void init();
  }, [proyectoId]);

  // ── Derivados de bloques ────────────────────────────────────────────────────

  const bloqueCampo = bloques.find(b => b.tipo_bloque === 'campo') ?? null;
  const bloquesOtros = bloques
    .filter(b => b.tipo_bloque !== 'campo')
    .map(b => ({ tipo: b.tipo_bloque, inicio: b.fecha_inicio, fin: b.fecha_fin }));

  const rangoProyecto = proyecto
    ? { inicio: proyecto.fechaInicio, fin: proyecto.fechaFin }
    : { inicio: '', fin: '' };

  // ── Toggle de día ───────────────────────────────────────────────────────────

  const handleToggle = useCallback((fecha: string) => {
    setFeedback(null);
    setPendientes(prev => {
      const next = new Set(prev);
      if (next.has(fecha)) { next.delete(fecha); } else { next.add(fecha); }
      return next;
    });
  }, []);

  // ── Seleccionar todos los días del bloque campo (sin confirmados) ───────────

  const handleSeleccionarTodos = useCallback(() => {
    if (!bloqueCampo) return;
    const confirmadas = new Set(diasRegistrados.map(d => d.fecha));
    const todas = fechasEnRango(bloqueCampo.fecha_inicio, bloqueCampo.fecha_fin)
      .filter(f => !confirmadas.has(f));
    setPendientes(new Set(todas));
  }, [bloqueCampo, diasRegistrados]);

  const handleLimpiar = useCallback(() => setPendientes(new Set()), []);

  // ── Confirmar días ──────────────────────────────────────────────────────────

  const handleConfirmar = async () => {
    if (pendientes.size === 0) return;
    setGuardando(true);
    setFeedback(null);

    try {
      const res = await fetch(
        `${API}/cronograma/proyectos/${proyectoId}/dias-campo`,
        {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ fechas: Array.from(pendientes).sort() }),
        },
      );

      const data: RegistrarResponse = await res.json();

      if (!res.ok) {
        setFeedback({ tipo: 'error', mensaje: (data as { message?: string }).message ?? 'Error al registrar los días.' });
        return;
      }

      setDiasRegistrados(data.dias);
      setPendientes(new Set());

      setFeedback({
        tipo: data.duplicados.length > 0 ? 'warning' : 'success',
        mensaje: data.duplicados.length > 0
          ? `Se registraron ${data.insertados} día(s). ${data.duplicados.length} ya existían y fueron omitidos.`
          : `${data.insertados} día(s) de campo confirmados correctamente.`,
      });
    } catch {
      setFeedback({ tipo: 'error', mensaje: 'Error de conexión con el servidor.' });
    } finally {
      setGuardando(false);
    }
  };

  // ── Eliminar día confirmado ─────────────────────────────────────────────────

  const handleEliminar = async (diaId: string, fecha: string) => {
    if (!confirm(`¿Eliminar el día ${fmtCorto(fecha)}?`)) return;
    try {
      const res = await fetch(
        `${API}/cronograma/proyectos/${proyectoId}/dias-campo/${diaId}`,
        { method: 'DELETE', credentials: 'include' },
      );
      if (res.ok) {
        setDiasRegistrados(prev => prev.filter(d => d.id !== diaId));
        setFeedback({ tipo: 'success', mensaje: `Día ${fmtCorto(fecha)} eliminado.` });
      }
    } catch {
      setFeedback({ tipo: 'error', mensaje: 'Error al eliminar el día.' });
    }
  };

  // ── Navegación de meses ─────────────────────────────────────────────────────

  const irMesAnterior = () => {
    if (calMes === 0) { setCalMes(11); setCalAnio(y => y - 1); }
    else setCalMes(m => m - 1);
  };
  const irMesSiguiente = () => {
    if (calMes === 11) { setCalMes(0); setCalAnio(y => y + 1); }
    else setCalMes(m => m + 1);
  };

  // ── Loading / error ─────────────────────────────────────────────────────────

  if (cargando) {
    return (
      <div className="flex items-center justify-center h-64 gap-2 text-gray-400 dark:text-[#3d5a72] text-[13px]">
        <IconLoader2 size={16} className="animate-spin" /> Cargando proyecto...
      </div>
    );
  }

  if (!proyecto) {
    return (
      <div className="flex items-center justify-center h-64 text-gray-400 dark:text-[#3d5a72] text-[13px]">
        Proyecto no encontrado.
      </div>
    );
  }

  // Si no hay bloque campo todavía (cronograma no activado)
  if (!bloqueCampo) {
    return (
      <div className="max-w-5xl mx-auto">
        <div className="flex items-center gap-2 mb-6 text-[12px] text-gray-400 dark:text-[#3d5a72]">
          <button onClick={() => router.push('/cronograma')} className="flex items-center gap-1.5 hover:text-gray-600 transition-colors">
            <IconArrowLeft size={13} /> Cronograma
          </button>
        </div>
        <div className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] dark:border-white/[0.07] rounded-xl p-8 text-center">
          <IconAlertTriangle size={24} className="text-amber-400 mx-auto mb-3" />
          <p className="text-[14px] font-medium text-gray-700 dark:text-[#8ab4cc] mb-1">Cronograma no activado</p>
          <p className="text-[12px] text-gray-400 dark:text-[#3d5a72]">
            Primero debes activar el cronograma del proyecto para poder registrar días de campo.
          </p>
          <button
            onClick={() => router.push(`/cronograma/${proyectoId}/activar`)}
            className="mt-4 px-4 py-2 rounded-lg bg-[#185FA5] text-white text-[13px] font-medium hover:bg-[#1450a0] transition-colors"
          >
            Activar cronograma
          </button>
        </div>
      </div>
    );
  }

  const confirmadasSet = new Set(diasRegistrados.map(d => d.fecha));
  const totalDias = diasRegistrados.length + pendientes.size;

  // ── Render ──────────────────────────────────────────────────────────────────

  return (
    <div className="max-w-5xl mx-auto">

      {/* Breadcrumb */}
      <div className="flex items-center gap-2 mb-6 text-[12px] text-gray-400 dark:text-[#3d5a72]">
        <button
          onClick={() => router.push('/cronograma')}
          className="flex items-center gap-1.5 hover:text-gray-600 dark:hover:text-[#5a7a95] transition-colors"
        >
          <IconArrowLeft size={13} /> Cronograma
        </button>
        <IconChevronRight size={11} className="opacity-40" />
        <span className="truncate text-gray-500 dark:text-[#5a7a95] max-w-[200px]">{proyecto.nombre}</span>
        <IconChevronRight size={11} className="opacity-40" />
        <span className="text-gray-700 dark:text-[#8ab4cc]">Días de campo</span>
      </div>

      {/* Header del proyecto */}
      <div className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] dark:border-white/[0.07] rounded-xl p-5 mb-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <IconPick size={14} className="text-[#185FA5] dark:text-[#5ba3d9]" />
              <p className="text-[11px] text-gray-400 dark:text-[#3d5a72] uppercase tracking-wide font-medium">
                Registrar días de campo
              </p>
            </div>
            <h1 className="text-[17px] font-semibold text-gray-800 dark:text-[#8ab4cc]">{proyecto.nombre}</h1>
            <p className="text-[12px] text-gray-400 dark:text-[#3d5a72] mt-1">
              {proyecto.cliente?.razonSocial} · {proyecto.sede?.nombre}
            </p>
          </div>

          {/* Rango del bloque campo — no el proyecto completo */}
          <div className="flex flex-col items-end gap-1.5 flex-shrink-0">
            <div className="flex items-center gap-1.5 text-[11px] text-gray-400 dark:text-[#3d5a72] bg-amber-50 dark:bg-amber-950/30 rounded-lg px-3 py-2 border border-amber-200 dark:border-amber-800">
              <IconPick size={11} className="text-amber-500" />
              <span className="font-medium text-amber-700 dark:text-amber-400">Bloque campo:</span>
              <span>{fmtCorto(bloqueCampo.fecha_inicio)}</span>
              <span className="opacity-40">—</span>
              <span>{fmtCorto(bloqueCampo.fecha_fin)}</span>
              <span className="ml-1 text-amber-500 dark:text-amber-500 font-semibold">{bloqueCampo.duracion_dias}d</span>
            </div>
            <p className="text-[10px] text-gray-300 dark:text-[#2a4a62]">
              Proyecto: {fmtCorto(proyecto.fechaInicio)} — {fmtCorto(proyecto.fechaFin)}
            </p>
          </div>
        </div>

        {/* Info */}
        <div className="flex items-start gap-2 mt-4 p-3 rounded-lg bg-blue-50 dark:bg-[#0a1929] border border-blue-100 dark:border-[#1a3a5c]">
          <IconInfoCircle size={13} className="text-blue-400 dark:text-[#3d6a8a] mt-0.5 flex-shrink-0" />
          <p className="text-[11px] text-blue-600 dark:text-[#5a7a95] leading-relaxed">
            Solo puedes registrar días dentro del bloque campo ({fmtCorto(bloqueCampo.fecha_inicio)} — {fmtCorto(bloqueCampo.fecha_fin)}).
            Los días de traslado e inducción aparecen en el calendario pero no son seleccionables.
            Total programado: <strong>{totalDias}</strong> día{totalDias !== 1 ? 's' : ''}.
          </p>
        </div>
      </div>

      {/* Feedback */}
      {feedback && (
        <div className={`flex items-start gap-2.5 p-3 rounded-lg border mb-4 text-[11.5px] ${
          feedback.tipo === 'success'
            ? 'bg-green-50 dark:bg-green-950/40 border-green-200 dark:border-green-800 text-green-700 dark:text-green-400'
            : feedback.tipo === 'warning'
            ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-400'
            : 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-800 text-red-700 dark:text-red-400'
        }`}>
          {feedback.tipo === 'success'
            ? <IconCheck size={13} className="mt-0.5 flex-shrink-0" />
            : <IconAlertTriangle size={13} className="mt-0.5 flex-shrink-0" />
          }
          <span className="flex-1">{feedback.mensaje}</span>
          <button onClick={() => setFeedback(null)} className="opacity-50 hover:opacity-100">
            <IconX size={12} />
          </button>
        </div>
      )}

      {/* Layout 2 columnas */}
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_360px] gap-5">

        {/* ── Calendario ─────────────────────────────────────────────────── */}
        <div className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] dark:border-white/[0.07] rounded-xl overflow-hidden">

          {/* Cabecera con navegación */}
          <div className="flex items-center justify-between px-5 py-3.5 border-b border-black/[0.06] dark:border-white/[0.05]">
            <div className="flex items-center gap-2">
              <button
                onClick={irMesAnterior}
                className="w-7 h-7 rounded-lg flex items-center justify-center text-gray-400 dark:text-[#3d5a72] hover:bg-gray-100 dark:hover:bg-white/[0.06] transition-colors font-bold text-[16px]"
              >‹</button>
              <h2 className="text-[13px] font-semibold text-gray-700 dark:text-[#7a9ab5] min-w-[160px] text-center">
                {nombreMes(calAnio, calMes)}
              </h2>
              <button
                onClick={irMesSiguiente}
                className="w-7 h-7 rounded-lg flex items-center justify-center text-gray-400 dark:text-[#3d5a72] hover:bg-gray-100 dark:hover:bg-white/[0.06] transition-colors font-bold text-[16px]"
              >›</button>
            </div>

            <div className="flex items-center gap-2">
              {pendientes.size > 0 && (
                <button
                  onClick={handleLimpiar}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-medium text-gray-400 dark:text-[#3d5a72] hover:bg-gray-100 dark:hover:bg-white/[0.06] transition-colors border border-black/[0.07] dark:border-white/[0.07]"
                >
                  <IconX size={11} /> Limpiar ({pendientes.size})
                </button>
              )}
              <button
                onClick={handleSeleccionarTodos}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-medium text-[#185FA5] dark:text-[#5ba3d9] hover:bg-[#185FA5]/10 dark:hover:bg-[#185FA5]/20 transition-colors border border-[#185FA5]/20 dark:border-[#185FA5]/30"
              >
                <IconSelectAll size={11} /> Seleccionar todos
              </button>
            </div>
          </div>

          <div className="p-5">
            <CalendarioInteractivo
              year={calAnio}
              month={calMes}
              bloqueCampo={bloqueCampo
                ? { inicio: bloqueCampo.fecha_inicio, fin: bloqueCampo.fecha_fin }
                : null}
              bloquesOtros={bloquesOtros}
              rangoProyecto={rangoProyecto}
              confirmadas={confirmadasSet}
              pendientes={pendientes}
              onToggle={handleToggle}
            />
          </div>

          <div className="px-5 pb-4 text-[11px] text-gray-400 dark:text-[#3d5a72] text-center">
            Haz clic en los días del bloque campo para seleccionarlos · Clic de nuevo para deseleccionar
          </div>
        </div>

        {/* ── Panel derecho ───────────────────────────────────────────────── */}
        <div className="flex flex-col gap-4">

          {/* Por confirmar */}
          <div className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] dark:border-white/[0.07] rounded-xl overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 border-b border-black/[0.06] dark:border-white/[0.05]">
              <h2 className="text-[12px] font-semibold text-gray-600 dark:text-[#5a7a95] uppercase tracking-wide">
                Por confirmar
              </h2>
              {pendientes.size > 0 && (
                <span className="text-[10px] font-semibold bg-[#185FA5]/10 dark:bg-[#185FA5]/20 text-[#185FA5] dark:text-[#5ba3d9] px-2 py-0.5 rounded-full">
                  {pendientes.size} día{pendientes.size !== 1 ? 's' : ''}
                </span>
              )}
            </div>
            <div className="p-3">
              {pendientes.size === 0 ? (
                <p className="text-[12px] text-gray-300 dark:text-[#2a4a62] text-center py-4">
                  Selecciona días en el calendario
                </p>
              ) : (
                <div className="flex flex-col gap-1 max-h-[180px] overflow-y-auto">
                  {Array.from(pendientes).sort().map(fecha => (
                    <div key={fecha} className="flex items-center justify-between px-2.5 py-2 rounded-lg bg-[#185FA5]/5 dark:bg-[#185FA5]/10">
                      <span className="text-[12px] text-[#185FA5] dark:text-[#5ba3d9] font-medium">
                        {fmtLargo(fecha)}
                      </span>
                      <button
                        onClick={() => handleToggle(fecha)}
                        className="text-gray-300 dark:text-[#2a4a62] hover:text-red-400 transition-colors p-0.5"
                      >
                        <IconX size={12} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div className="px-3 pb-3">
              <button
                onClick={handleConfirmar}
                disabled={pendientes.size === 0 || guardando}
                className={`w-full py-2.5 rounded-lg text-[13px] font-semibold transition-all flex items-center justify-center gap-2
                  ${pendientes.size === 0 || guardando
                    ? 'bg-gray-100 dark:bg-white/[0.04] text-gray-300 dark:text-[#2a4a62] cursor-not-allowed'
                    : 'bg-[#185FA5] hover:bg-[#1450a0] text-white shadow-sm'
                  }`}
              >
                {guardando
                  ? <><IconLoader2 size={14} className="animate-spin" /> Guardando...</>
                  : <><IconCheck size={14} /> Confirmar {pendientes.size > 0 ? `${pendientes.size} día${pendientes.size !== 1 ? 's' : ''}` : 'días'}</>
                }
              </button>
            </div>
          </div>

          {/* Días confirmados */}
          <div className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] dark:border-white/[0.07] rounded-xl overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 border-b border-black/[0.06] dark:border-white/[0.05]">
              <h2 className="text-[12px] font-semibold text-gray-600 dark:text-[#5a7a95] uppercase tracking-wide">
                Días confirmados
              </h2>
              {diasRegistrados.length > 0 && (
                <span className="text-[10px] font-semibold bg-green-50 dark:bg-green-950/40 text-green-600 dark:text-green-400 px-2 py-0.5 rounded-full">
                  {diasRegistrados.length} día{diasRegistrados.length !== 1 ? 's' : ''}
                </span>
              )}
            </div>
            <div className="p-3">
              {diasRegistrados.length === 0 ? (
                <p className="text-[12px] text-gray-300 dark:text-[#2a4a62] text-center py-4">
                  Aún no hay días confirmados
                </p>
              ) : (
                <div className="flex flex-col gap-1 max-h-[240px] overflow-y-auto">
                  {diasRegistrados.map(d => (
                    <div key={d.id} className="flex items-center justify-between px-2.5 py-2 rounded-lg hover:bg-gray-50 dark:hover:bg-white/[0.03] group">
                      <div className="flex items-center gap-2">
                        <div className="w-1.5 h-1.5 rounded-full bg-[#185FA5] flex-shrink-0" />
                        <span className="text-[12px] text-gray-600 dark:text-[#7a9ab5]">{fmtLargo(d.fecha)}</span>
                      </div>
                      <button
                        onClick={() => handleEliminar(d.id, d.fecha)}
                        className="opacity-0 group-hover:opacity-100 text-gray-300 dark:text-[#2a4a62] hover:text-red-400 transition-all p-0.5"
                        title="Eliminar día"
                      >
                        <IconTrash size={12} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

        </div>
      </div>
    </div>
  );
}