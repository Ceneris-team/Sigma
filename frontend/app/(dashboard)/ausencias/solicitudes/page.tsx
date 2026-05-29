'use client';

import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '@/modules/auth/hooks/useAuth';
import { ausenciasService } from '@/modules/ausencias/ausencias.service';
import type { BandejaAusenciaItem } from '@/modules/ausencias/ausencias.types';
import {
  IconCheck,
  IconX,
  IconLoader,
  IconDownload,
  IconClipboardList,
  IconAlertCircle,
  IconCalendar,
  IconUser,
} from '@tabler/icons-react';
import ModalRechazo from './_components/ModalRechazo';

export default function SolicitudesAusenciaPage() {
  const { usuario } = useAuth();
  const rol = usuario?.rol?.nombre;
  const puedeVer = rol === 'lider_proyecto' || rol === 'administrador';

  const [solicitudes, setSolicitudes] = useState<BandejaAusenciaItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [procesandoId, setProcesandoId] = useState<string | null>(null);
  const [modalRechazo, setModalRechazo] = useState<{ open: boolean; id: string; esRrhh: boolean }>({
    open: false,
    id: '',
    esRrhh: false,
  });

  const [reporteAnio, setReporteAnio] = useState(new Date().getFullYear());
  const [reporteMes, setReporteMes] = useState(new Date().getMonth() + 1);
  const [descargando, setDescargando] = useState(false);

  const fetchBandeja = useCallback(async () => {
    if (!puedeVer) return;
    setLoading(true);
    setError('');
    try {
      const data = await ausenciasService.listarBandeja();
      setSolicitudes(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error al cargar solicitudes');
    } finally {
      setLoading(false);
    }
  }, [puedeVer]);

  useEffect(() => {
    queueMicrotask(() => {
      void fetchBandeja();
    });
  }, [fetchBandeja]);

  const handleAprobar = async (id: string, esRrhh: boolean) => {
    setProcesandoId(id);
    try {
      if (esRrhh) {
        await ausenciasService.aprobarRrhh(id, { aprobar: true });
      } else {
        await ausenciasService.validarLider(id, { aprobar: true });
      }
      await fetchBandeja();
    } catch (e) {
      alert(e instanceof Error ? e.message : 'Error al aprobar');
    } finally {
      setProcesandoId(null);
    }
  };

  const handleRechazar = (id: string, esRrhh: boolean) => {
    setModalRechazo({ open: true, id, esRrhh });
  };

  const confirmarRechazo = async (motivo: string) => {
    const { id, esRrhh } = modalRechazo;
    setProcesandoId(id);
    setModalRechazo({ open: false, id: '', esRrhh: false });
    try {
      if (esRrhh) {
        await ausenciasService.aprobarRrhh(id, { aprobar: false, motivoRechazo: motivo });
      } else {
        await ausenciasService.validarLider(id, { aprobar: false, motivoRechazo: motivo });
      }
      await fetchBandeja();
    } catch (e) {
      alert(e instanceof Error ? e.message : 'Error al rechazar');
    } finally {
      setProcesandoId(null);
    }
  };

  const handleDescargarReporte = async () => {
    setDescargando(true);
    try {
      const blob = await ausenciasService.descargarReporteMensual(reporteAnio, reporteMes);
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `reporte-ausencias-${reporteAnio}-${String(reporteMes).padStart(2, '0')}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch (e) {
      alert(e instanceof Error ? e.message : 'Error al descargar reporte');
    } finally {
      setDescargando(false);
    }
  };

  const diasEntre = (inicio: string, fin: string) => {
    const i = new Date(inicio + 'T00:00:00');
    const f = new Date(fin + 'T00:00:00');
    return Math.max(1, Math.ceil((f.getTime() - i.getTime()) / (1000 * 60 * 60 * 24)) + 1);
  };

  const labelEstado = (estado: string) => {
    const map: Record<string, { text: string; color: string }> = {
      pendiente: { text: 'Pendiente (Líder)', color: 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300' },
      aprobado_lider: { text: 'Pendiente (RRHH)', color: 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300' },
      pendiente_rrhh: { text: 'Pendiente (RRHH)', color: 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300' },
      aprobada: { text: 'Aprobada', color: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300' },
      rechazada: { text: 'Rechazada', color: 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300' },
    };
    return map[estado] ?? { text: estado, color: 'bg-gray-100 text-gray-700' };
  };

  if (!puedeVer) {
    return (
      <div className="p-6 max-w-4xl mx-auto">
        <div className="flex items-center gap-2 text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 rounded-lg px-4 py-3">
          <IconAlertCircle size={18} />
          <span className="text-[13px]">No tienes permisos para ver esta bandeja. Se requiere rol Líder de Proyecto o Administrador.</span>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 max-w-6xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-[18px] font-semibold text-[#1a2b3c] dark:text-[#7a9ab5]">Solicitudes de Ausencia</h1>
          <p className="text-[12px] text-gray-500 dark:text-[#5b7a8e] mt-0.5">
            {rol === 'lider_proyecto'
              ? 'Bandeja de solicitudes pendientes de tu equipo para validación técnica.'
              : 'Bandeja RRHH: solicitudes validadas por Líder y permisos/vacaciones urgentes desde Emergencias.'}
          </p>
        </div>
      </div>

      {loading && (
        <div className="flex items-center justify-center py-12">
          <IconLoader size={22} className="animate-spin text-[#185FA5]" />
          <span className="ml-2 text-[13px] text-gray-500">Cargando solicitudes...</span>
        </div>
      )}

      {error && (
        <div className="flex items-center gap-2 text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg px-4 py-3 mb-4">
          <IconAlertCircle size={18} />
          <span className="text-[13px]">{error}</span>
        </div>
      )}

      {!loading && !error && (
        <>
          <div className="bg-white dark:bg-[#0e1c2f] border border-gray-200 dark:border-white/[0.07] rounded-xl overflow-hidden">
            {solicitudes.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16 text-gray-400">
                <IconClipboardList size={40} className="mb-3 opacity-40" />
                <p className="text-[13px]">No hay solicitudes pendientes en tu bandeja.</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left">
                  <thead>
                    <tr className="border-b border-gray-100 dark:border-white/[0.07] bg-gray-50/50 dark:bg-white/[0.02]">
                      <th className="px-4 py-3 text-[11px] font-semibold text-gray-500 dark:text-[#5b7a8e] uppercase tracking-wide">Trabajador</th>
                      <th className="px-4 py-3 text-[11px] font-semibold text-gray-500 dark:text-[#5b7a8e] uppercase tracking-wide">Tipo</th>
                      <th className="px-4 py-3 text-[11px] font-semibold text-gray-500 dark:text-[#5b7a8e] uppercase tracking-wide">Fechas</th>
                      <th className="px-4 py-3 text-[11px] font-semibold text-gray-500 dark:text-[#5b7a8e] uppercase tracking-wide">Días</th>
                      <th className="px-4 py-3 text-[11px] font-semibold text-gray-500 dark:text-[#5b7a8e] uppercase tracking-wide">Motivo</th>
                      <th className="px-4 py-3 text-[11px] font-semibold text-gray-500 dark:text-[#5b7a8e] uppercase tracking-wide">Estado</th>
                      <th className="px-4 py-3 text-[11px] font-semibold text-gray-500 dark:text-[#5b7a8e] uppercase tracking-wide text-right">Acciones</th>
                    </tr>
                  </thead>
                  <tbody>
                    {solicitudes.map((s) => {
                      const esRrhh =
                        rol === 'administrador' &&
                        (s.estado === 'aprobado_lider' || s.estado === 'pendiente_rrhh');
                      const estadoStyle = labelEstado(s.estado);
                      return (
                        <tr key={s.id} className="border-b border-gray-100 dark:border-white/[0.05] hover:bg-gray-50/50 dark:hover:bg-white/[0.02] transition-colors">
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2">
                              <div className="w-7 h-7 rounded-full bg-[#185FA5]/10 flex items-center justify-center text-[#185FA5] text-[11px] font-medium">
                                <IconUser size={14} />
                              </div>
                              <div>
                                <div className="text-[13px] font-medium text-[#1a2b3c] dark:text-[#7a9ab5]">
                                  {s.trabajadorNombres} {s.trabajadorApellidos}
                                </div>
                                <div className="text-[11px] text-gray-400">{s.trabajadorDni} · {s.trabajadorCargo ?? '—'}</div>
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <span className="text-[13px] text-[#1a2b3c] dark:text-[#7a9ab5] capitalize">{s.tipo}</span>
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-1 text-[12px] text-gray-600 dark:text-[#7a9ab5]">
                              <IconCalendar size={13} className="text-gray-400" />
                              {s.fechaInicio} → {s.fechaFin}
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <span className="text-[13px] font-medium text-[#1a2b3c] dark:text-[#7a9ab5]">{diasEntre(s.fechaInicio, s.fechaFin)}</span>
                          </td>
                          <td className="px-4 py-3 max-w-[200px]">
                            <p className="text-[12px] text-gray-500 dark:text-[#5b7a8e] truncate" title={s.motivo ?? undefined}>
                              {s.motivo ?? '—'}
                            </p>
                          </td>
                          <td className="px-4 py-3">
                            <span className={`inline-block px-2 py-0.5 rounded-md text-[11px] font-medium ${estadoStyle.color}`}>
                              {estadoStyle.text}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="flex items-center justify-end gap-1.5">
                              {procesandoId === s.id ? (
                                <IconLoader size={16} className="animate-spin text-[#185FA5]" />
                              ) : (
                                <>
                                  <button
                                    onClick={() => handleAprobar(s.id, esRrhh)}
                                    className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[12px] font-medium text-white bg-emerald-500 hover:bg-emerald-600 transition-colors"
                                    title={esRrhh ? 'Aprobar definitivamente' : 'Validar y enviar a RRHH'}
                                  >
                                    <IconCheck size={13} />
                                    {esRrhh ? 'Aprobar' : 'Validar'}
                                  </button>
                                  <button
                                    onClick={() => handleRechazar(s.id, esRrhh)}
                                    className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[12px] font-medium text-white bg-red-500 hover:bg-red-600 transition-colors"
                                    title="Rechazar con motivo"
                                  >
                                    <IconX size={13} />
                                    Rechazar
                                  </button>
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Reporte mensual */}
          <div className="mt-8 bg-white dark:bg-[#0e1c2f] border border-gray-200 dark:border-white/[0.07] rounded-xl p-5">
            <h2 className="text-[14px] font-semibold text-[#1a2b3c] dark:text-[#7a9ab5] mb-3">Reporte mensual de ausencias</h2>
            <div className="flex items-center gap-3 flex-wrap">
              <div className="flex items-center gap-2">
                <label className="text-[12px] text-gray-500 dark:text-[#5b7a8e]">Año</label>
                <input
                  type="number"
                  value={reporteAnio}
                  onChange={(e) => setReporteAnio(Number(e.target.value))}
                  className="w-20 rounded-lg border border-gray-200 dark:border-white/[0.1] bg-white dark:bg-[#0e1c2f] px-2 py-1.5 text-[13px] text-[#1a2b3c] dark:text-[#7a9ab5] focus:outline-none focus:ring-2 focus:ring-[#185FA5]/30"
                />
              </div>
              <div className="flex items-center gap-2">
                <label className="text-[12px] text-gray-500 dark:text-[#5b7a8e]">Mes</label>
                <select
                  value={reporteMes}
                  onChange={(e) => setReporteMes(Number(e.target.value))}
                  className="rounded-lg border border-gray-200 dark:border-white/[0.1] bg-white dark:bg-[#0e1c2f] px-2 py-1.5 text-[13px] text-[#1a2b3c] dark:text-[#7a9ab5] focus:outline-none focus:ring-2 focus:ring-[#185FA5]/30"
                >
                  {Array.from({ length: 12 }, (_, i) => (
                    <option key={i + 1} value={i + 1}>
                      {new Date(2024, i).toLocaleString('es-PE', { month: 'long' })}
                    </option>
                  ))}
                </select>
              </div>
              <button
                onClick={handleDescargarReporte}
                disabled={descargando}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] font-medium text-white bg-[#185FA5] hover:bg-[#124a82] transition-colors disabled:opacity-50"
              >
                {descargando ? <IconLoader size={14} className="animate-spin" /> : <IconDownload size={14} />}
                Descargar Excel
              </button>
            </div>
          </div>
        </>
      )}

      <ModalRechazo
        open={modalRechazo.open}
        onClose={() => setModalRechazo({ open: false, id: '', esRrhh: false })}
        onConfirm={confirmarRechazo}
        loading={!!procesandoId}
        titulo={modalRechazo.esRrhh ? 'Rechazar solicitud (RRHH)' : 'Rechazar solicitud (Líder)'}
      />
    </div>
  );
}
