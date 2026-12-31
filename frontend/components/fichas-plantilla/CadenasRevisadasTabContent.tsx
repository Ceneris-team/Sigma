'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { IconChecklist, IconAlertTriangle, IconCircleCheck, IconFileSpreadsheet, IconFileTypePdf } from '@tabler/icons-react';
import { apiFetch, getErrorMessage } from '@/lib/api';
import {
  descargarCadenaDosimetriaExcel,
  descargarCadenaDosimetriaPdf,
  descargarCadenaVibracionPlantillaExcel,
  descargarCadenaVibracionPlantillaPdf,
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
  descargarCadenaGasesVocExcel,
  descargarCadenaGasesVocPdf,
} from '@/modules/monitoreo/export.api';
import { enEspacio } from '@/modules/espacios/useRutaEspacio';

const PLANTILLA_ACCENT = 'var(--lg-primary)';

interface FichaRevisada {
  fichaId: string;
  estado: string;
  fechaCampo: string;
  nombreEvaluado: string | null;
  codigoCadena: string | null;
  proyectoId: string;
  proyectoCodigo: string | null;
  proyectoNombre: string;
  agenteNombre: string;
  motivoObservacion: string | null;
  revisadaPor: string | null;
  revisadaEn: string | null;
}

function fmtFecha(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString('es-PE', { dateStyle: 'medium', timeStyle: 'short' });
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

/** `COV` es el nombre canónico en `agentes_monitoreo`; `COVs` es legado. No
 *  confundir con Blackline, que es un agente propio (ver más abajo). */
function esGasesVoc(agenteNombre: string): boolean {
  const n = agenteNombre.toLowerCase();
  return (n === 'cov' || n === 'covs' || n.includes('voc')) && !esGasesVocBlackline(agenteNombre);
}

function esGasesVocBlackline(agenteNombre: string): boolean {
  return agenteNombre.toLowerCase().startsWith('gases voc blackline');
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
    esMetalesPesados(agenteNombre) ||
    esGasesVoc(agenteNombre)
  )
    return { excel: true, pdf: true };
  return { excel: false, pdf: false };
}

/** Slug de la pantalla propia del agente, si ya está construida. */
function slugPantalla(agenteNombre: string): string | null {
  if (esDosimetria(agenteNombre)) return 'dosimetria';
  if (esPolvo(agenteNombre)) return 'polvo';
  if (esArsenico(agenteNombre)) return 'arsenico';
  if (esHumosMetalicos(agenteNombre)) return 'humos-metalicos';
  if (esPlomo(agenteNombre)) return 'plomo';
  if (esNeblinaAcida(agenteNombre)) return 'neblina-acida';
  if (esMetalesPesados(agenteNombre)) return 'metales-pesados';
  if (esGasesVocBlackline(agenteNombre)) return 'gases-voc-blackline';
  if (esGasesVoc(agenteNombre)) return 'gases-voc';
  return null;
}

/** Ruta para retomar la corrección (solo agentes con pantalla propia). */
function rutaEditar(f: FichaRevisada): string | null {
  const slug = slugPantalla(f.agenteNombre);
  if (!slug) return null;
  return enEspacio(`/campo/${slug}?proyectoId=${f.proyectoId}&ficha_id=${f.fichaId}`);
}

function rutaVer(f: FichaRevisada): string | null {
  const slug = slugPantalla(f.agenteNombre);
  if (!slug) return null;
  return enEspacio(`/campo/${slug}?proyectoId=${f.proyectoId}&ficha_id=${f.fichaId}&modo=revision`);
}

