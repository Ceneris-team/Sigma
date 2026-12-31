'use client';

import { useCallback, useEffect, useMemo, useRef, useState, use } from 'react';
import { useRouter } from 'next/navigation';
import {
  IconArrowLeft,
  IconLoader2,
  IconUpload,
  IconUsers,
  IconTrash,
  IconSearch,
  IconX,
  IconEye,
  IconDownload,
  IconFileSpreadsheet,
  IconChevronLeft,
  IconChevronRight,
  IconUserPlus,
} from '@tabler/icons-react';
import {
  fetchHeadcounts,
  fetchResumenHeadcounts,
  importarHeadcountsExcel,
  eliminarHeadcount,
  fetchImportaciones,
  fetchImportacionPreview,
  descargarImportacion,
  sincronizarHeadcountsConPersonal,
} from '@/modules/headcounts/api';
import type {
  HeadcountImportacion,
  HeadcountImportacionPreview,
  HeadcountItem,
  HeadcountResumen,
  QueryHeadcountsFiltros,
} from '@/modules/headcounts/types';
import { enEspacio } from '@/modules/espacios/useRutaEspacio';

const FILAS_POR_PAGINA_PREVIEW = 50;

function formatearFechaImportacion(fecha: string): string {
  return new Date(fecha).toLocaleString('es-PE', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function nombreUsuarioImportacion(imp: HeadcountImportacion): string {
  const nombre = [imp.usuarioNombres, imp.usuarioApellidos].filter(Boolean).join(' ').trim();
  return nombre || 'Usuario desconocido';
}

const FILTROS_VACIOS: QueryHeadcountsFiltros = {};

function valoresUnicos(items: HeadcountItem[], campo: keyof HeadcountItem): string[] {
  const set = new Set<string>();
  for (const item of items) {
    const valor = item[campo];
    if (typeof valor === 'string' && valor.trim()) set.add(valor);
  }
  return Array.from(set).sort((a, b) => a.localeCompare(b));
}

export default function HeadcountsProyectoPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id: proyectoId } = use(params);
  const router = useRouter();

  const [items, setItems] = useState<HeadcountItem[]>([]);
  const [resumen, setResumen] = useState<HeadcountResumen | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');

  const [importaciones, setImportaciones] = useState<HeadcountImportacion[]>([]);
  const [cargandoImportaciones, setCargandoImportaciones] = useState(true);

  const [preview, setPreview] = useState<{ id: string; nombreOriginal: string } | null>(null);
  const [previewData, setPreviewData] = useState<HeadcountImportacionPreview | null>(null);
  const [previewCargando, setPreviewCargando] = useState(false);
  const [previewError, setPreviewError] = useState('');
  const [previewPagina, setPreviewPagina] = useState(0);

  const [descargando, setDescargando] = useState<string | null>(null);

  const [filtros, setFiltros] = useState<QueryHeadcountsFiltros>(FILTROS_VACIOS);
  const [busqueda, setBusqueda] = useState('');

  const [importando, setImportando] = useState(false);
  const inputImportRef = useRef<HTMLInputElement>(null);

  const [sincronizando, setSincronizando] = useState(false);

  const cargarImportaciones = useCallback(async () => {
    setCargandoImportaciones(true);
    try {
      const lista = await fetchImportaciones(proyectoId);
      setImportaciones(lista);
    } catch {
      setImportaciones([]);
    } finally {
      setCargandoImportaciones(false);
    }
  }, [proyectoId]);

  const cargar = useCallback(async (filtrosActuales: QueryHeadcountsFiltros) => {
    setCargando(true);
    setError('');
    try {
      const [lista, res] = await Promise.all([
        fetchHeadcounts(proyectoId, filtrosActuales),
        fetchResumenHeadcounts(proyectoId),
      ]);
      setItems(lista);
      setResumen(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error al cargar el headcount.');
    } finally {
      setCargando(false);
    }
  }, [proyectoId]);

  useEffect(() => {
    void cargarImportaciones(); // eslint-disable-line react-hooks/set-state-in-effect
  }, [cargarImportaciones]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void cargar({ ...filtros, busqueda: busqueda.trim() || undefined });
    }, 300);
    return () => window.clearTimeout(timer);
  }, [cargar, filtros, busqueda]);

  // Cargamos una vez sin filtros para poblar los selects con todos los valores disponibles.
  const [itemsTodos, setItemsTodos] = useState<HeadcountItem[]>([]);
  useEffect(() => {
    void fetchHeadcounts(proyectoId).then(setItemsTodos).catch(() => setItemsTodos([]));
  }, [proyectoId]);

  const opciones = useMemo(() => ({
    area: valoresUnicos(itemsTodos, 'areaNombre'),
    subArea: valoresUnicos(itemsTodos, 'subAreaNombre'),
    frente: valoresUnicos(itemsTodos, 'frente'),
    guardiaSap: valoresUnicos(itemsTodos, 'guardiaSap'),
    turno: valoresUnicos(itemsTodos, 'turno'),
    contrato: valoresUnicos(itemsTodos, 'contrato'),
  }), [itemsTodos]);

  const actualizarFiltro = (campo: keyof QueryHeadcountsFiltros, valor: string) => {
    setFiltros((prev) => ({ ...prev, [campo]: valor || undefined }));
  };

  const limpiarFiltros = () => {
    setFiltros(FILTROS_VACIOS);
    setBusqueda('');
  };

  const hayFiltrosActivos = busqueda.trim() || Object.values(filtros).some(Boolean);

  const importar = async (file: File) => {
    setImportando(true);
    setError('');
    try {
      const res = await importarHeadcountsExcel(proyectoId, file);
      await cargar({ ...filtros, busqueda: busqueda.trim() || undefined });
      void fetchHeadcounts(proyectoId).then(setItemsTodos).catch(() => undefined);
      void cargarImportaciones();
      alert(
        `Importación completada.\n` +
          `Total filas: ${res.total}\n` +
          `Nuevos: ${res.creados}\n` +
          `Actualizados: ${res.actualizados}\n` +
          `Omitidos: ${res.omitidos}`,
      );
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Error al importar el headcount';
      setError(msg);
      alert(msg);
    } finally {
      setImportando(false);
      if (inputImportRef.current) inputImportRef.current.value = '';
    }
  };

  const abrirPreview = async (imp: HeadcountImportacion) => {
    setPreview({ id: imp.id, nombreOriginal: imp.nombreOriginal });
    setPreviewData(null);
    setPreviewError('');
    setPreviewPagina(0);
    setPreviewCargando(true);
    try {
      const data = await fetchImportacionPreview(proyectoId, imp.id);
      setPreviewData(data);
    } catch (e) {
      setPreviewError(e instanceof Error ? e.message : 'Error al cargar la vista previa.');
    } finally {
      setPreviewCargando(false);
    }
  };

  const cerrarPreview = () => {
    setPreview(null);
    setPreviewData(null);
    setPreviewError('');
  };

  const sincronizarPersonal = async () => {
    if (
      !window.confirm(
        'Esto creará/asignará en Recursos → Personal a las personas del headcount activo que tengan DNI. ¿Continuar?',
      )
    ) {
      return;
    }
    setSincronizando(true);
    try {
      const res = await sincronizarHeadcountsConPersonal(proyectoId);
      alert(
        `Sincronización completada.\n` +
          `Total filas con DNI: ${res.total - res.sinDni}\n` +
          `Personal creado: ${res.personalCreados}\n` +
          `Asignados al proyecto: ${res.personalAsignados}\n` +
          `Ya estaban asignados: ${res.yaAsignados}\n` +
          `Omitidos sin DNI: ${res.sinDni}`,
      );
    } catch (e) {
      alert(e instanceof Error ? e.message : 'Error al sincronizar con Personal asignado.');
    } finally {
      setSincronizando(false);
    }
  };

  const descargar = async (imp: HeadcountImportacion) => {
    setDescargando(imp.id);
    try {
      await descargarImportacion(proyectoId, imp.id, imp.nombreOriginal);
    } catch (e) {
      alert(e instanceof Error ? e.message : 'El archivo original no se encuentra disponible.');
    } finally {
      setDescargando(null);
    }
  };

  const eliminar = async (item: HeadcountItem) => {
    if (!window.confirm(`¿Eliminar a ${item.nombresCompletos} del headcount?`)) return;
    try {
      await eliminarHeadcount(proyectoId, item.id);
      setItems((prev) => prev.filter((i) => i.id !== item.id));
      setItemsTodos((prev) => prev.filter((i) => i.id !== item.id));
    } catch (e) {
      alert(e instanceof Error ? e.message : 'Error al eliminar el registro.');
    }
  };

  return (
    <div className="px-4 sm:px-6 py-5 max-w-[1400px] mx-auto">
      <button
        onClick={() => router.push(enEspacio(`/cronograma/${proyectoId}`))}
        className="flex items-center gap-1.5 text-project text-[12px] mb-3 hover:underline"
      >
        <IconArrowLeft size={14} />
        Volver al proyecto
      </button>

      <div className="flex items-center justify-between mb-5 flex-wrap gap-3">
        <div>
          <h1 className="text-[18px] font-semibold text-gray-800 dark:text-project-label flex items-center gap-2">
            <IconUsers size={18} className="text-project" />
            Headcount del proyecto
          </h1>
          <p className="text-[12px] text-gray-400 dark:text-project-muted mt-0.5">
            Padrón de personal del cliente, importado desde Excel (hoja «Activos»)
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void sincronizarPersonal()}
            disabled={sincronizando}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] font-medium bg-white dark:bg-project-panel border border-project/30 dark:border-project/30 text-project hover:bg-project/5 disabled:opacity-60 transition-colors"
            title="Crea/asigna en Recursos → Personal a las personas del headcount con DNI"
          >
            {sincronizando ? <IconLoader2 size={14} className="animate-spin" /> : <IconUserPlus size={14} />}
            Sincronizar con Personal asignado
          </button>
          <input
            ref={inputImportRef}
            type="file"
            accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void importar(file);
            }}
          />
          <button
            type="button"
            onClick={() => inputImportRef.current?.click()}
            disabled={importando}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] font-medium bg-project text-on-project hover:bg-project-hover disabled:opacity-60 transition-colors"
          >
            {importando ? <IconLoader2 size={14} className="animate-spin" /> : <IconUpload size={14} />}
            Importar Excel
          </button>
        </div>
      </div>

      {error && (
        <div className="mb-4 p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-[12px] text-red-700 dark:text-red-400">
          {error}
        </div>
      )}

      {/* Historial de importaciones */}
      <div className="mb-5">
        <h2 className="text-[13px] font-semibold text-gray-700 dark:text-project-label mb-2 flex items-center gap-1.5">
          <IconFileSpreadsheet size={15} className="text-project" />
          Archivos Excel importados
        </h2>
        <div className="bg-white dark:bg-project-panel border border-black/[0.07] dark:border-white/[0.07] rounded-xl overflow-hidden">
          {cargandoImportaciones ? (
            <div className="flex items-center gap-2 py-8 justify-center text-gray-400 dark:text-project-muted text-[12px]">
              <IconLoader2 size={14} className="animate-spin" /> Cargando...
            </div>
          ) : importaciones.length === 0 ? (
            <div className="py-8 text-center text-[12px] text-gray-400 dark:text-project-muted">
              No existe ningún archivo Excel importado para este proyecto.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-[12px]">
                <thead>
                  <tr className="border-b border-black/[0.06] dark:border-white/[0.05] text-left text-[10.5px] text-gray-400 dark:text-project-muted uppercase tracking-wide">
                    <th className="px-3 py-2 font-semibold">Archivo</th>
                    <th className="px-3 py-2 font-semibold">Importado por</th>
                    <th className="px-3 py-2 font-semibold">Fecha</th>
                    <th className="px-3 py-2 font-semibold text-right">Encontrados</th>
                    <th className="px-3 py-2 font-semibold text-right">Nuevos</th>
                    <th className="px-3 py-2 font-semibold text-right">Actualizados</th>
                    <th className="px-3 py-2 font-semibold text-right">Omitidos</th>
                    <th className="px-3 py-2 font-semibold" />
                  </tr>
                </thead>
                <tbody>
                  {importaciones.map((imp) => (
                    <tr key={imp.id} className="border-b border-black/[0.04] dark:border-white/[0.03] hover:bg-gray-50/50 dark:hover:bg-white/[0.02]">
                      <td className="px-3 py-2 text-gray-700 dark:text-project-label font-medium">{imp.nombreOriginal}</td>
                      <td className="px-3 py-2 text-gray-500 dark:text-project-muted">{nombreUsuarioImportacion(imp)}</td>
                      <td className="px-3 py-2 text-gray-500 dark:text-project-muted">{formatearFechaImportacion(imp.createdAt)}</td>
                      <td className="px-3 py-2 text-gray-700 dark:text-project-label text-right">{imp.totalFilas}</td>
                      <td className="px-3 py-2 text-gray-700 dark:text-project-label text-right">{imp.creados}</td>
                      <td className="px-3 py-2 text-gray-700 dark:text-project-label text-right">{imp.actualizados}</td>
                      <td className="px-3 py-2 text-gray-700 dark:text-project-label text-right">{imp.omitidos}</td>
                      <td className="px-3 py-2 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => void abrirPreview(imp)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] text-project hover:bg-project/10 transition-colors"
                          title="Ver Excel importado"
                        >
                          <IconEye size={13} />
                          Ver Excel
                        </button>
                        <button
                          type="button"
                          onClick={() => void descargar(imp)}
                          disabled={descargando === imp.id}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] text-gray-500 dark:text-project-muted hover:bg-gray-100 dark:hover:bg-white/[0.05] transition-colors disabled:opacity-50"
                          title="Descargar Excel"
                        >
                          {descargando === imp.id ? <IconLoader2 size={13} className="animate-spin" /> : <IconDownload size={13} />}
                          Descargar
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Modal de vista previa del Excel importado */}
      {preview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="bg-white dark:bg-project-panel border border-black/[0.07] dark:border-white/[0.07] rounded-xl shadow-xl w-full max-w-5xl max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between px-4 py-3 border-b border-black/[0.06] dark:border-white/[0.05]">
              <div>
                <h3 className="text-[13px] font-semibold text-gray-800 dark:text-project-label">{preview.nombreOriginal}</h3>
                <p className="text-[11px] text-gray-400 dark:text-project-muted">Vista previa de la hoja «Activos»</p>
              </div>
              <button
                type="button"
                onClick={cerrarPreview}
                className="text-gray-400 hover:text-gray-600 dark:text-project-muted dark:hover:text-project-label transition-colors"
              >
                <IconX size={18} />
              </button>
            </div>

            <div className="flex-1 overflow-auto p-2">
              {previewCargando ? (
                <div className="flex items-center gap-2 py-10 justify-center text-gray-400 dark:text-project-muted text-[12px]">
                  <IconLoader2 size={14} className="animate-spin" /> Cargando vista previa...
                </div>
              ) : previewError ? (
                <div className="py-10 text-center text-[12px] text-red-500 dark:text-red-400">{previewError}</div>
              ) : previewData && previewData.rows.length === 0 ? (
                <div className="py-10 text-center text-[12px] text-gray-400 dark:text-project-muted">
                  El archivo no contiene filas de datos.
                </div>
              ) : previewData ? (
                <div className="overflow-auto">
                  <table className="text-[11px] border-collapse">
                    <thead>
                      <tr className="bg-gray-50 dark:bg-white/[0.03]">
                        {previewData.headers.map((h, i) => (
                          <th key={i} className="px-2 py-1.5 border border-black/[0.06] dark:border-white/[0.06] text-left font-semibold text-gray-500 dark:text-project-muted whitespace-nowrap">
                            {h || `Col. ${i + 1}`}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {previewData.rows
                        .slice(previewPagina * FILAS_POR_PAGINA_PREVIEW, (previewPagina + 1) * FILAS_POR_PAGINA_PREVIEW)
                        .map((fila, r) => (
                          <tr key={r} className="hover:bg-gray-50/50 dark:hover:bg-white/[0.02]">
                            {fila.map((celda, c) => (
                              <td key={c} className="px-2 py-1 border border-black/[0.04] dark:border-white/[0.04] text-gray-600 dark:text-project-muted whitespace-nowrap">
                                {celda || '—'}
                              </td>
                            ))}
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              ) : null}
            </div>

            {previewData && previewData.rows.length > FILAS_POR_PAGINA_PREVIEW && (
              <div className="flex items-center justify-between px-4 py-2 border-t border-black/[0.06] dark:border-white/[0.05] text-[11.5px] text-gray-500 dark:text-project-muted">
                <span>
                  Filas {previewPagina * FILAS_POR_PAGINA_PREVIEW + 1}–
                  {Math.min((previewPagina + 1) * FILAS_POR_PAGINA_PREVIEW, previewData.rows.length)} de {previewData.rows.length}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setPreviewPagina((p) => Math.max(0, p - 1))}
                    disabled={previewPagina === 0}
                    className="p-1 rounded hover:bg-gray-100 dark:hover:bg-white/[0.05] disabled:opacity-40 transition-colors"
                  >
                    <IconChevronLeft size={14} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewPagina((p) => (((p + 1) * FILAS_POR_PAGINA_PREVIEW < previewData.rows.length) ? p + 1 : p))}
                    disabled={(previewPagina + 1) * FILAS_POR_PAGINA_PREVIEW >= previewData.rows.length}
                    className="p-1 rounded hover:bg-gray-100 dark:hover:bg-white/[0.05] disabled:opacity-40 transition-colors"
                  >
                    <IconChevronRight size={14} />
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Resumen */}
      {resumen && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-5">
          <div className="p-3 rounded-xl bg-white dark:bg-project-panel border border-black/[0.07] dark:border-white/[0.07]">
            <p className="text-[10.5px] text-gray-400 dark:text-project-muted uppercase tracking-wide">Total</p>
            <p className="text-[18px] font-semibold text-gray-800 dark:text-project-label">{resumen.total}</p>
          </div>
          <div className="p-3 rounded-xl bg-white dark:bg-project-panel border border-black/[0.07] dark:border-white/[0.07]">
            <p className="text-[10.5px] text-gray-400 dark:text-project-muted uppercase tracking-wide">Activos</p>
            <p className="text-[18px] font-semibold text-gray-800 dark:text-project-label">{resumen.activos}</p>
          </div>
          <div className="p-3 rounded-xl bg-white dark:bg-project-panel border border-black/[0.07] dark:border-white/[0.07] col-span-2 sm:col-span-1">
            <p className="text-[10.5px] text-gray-400 dark:text-project-muted uppercase tracking-wide mb-1">Por área</p>
            <div className="flex flex-wrap gap-1">
              {resumen.porArea.map((a) => (
                <span key={a.area} className="text-[10.5px] px-1.5 py-0.5 rounded bg-gray-100 dark:bg-white/[0.05] text-gray-600 dark:text-project-muted">
                  {a.area}: {a.cantidad}
                </span>
              ))}
            </div>
          </div>
          <div className="p-3 rounded-xl bg-white dark:bg-project-panel border border-black/[0.07] dark:border-white/[0.07] col-span-2 sm:col-span-1">
            <p className="text-[10.5px] text-gray-400 dark:text-project-muted uppercase tracking-wide mb-1">Por contrato</p>
            <div className="flex flex-wrap gap-1">
              {resumen.porContrato.map((c) => (
                <span key={c.contrato} className="text-[10.5px] px-1.5 py-0.5 rounded bg-gray-100 dark:bg-white/[0.05] text-gray-600 dark:text-project-muted">
                  {c.contrato}: {c.cantidad}
                </span>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Filtros */}
      <div className="flex flex-wrap items-center gap-2 mb-4">
        <div className="relative">
          <IconSearch size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            placeholder="Buscar por nombre, DNI o SAP..."
            className="pl-8 pr-3 py-1.5 rounded-lg border border-black/[0.08] dark:border-white/[0.08] bg-white dark:bg-project-panel text-[12px] text-gray-700 dark:text-project-label w-56"
          />
        </div>

        <SelectFiltro label="Área" value={filtros.area ?? ''} opciones={opciones.area} onChange={(v) => actualizarFiltro('area', v)} />
        <SelectFiltro label="Subárea" value={filtros.subArea ?? ''} opciones={opciones.subArea} onChange={(v) => actualizarFiltro('subArea', v)} />
        <SelectFiltro label="Frente" value={filtros.frente ?? ''} opciones={opciones.frente} onChange={(v) => actualizarFiltro('frente', v)} />
        <SelectFiltro label="Guardia" value={filtros.guardiaSap ?? ''} opciones={opciones.guardiaSap} onChange={(v) => actualizarFiltro('guardiaSap', v)} />
        <SelectFiltro label="Turno" value={filtros.turno ?? ''} opciones={opciones.turno} onChange={(v) => actualizarFiltro('turno', v)} />
        <SelectFiltro label="Contrato" value={filtros.contrato ?? ''} opciones={opciones.contrato} onChange={(v) => actualizarFiltro('contrato', v)} />

        {hayFiltrosActivos && (
          <button
            type="button"
            onClick={limpiarFiltros}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11.5px] text-gray-500 dark:text-project-muted hover:bg-gray-100 dark:hover:bg-white/[0.05] transition-colors"
          >
            <IconX size={12} />
            Limpiar filtros
          </button>
        )}
      </div>

      {/* Tabla */}
      <div className="bg-white dark:bg-project-panel border border-black/[0.07] dark:border-white/[0.07] rounded-xl overflow-hidden">
        {cargando ? (
          <div className="flex items-center gap-2 py-10 justify-center text-gray-400 dark:text-project-muted text-[12px]">
            <IconLoader2 size={14} className="animate-spin" /> Cargando...
          </div>
        ) : items.length === 0 ? (
          <div className="py-10 text-center text-[12px] text-gray-400 dark:text-project-muted">
            No hay registros de headcount{hayFiltrosActivos ? ' para los filtros seleccionados.' : '. Importa un Excel para comenzar.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-[12px]">
              <thead>
                <tr className="border-b border-black/[0.06] dark:border-white/[0.05] text-left text-[10.5px] text-gray-400 dark:text-project-muted uppercase tracking-wide">
                  <th className="px-3 py-2 font-semibold">DNI</th>
                  <th className="px-3 py-2 font-semibold">SAP</th>
                  <th className="px-3 py-2 font-semibold">Nombre completo</th>
                  <th className="px-3 py-2 font-semibold">Cargo</th>
                  <th className="px-3 py-2 font-semibold">Área</th>
                  <th className="px-3 py-2 font-semibold">Subárea</th>
                  <th className="px-3 py-2 font-semibold">Contrato</th>
                  <th className="px-3 py-2 font-semibold">Frente</th>
                  <th className="px-3 py-2 font-semibold">Guardia</th>
                  <th className="px-3 py-2 font-semibold">Turno</th>
                  <th className="px-3 py-2 font-semibold">Grupo</th>
                  <th className="px-3 py-2 font-semibold" />
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr key={item.id} className="border-b border-black/[0.04] dark:border-white/[0.03] hover:bg-gray-50/50 dark:hover:bg-white/[0.02]">
                    <td className="px-3 py-2 text-gray-700 dark:text-project-label">{item.dni ?? '—'}</td>
                    <td className="px-3 py-2 text-gray-700 dark:text-project-label">{item.codSap ?? '—'}</td>
                    <td className="px-3 py-2 text-gray-700 dark:text-project-label font-medium">{item.nombresCompletos}</td>
                    <td className="px-3 py-2 text-gray-500 dark:text-project-muted">{item.cargo ?? '—'}</td>
                    <td className="px-3 py-2 text-gray-500 dark:text-project-muted">{item.areaNombre ?? '—'}</td>
                    <td className="px-3 py-2 text-gray-500 dark:text-project-muted">{item.subAreaNombre ?? '—'}</td>
                    <td className="px-3 py-2 text-gray-500 dark:text-project-muted">{item.contrato ?? '—'}</td>
                    <td className="px-3 py-2 text-gray-500 dark:text-project-muted">{item.frente ?? '—'}</td>
                    <td className="px-3 py-2 text-gray-500 dark:text-project-muted">{item.guardiaSap ?? '—'}</td>
                    <td className="px-3 py-2 text-gray-500 dark:text-project-muted">{item.turno ?? '—'}</td>
                    <td className="px-3 py-2 text-gray-500 dark:text-project-muted">{item.grupo ?? '—'}</td>
                    <td className="px-3 py-2 text-right">
                      <button
                        type="button"
                        onClick={() => void eliminar(item)}
                        className="text-gray-300 hover:text-red-500 dark:text-project-muted dark:hover:text-red-400 transition-colors"
                        title="Eliminar registro"
                      >
                        <IconTrash size={14} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {!cargando && items.length > 0 && (
        <p className="text-[11px] text-gray-400 dark:text-project-muted mt-2 px-1">
          {items.length} registro{items.length !== 1 ? 's' : ''}
        </p>
      )}
    </div>
  );
}

function SelectFiltro({
  label,
  value,
  opciones,
  onChange,
}: {
  label: string;
  value: string;
  opciones: string[];
  onChange: (valor: string) => void;
}) {
  if (opciones.length === 0) return null;
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="px-2.5 py-1.5 rounded-lg border border-black/[0.08] dark:border-white/[0.08] bg-white dark:bg-project-panel text-[12px] text-gray-700 dark:text-project-label"
    >
      <option value="">{label}: todos</option>
      {opciones.map((op) => (
        <option key={op} value={op}>{op}</option>
      ))}
    </select>
  );
}
