'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  IconExternalLink,
  IconSearch,
  IconX,
  IconChevronUp,
  IconChevronDown,
  IconAlertCircle,
  IconCheck,
  IconLoader2,
  IconTrash,
} from '@tabler/icons-react';
import { urlFichaCampoPdf } from '@/lib/ficha-campo-pdf';
import { informesService } from '@/modules/informes/informes.service';
import type { FichaCampoResumen } from '@/modules/informes/informes.types';
import {
  fmtFechaHora,
  getEstadoFichaBadge,
  ESTADO_FICHA_FILTROS,
  fichaCoincideFiltroEstado,
  esFichaBorrador,
  esFichaPendienteDeRevision,
} from '@/modules/informes/ficha-estado.util';

const FICHAS_POR_PAGINA = 10;

type ColumnaOrden = 'nombreEvaluado' | 'fechaCampo' | 'estadoFicha';
type DireccionOrden = 'asc' | 'desc';

function nombreParaMostrar(
  f: FichaCampoResumen,
  plantillaFichaCampo: string | null | undefined,
): string {
  if (f.nombreEvaluado) return f.nombreEvaluado;
  if (f.puntoMonitoreo) return f.puntoMonitoreo;
  return plantillaFichaCampo === 'sonometria' || plantillaFichaCampo === 'iluminacion'
    ? 'Área sin nombre'
    : 'Sin nombre';
}

