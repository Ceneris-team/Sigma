'use client';

import { useMemo, useState } from 'react';
import { IconExternalLink, IconSearch, IconX, IconChevronUp, IconChevronDown } from '@tabler/icons-react';
import { urlFichaCampoPdf } from '@/lib/ficha-campo-pdf';
import type { FichaCampoResumen } from '@/modules/informes/informes.types';
import {
  fmtFechaHora,
  getEstadoFichaBadge,
  ESTADO_FICHA_FILTROS,
  fichaCoincideFiltroEstado,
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
}: {
  fichasCampo: FichaCampoResumen[];
  plantillaFichaCampo: string | null | undefined;
}) {
  const [busqueda, setBusqueda] = useState('');
  const [filtroEstado, setFiltroEstado] = useState('todos');
  const [fechaDesde, setFechaDesde] = useState('');
  const [fechaHasta, setFechaHasta] = useState('');
  const [pagina, setPagina] = useState(1);
  const [orden, setOrden] = useState<{ columna: ColumnaOrden; direccion: DireccionOrden }>({
    columna: 'fechaCampo',
    direccion: 'desc',
  });

  const hayFiltrosActivos =
    busqueda.trim() !== '' || filtroEstado !== 'todos' || fechaDesde !== '' || fechaHasta !== '';

  const filtradas = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return fichasCampo.filter((f) => {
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
  }, [fichasCampo, busqueda, filtroEstado, fechaDesde, fechaHasta]);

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
        cmp = a.fechaCampo.localeCompare(b.fechaCampo);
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

      {ordenadas.length === 0 ? (
        <p className="text-[10.5px] text-gray-500 dark:text-[#5b7a8e] py-4 text-center border border-dashed border-gray-200 dark:border-white/10 rounded-md">
          No se encontraron fichas
        </p>
      ) : (
        <>
          {/* Tabla — desktop / tablet */}
          <div className="hidden sm:block overflow-x-auto rounded-md border border-gray-200 dark:border-white/[0.07]">
            <table className="w-full text-[10.5px] border-collapse min-w-[480px]">
              <thead>
                <tr className="bg-gray-50 dark:bg-[#0a1828] text-gray-600 dark:text-[#7a9ab5]">
                  <th
                    className="px-2.5 py-2 text-left font-semibold cursor-pointer select-none"
                    onClick={() => cambiarOrden('nombreEvaluado')}
                  >
                    Trabajador {iconoOrden('nombreEvaluado')}
                  </th>
                  <th className="px-2.5 py-2 text-left font-semibold">DNI</th>
                  <th className="px-2.5 py-2 text-left font-semibold">Código</th>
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
                      <td className="px-2.5 py-2 font-medium text-[#0B2341] dark:text-white whitespace-nowrap max-w-[160px] truncate">
                        {nombreParaMostrar(f, plantillaFichaCampo)}
                      </td>
                      <td className="px-2.5 py-2 text-gray-500 dark:text-[#5b7a8e] whitespace-nowrap">
                        {f.dniEvaluado ?? '—'}
                      </td>
                      <td className="px-2.5 py-2 text-gray-500 dark:text-[#5b7a8e] whitespace-nowrap">
                        {f.codigoCadena ?? '—'}
                      </td>
                      <td className="px-2.5 py-2 whitespace-nowrap">
                        <span
                          className={`text-[9px] font-semibold px-1.5 py-0.5 rounded-full whitespace-nowrap ${badge.className}`}
                        >
                          {badge.label}
                        </span>
                      </td>
                      <td className="px-2.5 py-2 text-gray-500 dark:text-[#5b7a8e] whitespace-nowrap">
                        {fmtFechaHora(f.createdAt)}
                      </td>
                      <td className="px-2.5 py-2 text-center whitespace-nowrap">
                        <a
                          href={urlFichaCampoPdf(f.id)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-0.5 font-medium text-[#0B2341] dark:text-[#8ab4cc] hover:underline whitespace-nowrap"
                        >
                          Abrir PDF
                          <IconExternalLink size={11} />
                        </a>
                      </td>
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
                <a
                  key={f.id}
                  href={urlFichaCampoPdf(f.id)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-md bg-white dark:bg-[#0e1c2f] border border-[#0B2341]/20 dark:border-white/10 text-[10px] text-gray-700 dark:text-[#8ab4cc] hover:border-[#0B2341] hover:bg-[#0B2341]/5 dark:hover:bg-[#1a3a5c]/40 transition-colors group"
                >
                  <span className="min-w-0 truncate">
                    <span className="font-semibold text-[#0B2341] dark:text-white">
                      {nombreParaMostrar(f, plantillaFichaCampo)}
                    </span>
                    {f.dniEvaluado ? (
                      <span className="text-gray-400 dark:text-[#5b7a8e]"> · DNI {f.dniEvaluado}</span>
                    ) : null}
                    {f.codigoCadena ? (
                      <span className="text-gray-400 dark:text-[#5b7a8e]"> · {f.codigoCadena}</span>
                    ) : null}
                  </span>
                  <span className="flex items-center gap-2 shrink-0">
                    <span
                      className={`text-[9px] font-semibold px-1.5 py-0.5 rounded-full whitespace-nowrap ${badge.className}`}
                    >
                      {badge.label}
                    </span>
                    <span className="text-gray-400 dark:text-[#5b7a8e] whitespace-nowrap">
                      {fmtFechaHora(f.createdAt)}
                    </span>
                    <span className="flex items-center gap-0.5 font-medium text-[#0B2341] dark:text-[#8ab4cc] group-hover:underline whitespace-nowrap underline">
                      Abrir PDF
                      <IconExternalLink size={11} />
                    </span>
                  </span>
                </a>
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
    </div>
  );
}
