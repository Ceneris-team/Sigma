'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { IconArrowRight, IconProgressCheck } from '@tabler/icons-react';
import { apiFetch, getErrorMessage } from '@/lib/api';
import { enEspacio } from '@/modules/espacios/useRutaEspacio';
import { programaParam } from '@/lib/programa-activo';

const PLANTILLA_ACCENT = 'var(--lg-primary)';

interface PendienteOficinaFicha {
  id: string;
  proyectoId: string;
  estado: string;
  fechaCampo: string;
  dniEvaluado: string | null;
  nombreEvaluado: string | null;
  proyectoCodigo: string | null;
  proyectoNombre: string;
  agenteNombre: string;
  codigoCadena: string | null;
  nombreMonitorista: string | null;
}

// Nombre del agente en la BD -> slug de ruta de Cerro Verde. La Vibración se
// guarda como dos agentes separados (Mano Brazo / Cuerpo Completo) que
// comparten la misma pantalla. Mismo mapeo que BorradoresTabContent.
const AGENTE_NOMBRE_A_RUTA_PLANTILLA: Record<string, string> = {
  'Dosimetría': 'dosimetria',
  'Vibración Mano Brazo': 'vibracion',
  'Vibración Cuerpo Completo': 'vibracion',
  // `Polvo Respirable y Sílice` y `Ácido Sulfúrico (Neblinas Ácidas)` son los
  // nombres REALES en `agentes_monitoreo` — las claves anteriores ('Polvo',
  // 'Neblina Ácida') nunca calzaban con ninguna ficha real, así que esas dos
  // cadenas (y las de Iluminación, que faltaba del todo) jamás aparecían en
  // "Por completar" aunque estuvieran en `pendiente_oficina` en la BD.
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

function fmtFecha(fecha: string): string {
  if (!fecha) return '—';
  const d = new Date(fecha);
  if (Number.isNaN(d.getTime())) return fecha;
  return d.toLocaleDateString('es-PE', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

/**
 * "Por completar": el monitorista de campo llena ~70% de la cadena y la
 * entrega con "Pasar a revisión" (estado `pendiente_oficina`) — a partir de
 * ahí deja de ser un borrador privado y cualquier monitorista de oficina
 * puede tomarla desde aquí. Al abrirla, la pantalla del agente solo muestra
 * el botón "Generar reporte" (ver guardar() en cada page.tsx de agente CV).
 */
export function PorCompletarTabContent() {
  const router = useRouter();
  const [items, setItems] = useState<PendienteOficinaFicha[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      apiFetch<{ id: string; nombre: string }[]>(`/monitoreo/proyectos?programa=${programaParam()}`),
      apiFetch<PendienteOficinaFicha[]>('/monitoreo/fichas/pendientes-oficina'),
    ])
      .then(([proyectosExcel, pendientes]) => {
        const nombresExcel = new Set(proyectosExcel.map((p) => p.nombre));
        setItems(
          pendientes.filter(
            (b) => nombresExcel.has(b.proyectoNombre) && b.agenteNombre in AGENTE_NOMBRE_A_RUTA_PLANTILLA,
          ),
        );
        setError(null);
      })
      .catch((e) => {
        setError(getErrorMessage(e, 'No se pudo cargar el listado de cadenas por completar.'));
      })
      .finally(() => setCargando(false));
  }, []);

  const completar = (b: PendienteOficinaFicha) => {
    const slug = AGENTE_NOMBRE_A_RUTA_PLANTILLA[b.agenteNombre];
    if (!slug) return;
    const params = new URLSearchParams();
    params.set('proyectoId', b.proyectoId);
    params.set('ficha_id', b.id);
    router.push(enEspacio(`/campo/${slug}?${params}`));
  };

  return (
    <div className="mx-auto w-full max-w-4xl flex flex-col gap-8">
      <div className="flex items-start gap-4">
        <div
          className="w-14 h-14 rounded-2xl flex items-center justify-center shrink-0"
          style={{
            border: '1px solid color-mix(in srgb, var(--lg-primary) 45%, transparent)',
            color: PLANTILLA_ACCENT,
            boxShadow: '0 0 24px color-mix(in srgb, var(--lg-primary) 25%, transparent)',
            background: 'color-mix(in srgb, var(--lg-primary) 6%, transparent)',
          }}
        >
          <IconProgressCheck size={26} />
        </div>
        <div>
          <h1 className="text-2xl md:text-3xl font-semibold text-[var(--lg-on-surface)] leading-tight">
            Por completar
          </h1>
          <p className="text-sm text-[var(--lg-on-surface-variant)] mt-1">
            Cadenas que un monitorista de campo pasó a revisión. Complétalas y genera el reporte desde la propia ficha.
          </p>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-400/40 bg-red-400/10 px-4 py-3 text-sm text-red-300">{error}</div>
      )}

      <section className="glass-card rounded-2xl p-6">
        <label className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--lg-on-surface-variant)] mb-4">
          Cadenas pasadas a revisión, pendientes de completar
        </label>

        {cargando ? (
          <div className="flex flex-col gap-2">
            <div className="h-14 rounded-xl animate-pulse" style={{ background: 'var(--lg-skeleton)' }} />
            <div className="h-14 rounded-xl animate-pulse" style={{ background: 'var(--lg-skeleton)' }} />
          </div>
        ) : items.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[var(--lg-overlay-border-strong)] bg-[var(--lg-overlay-soft)] px-4 py-3 text-sm text-[var(--lg-on-surface-variant)]">
            No hay cadenas por completar. Cuando un monitorista de campo pulse «Pasar a revisión», aparecerá aquí.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-[11px] font-semibold uppercase tracking-[0.1em] text-[var(--lg-on-surface-variant)]">
                  <th className="pb-3 pr-3">Código de cadena</th>
                  <th className="pb-3 pr-3">Agente</th>
                  <th className="pb-3 pr-3">Evaluado</th>
                  <th className="pb-3 pr-3">Fecha</th>
                  <th className="pb-3 pr-3">Iniciada por</th>
                  <th className="pb-3" />
                </tr>
              </thead>
              <tbody>
                {items.map((b) => (
                  <tr key={b.id} className="border-t border-[var(--lg-overlay-border)]">
                    <td className="py-3 pr-3 text-[var(--lg-on-surface)] font-mono text-[12px]">
                      {b.codigoCadena || '—'}
                    </td>
                    <td className="py-3 pr-3 text-[var(--lg-on-surface-variant)]">{b.agenteNombre}</td>
                    <td className="py-3 pr-3 text-[var(--lg-on-surface-variant)]">
                      {b.nombreEvaluado || 'Sin colaborador asignado'}
                      {b.dniEvaluado ? ` (${b.dniEvaluado})` : ''}
                    </td>
                    <td className="py-3 pr-3 text-[var(--lg-on-surface-variant)]">{fmtFecha(b.fechaCampo)}</td>
                    <td className="py-3 pr-3 text-[var(--lg-on-surface)] font-medium">
                      {b.nombreMonitorista || '—'}
                    </td>
                    <td className="py-3 text-right">
                      <button
                        type="button"
                        onClick={() => completar(b)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--lg-overlay-border)] px-3 h-9 text-[12px] font-semibold text-[var(--lg-on-surface)] hover:border-project/50 hover:bg-project/8 transition-colors"
                      >
                        Completar
                        <IconArrowRight size={14} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
