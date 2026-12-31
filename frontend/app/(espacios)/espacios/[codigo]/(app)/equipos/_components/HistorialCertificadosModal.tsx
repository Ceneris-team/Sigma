'use client';

import {
  IconX,
  IconDownload,
  IconCircleCheck,
  IconAlertTriangle,
  IconCircleX,
  IconFileOff,
} from '@tabler/icons-react';
import type { CertificadoHistorial, Equipo } from '@/modules/equipos/types';
import { getApiUrl } from '@/lib/api-url';

const API = getApiUrl();

function formatFecha(fecha: string) {
  return new Date(fecha + 'T00:00:00').toLocaleDateString('es-PE', {
    day: '2-digit', month: 'short', year: 'numeric',
  });
}

interface Props {
  equipo: Equipo;
  historial: CertificadoHistorial[];
  onClose: () => void;
}

export function HistorialCertificadosModal({ equipo, historial, onClose }: Props) {
  const cert = equipo.certificadoVigente;
  const anteriores = historial.filter(c => !c.vigente);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <div className="absolute inset-0 bg-black/30 dark:bg-black/50" onClick={onClose} />
      <div className="relative bg-white dark:bg-project-panel rounded-2xl shadow-2xl w-full max-w-2xl max-h-[85vh] flex flex-col m-4">

        {/* Cabecera */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-black/[0.07] dark:border-white/[0.07]">
          <div>
            <h2 className="text-[15px] font-semibold text-gray-800 dark:text-project-label">
              Historial de certificados
            </h2>
            <p className="text-[11px] text-gray-400 dark:text-project-muted mt-0.5">
              {equipo.numeroSerie}
            </p>
          </div>
          <button
            onClick={onClose}
            className="w-7 h-7 rounded-lg flex items-center justify-center text-gray-400 dark:text-project-muted hover:bg-gray-100 dark:hover:bg-white/[0.06] transition-colors"
          >
            <IconX size={15} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-4 flex flex-col gap-5">

          {/* Certificado actual */}
          <section>
            <h3 className="text-[11px] font-semibold text-gray-400 dark:text-project-muted uppercase tracking-wider mb-3">
              Certificado actual
            </h3>

            {(equipo.estadoCalibracion === 'vigente' || equipo.estadoCalibracion === 'por_vencer') && cert ? (
              <div className={`rounded-xl border p-4 ${
                equipo.estadoCalibracion === 'vigente'
                  ? 'border-green-200 dark:border-green-800/60 bg-green-50/60 dark:bg-green-950/20'
                  : 'border-amber-200 dark:border-amber-800/60 bg-amber-50/60 dark:bg-amber-950/20'
              }`}>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex-1 min-w-0">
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
                    <p className="text-[13px] font-semibold text-gray-800 dark:text-project-label mb-1">
                      {cert.numeroCertificado}
                    </p>
                    <p className="text-[11.5px] text-gray-500 dark:text-project-muted mb-0.5">{cert.laboratorio}</p>
                    <p className="text-[11px] text-gray-400 dark:text-project-muted">
                      Emisión: <span className="font-medium">{formatFecha(cert.fechaEmision)}</span>
                    </p>
                    <p className="text-[11px] text-gray-400 dark:text-project-muted">
                      Vencimiento: <span className="font-medium">{formatFecha(cert.fechaVencimiento)}</span>
                    </p>
                  </div>
                  <a
                    href={`${API}${cert.archivoPdfUrl}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-[12px] font-medium bg-project text-on-project hover:bg-project-hover transition-colors flex-shrink-0"
                  >
                    <IconDownload size={13} /> Descargar PDF
                  </a>
                </div>
              </div>

            ) : equipo.estadoCalibracion === 'vencida' && cert ? (
              <div className="rounded-xl border border-red-200 dark:border-red-800/60 bg-red-50/60 dark:bg-red-950/20 p-4">
                <div className="flex items-start gap-2 mb-2">
                  <IconCircleX size={15} className="text-red-600 dark:text-red-400 flex-shrink-0 mt-0.5" />
                  <p className="text-[12px] font-semibold text-red-700 dark:text-red-400">Certificado vencido</p>
                </div>
                <div className="flex items-center justify-between mt-2 pt-2 border-t border-red-200 dark:border-red-800/40">
                  <div>
                    <p className="text-[11px] font-medium text-gray-600 dark:text-project-muted">{cert.numeroCertificado}</p>
                    <p className="text-[10.5px] text-gray-400 dark:text-project-muted">Venció: {formatFecha(cert.fechaVencimiento)}</p>
                  </div>
                  <a
                    href={`${API}${cert.archivoPdfUrl}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] text-gray-500 dark:text-project-muted border border-black/[0.08] dark:border-white/[0.07] hover:bg-gray-100 dark:hover:bg-white/[0.05] transition-colors"
                  >
                    <IconDownload size={11} /> PDF
                  </a>
                </div>
              </div>

            ) : (
              <div className="rounded-xl border border-black/[0.07] dark:border-white/[0.07] bg-gray-50 dark:bg-white/[0.02] p-4 flex items-start gap-3">
                <IconFileOff size={16} className="text-gray-300 dark:text-project-muted flex-shrink-0 mt-0.5" />
                <p className="text-[12px] text-gray-400 dark:text-project-muted">
                  Sin certificado de calibración registrado.
                </p>
              </div>
            )}
          </section>

          {/* Certificados anteriores */}
          <section>
            <h3 className="text-[11px] font-semibold text-gray-400 dark:text-project-muted uppercase tracking-wider mb-3">
              Certificados anteriores
            </h3>

            {anteriores.length === 0 ? (
              <p className="text-[12px] text-gray-400 dark:text-project-muted">Sin certificados anteriores registrados.</p>
            ) : (
              <div className="rounded-xl border border-black/[0.07] dark:border-white/[0.07] overflow-hidden">
                <div className="grid grid-cols-[1fr_auto_auto] gap-3 px-3 py-2 bg-gray-50 dark:bg-project-input border-b border-black/[0.06] dark:border-white/[0.06]">
                  {['N° Certificado', 'Vencimiento', ''].map(h => (
                    <span key={h} className="text-[10px] font-medium text-gray-400 dark:text-project-muted uppercase tracking-wide">
                      {h}
                    </span>
                  ))}
                </div>
                {anteriores.map(c => (
                  <div
                    key={c.id}
                    className="grid grid-cols-[1fr_auto_auto] gap-3 px-3 py-2.5 border-b border-black/[0.04] dark:border-white/[0.04] last:border-0 items-center"
                  >
                    <div className="min-w-0">
                      <p className="text-[12px] text-gray-700 dark:text-project-muted truncate">{c.numeroCertificado}</p>
                      <p className="text-[10.5px] text-gray-400 dark:text-project-muted truncate">{c.laboratorio}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-[11.5px] text-gray-500 dark:text-project-muted whitespace-nowrap">
                        {formatFecha(c.fechaVencimiento)}
                      </p>
                      <span className="text-[10px] text-gray-300 dark:text-project-muted">Archivado</span>
                    </div>
                    <a
                      href={`${API}${c.archivoPdfUrl}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-1 px-2 py-1.5 rounded-lg text-[11px] text-project border border-project/20 dark:border-project/20 hover:bg-project/10 transition-colors whitespace-nowrap"
                    >
                      <IconDownload size={11} /> PDF
                    </a>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
