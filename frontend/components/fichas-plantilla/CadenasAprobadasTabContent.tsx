'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { IconCircleCheck, IconFileSpreadsheet, IconFileTypePdf } from '@tabler/icons-react';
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
} from '@/modules/monitoreo/export.api';
import { PlantillaRevisionFichaModal } from './PlantillaRevisionFichaModal';
import { enEspacio } from '@/modules/espacios/useRutaEspacio';

const PLANTILLA_ACCENT = 'var(--lg-primary)';

interface FichaAprobada {
  fichaId: string;
  fechaCampo: string;
  dniEvaluado: string | null;
  nombreEvaluado: string | null;
  codigoCadena: string | null;
  proyectoId: string;
  proyectoCodigo: string | null;
  proyectoNombre: string;
  agenteNombre: string;
  /** Cuándo quedó aprobada (`updatedAt` de la ficha en el momento de aprobar). */
  updatedAt: string;
  /** Quién la aprobó (cualquier gabinetista, no solo el usuario logueado). */
  aprobadaPorNombre: string | null;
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
    esGasesVoc(agenteNombre) ||
    esGasesVocBlackline(agenteNombre) ||
    esGasesSo2H2s(agenteNombre) ||
    esAcidoInorganicoVolatil(agenteNombre)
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
                          : null;
  if (!slug) return null;
  return enEspacio(`/campo/${slug}?proyectoId=${f.proyectoId}&ficha_id=${f.fichaId}&modo=revision`);
}

