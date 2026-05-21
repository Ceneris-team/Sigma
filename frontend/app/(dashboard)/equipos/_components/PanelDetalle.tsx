// frontend/app/(dashboard)/equipos/_components/PanelDetalle.tsx
'use client';

import { useEffect, useState } from 'react';
import {
  IconX,
  IconDownload,
  IconLoader2,
  IconCircleCheck,
  IconCircleX,
  IconFileOff,
  IconAlertTriangle,
  IconHistory,
  IconUser,
  IconBuilding,
  IconCalendar,
  IconNote,
  IconEye,
} from '@tabler/icons-react';

import { equiposService } from '../../../../modules/equipos/equipos.service';
import type { UltimoUsoData } from '../../../../modules/equipos/equipos.service';
import type { Equipo, CertificadoHistorial } from '../../../../modules/equipos/types';
import { UBICACION_LABEL, UBICACION_COLOR } from '../../../../modules/equipos/constants';
import { HistorialUsosModal } from './HistorialUsosModal';
import { DevolucionModal } from './DevolucionModal';
const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

function formatFecha(fecha: string) {
  return new Date(fecha + 'T00:00:00').toLocaleDateString('es-PE', {
    day: '2-digit', month: 'short', year: 'numeric',
  });
}

interface PanelDetalleProps {
  equipo:   Equipo | null;
  onClose:  () => void;
}

