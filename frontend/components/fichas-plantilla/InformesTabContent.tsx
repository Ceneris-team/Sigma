'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  IconReportAnalytics,
  IconFileSpreadsheet,
  IconFileTypePdf,
  IconChevronLeft,
} from '@tabler/icons-react';
import { apiFetch, ApiError, getErrorMessage } from '@/lib/api';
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
  descargarCadenaIluminacionPlantillaExcel,
  descargarCadenaIluminacionPlantillaPdf,
  descargarCadenaGasesVocExcel,
  descargarCadenaGasesVocPdf,
  descargarCadenaGasesSo2H2sExcel,
  descargarCadenaGasesSo2H2sPdf,
  descargarCadenaAcidoInorganicoVolatilExcel,
  descargarCadenaAcidoInorganicoVolatilPdf,
  descargarCadenaGasesVocBlacklineExcel,
  descargarCadenaGasesVocBlacklinePdf,
  descargarCadenaSonometriaPlantillaExcel,
  descargarCadenaSonometriaPlantillaPdf,
} from '@/modules/monitoreo/export.api';
import { AGENTES_PLANTILLA_EXCEL, type AgentePlantillaExcel } from '@/app/(espacios)/espacios/[codigo]/(app)/campo/agentes-plantilla';
import { enEspacio } from '@/modules/espacios/useRutaEspacio';

const PLANTILLA_ACCENT = 'var(--lg-primary)';

// Mapea cada agente del selector de fichas (agentes-plantilla.ts) a los
// nombres de agente tal como los guarda el backend en la ficha de campo. La
// Vibración se guarda como dos agentes separados (Mano Brazo / Cuerpo
// Completo), por eso apunta a ambos nombres.
const AGENTE_ID_A_NOMBRES: Record<string, string[]> = {
  dosimetria: ['Dosimetría'],
  vibracion: ['Vibración Mano Brazo', 'Vibración Cuerpo Completo'],
  polvo: ['Polvo Respirable y Sílice'],
  arsenico: ['Arsénico'],
  'humos-metalicos': ['Humos Metálicos'],
  plomo: ['Plomo'],
  // El agente en `agentes_monitoreo` se llama con el nombre oficial de la
  // taxonomía del cliente, no "Neblina Ácida": con el nombre viejo la rejilla
  // contaba siempre 0 informes para este agente.
  'neblina-acida': ['Ácido Sulfúrico (Neblinas Ácidas)'],
  'metales-pesados': ['Metales Pesados'],
  'gases-voc': ['COV', 'COVs'],
  'gases-voc-blackline': ['Gases VOC Blackline'],
  'gases-so2-h2s': ['Gases SO2 y H2S'],
  'acido-inorganico-volatil': ['Ácido Inorgánico Volátil'],
  iluminacion: ['Iluminación'],
  sonometria: ['Sonometría'],
};

/** Cadena aprobada, tal como la devuelve `GET /monitoreo/fichas/aprobadas-por-mi`. */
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

/** `COV` es el nombre canónico en `agentes_monitoreo`; `COVs` es legado. No
 *  confundir con Blackline, que es un agente propio (ver más abajo). */
function esGasesVoc(agenteNombre: string): boolean {
  const n = agenteNombre.toLowerCase();
  return (n === 'cov' || n === 'covs' || n.includes('voc')) && !esGasesVocBlackline(agenteNombre);
}

function esGasesVocBlackline(agenteNombre: string): boolean {
  return agenteNombre.toLowerCase().startsWith('gases voc blackline');
}

function esIluminacion(agenteNombre: string): boolean {
  return agenteNombre.toLowerCase().startsWith('iluminaci');
}

function esSonometria(agenteNombre: string): boolean {
  return agenteNombre.toLowerCase().startsWith('sonometr');
}

function esGasesSo2H2s(agenteNombre: string): boolean {
  return agenteNombre.toLowerCase().startsWith('gases so2');
}

