'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { IconClockHour4, IconArrowRight } from '@tabler/icons-react';
import { apiFetch, getErrorMessage } from '@/lib/api';

const CV_ACCENT = 'rgb(255, 225, 108)';

interface ProyectoCV {
  id: string;
  codigo: string | null;
  nombre: string;
}

interface BorradorFicha {
  id: string;
  proyectoId: string;
  estado: string;
  fechaCampo: string;
  nombreEvaluado: string | null;
  proyectoNombre: string;
  agenteNombre: string;
  codigoCadena: string | null;
  nombreMonitorista: string | null;
}

// Mismo mapeo que `BorradoresTabContent`: nombre del agente en BD -> slug de
// ruta de Cerro Verde (Vibración comparte pantalla entre sus dos agentes).
const AGENTE_NOMBRE_A_RUTA_CV: Record<string, string> = {
  'Dosimetría': 'dosimetria',
  'Vibración Mano Brazo': 'vibracion',
  'Vibración Cuerpo Completo': 'vibracion',
  // `Polvo Respirable y Sílice` y `Ácido Sulfúrico (Neblinas Ácidas)` son los
  // nombres REALES en `agentes_monitoreo` — las claves anteriores ('Polvo',
  // 'Neblina Ácida') nunca calzaban con ninguna ficha real.
  'Polvo Respirable y Sílice': 'polvo',
  'Arsénico': 'arsenico',
  'Humos Metálicos': 'humos-metalicos',
  'Plomo': 'plomo',
  'Ácido Sulfúrico (Neblinas Ácidas)': 'neblina-acida',
  'Metales Pesados': 'metales-pesados',
  'Iluminación': 'iluminacion',
  'Sonometría': 'sonometria',
  'COV': 'gases-voc',
  'COVs': 'gases-voc',
  'Gases VOC Blackline': 'gases-voc-blackline',
  'Gases SO2 y H2S': 'gases-so2-h2s',
  'Ácido Inorgánico Volátil': 'acido-inorganico-volatil',
};

/** Cadenas que un monitorista de campo entregó con "Pasar a revisión"
 *  (estado `pendiente_oficina`) y aún nadie generó — cualquier monitorista
 *  puede completarlas. Solo se muestra a monitoristas, en el panel principal
 *  de Cerro Verde. */
export function PorCompletarWidget() {
  const router = useRouter();
  const [items, setItems] = useState<BorradorFicha[]>([]);
  const [cargando, setCargando] = useState(true);

  useEffect(() => {
    let vivo = true;
    Promise.all([
      apiFetch<ProyectoCV[]>('/monitoreo/proyectos?programa=CV'),
      apiFetch<BorradorFicha[]>('/monitoreo/fichas/pendientes-oficina'),
    ])
      .then(([proyectosCV, pendientes]) => {
        if (!vivo) return;
        const nombresCV = new Set(proyectosCV.map((p) => p.nombre));
        setItems(
          pendientes.filter(
            (b) => nombresCV.has(b.proyectoNombre) && b.agenteNombre in AGENTE_NOMBRE_A_RUTA_CV,
          ),
        );
      })
      .catch(() => {
        // Widget informativo del panel principal: si falla, simplemente no se
        // muestra nada (el detalle real y el mensaje de error viven en Borradores).
      })
      .finally(() => {
        if (vivo) setCargando(false);
      });
    return () => {
      vivo = false;
    };
  }, []);

  const continuar = (b: BorradorFicha) => {
    const slug = AGENTE_NOMBRE_A_RUTA_CV[b.agenteNombre];
    if (!slug) return;
    const params = new URLSearchParams();
    params.set('proyectoId', b.proyectoId);
    params.set('ficha_id', b.id);
    router.push(`/inicioCV/${slug}?${params}`);
  };

  if (cargando || items.length === 0) return null;

  const visibles = items.slice(0, 6);

  return (
    <section>
      <div className="mb-3 flex items-center justify-between px-0.5">
        <h3 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--lg-on-surface-variant)]">
          Cadenas por completar
        </h3>
        <button
          type="button"
          onClick={() => router.push('/inicioCV/nueva-ficha?tab=por-completar')}
          className="text-[11px] font-medium text-[var(--lg-on-surface-variant)] hover:text-[var(--lg-on-surface)] transition-colors"
        >
          Ver todas →
        </button>
      </div>
      <div className="rounded-2xl border border-[var(--lg-overlay-border)] bg-[var(--lg-surface-container)] divide-y divide-[var(--lg-overlay-border)]">
        {visibles.map((b) => (
          <button
            key={b.id}
            type="button"
            onClick={() => continuar(b)}
            className="w-full flex items-center justify-between gap-3 px-5 py-3.5 text-left transition-colors hover:bg-[var(--lg-overlay-medium)]"
          >
            <div className="min-w-0 flex items-center gap-3">
              <span
                className="inline-flex items-center gap-1 shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide"
                style={{ color: CV_ACCENT, background: 'rgba(255, 225, 108, 0.10)', border: '1px solid rgba(255, 225, 108, 0.30)' }}
              >
                <IconClockHour4 size={11} />
                Por completar
              </span>
              <div className="min-w-0">
                <p className="truncate text-[13px] font-medium text-[var(--lg-on-surface)] font-mono">
                  {b.codigoCadena || `${b.agenteNombre} — ${b.nombreEvaluado || 'Sin colaborador'}`}
                </p>
                <p className="truncate text-[11px] text-[var(--lg-on-surface-variant)]">
                  {b.agenteNombre} · Iniciada por {b.nombreMonitorista || 'desconocido'}
                </p>
              </div>
            </div>
            <IconArrowRight size={16} className="shrink-0 text-[var(--lg-on-surface-variant)]" />
          </button>
        ))}
      </div>
    </section>
  );
}
