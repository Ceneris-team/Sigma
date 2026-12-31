'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { IconDatabase, IconEdit, IconFileSpreadsheet, IconFileTypePdf, IconDownload } from '@tabler/icons-react';
import { ApiError, getErrorMessage } from '@/lib/api';
import { ExportacionPorAgente } from './ExportacionPorAgente';
import {
  listarBaseDatos,
  actualizarBaseDatos,
  descargarBaseDatosExcel,
  COLUMNAS_BASE_DATOS,
  type FilaBaseDatos,
} from '@/modules/monitoreo/base-datos.api';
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

const PLANTILLA_ACCENT = 'var(--lg-primary)';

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

export default function BaseDatosPage() {
  const [items, setItems] = useState<FilaBaseDatos[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  /** OBS-45: el rol no ve la tabla consolidada (solo Gabinete y Aprobador
   *  firmante), pero puede tener la exportación por agente: no es un error. */
  const [sinAccesoTabla, setSinAccesoTabla] = useState(false);
  const [exportandoTodo, setExportandoTodo] = useState(false);
  const [exportandoFila, setExportandoFila] = useState<{ fichaId: string; formato: 'excel' | 'pdf' } | null>(null);
  const [editando, setEditando] = useState<FilaBaseDatos | null>(null);
  const [confirmandoId, setConfirmandoId] = useState<string | null>(null);

  const traerDatos = useCallback(
    () =>
      listarBaseDatos()
        .then((data) => {
          setItems(data);
          setError(null);
        })
        .catch((e) => {
          if (e instanceof ApiError && e.status === 403) setSinAccesoTabla(true);
          else setError(getErrorMessage(e, 'No se pudo cargar la Base de Datos.'));
        })
        .finally(() => setCargando(false)),
    [],
  );

  /** Refresco manual (tras editar una fila): vuelve a mostrar el spinner. */
  const cargar = () => {
    setCargando(true);
    void traerDatos();
  };

  // Carga inicial. `cargando` ya arranca en true, así que el efecto no necesita
  // ningún setState síncrono (que dispararía renders en cascada).
  useEffect(() => {
    void traerDatos();
  }, [traerDatos]);

  const exportarTodo = async () => {
    setExportandoTodo(true);
    setError(null);
    try {
      await descargarBaseDatosExcel();
    } catch (e) {
      setError(getErrorMessage(e, 'No se pudo exportar la Base de Datos.'));
    } finally {
      setExportandoTodo(false);
    }
  };

  const exportarFila = async (f: FilaBaseDatos, formato: 'excel' | 'pdf') => {
    setExportandoFila({ fichaId: f.fichaId, formato });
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
      } else if (esGasesVoc(f.agenteNombre)) {
        if (formato === 'excel') await descargarCadenaGasesVocExcel(f.fichaId);
        else await descargarCadenaGasesVocPdf(f.fichaId);
      } else if (formato === 'excel') {
        await descargarCadenaDosimetriaExcel(f.fichaId);
      } else {
        await descargarCadenaDosimetriaPdf(f.fichaId);
      }
    } catch (e) {
      setError(getErrorMessage(e, `No se pudo exportar a ${formato === 'excel' ? 'Excel' : 'PDF'}.`));
    } finally {
      setExportandoFila(null);
    }
  };
  const ocupadaFila = (f: FilaBaseDatos, formato: 'excel' | 'pdf') =>
    exportandoFila?.fichaId === f.fichaId && exportandoFila.formato === formato;

  const pedirEditar = (f: FilaBaseDatos) => {
    if (!window.confirm('¿De verdad quieres editar esta fila? Los cambios solo corrigen la Base de Datos — no modifican la cadena original.')) {
      return;
    }
    setEditando(f);
  };

  return (
    <div className="mx-auto w-full max-w-[95vw] flex flex-col gap-8">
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
            <IconDatabase size={26} />
          </div>
          <div>
            <h1 className="text-2xl md:text-3xl font-semibold text-[var(--lg-on-surface)] leading-tight">
              Base de Datos
            </h1>
            <p className="text-sm text-[var(--lg-on-surface-variant)] mt-1">
              Todas las cadenas del espacio ya aprobadas por gabinete, en el formato oficial auditado. Las
              columnas que SIGMA no puede llenar automáticamente (p. ej. resultados de laboratorio) quedan en
              blanco — corrígelas con &quot;Editar&quot;.
            </p>
          </div>
        </div>
        {!sinAccesoTabla && (
          <button
            type="button"
            onClick={() => void exportarTodo()}
            disabled={exportandoTodo}
            className="shrink-0 inline-flex items-center gap-1.5 text-xs font-semibold px-4 py-2.5 rounded-full text-black disabled:opacity-50"
            style={{ background: PLANTILLA_ACCENT, color: 'var(--lg-on-primary)' }}
          >
            <IconDownload size={14} />
            {exportandoTodo ? 'Exportando…' : 'Exportar todo (Excel)'}
          </button>
        )}
      </div>

      {error && (
        <div className="rounded-xl border border-red-400/40 bg-red-400/10 px-4 py-3 text-sm text-red-300">{error}</div>
      )}

      <ExportacionPorAgente />

      {sinAccesoTabla ? (
        <div className="rounded-xl border border-dashed border-[var(--lg-overlay-border-strong)] bg-[var(--lg-overlay-soft)] px-4 py-3 text-sm text-[var(--lg-on-surface-variant)]">
          La tabla consolidada y su edición son solo para Gabinete y el Aprobador firmante.
        </div>
      ) : (
        <section className="glass-card rounded-2xl p-4">
          {cargando ? (
            <div className="flex flex-col gap-2 p-4">
              <div className="h-10 rounded-xl animate-pulse" style={{ background: 'var(--lg-skeleton)' }} />
              <div className="h-10 rounded-xl animate-pulse" style={{ background: 'var(--lg-skeleton)' }} />
            </div>
          ) : items.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[var(--lg-overlay-border-strong)] bg-[var(--lg-overlay-soft)] px-4 py-3 text-sm text-[var(--lg-on-surface-variant)]">
              Aún no hay cadenas aprobadas por gabinete.
            </div>
          ) : (
            <div className="overflow-x-auto max-h-[75vh]">
              <table className="text-[11px] border-collapse">
                <thead className="sticky top-0 z-10 bg-[var(--lg-surface-container)]">
                  <tr>
                    <th className="sticky left-0 z-20 bg-[var(--lg-surface-container)] px-2 py-2 border border-[var(--lg-overlay-border)]" />
                    {COLUMNAS_BASE_DATOS.map((c) => (
                      <th
                        key={c.codigo}
                        className="px-2 py-2 border border-[var(--lg-overlay-border)] text-left font-semibold text-[var(--lg-on-surface-variant)] whitespace-nowrap"
                      >
                        {c.encabezado}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {items.map((f) => (
                    <tr key={f.filaId} className="hover:bg-[var(--lg-overlay-medium)]">
                      <td className="sticky left-0 z-10 bg-[var(--lg-surface)] px-2 py-1.5 border border-[var(--lg-overlay-border)] whitespace-nowrap">
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => pedirEditar(f)}
                            disabled={confirmandoId === f.fichaId}
                            className="flex items-center justify-center rounded-lg border border-[var(--lg-overlay-border)] w-7 h-7 text-[var(--lg-on-surface-variant)] hover:text-[var(--lg-on-surface)] transition-colors"
                            title="Editar fila"
                          >
                            <IconEdit size={12} />
                          </button>
                          {formatosExportables(f.agenteNombre).excel && (
                            <button
                              type="button"
                              onClick={() => void exportarFila(f, 'excel')}
                              disabled={exportandoFila !== null}
                              title="Excel de esta cadena"
                              className="flex items-center justify-center rounded-lg border border-green-500/40 text-green-400 w-7 h-7 hover:bg-green-500/10 disabled:opacity-50"
                            >
                              <IconFileSpreadsheet size={12} />
                            </button>
                          )}
                          {formatosExportables(f.agenteNombre).pdf && (
                            <button
                              type="button"
                              onClick={() => void exportarFila(f, 'pdf')}
                              disabled={exportandoFila !== null}
                              title="PDF de esta cadena"
                              className="flex items-center justify-center rounded-lg border border-red-500/40 text-red-400 w-7 h-7 hover:bg-red-500/10 disabled:opacity-50"
                            >
                              <IconFileTypePdf size={12} />
                            </button>
                          )}
                        </div>
                        {(ocupadaFila(f, 'excel') || ocupadaFila(f, 'pdf')) && (
                          <span className="text-[9px] text-[var(--lg-on-surface-variant)]">exportando…</span>
                        )}
                      </td>
                      {COLUMNAS_BASE_DATOS.map((c) => (
                        <td
                          key={c.codigo}
                          className="px-2 py-1.5 border border-[var(--lg-overlay-border)] whitespace-nowrap text-[var(--lg-on-surface)]"
                        >
                          {f.columnas[c.codigo] || <span className="text-[var(--lg-on-surface-variant)]/50">—</span>}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {editando && (
        <EditarFilaModal
          fila={editando}
          onClose={() => setEditando(null)}
          onGuardado={(actualizadas) => {
            setItems((prev) => prev.map((it) => actualizadas.find((a) => a.filaId === it.filaId) ?? it));
            setEditando(null);
          }}
        />
      )}
    </div>
  );
}

function EditarFilaModal({
  fila,
  onClose,
  onGuardado,
}: {
  fila: FilaBaseDatos;
  onClose: () => void;
  onGuardado: (filas: FilaBaseDatos[]) => void;
}) {
  const [valores, setValores] = useState<Record<string, string>>(fila.columnas);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cambiados = useMemo(
    () => COLUMNAS_BASE_DATOS.filter((c) => (valores[c.codigo] ?? '') !== (fila.columnas[c.codigo] ?? '')),
    [valores, fila.columnas],
  );

  const guardar = async () => {
    if (cambiados.length === 0) {
      onClose();
      return;
    }
    setGuardando(true);
    setError(null);
    try {
      let ultimas: FilaBaseDatos[] = [fila];
      for (const c of cambiados) {
        ultimas = await actualizarBaseDatos(fila.fichaId, c.codigo, valores[c.codigo] ?? '');
      }
      onGuardado(ultimas);
    } catch (e) {
      setError(getErrorMessage(e, 'No se pudo guardar la edición.'));
    } finally {
      setGuardando(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
      <div className="bg-white dark:bg-project-panel rounded-2xl max-w-3xl w-full max-h-[85vh] overflow-y-auto p-6 shadow-xl">
        <div className="flex items-start justify-between gap-3 mb-4">
          <div>
            <h2 className="text-lg font-bold text-[#0B2341] dark:text-white">Editar fila — {fila.agenteNombre}</h2>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
              Solo corrige la Base de Datos, no la ficha original. {cambiados.length > 0 && `${cambiados.length} campo(s) modificado(s).`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 text-xl leading-none"
          >
            ×
          </button>
        </div>

        {error && (
          <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-700/40 dark:bg-red-900/20 dark:text-red-300">
            {error}
          </div>
        )}

        <div className="grid grid-cols-2 gap-3 text-sm">
          {COLUMNAS_BASE_DATOS.map((c) => (
            <label key={c.codigo} className="block text-xs text-gray-500 dark:text-gray-400">
              {c.encabezado}
              <input
                type="text"
                value={valores[c.codigo] ?? ''}
                onChange={(e) => setValores((p) => ({ ...p, [c.codigo]: e.target.value }))}
                className="mt-1 w-full border border-gray-300 dark:border-white/10 rounded-lg px-3 py-2 text-sm bg-white dark:bg-slate-900/50 text-gray-800 dark:text-white"
              />
            </label>
          ))}
        </div>

        <div className="flex justify-end gap-2 pt-4 mt-4 border-t border-gray-100 dark:border-white/10">
          <button
            type="button"
            onClick={onClose}
            className="text-xs font-medium px-3 py-1.5 rounded-full border border-gray-200 dark:border-white/10 text-gray-600 dark:text-gray-300"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={guardando}
            onClick={() => void guardar()}
            className="text-xs font-semibold px-3 py-1.5 rounded-full bg-project text-on-project disabled:opacity-50"
          >
            {guardando ? 'Guardando…' : 'Guardar cambios'}
          </button>
        </div>
      </div>
    </div>
  );
}