function esAcidoInorganicoVolatil(agenteNombre: string): boolean {
  return agenteNombre
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .startsWith('acido inorganico volatil');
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
    esIluminacion(agenteNombre) ||
    esSonometria(agenteNombre) ||
    esGasesVoc(agenteNombre) ||
    esGasesVocBlackline(agenteNombre) ||
    esGasesSo2H2s(agenteNombre) ||
    esAcidoInorganicoVolatil(agenteNombre)
  )
    return { excel: true, pdf: true };
  return { excel: false, pdf: false };
}

/** Solo Dosimetría, Polvo y Arsénico tienen pantalla de ficha completa (modo revisión) implementada. */
function rutaFichaCompleta(f: FichaAprobada): string | null {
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
                : esGasesVocBlackline(f.agenteNombre)
                  ? 'gases-voc-blackline'
                  : esGasesVoc(f.agenteNombre)
                    ? 'gases-voc'
                    : esGasesSo2H2s(f.agenteNombre)
                      ? 'gases-so2-h2s'
                      : esAcidoInorganicoVolatil(f.agenteNombre)
                        ? 'acido-inorganico-volatil'
                        : esIluminacion(f.agenteNombre)
                          ? 'iluminacion'
                          : esSonometria(f.agenteNombre)
                            ? 'sonometria'
                            : null;
  if (!slug) return null;
  return enEspacio(`/campo/${slug}?proyectoId=${f.proyectoId}&ficha_id=${f.fichaId}&modo=revision`);
}