export function CadenasAprobadasTabContent() {
  const [items, setItems] = useState<FichaAprobada[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sinPermiso, setSinPermiso] = useState(false);
  const [fichaAbierta, setFichaAbierta] = useState<string | null>(null);
  // Se guarda también el formato para que solo el botón pulsado muestre "...".
  const [exportando, setExportando] = useState<{ fichaId: string; formato: 'excel' | 'pdf' } | null>(null);

  // Filtros: sobre la lista ya cargada, no viajan al backend — el volumen de
  // cadenas aprobadas de Cerro Verde no lo amerita todavía.
  const [filtroAgente, setFiltroAgente] = useState('');
  const [filtroAprobador, setFiltroAprobador] = useState('');
  const [filtroFecha, setFiltroFecha] = useState('');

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
      } else if (esGasesVocBlackline(f.agenteNombre)) {
        if (formato === 'excel') await descargarCadenaGasesVocBlacklineExcel(f.fichaId);
        else await descargarCadenaGasesVocBlacklinePdf(f.fichaId);
      } else if (esGasesVoc(f.agenteNombre)) {
        if (formato === 'excel') await descargarCadenaGasesVocExcel(f.fichaId);
        else await descargarCadenaGasesVocPdf(f.fichaId);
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
      setError(getErrorMessage(e, `No se pudo exportar la cadena a ${formato === 'excel' ? 'Excel' : 'PDF'}.`));
    } finally {
      setExportando(null);
    }
  };
  const ocupado = (f: FichaAprobada, formato: 'excel' | 'pdf') =>
    exportando?.fichaId === f.fichaId && exportando.formato === formato;

  const traerDatos = useCallback(
    () =>
      apiFetch<FichaAprobada[]>('/monitoreo/fichas/aprobadas')
        .then((data) => {
          setItems(data);
          setError(null);
        })
        .catch((e) => {
          if (e instanceof ApiError && e.status === 403) {
            setSinPermiso(true);
          } else {
            setError(getErrorMessage(e, 'No se pudo cargar las cadenas aprobadas.'));
          }
        })
        .finally(() => setCargando(false)),
    [],
  );

  // Refresco tras aprobar/observar desde la modal: vuelve a mostrar el spinner.
  const recargar = () => {
    setCargando(true);
    void traerDatos();
  };

  useEffect(() => {
    void traerDatos();
  }, [traerDatos]);

  const agentesDisponibles = useMemo(
    () => [...new Set(items.map((f) => f.agenteNombre))].sort((a, b) => a.localeCompare(b)),
    [items],
  );
  const aprobadoresDisponibles = useMemo(
    () => [...new Set(items.map((f) => f.aprobadaPorNombre).filter((n): n is string => !!n))].sort((a, b) => a.localeCompare(b)),
    [items],
  );
  const itemsFiltrados = useMemo(
    () =>
      items.filter(
        (f) =>
          (!filtroAgente || f.agenteNombre === filtroAgente) &&
          (!filtroAprobador || f.aprobadaPorNombre === filtroAprobador) &&
          (!filtroFecha || f.updatedAt.slice(0, 10) === filtroFecha),
      ),
    [items, filtroAgente, filtroAprobador, filtroFecha],
  );
  const hayFiltrosActivos = !!(filtroAgente || filtroAprobador || filtroFecha);

  return (
    <div className="mx-auto w-full max-w-4xl flex flex-col gap-8">
      <div className="flex items-start justify-between gap-4">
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
            <IconCircleCheck size={26} />
          </div>
          <div>
            <h1 className="text-2xl md:text-3xl font-semibold text-[var(--lg-on-surface)] leading-tight">
              Aprobadas
            </h1>
            <p className="text-sm text-[var(--lg-on-surface-variant)] mt-1">
              Todas las cadenas del espacio ya aprobadas, de cualquier gabinetista.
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
          <div className="flex flex-wrap items-end justify-between gap-4 mb-4">
            <label className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--lg-on-surface-variant)]">
              Todas las aprobadas
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={filtroAgente}
                onChange={(e) => setFiltroAgente(e.target.value)}
                className="text-xs rounded-full px-3 py-1.5 bg-[var(--lg-overlay-soft)] border border-[var(--lg-overlay-border-strong)] text-[var(--lg-on-surface)]"
              >
                <option value="">Todos los agentes</option>
                {agentesDisponibles.map((a) => (
                  <option key={a} value={a}>{a}</option>
                ))}
              </select>
              <select
                value={filtroAprobador}
                onChange={(e) => setFiltroAprobador(e.target.value)}
                className="text-xs rounded-full px-3 py-1.5 bg-[var(--lg-overlay-soft)] border border-[var(--lg-overlay-border-strong)] text-[var(--lg-on-surface)]"
              >
                <option value="">Todos los gabinetistas</option>
                {aprobadoresDisponibles.map((n) => (
                  <option key={n} value={n}>{n}</option>
                ))}
              </select>
              <input
                type="date"
                value={filtroFecha}
                onChange={(e) => setFiltroFecha(e.target.value)}
                className="text-xs rounded-full px-3 py-1.5 bg-[var(--lg-overlay-soft)] border border-[var(--lg-overlay-border-strong)] text-[var(--lg-on-surface)]"
              />
              {hayFiltrosActivos && (
                <button
                  type="button"
                  onClick={() => { setFiltroAgente(''); setFiltroAprobador(''); setFiltroFecha(''); }}
                  className="text-xs font-semibold px-3 py-1.5 rounded-full text-[var(--lg-on-surface-variant)] hover:text-[var(--lg-on-surface)] transition-colors"
                >
                  Limpiar filtros
                </button>
              )}
            </div>
          </div>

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
              Todavía no hay cadenas aprobadas.
            </div>
          ) : itemsFiltrados.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[var(--lg-overlay-border-strong)] bg-[var(--lg-overlay-soft)] px-4 py-3 text-sm text-[var(--lg-on-surface-variant)]">
              Ninguna cadena aprobada coincide con estos filtros.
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
                    <th className="pb-3 pr-3">Aprobó</th>
                    <th className="pb-3 pr-3">Fecha aprobación</th>
                    <th className="pb-3" />
                  </tr>
                </thead>
                <tbody>
                  {itemsFiltrados.map((f) => (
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
                      <td className="py-3 pr-3 text-[var(--lg-on-surface-variant)]">
                        {f.aprobadaPorNombre || '—'}
                      </td>
                      <td className="py-3 pr-3 text-[var(--lg-on-surface-variant)]">
                        {f.updatedAt.slice(0, 10)}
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
                            style={{ color: PLANTILLA_ACCENT, background: 'color-mix(in srgb, var(--lg-primary) 10%, transparent)', border: '1px solid color-mix(in srgb, var(--lg-primary) 30%, transparent)' }}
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

      <PlantillaRevisionFichaModal
        fichaId={fichaAbierta}
        onClose={() => setFichaAbierta(null)}
        onActualizado={recargar}
      />
    </div>
  );
}
