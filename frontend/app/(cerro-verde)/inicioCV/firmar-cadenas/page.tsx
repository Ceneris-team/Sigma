'use client';

import { useCallback, useEffect, useState } from 'react';
import { IconCircleCheck, IconFileSpreadsheet, IconFileTypePdf } from '@tabler/icons-react';
import { ApiError, getErrorMessage } from '@/lib/api';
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
  descargarCadenaGasesVocExcel,
  descargarCadenaGasesVocPdf,
} from '@/modules/monitoreo/export.api';
import {
  listarFichasAprobadasParaFirmar,
  firmarComoAdminContrato,
  quitarFirmaAdminContrato,
  type FichaAprobadaParaFirmar,
} from '@/modules/monitoreo/admin-contrato.api';

const CV_ACCENT = 'rgb(255, 225, 108)';

function esDosimetria(agenteNombre: string): boolean {
  return agenteNombre.toLowerCase().startsWith('dosimetr');
}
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

function fmtFecha(fecha: string): string {
  if (!fecha) return '—';
  const d = new Date(fecha);
  if (Number.isNaN(d.getTime())) return fecha;
  return d.toLocaleDateString('es-PE', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

export default function FirmarCadenasPage() {
  const [items, setItems] = useState<FichaAprobadaParaFirmar[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sinPermiso, setSinPermiso] = useState(false);
  const [firmandoId, setFirmandoId] = useState<string | null>(null);
  const [exportando, setExportando] = useState<{ fichaId: string; formato: 'excel' | 'pdf' } | null>(null);

  const traerDatos = useCallback(
    () =>
      listarFichasAprobadasParaFirmar()
        .then((data) => {
          setItems(data);
          setError(null);
        })
        .catch((e) => {
          if (e instanceof ApiError && e.status === 403) setSinPermiso(true);
          else setError(getErrorMessage(e, 'No se pudo cargar la bandeja de cadenas aprobadas.'));
        })
        .finally(() => setCargando(false)),
    [],
  );

  /** Refresco manual (tras firmar o quitar la firma): vuelve a mostrar el spinner. */
  const cargar = () => {
    setCargando(true);
    void traerDatos();
  };

  // Carga inicial. `cargando` ya arranca en true, así que el efecto no necesita
  // ningún setState síncrono (que dispararía renders en cascada).
  useEffect(() => {
    void traerDatos();
  }, [traerDatos]);

  const alternarFirma = async (f: FichaAprobadaParaFirmar) => {
    setFirmandoId(f.fichaId);
    setError(null);
    try {
      if (f.firmada) await quitarFirmaAdminContrato(f.fichaId);
      else await firmarComoAdminContrato(f.fichaId);
      cargar();
    } catch (e) {
      setError(getErrorMessage(e, 'No se pudo actualizar la firma.'));
    } finally {
      setFirmandoId(null);
    }
  };

  const exportar = async (f: FichaAprobadaParaFirmar, formato: 'excel' | 'pdf') => {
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
      } else if (esGasesVoc(f.agenteNombre)) {
        if (formato === 'excel') await descargarCadenaGasesVocExcel(f.fichaId);
        else await descargarCadenaGasesVocPdf(f.fichaId);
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
  const ocupado = (f: FichaAprobadaParaFirmar, formato: 'excel' | 'pdf') =>
    exportando?.fichaId === f.fichaId && exportando.formato === formato;

  return (
    <div className="mx-auto w-full max-w-5xl flex flex-col gap-8">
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
            Cadenas por firmar
          </h1>
          <p className="text-sm text-[var(--lg-on-surface-variant)] mt-1">
            Cadenas de Cerro Verde ya aprobadas por gabinete. Marca &quot;Firmar&quot; en las que verificaste — el PDF que
            exportes de esas llevará también tu firma bajo &quot;Responsable de la revisión&quot;.
          </p>
        </div>
      </div>

      {sinPermiso ? (
        <div className="rounded-xl border border-dashed border-[var(--lg-overlay-border-strong)] bg-[var(--lg-overlay-soft)] px-4 py-3 text-sm text-[var(--lg-on-surface-variant)]">
          No tienes permiso para ver esta bandeja. Solo el rol Administrador de Contrato puede acceder aquí.
        </div>
      ) : (
        <section className="glass-card rounded-2xl p-6">
          <label className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--lg-on-surface-variant)] mb-4">
            Aprobadas por gabinete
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
              Aún no hay cadenas aprobadas por gabinete.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-[11px] font-semibold uppercase tracking-[0.1em] text-[var(--lg-on-surface-variant)]">
                    <th className="pb-3 pr-3">Código de cadena</th>
                    <th className="pb-3 pr-3">Agente</th>
                    <th className="pb-3 pr-3">Evaluado</th>
                    <th className="pb-3 pr-3">Aprobada por</th>
                    <th className="pb-3 pr-3">Estado</th>
                    <th className="pb-3" />
                  </tr>
                </thead>
                <tbody>
                  {items.map((f) => (
                    <tr key={f.fichaId} className="border-t border-[var(--lg-overlay-border)]">
                      <td className="py-3 pr-3 text-[var(--lg-on-surface)] font-mono text-[12px]">
                        {f.codigoCadena || '—'}
                      </td>
                      <td className="py-3 pr-3 text-[var(--lg-on-surface-variant)]">{f.agenteNombre}</td>
                      <td className="py-3 pr-3 text-[var(--lg-on-surface-variant)]">
                        {f.fechaCampo && `${fmtFecha(f.fechaCampo)} — `}
                        {f.nombreEvaluado || 'Sin colaborador asignado'}
                      </td>
                      <td className="py-3 pr-3 text-[var(--lg-on-surface-variant)]">{f.aprobadaPorNombre || '—'}</td>
                      <td className="py-3 pr-3">
                        {f.firmada ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400">
                            Firmada por ti
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] bg-gray-100 text-gray-500 dark:bg-white/10 dark:text-gray-400">
                            Sin firmar
                          </span>
                        )}
                      </td>
                      <td className="py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => void alternarFirma(f)}
                            disabled={firmandoId === f.fichaId}
                            className="text-xs font-semibold px-3 py-1.5 rounded-full disabled:opacity-50"
                            style={
                              f.firmada
                                ? { border: '1px solid rgba(239, 68, 68, 0.4)', color: 'rgb(248, 113, 113)' }
                                : { color: '#000', background: CV_ACCENT }
                            }
                          >
                            {firmandoId === f.fichaId ? '…' : f.firmada ? 'Quitar firma' : 'Firmar'}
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
                              title="Exportar en formato oficial (PDF)"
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
    </div>
  );
}