export function CadenasRevisadasTabContent() {
  const [items, setItems] = useState<FichaRevisada[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // Se guarda también el formato para que solo el botón pulsado muestre "...".
  const [exportando, setExportando] = useState<{ fichaId: string; formato: 'excel' | 'pdf' } | null>(null);

  const exportar = async (fichaId: string, agenteNombre: string, formato: 'excel' | 'pdf') => {
    setExportando({ fichaId, formato });
    setError(null);
    try {
      if (esVibracion(agenteNombre)) {
        if (formato === 'excel') await descargarCadenaVibracionPlantillaExcel(fichaId);
        else await descargarCadenaVibracionPlantillaPdf(fichaId);
      } else if (esPolvo(agenteNombre)) {
        if (formato === 'excel') await descargarCadenaPolvoExcel(fichaId);
        else await descargarCadenaPolvoPdf(fichaId);
      } else if (esArsenico(agenteNombre)) {
        if (formato === 'excel') await descargarCadenaArsenicoExcel(fichaId);
        else await descargarCadenaArsenicoPdf(fichaId);
      } else if (esHumosMetalicos(agenteNombre)) {
        if (formato === 'excel') await descargarCadenaHumosMetalicosExcel(fichaId);
        else await descargarCadenaHumosMetalicosPdf(fichaId);
      } else if (esPlomo(agenteNombre)) {
        if (formato === 'excel') await descargarCadenaPlomoExcel(fichaId);
        else await descargarCadenaPlomoPdf(fichaId);
      } else if (esNeblinaAcida(agenteNombre)) {
        if (formato === 'excel') await descargarCadenaNeblinaAcidaExcel(fichaId);
        else await descargarCadenaNeblinaAcidaPdf(fichaId);
      } else if (esMetalesPesados(agenteNombre)) {
        if (formato === 'excel') await descargarCadenaMetalesPesadosExcel(fichaId);
        else await descargarCadenaMetalesPesadosPdf(fichaId);
      } else if (esGasesVoc(agenteNombre)) {
        if (formato === 'excel') await descargarCadenaGasesVocExcel(fichaId);
        else await descargarCadenaGasesVocPdf(fichaId);
      } else if (formato === 'excel') {
        await descargarCadenaDosimetriaExcel(fichaId);
      } else {
        await descargarCadenaDosimetriaPdf(fichaId);
      }
    } catch (e) {
      setError(getErrorMessage(e, `No se pudo exportar la cadena a ${formato === 'excel' ? 'Excel' : 'PDF'}.`));
    } finally {
      setExportando(null);
    }
  };
  const ocupado = (fichaId: string, formato: 'excel' | 'pdf') =>
    exportando?.fichaId === fichaId && exportando.formato === formato;

  useEffect(() => {
    let vivo = true;
    apiFetch<FichaRevisada[]>('/monitoreo/fichas/revisadas-mias')
      .then((data) => {
        if (vivo) setItems(data);
      })
      .catch((e) => {
        if (vivo) setError(getErrorMessage(e, 'No se pudo cargar las cadenas revisadas.'));
      })
      .finally(() => {
        if (vivo) setCargando(false);
      });
    return () => {
      vivo = false;
    };
  }, []);

  const porCorregir = items.filter((f) => f.estado === 'observado');
  const aprobadas = items.filter((f) => f.estado === 'aprobada');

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
          <IconChecklist size={26} />
        </div>
        <div>
          <h1 className="text-2xl md:text-3xl font-semibold text-[var(--lg-on-surface)] leading-tight">
            Cadenas revisadas
          </h1>
          <p className="text-sm text-[var(--lg-on-surface-variant)] mt-1">
            Tus cadenas ya revisadas por gabinete: las autorizadas y las que te devolvieron para corregir.
          </p>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-400/40 bg-red-400/10 px-4 py-3 text-sm text-red-300">{error}</div>
      )}

      {cargando ? (
        <div className="flex flex-col gap-2">
          <div className="h-24 rounded-xl animate-pulse" style={{ background: 'var(--lg-skeleton)' }} />
          <div className="h-24 rounded-xl animate-pulse" style={{ background: 'var(--lg-skeleton)' }} />
        </div>
      ) : (
        <>
          {/* Devueltas a corregir — primero, porque requieren acción */}
          <section className="glass-card rounded-2xl p-6">
            <div className="flex items-center gap-2 mb-4">
              <IconAlertTriangle size={16} className="text-red-400" />
              <label className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--lg-on-surface-variant)]">
                Devueltas para corregir
              </label>
              {porCorregir.length > 0 && (
                <span
                  className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-full px-1.5 text-[11px] font-bold text-white"
                  style={{ background: '#e5484d' }}
                >
                  {porCorregir.length}
                </span>
              )}
            </div>

            {porCorregir.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[var(--lg-overlay-border-strong)] bg-[var(--lg-overlay-soft)] px-4 py-3 text-sm text-[var(--lg-on-surface-variant)]">
                No tienes cadenas pendientes de corregir.
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                {porCorregir.map((f) => (
                  <div
                    key={f.fichaId}
                    className="rounded-xl border border-red-400/30 bg-red-400/5 px-4 py-3 flex flex-col gap-2"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm text-[var(--lg-on-surface)]">
                          {f.agenteNombre} — {f.fechaCampo} — {f.nombreEvaluado || 'Sin colaborador'}
                        </p>
                        <p className="text-[11.5px] text-[var(--lg-on-surface-variant)] mt-0.5 font-mono break-all">
                          {f.codigoCadena || '—'}
                        </p>
                      </div>
                      {rutaEditar(f) && (
                        <Link
                          href={rutaEditar(f) as string}
                          className="shrink-0 text-xs font-semibold px-3 py-1.5 rounded-full"
                          style={{ color: PLANTILLA_ACCENT, background: 'color-mix(in srgb, var(--lg-primary) 10%, transparent)', border: '1px solid color-mix(in srgb, var(--lg-primary) 30%, transparent)' }}
                        >
                          Corregir
                        </Link>
                      )}
                    </div>
                    <div className="rounded-lg bg-[var(--lg-overlay-soft)] px-3 py-2">
                      <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[var(--lg-on-surface-variant)] mb-1">
                        Motivo de la observación
                      </p>
                      <p className="text-[13px] text-[var(--lg-on-surface)]">
                        {f.motivoObservacion || 'Sin comentario registrado.'}
                      </p>
                      <p className="text-[11px] text-[var(--lg-on-surface-variant)] mt-1.5">
                        {f.revisadaPor ? `Revisó: ${f.revisadaPor}` : 'Revisor no registrado'} · {fmtFecha(f.revisadaEn)}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Autorizadas */}
          <section className="glass-card rounded-2xl p-6">
            <div className="flex items-center gap-2 mb-4">
              <IconCircleCheck size={16} className="text-green-400" />
              <label className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--lg-on-surface-variant)]">
                Autorizadas
              </label>
            </div>

            {aprobadas.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[var(--lg-overlay-border-strong)] bg-[var(--lg-overlay-soft)] px-4 py-3 text-sm text-[var(--lg-on-surface-variant)]">
                Aún no tienes cadenas autorizadas.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-[11px] font-semibold uppercase tracking-[0.1em] text-[var(--lg-on-surface-variant)]">
                      <th className="pb-3 pr-3">Proyecto</th>
                      <th className="pb-3 pr-3">Ficha</th>
                      <th className="pb-3 pr-3">Código de cadena</th>
                      <th className="pb-3 pr-3">Autorizó</th>
                      <th className="pb-3" />
                    </tr>
                  </thead>
                  <tbody>
                    {aprobadas.map((f) => (
                      <tr key={f.fichaId} className="border-t border-[var(--lg-overlay-border)]">
                        <td className="py-3 pr-3 text-[var(--lg-on-surface)]">
                          {f.proyectoCodigo ? `${f.proyectoCodigo} — ${f.proyectoNombre}` : f.proyectoNombre}
                        </td>
                        <td className="py-3 pr-3 text-[var(--lg-on-surface-variant)]">
                          {f.fechaCampo} — {f.nombreEvaluado || 'Sin colaborador'}
                        </td>
                        <td className="py-3 pr-3 text-[var(--lg-on-surface-variant)] font-mono text-[12px] break-all">
                          {f.codigoCadena || '—'}
                        </td>
                        <td className="py-3 pr-3 text-[var(--lg-on-surface-variant)]">{f.revisadaPor || '—'}</td>
                        <td className="py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            {rutaVer(f) && (
                              <Link
                                href={rutaVer(f) as string}
                                className="text-xs font-semibold px-3 py-1.5 rounded-full border border-[var(--lg-overlay-border-strong)] text-[var(--lg-on-surface-variant)] hover:text-[var(--lg-on-surface)] transition-colors"
                              >
                                Ver
                              </Link>
                            )}
                            {formatosExportables(f.agenteNombre).excel && (
                              <button
                                type="button"
                                onClick={() => void exportar(f.fichaId, f.agenteNombre, 'excel')}
                                disabled={exportando !== null}
                                title="Exportar en el formato oficial (Excel)"
                                className="inline-flex items-center gap-1 text-xs font-semibold px-3 py-1.5 rounded-full border border-green-500/40 text-green-400 hover:bg-green-500/10 transition-colors disabled:opacity-50"
                              >
                                <IconFileSpreadsheet size={14} />
                                {ocupado(f.fichaId, 'excel') ? '...' : 'Excel'}
                              </button>
                            )}
                            {formatosExportables(f.agenteNombre).pdf && (
                              <button
                                type="button"
                                onClick={() => void exportar(f.fichaId, f.agenteNombre, 'pdf')}
                                disabled={exportando !== null}
                                title="Exportar en formato CEN.DS-01.1 (PDF, A3)"
                                className="inline-flex items-center gap-1 text-xs font-semibold px-3 py-1.5 rounded-full border border-red-500/40 text-red-400 hover:bg-red-500/10 transition-colors disabled:opacity-50"
                              >
                                <IconFileTypePdf size={14} />
                                {ocupado(f.fichaId, 'pdf') ? '...' : 'PDF'}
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
        </>
      )}
    </div>
  );
}
