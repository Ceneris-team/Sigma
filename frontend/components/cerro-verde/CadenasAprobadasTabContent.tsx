'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { IconCircleCheck, IconFileSpreadsheet, IconFileTypePdf } from '@tabler/icons-react';
import { apiFetch, ApiError, getErrorMessage } from '@/lib/api';
import {
  descargarCadenaDosimetriaExcel,
  descargarCadenaDosimetriaPdf,
  descargarCadenaVibracionCvExcel,
  descargarCadenaVibracionCvPdf,
  descargarCadenaPolvoExcel,
  descargarCadenaPolvoPdf,
  descargarCadenaArsenicoExcel,
  descargarCadenaArsenicoPdf,
  descargarCadenaHumosMetalicosExcel,
  descargarCadenaPlomoExcel,
  descargarCadenaPlomoPdf,
  descargarCadenaNeblinaAcidaExcel,
  descargarCadenaNeblinaAcidaPdf,
  descargarCadenaMetalesPesadosExcel,
  descargarCadenaMetalesPesadosPdf,
  descargarCadenaHumosMetalicosPdf,
} from '@/modules/monitoreo/export.api';
import { CvRevisionFichaModal } from './CvRevisionFichaModal';

const CV_ACCENT = 'rgb(255, 225, 108)';

interface FichaAprobada {
  fichaId: string;
  estado: string;
  fechaCampo: string;
  dniEvaluado: string | null;
  nombreEvaluado: string | null;
  codigoCadena: string | null;
  proyectoId: string;
  proyectoCodigo: string | null;
  proyectoNombre: string;
  agenteNombre: string;
}

function esDosimetria(agenteNombre: string): boolean {
  return agenteNombre.toLowerCase().startsWith('dosimetr');
}

/** Vibración Cuerpo Completo y Mano Brazo comparten el mismo formato CEN.VB-01. */
function esVibracion(agenteNombre: string): boolean {
  return agenteNombre.toLowerCase().startsWith('vibraci');
}

function esPolvo(agenteNombre: string): boolean {
  return agenteNombre.toLowerCase().includes('polvo respirable');
}

/** `Arsénico` lleva tilde en `agentes_monitoreo.nombre`: hay que normalizar. */
function esArsenico(agenteNombre: string): boolean {
  return agenteNombre
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .startsWith('arsenico');
}

/** `Humos Metálicos` lleva tilde en `agentes_monitoreo.nombre`: hay que normalizar. */
function esHumosMetalicos(agenteNombre: string): boolean {
  return agenteNombre
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .startsWith('humos metalicos');
}

function esPlomo(agenteNombre: string): boolean {
  return agenteNombre.toLowerCase().startsWith('plomo');
}

/** El agente se llama `Ácido Sulfúrico (Neblinas Ácidas)`: lleva tildes, hay que normalizar. */
function esNeblinaAcida(agenteNombre: string): boolean {
  return agenteNombre
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .startsWith('acido sulfurico');
}

function esMetalesPesados(agenteNombre: string): boolean {
  return agenteNombre.toLowerCase().startsWith('metales pesados');
}

/** Qué formatos de export existen hoy para este agente. */
function formatosExportables(agenteNombre: string): { excel: boolean; pdf: boolean } {
  if (
    esDosimetria(agenteNombre) ||
    esVibracion(agenteNombre) ||
    esPolvo(agenteNombre) ||
    esArsenico(agenteNombre) ||
    esHumosMetalicos(agenteNombre) ||
    esPlomo(agenteNombre) ||
    esNeblinaAcida(agenteNombre) ||
    esMetalesPesados(agenteNombre)
  )
    return { excel: true, pdf: true };
  return { excel: false, pdf: false };
}

/** Ruta de la pantalla del agente en modo revisión (solo los agentes que ya la tienen). */
function rutaFichaCompleta(f: { agenteNombre: string; proyectoId: string; fichaId: string }): string | null {
  const slug = esDosimetria(f.agenteNombre)
    ? 'dosimetria'
    : esPolvo(f.agenteNombre)
      ? 'polvo'
      : esArsenico(f.agenteNombre)
        ? 'arsenico'
        : esHumosMetalicos(f.agenteNombre)
          ? 'humos-metalicos'
          : esPlomo(f.agenteNombre)
            ? 'plomo'
            : esNeblinaAcida(f.agenteNombre)
              ? 'neblina-acida'
              : esMetalesPesados(f.agenteNombre)
                ? 'metales-pesados'
                : null;
  if (!slug) return null;
  return `/inicioCV/${slug}?proyectoId=${f.proyectoId}&ficha_id=${f.fichaId}&modo=revision`;
}