export function FichasCampoListado({
  fichasCampo,
  plantillaFichaCampo,
  tieneInforme = false,
  puedeAprobarYEliminar = true,
  onCambioAprobacion,
}: {
  fichasCampo: FichaCampoResumen[];
  plantillaFichaCampo: string | null | undefined;
  /** La ficha ya fue llevada a un informe (controla si se muestra el botón "Aprobar"). */
  tieneInforme?: boolean;
  /** Mínimo privilegio: si es false, solo se permite consultar (trabajador, estado, fecha, PDF). */
  puedeAprobarYEliminar?: boolean;
  /** Se llama tras aprobar/quitar aprobado para refrescar el listado y el tablero de avance. */
  onCambioAprobacion?: () => void;
}) {
  const router = useRouter();
  const [busqueda, setBusqueda] = useState('');
  const [filtroEstado, setFiltroEstado] = useState('todos');
  const [fechaDesde, setFechaDesde] = useState('');
  const [fechaHasta, setFechaHasta] = useState('');
  const [pagina, setPagina] = useState(1);
  const [orden, setOrden] = useState<{ columna: ColumnaOrden; direccion: DireccionOrden }>({
    columna: 'fechaCampo',
    direccion: 'desc',
  });
  const [fichaParaRevisar, setFichaParaRevisar] = useState<{ id: string; nombre: string } | null>(null);
  const [aprobandoInforme, setAprobandoInforme] = useState<Record<string, boolean>>({});
  const [errorAprobacion, setErrorAprobacion] = useState<string | null>(null);
  const [fichaParaEliminar, setFichaParaEliminar] = useState<FichaCampoResumen | null>(null);
  const [eliminandoFicha, setEliminandoFicha] = useState(false);
  const [errorEliminacion, setErrorEliminacion] = useState<string | null>(null);
  const [fichasOcultas, setFichasOcultas] = useState<Set<string>>(new Set());

  const handleAprobarInforme = async (fichaId: string) => {
    setErrorAprobacion(null);
    setAprobandoInforme((p) => ({ ...p, [fichaId]: true }));
    try {
      await informesService.aprobarFichaInforme(fichaId);
      onCambioAprobacion?.();
    } catch (e) {
      setErrorAprobacion(e instanceof Error ? e.message : 'Error al aprobar la ficha');
    } finally {
      setAprobandoInforme((p) => ({ ...p, [fichaId]: false }));
    }
  };

  const handleQuitarAprobacionInforme = async (fichaId: string) => {
    setErrorAprobacion(null);
    setAprobandoInforme((p) => ({ ...p, [fichaId]: true }));
    try {
      await informesService.quitarAprobacionFichaInforme(fichaId);
      onCambioAprobacion?.();
    } catch (e) {
      setErrorAprobacion(e instanceof Error ? e.message : 'Error al quitar la aprobación');
    } finally {
      setAprobandoInforme((p) => ({ ...p, [fichaId]: false }));
    }
  };

  const handleEliminarFicha = async () => {
    if (!fichaParaEliminar) return;
    setErrorEliminacion(null);
    setEliminandoFicha(true);
    try {
      await informesService.eliminarFicha(fichaParaEliminar.id);
      setFichasOcultas((prev) => new Set(prev).add(fichaParaEliminar.id));
      setFichaParaEliminar(null);
      onCambioAprobacion?.();
    } catch (e) {
      setErrorEliminacion(e instanceof Error ? e.message : 'Error al eliminar la ficha');
    } finally {
      setEliminandoFicha(false);
    }
  };

  const AccionAprobacion = ({ f }: { f: FichaCampoResumen }) => {
    if (!tieneInforme || !puedeAprobarYEliminar) return null;
    if (aprobandoInforme[f.id]) {
      return <IconLoader2 size={12} className="animate-spin text-gray-400" />;
    }
    if (f.aprobadaInforme) {
      return (
        <div className="flex items-center gap-1 flex-wrap justify-center">
          <span className="text-[9px] font-semibold px-1.5 py-0.5 rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400 whitespace-nowrap">
            Aprobado
          </span>
          <button
            type="button"
            onClick={() => handleQuitarAprobacionInforme(f.id)}
            className="text-[9px] text-gray-400 dark:text-[#5b7a8e] hover:text-red-600 dark:hover:text-red-400 hover:underline whitespace-nowrap"
          >
            Quitar aprobado
          </button>
        </div>
      );
    }
    return (
      <button
        type="button"
        onClick={() => handleAprobarInforme(f.id)}
        className="flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-emerald-600 text-white text-[9px] font-semibold hover:bg-emerald-700 transition-colors whitespace-nowrap"
      >
        <IconCheck size={10} />
        Aprobar
      </button>
    );
  };

  const hayFiltrosActivos =
    busqueda.trim() !== '' || filtroEstado !== 'todos' || fechaDesde !== '' || fechaHasta !== '';

  const filtradas = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return fichasCampo.filter((f) => {
      if (fichasOcultas.has(f.id)) return false;
      // Las fichas en Borrador viven solo en el módulo de Borradores.
      if (esFichaBorrador(f.estadoFicha)) return false;
      if (!fichaCoincideFiltroEstado(f.estadoFicha, filtroEstado)) return false;
      if (q) {
        const nombre = (f.nombreEvaluado ?? '').toLowerCase();
        const codigo = (f.codigoCadena ?? '').toLowerCase();
        const dni = (f.dniEvaluado ?? '').toLowerCase();
        if (!nombre.includes(q) && !codigo.includes(q) && !dni.includes(q)) return false;
      }
      if (fechaDesde && f.fechaCampo < fechaDesde) return false;
      if (fechaHasta && f.fechaCampo > fechaHasta) return false;
      return true;
    });
  }, [fichasCampo, busqueda, filtroEstado, fechaDesde, fechaHasta, fichasOcultas]);

  const ordenadas = useMemo(() => {
    const copia = [...filtradas];
    copia.sort((a, b) => {
      let cmp = 0;
      if (orden.columna === 'nombreEvaluado') {
        cmp = nombreParaMostrar(a, plantillaFichaCampo).localeCompare(
          nombreParaMostrar(b, plantillaFichaCampo),
        );
      } else if (orden.columna === 'estadoFicha') {
        cmp = a.estadoFicha.localeCompare(b.estadoFicha);
      } else {
        // Se compara por `createdAt` (mismo valor que se muestra en la
        // columna "Fecha", ver fmtFechaHora(f.createdAt) más abajo) en vez
        // de `fechaCampo`, para que el orden coincida con lo que el usuario
        // ve renderizado en la tabla.
        cmp = a.createdAt.localeCompare(b.createdAt);
      }
      return orden.direccion === 'asc' ? cmp : -cmp;
    });
    return copia;
  }, [filtradas, orden, plantillaFichaCampo]);

  const totalPaginas = Math.max(1, Math.ceil(ordenadas.length / FICHAS_POR_PAGINA));
  const paginaSegura = Math.min(pagina, totalPaginas);
  const inicio = (paginaSegura - 1) * FICHAS_POR_PAGINA;
  const visibles = ordenadas.slice(inicio, inicio + FICHAS_POR_PAGINA);

  const cambiarOrden = (columna: ColumnaOrden) => {
    setOrden((prev) =>
      prev.columna === columna
        ? { columna, direccion: prev.direccion === 'asc' ? 'desc' : 'asc' }
        : { columna, direccion: 'asc' },
    );
  };

  const limpiarFiltros = () => {
    setBusqueda('');
    setFiltroEstado('todos');
    setFechaDesde('');
    setFechaHasta('');
    setPagina(1);
  };

  const iconoOrden = (columna: ColumnaOrden) => {
    if (orden.columna !== columna) return null;
    return orden.direccion === 'asc' ? (
      <IconChevronUp size={11} className="inline ml-0.5" />
    ) : (
      <IconChevronDown size={11} className="inline ml-0.5" />
    );
  };

  return (
    <div className="space-y-2">
      {/* Barra de filtros */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 flex-wrap">
        <div className="relative flex-1 min-w-[140px]">
          <IconSearch size={12} className="absolute left-2 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            value={busqueda}
            onChange={(e) => {
              setBusqueda(e.target.value);
              setPagina(1);
            }}
            placeholder="Buscar por nombre, DNI o código..."
            className="w-full pl-6.5 pr-2 py-1.5 rounded-md border border-gray-200 dark:border-white/[0.07] bg-white dark:bg-[#0e1c2f] text-[10.5px] text-gray-700 dark:text-[#8ab4cc] placeholder:text-gray-400 focus:outline-none focus:ring-1 focus:ring-[#185FA5]/30"
          />
        </div>
        <div className="flex items-center gap-1">
          <input
            type="date"
            value={fechaDesde}
            onChange={(e) => {
              setFechaDesde(e.target.value);
              setPagina(1);
            }}
            className="px-1.5 py-1.5 rounded-md border border-gray-200 dark:border-white/[0.07] bg-white dark:bg-[#0e1c2f] text-[10px] text-gray-600 dark:text-[#8ab4cc]"
          />
          <span className="text-[10px] text-gray-400">—</span>
          <input
            type="date"
            value={fechaHasta}
            onChange={(e) => {
              setFechaHasta(e.target.value);
              setPagina(1);
            }}
            className="px-1.5 py-1.5 rounded-md border border-gray-200 dark:border-white/[0.07] bg-white dark:bg-[#0e1c2f] text-[10px] text-gray-600 dark:text-[#8ab4cc]"
          />
        </div>
        {hayFiltrosActivos && (
          <button
            type="button"
            onClick={limpiarFiltros}
            className="flex items-center gap-1 px-2 py-1.5 rounded-md border border-gray-200 dark:border-white/[0.07] text-[10px] text-gray-500 dark:text-[#7a9ab5] hover:bg-gray-50 dark:hover:bg-[#1a3a5c]"
          >
            <IconX size={11} />
            Limpiar filtros
          </button>
        )}
      </div>

      <div className="flex flex-wrap gap-1">
        {ESTADO_FICHA_FILTROS.map((opt) => (
          <button
            key={opt.key}
            type="button"
            onClick={() => {
              setFiltroEstado(opt.key);
              setPagina(1);
            }}
            className={`text-[10px] font-medium px-2 py-1 rounded-full border transition-colors ${
              filtroEstado === opt.key
                ? 'bg-[#185FA5] text-white border-[#185FA5]'
                : 'border-gray-200 dark:border-white/[0.07] text-gray-600 dark:text-[#7a9ab5] hover:bg-gray-50 dark:hover:bg-[#1a3a5c]'
            }`}
          >
            {opt.label}
          </button>
        ))}
      </div>

      {errorAprobacion && (
        <p className="text-[10px] text-red-600 dark:text-red-400 px-1">{errorAprobacion}</p>
      )}
      {errorEliminacion && (
        <p className="text-[10px] text-red-600 dark:text-red-400 px-1">{errorEliminacion}</p>
      )}

      {ordenadas.length === 0 ? (
        <p className="text-[10.5px] text-gray-500 dark:text-[#5b7a8e] py-4 text-center border border-dashed border-gray-200 dark:border-white/10 rounded-md">
          No se encontraron fichas
        </p>
      ) : (
        <>
          {/* Tabla — desktop / tablet */}
          <div className="hidden sm:block rounded-md border border-gray-200 dark:border-white/[0.07] overflow-hidden">
            <table className="w-full text-[10.5px] border-collapse table-fixed">
              <colgroup>
                <col className="w-[30%]" />
                <col className="w-[14%]" />
                <col className="w-[16%]" />
                <col className={tieneInforme && puedeAprobarYEliminar ? 'w-[28%]' : 'w-[14%]'} />
                {puedeAprobarYEliminar && <col className="w-[12%]" />}
              </colgroup>
              <thead>
                <tr className="bg-gray-50 dark:bg-[#0a1828] text-gray-600 dark:text-[#7a9ab5]">
                  <th
                    className="px-2.5 py-2 text-left font-semibold cursor-pointer select-none"
                    onClick={() => cambiarOrden('nombreEvaluado')}
                  >
                    Trabajador {iconoOrden('nombreEvaluado')}
                  </th>
                  <th
                    className="px-2.5 py-2 text-left font-semibold cursor-pointer select-none"
                    onClick={() => cambiarOrden('estadoFicha')}
                  >
                    Estado {iconoOrden('estadoFicha')}
                  </th>
                  <th
                    className="px-2.5 py-2 text-left font-semibold cursor-pointer select-none"
                    onClick={() => cambiarOrden('fechaCampo')}
                  >
                    Fecha {iconoOrden('fechaCampo')}
                  </th>
                  <th className="px-2.5 py-2 text-center font-semibold">Acciones</th>
                  {puedeAprobarYEliminar && (
                    <th className="px-2.5 py-2 text-center font-semibold">Eliminar</th>
                  )}
                </tr>
              </thead>
              <tbody>
                {visibles.map((f) => {
                  const badge = getEstadoFichaBadge(f.estadoFicha);
                  return (
                    <tr
                      key={f.id}
                      className="border-t border-gray-100 dark:border-white/[0.05] hover:bg-gray-50/80 dark:hover:bg-white/[0.03] transition-colors"
                    >
                      <td className="px-2.5 py-2 font-medium truncate">
                        {esFichaPendienteDeRevision(f.estadoFicha) ? (
                          <button
                            type="button"
                            onClick={() => setFichaParaRevisar({ id: f.id, nombre: nombreParaMostrar(f, plantillaFichaCampo) })}
                            className="text-[#185FA5] dark:text-[#5a9fd4] hover:underline cursor-pointer text-left"
                            title="Ir a Firmas pendientes para aprobar, observar o anular esta ficha"
                          >
                            {nombreParaMostrar(f, plantillaFichaCampo)}
                          </button>
                        ) : (
                          <span className="text-[#0B2341] dark:text-white">
                            {nombreParaMostrar(f, plantillaFichaCampo)}
                          </span>
                        )}
                      </td>
                      <td className="px-2.5 py-2 whitespace-nowrap truncate">
                        <span
                          className={`text-[9px] font-semibold px-1.5 py-0.5 rounded-full whitespace-nowrap ${badge.className}`}
                        >
                          {badge.label}
                        </span>
                      </td>
                      <td className="px-2.5 py-2 text-gray-500 dark:text-[#5b7a8e] truncate">
                        {fmtFechaHora(f.createdAt)}
                      </td>
                      <td className="px-1.5 py-2 text-center">
                        <div className="flex flex-col items-center gap-1">
                          <a
                            href={urlFichaCampoPdf(f.id)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-0.5 font-medium text-[#0B2341] dark:text-[#8ab4cc] hover:underline whitespace-nowrap"
                          >
                            PDF
                            <IconExternalLink size={10} />
                          </a>
                          <AccionAprobacion f={f} />
                        </div>
                      </td>
                      {puedeAprobarYEliminar && (
                        <td className="px-1.5 py-2 text-center">
                          <button
                            type="button"
                            onClick={() => setFichaParaEliminar(f)}
                            className="inline-flex items-center justify-center p-1 rounded-md text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors"
                            title="Eliminar ficha"
                          >
                            <IconTrash size={14} />
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Cards — móvil */}
          <div className="sm:hidden space-y-1.5">
            {visibles.map((f) => {
              const badge = getEstadoFichaBadge(f.estadoFicha);
              return (
                <div
                  key={f.id}
                  className="rounded-md bg-white dark:bg-[#0e1c2f] border border-[#0B2341]/20 dark:border-white/10 text-[10px] text-gray-700 dark:text-[#8ab4cc] px-2.5 py-2 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="min-w-0 truncate">
                      {esFichaPendienteDeRevision(f.estadoFicha) ? (
                        <button
                          type="button"
                          onClick={() => setFichaParaRevisar({ id: f.id, nombre: nombreParaMostrar(f, plantillaFichaCampo) })}
                          className="font-semibold text-[#185FA5] dark:text-[#5a9fd4] hover:underline cursor-pointer text-left"
                          title="Ir a Firmas pendientes para aprobar, observar o anular esta ficha"
                        >
                          {nombreParaMostrar(f, plantillaFichaCampo)}
                        </button>
                      ) : (
                        <span className="font-semibold text-[#0B2341] dark:text-white">
                          {nombreParaMostrar(f, plantillaFichaCampo)}
                        </span>
                      )}
                      {f.dniEvaluado ? (
                        <span className="text-gray-400 dark:text-[#5b7a8e]"> · DNI {f.dniEvaluado}</span>
                      ) : null}
                      {f.codigoCadena ? (
                        <span className="text-gray-400 dark:text-[#5b7a8e]"> · {f.codigoCadena}</span>
                      ) : null}
                    </span>
                    <span
                      className={`text-[9px] font-semibold px-1.5 py-0.5 rounded-full whitespace-nowrap shrink-0 ${badge.className}`}
                    >
                      {badge.label}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-gray-400 dark:text-[#5b7a8e] whitespace-nowrap">
                      {fmtFechaHora(f.createdAt)}
                    </span>
                    <a
                      href={urlFichaCampoPdf(f.id)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-0.5 font-medium text-[#0B2341] dark:text-[#8ab4cc] hover:underline whitespace-nowrap underline shrink-0"
                    >
                      Abrir PDF
                      <IconExternalLink size={11} />
                    </a>
                  </div>
                  {puedeAprobarYEliminar && (
                    <div className="flex items-center justify-end gap-2">
                      {tieneInforme && <AccionAprobacion f={f} />}
                      <button
                        type="button"
                        onClick={() => setFichaParaEliminar(f)}
                        className="inline-flex items-center gap-0.5 text-red-600 dark:text-red-400 hover:underline whitespace-nowrap"
                        title="Eliminar ficha"
                      >
                        <IconTrash size={12} />
                        Eliminar
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Paginación */}
          <div className="flex items-center justify-between gap-2 pt-1">
            <p className="text-[10px] text-gray-500 dark:text-[#5b7a8e]">
              Mostrando {inicio + 1}–{Math.min(inicio + FICHAS_POR_PAGINA, ordenadas.length)} de{' '}
              {ordenadas.length} fichas
            </p>
            {totalPaginas > 1 && (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={paginaSegura <= 1}
                  onClick={() => setPagina((p) => Math.max(1, p - 1))}
                  className="text-[10px] font-medium px-2 py-1 rounded-md border border-gray-200 dark:border-white/[0.07] text-gray-600 dark:text-[#7a9ab5] disabled:opacity-40 hover:bg-gray-50 dark:hover:bg-[#1a3a5c]"
                >
                  Anterior
                </button>
                {Array.from({ length: totalPaginas }, (_, i) => i + 1).map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setPagina(n)}
                    className={`text-[10px] font-medium w-6 h-6 rounded-md border transition-colors ${
                      n === paginaSegura
                        ? 'bg-[#185FA5] text-white border-[#185FA5]'
                        : 'border-gray-200 dark:border-white/[0.07] text-gray-600 dark:text-[#7a9ab5] hover:bg-gray-50 dark:hover:bg-[#1a3a5c]'
                    }`}
                  >
                    {n}
                  </button>
                ))}
                <button
                  type="button"
                  disabled={paginaSegura >= totalPaginas}
                  onClick={() => setPagina((p) => Math.min(totalPaginas, p + 1))}
                  className="text-[10px] font-medium px-2 py-1 rounded-md border border-gray-200 dark:border-white/[0.07] text-gray-600 dark:text-[#7a9ab5] disabled:opacity-40 hover:bg-gray-50 dark:hover:bg-[#1a3a5c]"
                >
                  Siguiente
                </button>
              </div>
            )}
          </div>
        </>
      )}

      {/* Modal de confirmación — con overlay y animaciones */}
      {fichaParaRevisar && (
        <div className="fixed inset-0 z-50 flex items-center justify-center animate-fade-in">
          {/* Overlay oscuro */}
          <button
            type="button"
            onClick={() => setFichaParaRevisar(null)}
            className="absolute inset-0 bg-black/40 dark:bg-black/60 backdrop-blur-sm transition-opacity"
            aria-hidden="true"
          />

          {/* Modal card */}
          <div className="relative max-w-sm mx-auto rounded-lg bg-white dark:bg-[#0e1c2f] border border-gray-200 dark:border-white/10 shadow-lg p-6 animate-fade-in animate-select-pop">
            <div className="flex items-start gap-3 mb-3">
              <div className="flex-shrink-0 flex items-center justify-center w-10 h-10 rounded-full bg-amber-100 dark:bg-amber-900/30">
                <IconAlertCircle size={20} className="text-amber-700 dark:text-amber-400" />
              </div>
              <div className="flex-1">
                <h3 className="text-sm font-semibold text-[#0B2341] dark:text-white">
                  Ir a revisión de ficha
                </h3>
                <p className="text-xs text-gray-600 dark:text-gray-300 mt-1">
                  ¿Deseas ir a <strong>Firmas pendientes</strong> para revisar y completar esta ficha?
                </p>
                <p className="text-xs text-[#185FA5] dark:text-[#5a9fd4] font-medium mt-2">
                  {fichaParaRevisar.nombre}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 justify-end pt-2">
              <button
                type="button"
                onClick={() => setFichaParaRevisar(null)}
                className="px-3 py-1.5 text-xs font-medium rounded-md border border-gray-200 dark:border-white/10 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-white/5 transition-colors"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  setFichaParaRevisar(null);
                  router.push(`/campo/firmas-pendientes?ficha_id=${fichaParaRevisar.id}`);
                }}
                className="px-3 py-1.5 text-xs font-medium rounded-md bg-[#185FA5] text-white hover:bg-[#134a82] transition-colors shadow-sm"
              >
                Sí, ir ahora
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de confirmación de eliminación */}
      {fichaParaEliminar && (
        <div className="fixed inset-0 z-50 flex items-center justify-center animate-fade-in">
          <button
            type="button"
            onClick={() => !eliminandoFicha && setFichaParaEliminar(null)}
            className="absolute inset-0 bg-black/40 dark:bg-black/60 backdrop-blur-sm transition-opacity"
            aria-hidden="true"
          />

          <div className="relative max-w-sm mx-auto rounded-lg bg-white dark:bg-[#0e1c2f] border border-gray-200 dark:border-white/10 shadow-lg p-6 animate-fade-in animate-select-pop">
            <div className="flex items-start gap-3 mb-3">
              <div className="flex-shrink-0 flex items-center justify-center w-10 h-10 rounded-full bg-red-100 dark:bg-red-900/30">
                <IconTrash size={20} className="text-red-700 dark:text-red-400" />
              </div>
              <div className="flex-1">
                <h3 className="text-sm font-semibold text-[#0B2341] dark:text-white">
                  Eliminar ficha
                </h3>
                <p className="text-xs text-gray-600 dark:text-gray-300 mt-1">
                  Está por eliminar la ficha de:
                </p>
                <ul className="text-xs text-gray-700 dark:text-gray-300 mt-2 space-y-0.5 list-disc list-inside">
                  <li>
                    Monitorista: <strong>{fichaParaEliminar.nombreMonitorista ?? 'No registrado'}</strong>
                  </li>
                  <li>
                    Estado: <strong>{getEstadoFichaBadge(fichaParaEliminar.estadoFicha).label}</strong>
                  </li>
                  <li>
                    Fecha: <strong>{fmtFechaHora(fichaParaEliminar.createdAt)}</strong>
                  </li>
                  <li>
                    Trabajador: <strong>{nombreParaMostrar(fichaParaEliminar, plantillaFichaCampo)}</strong>
                  </li>
                </ul>
              </div>
            </div>

            <div className="flex items-center gap-2 justify-end pt-2">
              <button
                type="button"
                disabled={eliminandoFicha}
                onClick={() => setFichaParaEliminar(null)}
                className="px-3 py-1.5 text-xs font-medium rounded-md border border-gray-200 dark:border-white/10 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-white/5 transition-colors disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={eliminandoFicha}
                onClick={handleEliminarFicha}
                className="px-3 py-1.5 text-xs font-medium rounded-md bg-red-600 text-white hover:bg-red-700 transition-colors shadow-sm disabled:opacity-50"
              >
                {eliminandoFicha ? 'Eliminando...' : 'Confirmar'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
