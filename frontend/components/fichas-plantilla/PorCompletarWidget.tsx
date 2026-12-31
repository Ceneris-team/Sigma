'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { IconClockHour4, IconArrowRight } from '@tabler/icons-react';
import { apiFetch } from '@/lib/api';
import { esAgentePlantilla, rutaFichaPlantilla } from '@/modules/monitoreo/cadenas-plantilla.util';
import { enEspacio } from '@/modules/espacios/useRutaEspacio';
import { programaParam } from '@/lib/programa-activo';

const PLANTILLA_ACCENT = 'var(--lg-primary)';

interface ProyectoExcel {
  id: string;
  codigo: string | null;
  nombre: string;
}

interface BorradorFicha {
  /** HT-43-T04: se llena en la ficha única (formulario diseñado). */
  formularioDisenado?: boolean;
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
      apiFetch<ProyectoExcel[]>(`/monitoreo/proyectos?programa=${programaParam()}`),
      apiFetch<BorradorFicha[]>('/monitoreo/fichas/pendientes-oficina'),
    ])
      .then(([proyectosExcel, pendientes]) => {
        if (!vivo) return;
        const nombresExcel = new Set(proyectosExcel.map((p) => p.nombre));
        setItems(
          pendientes.filter((b) => nombresExcel.has(b.proyectoNombre) && esAgentePlantilla(b.agenteNombre, b.formularioDisenado)),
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
    const ruta = rutaFichaPlantilla({
      agenteNombre: b.agenteNombre,
      proyectoId: b.proyectoId,
      fichaId: b.id,
      formularioDisenado: b.formularioDisenado,
    });
    if (ruta) router.push(ruta);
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
          onClick={() => router.push(enEspacio('/cadenas?tab=seguimiento&vista=por-completar'))}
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
                style={{ color: PLANTILLA_ACCENT, background: 'color-mix(in srgb, var(--lg-primary) 10%, transparent)', border: '1px solid color-mix(in srgb, var(--lg-primary) 30%, transparent)' }}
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