export function CadenasAprobadasTabContent() {
  const [items, setItems] = useState<FichaAprobada[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sinPermiso, setSinPermiso] = useState(false);
  const [fichaAbierta, setFichaAbierta] = useState<string | null>(null);
  // Se guarda también el formato para que solo el botón pulsado muestre "...".
  const [exportando, setExportando] = useState<{ fichaId: string; formato: 'excel' | 'pdf' } | null>(null);

  const exportar = async (f: FichaAprobada, formato: 'excel' | 'pdf') => {
    setExportando({ fichaId: f.fichaId, formato });
    setError(null);
    try {
      if (esVibracion(f.agenteNombre)) {
        if (formato === 'excel') await descargarCadenaVibracionCvExcel(f.fichaId);
        else await descargarCadenaVibracionCvPdf(f.fichaId);
      } else if (esPolvo(f.agenteNombre)) {
        if (formato === 'excel') await descargarCadenaPolvoExcel(f.fichaId);
        else await descargarCadenaPolvoPdf(f.fichaId);
      } else if (esArsenico(f.agenteNombre)) {
        if (formato === 'excel') await descargarCadenaArsenicoExcel(f.fichaId);
        else await descargarCadenaArsenicoPdf(f.fichaId);
      } else if (esHumosMetalicos(f.agenteNombre)) {
        if (formato === 'excel') await descargarCadenaHumosMetalicosExcel(f.fichaId);
        else await descargarCadenaHumosMetalicosPdf(f.fichaId);
      } else if (esPlomo(f.agenteNombre)) {
        if (formato === 'excel') await descargarCadenaPlomoExcel(f.fichaId);
        else await descargarCadenaPlomoPdf(f.fichaId);
      } else if (esNeblinaAcida(f.agenteNombre)) {
        if (formato === 'excel') await descargarCadenaNeblinaAcidaExcel(f.fichaId);
        else await descargarCadenaNeblinaAcidaPdf(f.fichaId);
      } else if (esMetalesPesados(f.agenteNombre)) {
        if (formato === 'excel') await descargarCadenaMetalesPesadosExcel(f.fichaId);
        else await descargarCadenaMetalesPesadosPdf(f.fichaId);
      } else if (formato === 'excel') {
        await descargarCadenaDosimetriaExcel(f.fichaId);
      } else {
        await descargarCadenaDosimetriaPdf(f.fichaId);
      }
    } catch (e) {
      setError(getErrorMessage(e, `No se pudo exportar la cadena a ${formato === 'excel' ? 'Excel' : 'PDF'}.`));
    } finally {
      setExportando(null);
    }
  };
  const ocupado = (f: FichaAprobada, formato: 'excel' | 'pdf') =>
    exportando?.fichaId === f.fichaId && exportando.formato === formato;

  const cargar = () => {
    setCargando(true);
    setError(null);
    apiFetch<FichaAprobada[]>('/monitoreo/fichas/aprobadas-por-mi')
      .then((data) => setItems(data))
      .catch((e) => {
        if (e instanceof ApiError && e.status === 403) {
          setSinPermiso(true);
        } else {
          setError(getErrorMessage(e, 'No se pudo cargar las cadenas aprobadas.'));
        }
      })
      .finally(() => setCargando(false));
  };

  useEffect(() => {
    let vivo = true;
    apiFetch<FichaAprobada[]>('/monitoreo/fichas/aprobadas-por-mi')
      .then((data) => { if (vivo) setItems(data); })
      .catch((e) => {
        if (!vivo) return;
        if (e instanceof ApiError && e.status === 403) {
          setSinPermiso(true);
        } else {
          setError(getErrorMessage(e, 'No se pudo cargar las cadenas aprobadas.'));
        }
      })
      .finally(() => { if (vivo) setCargando(false); });
    return () => { vivo = false; };
  }, []);

  return (
    <div className="mx-auto w-full max-w-4xl flex flex-col gap-8">
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-start gap-4">
          <div
            className="w-14 h-14 rounded-2xl flex items-center justify-center shrink-0"
            style={{
              border: '1px solid rgba(255, 225, 108, 0.45)',
              color: CV_ACCENT,
              boxShadow: '0 0 24px rgba(255, 225, 108, 0.25)',
              background: 'rgba(255, 225, 108, 0.06)',
            }}
          >
            <IconCircleCheck size={26} />
          </div>
          <div>
            <h1 className="text-2xl md:text-3xl font-semibold text-[var(--lg-on-surface)] leading-tight">
              Aprobadas
            </h1>
            <p className="text-sm text-[var(--lg-on-surface-variant)] mt-1">
              Cadenas que aprobaste y confirmaste como correctas.
            </p>
          </div>
        </div>
      </div>

      {sinPermiso ? (
        <div className="rounded-xl border border-dashed border-[var(--lg-overlay-border-strong)] bg-[var(--lg-overlay-soft)] px-4 py-3 text-sm text-[var(--lg-on-surface-variant)]">
          No tienes permiso para ver cadenas aprobadas. Solo el rol Analista de Gabinete (u otro revisor asignado) puede acceder a esta sección.
        </div>
      ) : (
        <section className="glass-card rounded-2xl p-6">
          <label className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--lg-on-surface-variant)] mb-4">
            Aprobadas por mí
          </label>

          {error && (
            <div className="mb-4 rounded-xl border border-red-400/40 bg-red-400/10 px-4 py-3 text-sm text-red-300">
              {error}
            </div>
          )}

          {cargando ? (
            <div className="flex flex-col gap-2">
              <div className="h-14 rounded-xl animate-pulse" style={{ background: 'var(--lg-skeleton)' }} />
              <div className="h-14 rounded-xl animate-pulse" style={{ background: 'var(--lg-skeleton)' }} />
            </div>
          ) : items.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[var(--lg-overlay-border-strong)] bg-[var(--lg-overlay-soft)] px-4 py-3 text-sm text-[var(--lg-on-surface-variant)]">
              Aún no has aprobado ninguna cadena.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-[11px] font-semibold uppercase tracking-[0.1em] text-[var(--lg-on-surface-variant)]">
                    <th className="pb-3 pr-3">Proyecto</th>
                    <th className="pb-3 pr-3">Agente</th>
                    <th className="pb-3 pr-3">Ficha</th>
                    <th className="pb-3 pr-3">Código de cadena</th>
                    <th className="pb-3" />
                  </tr>
                </thead>
                <tbody>
                  {items.map((f) => (
                    <tr key={f.fichaId} className="border-t border-[var(--lg-overlay-border)]">
                      <td className="py-3 pr-3 text-[var(--lg-on-surface)]">
                        {f.proyectoCodigo ? `${f.proyectoCodigo} — ${f.proyectoNombre}` : f.proyectoNombre}
                      </td>
                      <td className="py-3 pr-3 text-[var(--lg-on-surface-variant)]">{f.agenteNombre}</td>
                      <td className="py-3 pr-3 text-[var(--lg-on-surface-variant)]">
                        {f.fechaCampo} — {f.nombreEvaluado || 'Sin colaborador asignado'}
                      </td>
                      <td className="py-3 pr-3 text-[var(--lg-on-surface-variant)] font-mono text-[12px]">
                        {f.codigoCadena || '—'}
                      </td>
                      <td className="py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {rutaFichaCompleta(f) && (
                            <Link
                              href={rutaFichaCompleta(f) as string}
                              className="text-xs font-semibold px-3 py-1.5 rounded-full border border-[var(--lg-overlay-border-strong)] text-[var(--lg-on-surface-variant)] hover:text-[var(--lg-on-surface)] transition-colors"
                            >
                              Ver ficha
                            </Link>
                          )}
                          <button
                            type="button"
                            onClick={() => setFichaAbierta(f.fichaId)}
                            className="text-xs font-semibold px-3 py-1.5 rounded-full"
                            style={{ color: CV_ACCENT, background: 'rgba(255, 225, 108, 0.10)', border: '1px solid rgba(255, 225, 108, 0.30)' }}
                          >
                            Visualizar
                          </button>
                          {formatosExportables(f.agenteNombre).excel && (
                            <button
                              type="button"
                              onClick={() => void exportar(f, 'excel')}
                              disabled={exportando !== null}
                              title="Exportar en el formato oficial (Excel)"
                              className="inline-flex items-center gap-1 text-xs font-semibold px-3 py-1.5 rounded-full border border-green-500/40 text-green-400 hover:bg-green-500/10 transition-colors disabled:opacity-50"
                            >
                              <IconFileSpreadsheet size={14} />
                              {ocupado(f, 'excel') ? '...' : 'Excel'}
                            </button>
                          )}
                          {formatosExportables(f.agenteNombre).pdf && (
                            <button
                              type="button"
                              onClick={() => void exportar(f, 'pdf')}
                              disabled={exportando !== null}
                              title="Exportar en formato CEN.DS-01.1 (PDF, A3)"
                              className="inline-flex items-center gap-1 text-xs font-semibold px-3 py-1.5 rounded-full border border-red-500/40 text-red-400 hover:bg-red-500/10 transition-colors disabled:opacity-50"
                            >
                              <IconFileTypePdf size={14} />
                              {ocupado(f, 'pdf') ? '...' : 'PDF'}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      <CvRevisionFichaModal
        fichaId={fichaAbierta}
        onClose={() => setFichaAbierta(null)}
        onActualizado={cargar}
      />
    </div>
  );
}