export function InformesTabContent() {
  const [items, setItems] = useState<FichaAprobada[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sinPermiso, setSinPermiso] = useState(false);
  const [agenteId, setAgenteId] = useState<string | null>(null);
  // Se guarda también el formato para que solo el botón pulsado muestre "...".
  const [exportando, setExportando] = useState<{ fichaId: string; formato: 'excel' | 'pdf' } | null>(null);

  useEffect(() => {
    let activo = true;
    apiFetch<FichaAprobada[]>('/monitoreo/fichas/aprobadas-por-mi')
      .then((data) => {
        if (activo) setItems(data);
      })
      .catch((e) => {
        if (!activo) return;
        if (e instanceof ApiError && e.status === 403) setSinPermiso(true);
        else setError(getErrorMessage(e, 'No se pudo cargar los informes.'));
      })
      .finally(() => {
        if (activo) setCargando(false);
      });
    return () => {
      activo = false;
    };
  }, []);

  const exportar = async (f: FichaAprobada, formato: 'excel' | 'pdf') => {
    setExportando({ fichaId: f.fichaId, formato });
    setError(null);
    try {
      if (esVibracion(f.agenteNombre)) {
        if (formato === 'excel') await descargarCadenaVibracionPlantillaExcel(f.fichaId);
        else await descargarCadenaVibracionPlantillaPdf(f.fichaId);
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
      } else if (esIluminacion(f.agenteNombre)) {
        if (formato === 'excel') await descargarCadenaIluminacionPlantillaExcel(f.fichaId);
        else await descargarCadenaIluminacionPlantillaPdf(f.fichaId);
      } else if (esSonometria(f.agenteNombre)) {
        if (formato === 'excel') await descargarCadenaSonometriaPlantillaExcel(f.fichaId);
        else await descargarCadenaSonometriaPlantillaPdf(f.fichaId);
      } else if (esGasesVoc(f.agenteNombre)) {
        if (formato === 'excel') await descargarCadenaGasesVocExcel(f.fichaId);
        else await descargarCadenaGasesVocPdf(f.fichaId);
      } else if (esGasesVocBlackline(f.agenteNombre)) {
        if (formato === 'excel') await descargarCadenaGasesVocBlacklineExcel(f.fichaId);
        else await descargarCadenaGasesVocBlacklinePdf(f.fichaId);
      } else if (esGasesSo2H2s(f.agenteNombre)) {
        if (formato === 'excel') await descargarCadenaGasesSo2H2sExcel(f.fichaId);
        else await descargarCadenaGasesSo2H2sPdf(f.fichaId);
      } else if (esAcidoInorganicoVolatil(f.agenteNombre)) {
        if (formato === 'excel') await descargarCadenaAcidoInorganicoVolatilExcel(f.fichaId);
        else await descargarCadenaAcidoInorganicoVolatilPdf(f.fichaId);
      } else if (formato === 'excel') {
        await descargarCadenaDosimetriaExcel(f.fichaId);
      } else {
        await descargarCadenaDosimetriaPdf(f.fichaId);
      }
    } catch (e) {
      setError(getErrorMessage(e, `No se pudo exportar el informe a ${formato === 'excel' ? 'Excel' : 'PDF'}.`));
    } finally {
      setExportando(null);
    }
  };
  const ocupado = (f: FichaAprobada, formato: 'excel' | 'pdf') =>
    exportando?.fichaId === f.fichaId && exportando.formato === formato;

  const conteoPorAgente = useMemo(() => {
    const mapa = new Map<string, number>();
    for (const agente of AGENTES_PLANTILLA_EXCEL) {
      const nombres = AGENTE_ID_A_NOMBRES[agente.id] ?? [];
      mapa.set(agente.id, items.filter((f) => nombres.includes(f.agenteNombre)).length);
    }
    return mapa;
  }, [items]);

  const agenteSeleccionado = useMemo<AgentePlantillaExcel | undefined>(
    () => AGENTES_PLANTILLA_EXCEL.find((a) => a.id === agenteId),
    [agenteId],
  );

  const itemsDelAgente = useMemo(() => {
    if (!agenteSeleccionado) return [];
    const nombres = AGENTE_ID_A_NOMBRES[agenteSeleccionado.id] ?? [];
    return items.filter((f) => nombres.includes(f.agenteNombre));
  }, [items, agenteSeleccionado]);

  return (
    <div className="mx-auto w-full max-w-4xl flex flex-col gap-8">
      {/* Hero */}
      <div className="flex items-start gap-4">
        <div
          className="w-14 h-14 rounded-2xl flex items-center justify-center shrink-0"
          style={{
            border: `1px solid color-mix(in srgb, var(--lg-primary) 45%, transparent)`,
            color: PLANTILLA_ACCENT,
            boxShadow: `0 0 24px color-mix(in srgb, var(--lg-primary) 25%, transparent)`,
            background: 'color-mix(in srgb, var(--lg-primary) 6%, transparent)',
          }}
        >
          <IconReportAnalytics size={26} />
        </div>
        <div>
          <h1 className="text-2xl md:text-3xl font-semibold text-[var(--lg-on-surface)] leading-tight">
            Informes
          </h1>
          <p className="text-sm text-[var(--lg-on-surface-variant)] mt-1">
            Cadenas que revisaste y autorizaste, listas para exportar en el formato oficial CEN.DS-01.1.
          </p>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-400/40 bg-red-400/10 px-4 py-3 text-sm text-red-300">{error}</div>
      )}

      {sinPermiso ? (
        <div className="rounded-xl border border-dashed border-[var(--lg-overlay-border-strong)] bg-[var(--lg-overlay-soft)] px-4 py-3 text-sm text-[var(--lg-on-surface-variant)]">
          No tienes permiso para ver informes. Esta sección es del rol Analista de Gabinete, que es quien autoriza las
          cadenas.
        </div>
      ) : !agenteSeleccionado ? (
        <section className="glass-card rounded-2xl p-6">
          <div className="flex items-center justify-between mb-5">
            <div>
              <h2 className="text-base font-semibold text-[var(--lg-on-surface)]">Agente de higiene</h2>
              <p className="text-[11px] text-[var(--lg-on-surface-variant)] mt-0.5">
                Seleccione un agente para ver sus informes disponibles
              </p>
            </div>
          </div>

          {cargando ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
              {AGENTES_PLANTILLA_EXCEL.map((agente) => (
                <div
                  key={agente.id}
                  className="h-[118px] rounded-xl animate-pulse"
                  style={{ background: 'var(--lg-skeleton)' }}
                />
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
              {AGENTES_PLANTILLA_EXCEL.map((agente) => {
                const total = conteoPorAgente.get(agente.id) ?? 0;
                return (
                  <button
                    key={agente.id}
                    type="button"
                    onClick={() => setAgenteId(agente.id)}
                    className="group relative flex flex-col items-center justify-center gap-2.5 rounded-xl border p-4 min-h-[118px] text-center transition-all duration-150 border-[var(--lg-overlay-border)] bg-[var(--lg-overlay-soft)] hover:-translate-y-1 hover:border-project/40 hover:bg-[var(--lg-overlay-medium)]"
                  >
                    <span
                      className="flex h-11 w-11 items-center justify-center rounded-xl"
                      style={{
                        backgroundColor: `${agente.color}22`,
                        color: agente.color,
                        border: `1px solid ${agente.color}55`,
                      }}
                    >
                      <span className="material-symbols-outlined">{agente.icono}</span>
                    </span>
                    <span className="text-[13px] font-medium leading-tight text-[var(--lg-on-surface-variant)] group-hover:text-[var(--lg-on-surface)]">
                      {agente.nombre}
                    </span>
                    <span
                      className="inline-flex items-center justify-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold"
                      style={{
                        color: total > 0 ? PLANTILLA_ACCENT : 'var(--lg-on-surface-variant)',
                        background: total > 0 ? 'color-mix(in srgb, var(--lg-primary) 10%, transparent)' : 'var(--lg-overlay-medium)',
                        border: `1px solid ${total > 0 ? 'color-mix(in srgb, var(--lg-primary) 30%, transparent)' : 'var(--lg-overlay-border)'}`,
                      }}
                    >
                      {total} informe{total === 1 ? '' : 's'}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      ) : (
        <section className="glass-card rounded-2xl p-6">
          <div className="flex items-center justify-between mb-5">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setAgenteId(null)}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--lg-overlay-border)] text-[var(--lg-on-surface-variant)] hover:text-[var(--lg-on-surface)] hover:bg-[var(--lg-overlay-medium)] transition-colors"
                aria-label="Volver a agentes"
              >
                <IconChevronLeft size={16} />
              </button>
              <span
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
                style={{
                  backgroundColor: `${agenteSeleccionado.color}22`,
                  color: agenteSeleccionado.color,
                  border: `1px solid ${agenteSeleccionado.color}55`,
                }}
              >
                <span className="material-symbols-outlined">{agenteSeleccionado.icono}</span>
              </span>
              <div>
                <h2 className="text-base font-semibold text-[var(--lg-on-surface)]">{agenteSeleccionado.nombre}</h2>
                <p className="text-[11px] text-[var(--lg-on-surface-variant)] mt-0.5">
                  {itemsDelAgente.length} informe{itemsDelAgente.length === 1 ? '' : 's'} disponible
                  {itemsDelAgente.length === 1 ? '' : 's'}
                </p>
              </div>
            </div>
          </div>

          {itemsDelAgente.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[var(--lg-overlay-border-strong)] bg-[var(--lg-overlay-soft)] px-4 py-3 text-sm text-[var(--lg-on-surface-variant)]">
              Aún no hay informes de {agenteSeleccionado.nombre}. Aparecerán aquí en cuanto autorices una cadena de este
              agente desde la pestaña Revisión.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-[11px] font-semibold uppercase tracking-[0.1em] text-[var(--lg-on-surface-variant)]">
                    <th className="pb-3 pr-3">Código de cadena</th>
                    <th className="pb-3 pr-3">Colaborador</th>
                    <th className="pb-3 pr-3">Fecha</th>
                    <th className="pb-3 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {itemsDelAgente.map((f) => (
                    <tr key={f.fichaId} className="border-t border-[var(--lg-overlay-border)]">
                      <td className="py-3 pr-3 text-[var(--lg-on-surface)] font-mono text-[12px]">
                        {f.codigoCadena || '—'}
                      </td>
                      <td className="py-3 pr-3 text-[var(--lg-on-surface-variant)]">
                        {f.nombreEvaluado || 'Sin colaborador asignado'}
                      </td>
                      <td className="py-3 pr-3 text-[var(--lg-on-surface-variant)]">{f.fechaCampo}</td>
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
                          {(() => {
                            const { excel, pdf } = formatosExportables(f.agenteNombre);
                            if (!excel && !pdf) {
                              return (
                                <span className="text-[11px] text-[var(--lg-on-surface-variant)]">
                                  Export no disponible para este agente
                                </span>
                              );
                            }
                            return (
                              <>
                                {excel && (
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
                                {pdf && (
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
                              </>
                            );
                          })()}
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
    </div>
  );
}