export function PanelDetalle({ equipo, onClose }: PanelDetalleProps) {
  const [historial, setHistorial] = useState<CertificadoHistorial[]>([]);
  const [historialEquipoId, setHistorialEquipoId] = useState<string | null>(null);
  const [ultimoUso, setUltimoUso] = useState<UltimoUsoData | null>(null);
  const [loadingUltimoUso, setLoadingUltimoUso] = useState(false);
  const [mostrarHistorial, setMostrarHistorial] = useState(false);
  const [mostrarDevolucion, setMostrarDevolucion] = useState(false);
  const equipoId = equipo?.id ?? null;

  // Cargar historial y último uso cada vez que cambia el equipo seleccionado
  useEffect(() => {
    if (!equipoId || historialEquipoId === equipoId) return;

    void Promise.resolve()
      .then(() => {
        setLoadingUltimoUso(true);
        return Promise.all([
          equiposService.getHistorial(equipoId),
          equiposService.getUltimoUso(equipoId),
        ]);
      })
      .then(([histData, usoData]) => {
        setHistorial(histData);
        setUltimoUso(usoData);
        setHistorialEquipoId(equipoId);
      })
      .catch(console.error)
      .finally(() => setLoadingUltimoUso(false));
  }, [equipoId, historialEquipoId]);

  // Cerrar con Escape
  useEffect(() => {
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [onClose]);

  const abierto = !!equipo;
  const loadingHist = !!equipoId && historialEquipoId !== equipoId;
  const historialActual = historialEquipoId === equipoId ? historial : [];

  return (
    <>
      {/* Overlay */}
      <div
        className={`
          fixed inset-0 bg-black/20 dark:bg-black/40 z-30
          transition-opacity duration-200
          ${abierto ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'}
        `}
        onClick={onClose}
      />

      {/* Panel */}
      <div
        className={`
          fixed top-0 right-0 h-full w-[420px] z-40
          bg-white dark:bg-[#0e1c2f]
          border-l border-black/[0.07] dark:border-white/[0.07]
          shadow-2xl flex flex-col
          transition-transform duration-250 ease-in-out
          ${abierto ? 'translate-x-0' : 'translate-x-full'}
        `}
      >
        {equipo && (
          <>
            {/* ── Cabecera ── */}
            <div className="flex items-start justify-between px-5 py-4 border-b border-black/[0.07] dark:border-white/[0.07] flex-shrink-0">
              <div className="min-w-0">
                <div className="flex items-center gap-2 mb-1 flex-wrap">
                  <span className="text-[10px] font-medium text-gray-400 dark:text-[#3d5a72] bg-gray-50 dark:bg-white/[0.04] border border-black/[0.06] dark:border-white/[0.06] px-2 py-[2px] rounded-full">
                    {equipo.tipo.nombre}
                  </span>
                  <span className={`text-[10px] font-medium px-2 py-[2px] rounded-full ${UBICACION_COLOR[equipo.ubicacion]}`}>
                    {UBICACION_LABEL[equipo.ubicacion]}
                  </span>
                </div>
                <h2 className="text-[15px] font-semibold text-gray-800 dark:text-[#8ab4cc] truncate">
                  {equipo.numeroSerie}
                </h2>
                {equipo.nombreModelo && (
                  <p className="text-[12px] text-gray-400 dark:text-[#3d5a72] mt-0.5">
                    {equipo.marca ? `${equipo.marca} · ` : ''}{equipo.nombreModelo}
                  </p>
                )}
              </div>
              <button
                onClick={onClose}
                className="w-7 h-7 rounded-lg flex items-center justify-center text-gray-400 dark:text-[#3d5a72] hover:bg-gray-100 dark:hover:bg-white/[0.06] transition-colors flex-shrink-0 ml-3"
              >
                <IconX size={15} />
              </button>
            </div>

            {/* ── Contenido scrolleable ── */}
            <div className="flex-1 overflow-y-auto px-5 py-4 flex flex-col gap-5">

              {/* ── Ubicación ── */}
              <section>
                <h3 className="text-[11px] font-semibold text-gray-400 dark:text-[#3d5a72] uppercase tracking-wider mb-2">
                  Ubicación física
                </h3>
                <p className={`inline-flex text-[12px] font-medium px-2.5 py-1 rounded-full ${UBICACION_COLOR[equipo.ubicacion]}`}>
                  {UBICACION_LABEL[equipo.ubicacion]}
                </p>
              </section>

              {/* ── Certificado vigente ── */}
              <section>
                <h3 className="text-[11px] font-semibold text-gray-400 dark:text-[#3d5a72] uppercase tracking-wider mb-3">
                  Certificado de calibración
                </h3>

                {/* CASO 1: Vigente o por vencer → mostrar en verde/amarillo */}
                {(equipo.estadoCalibracion === 'vigente' || equipo.estadoCalibracion === 'por_vencer') && equipo.certificadoVigente ? (
                  <div className={`
                    rounded-xl border p-4
                    ${equipo.estadoCalibracion === 'vigente'
                      ? 'border-green-200 dark:border-green-800/60 bg-green-50/60 dark:bg-green-950/20'
                      : 'border-amber-200 dark:border-amber-800/60 bg-amber-50/60 dark:bg-amber-950/20'
                    }
                  `}>
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex-1 min-w-0">
                        {/* Badge estado */}
                        <div className="flex items-center gap-1.5 mb-2">
                          {equipo.estadoCalibracion === 'vigente'
                            ? <IconCircleCheck size={13} className="text-green-600 dark:text-green-400" />
                            : <IconAlertTriangle size={13} className="text-amber-600 dark:text-amber-400" />
                          }
                          <span className={`text-[11px] font-semibold ${
                            equipo.estadoCalibracion === 'vigente'
                              ? 'text-green-700 dark:text-green-400'
                              : 'text-amber-700 dark:text-amber-400'
                          }`}>
                            {equipo.estadoCalibracion === 'vigente' ? 'Vigente' : 'Por vencer'}
                          </span>
                        </div>
                        {/* Datos del certificado */}
                        <p className="text-[13px] font-semibold text-gray-800 dark:text-[#8ab4cc] mb-1">
                          {equipo.certificadoVigente.numeroCertificado}
                        </p>
                        <p className="text-[11.5px] text-gray-500 dark:text-[#5a7a95] mb-0.5">
                          {equipo.certificadoVigente.laboratorio}
                        </p>
                        <p className="text-[11px] text-gray-400 dark:text-[#3d5a72]">
                        Emisión: <span className="font-medium">{formatFecha(equipo.certificadoVigente.fechaEmision)}</span>
                        </p>
                        <p className="text-[11px] text-gray-400 dark:text-[#3d5a72]">
                        Vencimiento: <span className="font-medium">{formatFecha(equipo.certificadoVigente.fechaVencimiento)}</span>
                        </p>
                      </div>
                      {/* Botón descargar */}
                      <a
                        href={`${API}${equipo.certificadoVigente.archivoPdfUrl}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-[12px] font-medium bg-[#185FA5] text-white hover:bg-[#145089] transition-colors flex-shrink-0"
                      >
                        <IconDownload size={13} /> Descargar PDF
                      </a>
                    </div>
                  </div>

                ) : equipo.estadoCalibracion === 'vencida' ? (
                  /* CASO 2: Vencida → alerta roja */
                  <div className="rounded-xl border border-red-200 dark:border-red-800/60 bg-red-50/60 dark:bg-red-950/20 p-4">
                    <div className="flex items-start gap-2 mb-2">
                      <IconCircleX size={15} className="text-red-600 dark:text-red-400 flex-shrink-0 mt-0.5" />
                      <p className="text-[12px] font-semibold text-red-700 dark:text-red-400">
                        Certificado vencido
                      </p>
                    </div>
                    <p className="text-[11.5px] text-red-600/80 dark:text-red-400/80 mb-2">
                      Este equipo no puede ser asignado a proyectos en el módulo de Cronograma hasta que se cargue un nuevo certificado.
                    </p>
                    {equipo.certificadoVigente && (
                      <div className="flex items-center justify-between mt-3 pt-3 border-t border-red-200 dark:border-red-800/40">
                        <div>
                          <p className="text-[11px] font-medium text-gray-600 dark:text-[#5a7a95]">
                            {equipo.certificadoVigente.numeroCertificado}
                          </p>
                          <p className="text-[10.5px] text-gray-400 dark:text-[#3d5a72]">
                            Venció: {formatFecha(equipo.certificadoVigente.fechaVencimiento)}
                          </p>
                        </div>
                        <a
                          href={`${API}${equipo.certificadoVigente.archivoPdfUrl}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] text-gray-500 dark:text-[#5a7a95] border border-black/[0.08] dark:border-white/[0.07] hover:bg-gray-100 dark:hover:bg-white/[0.05] transition-colors"
                        >
                          <IconDownload size={11} /> PDF
                        </a>
                      </div>
                    )}
                  </div>

                ) : (
                  /* CASO 3: Sin certificado */
                  <div className="rounded-xl border border-black/[0.07] dark:border-white/[0.07] bg-gray-50 dark:bg-white/[0.02] p-4 flex items-start gap-3">
                    <IconFileOff size={16} className="text-gray-300 dark:text-[#2a4a62] flex-shrink-0 mt-0.5" />
                    <p className="text-[12px] text-gray-400 dark:text-[#3d5a72]">
                      Este equipo no tiene certificado de calibración registrado. Por favor, cargue el certificado para habilitarlo.
                    </p>
                  </div>
                )}
              </section>

              {/* ── Último uso ── */}
              <section>
                <h3 className="text-[11px] font-semibold text-gray-400 dark:text-[#3d5a72] uppercase tracking-wider mb-3 flex items-center gap-1.5">
                  <IconUser size={12} />
                  Último uso
                </h3>

                {loadingUltimoUso ? (
                  <div className="flex items-center justify-center h-16 text-gray-400 dark:text-[#3d5a72]">
                    <IconLoader2 size={16} className="animate-spin mr-2" />
                    <span className="text-[12px]">Cargando...</span>
                  </div>
                ) : !ultimoUso || ultimoUso.mensaje ? (
                  <div className="rounded-xl border border-black/[0.07] dark:border-white/[0.07] bg-gray-50 dark:bg-white/[0.02] p-4">
                    <p className="text-[12px] text-gray-400 dark:text-[#3d5a72]">
                      {ultimoUso?.mensaje ?? 'Sin uso previo registrado'}
                    </p>
                  </div>
                ) : (
                  <div className="rounded-xl border border-black/[0.07] dark:border-white/[0.07] bg-gray-50 dark:bg-white/[0.02] p-4 space-y-2.5">
                    <div className="flex items-start gap-2">
                      <IconUser size={13} className="text-gray-400 dark:text-[#3d5a72] mt-0.5 flex-shrink-0" />
                      <div>
                        <p className="text-[11px] text-gray-400 dark:text-[#3d5a72]">Responsable</p>
                        <p className="text-[12px] font-medium text-gray-700 dark:text-[#7a9ab5]">
                          {ultimoUso.responsableNombre}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-start gap-2">
                      <IconBuilding size={13} className="text-gray-400 dark:text-[#3d5a72] mt-0.5 flex-shrink-0" />
                      <div>
                        <p className="text-[11px] text-gray-400 dark:text-[#3d5a72]">Proyecto / Cliente / Sede</p>
                        <p className="text-[12px] font-medium text-gray-700 dark:text-[#7a9ab5]">
                          {ultimoUso.proyectoNombre}
                        </p>
                        <p className="text-[11px] text-gray-400 dark:text-[#3d5a72]">
                          {ultimoUso.clienteNombre} · {ultimoUso.sedeMineraNombre}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-start gap-2">
                      <IconCalendar size={13} className="text-gray-400 dark:text-[#3d5a72] mt-0.5 flex-shrink-0" />
                      <div>
                        <p className="text-[11px] text-gray-400 dark:text-[#3d5a72]">Período</p>
                        <p className="text-[12px] font-medium text-gray-700 dark:text-[#7a9ab5]">
                          {formatFecha(ultimoUso.fechaAsignacion)} — {ultimoUso.fechaDevolucion ? formatFecha(ultimoUso.fechaDevolucion) : 'En uso'}
                        </p>
                      </div>
                    </div>
                    {ultimoUso.observacionDevolucion && (
                      <div className="flex items-start gap-2 rounded-lg bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800/40 p-2.5">
                        <IconNote size={13} className="text-amber-600 dark:text-amber-400 mt-0.5 flex-shrink-0" />
                        <div>
                          <p className="text-[11px] text-amber-700 dark:text-amber-400 font-medium">Observación de devolución</p>
                          <p className="text-[11.5px] text-amber-800 dark:text-amber-300 mt-0.5">{ultimoUso.observacionDevolucion}</p>
                        </div>
                      </div>
                    )}
                    <div className="flex items-center justify-between pt-1">
                      <button
                        onClick={() => setMostrarHistorial(true)}
                        className="flex items-center gap-1 text-[11px] text-[#185FA5] dark:text-[#5ba3d9] hover:underline"
                      >
                        <IconEye size={12} />
                        Ver historial completo
                      </button>
                      {!ultimoUso.fechaDevolucion && (
                        <button
                          onClick={() => setMostrarDevolucion(true)}
                          className="px-2.5 py-1.5 rounded-lg text-[11px] font-medium bg-[#185FA5] text-white hover:bg-[#145089] transition-colors"
                        >
                          Registrar devolución
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </section>

              {/* ── Historial de certificados ── */}
              <section>
                <h3 className="text-[11px] font-semibold text-gray-400 dark:text-[#3d5a72] uppercase tracking-wider mb-3 flex items-center gap-1.5">
                  <IconHistory size={12} />
                  Historial de certificados anteriores
                </h3>

                {loadingHist ? (
                  <div className="flex items-center justify-center h-16 text-gray-400 dark:text-[#3d5a72]">
                    <IconLoader2 size={16} className="animate-spin mr-2" />
                    <span className="text-[12px]">Cargando...</span>
                  </div>
                ) : historialActual.filter(c => !c.vigente).length === 0 ? (
                  <p className="text-[12px] text-gray-400 dark:text-[#3d5a72]">
                    Sin certificados anteriores registrados.
                  </p>
                ) : (
                  // Tabla de historial — solo los NO vigentes (el vigente ya está arriba)
                  <div className="rounded-xl border border-black/[0.07] dark:border-white/[0.07] overflow-hidden">
                    {/* Cabecera tabla */}
                    <div className="grid grid-cols-[1fr_auto_auto] gap-3 px-3 py-2 bg-gray-50 dark:bg-[#0a1828] border-b border-black/[0.06] dark:border-white/[0.06]">
                      {['N° Certificado', 'Vencimiento', ''].map(h => (
                        <span key={h} className="text-[10px] font-medium text-gray-400 dark:text-[#3d5a72] uppercase tracking-wide">
                          {h}
                        </span>
                      ))}
                    </div>
                    {/* Filas */}
                    {historialActual
                      .filter(c => !c.vigente)
                      .map(c => (
                        <div
                          key={c.id}
                          className="grid grid-cols-[1fr_auto_auto] gap-3 px-3 py-2.5 border-b border-black/[0.04] dark:border-white/[0.04] last:border-0 items-center"
                        >
                          <div className="min-w-0">
                            <p className="text-[12px] text-gray-700 dark:text-[#7a9ab5] truncate">
                              {c.numeroCertificado}
                            </p>
                            <p className="text-[10.5px] text-gray-400 dark:text-[#3d5a72] truncate">
                              {c.laboratorio}
                            </p>
                          </div>
                          <div className="text-right">
                            <p className="text-[11.5px] text-gray-500 dark:text-[#5a7a95] whitespace-nowrap">
                              {formatFecha(c.fechaVencimiento)}
                            </p>
                            <span className="text-[10px] text-gray-300 dark:text-[#2a4a62]">
                              Archivado
                            </span>
                          </div>
                          <a
                            href={`${API}${c.archivoPdfUrl}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex items-center gap-1 px-2 py-1.5 rounded-lg text-[11px] text-[#185FA5] dark:text-[#5ba3d9] border border-[#185FA5]/20 dark:border-[#5ba3d9]/20 hover:bg-blue-50 dark:hover:bg-blue-950/30 transition-colors whitespace-nowrap"
                          >
                            <IconDownload size={11} /> PDF
                          </a>
                        </div>
                      ))
                    }
                  </div>
                )}
              </section>
            </div>
          </>
        )}
      </div>

      {mostrarHistorial && equipoId && (
        <HistorialUsosModal
          equipoId={equipoId}
          onClose={() => setMostrarHistorial(false)}
        />
      )}

      {mostrarDevolucion && ultimoUso && (
        <DevolucionModal
          asignacionId={ultimoUso.id}
          onClose={() => setMostrarDevolucion(false)}
          onSuccess={() => {
            setMostrarDevolucion(false);
            setHistorialEquipoId(null); // recarga
          }}
        />
      )}
    </>
  );
}