'use client';

import { useEffect, useState, useCallback } from 'react';
import { useRouter, useParams } from 'next/navigation';
import { fichasService } from '@/modules/fichas/fichas.service';
import type { FichaItem, AgenteItem, ProyectoItem, FirmaData } from '@/modules/fichas/fichas.types';
import {
  IconLoader2,
  IconEdit,
  IconUpload,
  IconPencil,
  IconCheck,
  IconX,
  IconDownload,
  IconArrowLeft,
  IconSignature,
} from '@tabler/icons-react';

const UNIDADES = ['dB', 'dB(A)', 'dB(C)', 'dB(Z)', 'mg/m³', 'm/s²', 'µg/m³', 'ppm', 'ppb', '%'];

function formatFecha(fecha: string) {
  if (!fecha) return '—';
  const [y, m, d] = fecha.split('T')[0].split('-');
  return `${d}/${m}/${y}`;
}

export default function FichaDetallePage() {
  const router = useRouter();
  const params = useParams();
  const fichaId = params.id as string;

  const [ficha, setFicha] = useState<FichaItem | null>(null);
  const [agentes, setAgentes] = useState<AgenteItem[]>([]);
  const [proyectos, setProyectos] = useState<ProyectoItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [editMode, setEditMode] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const [showFirmaModal, setShowFirmaModal] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [firmaError, setFirmaError] = useState<string | null>(null);
  const [firmaSuccess, setFirmaSuccess] = useState(false);

  const [form, setForm] = useState<Partial<FichaItem>>({});

  const loadFicha = useCallback(async () => {
    try {
      const data = await fichasService.fetchFicha(fichaId);
      setFicha(data);
      setForm(data);
    } catch {
      setError('No se pudo cargar la ficha');
    } finally {
      setLoading(false);
    }
  }, [fichaId]);

  useEffect(() => {
    loadFicha();
    Promise.all([
      fichasService.fetchAgentes(),
      fichasService.fetchProyectos(),
    ]).then(([a, p]) => {
      setAgentes(a);
      setProyectos(p);
    }).catch(() => {});
  }, [loadFicha]);

  const handleEdit = () => {
    setForm(ficha ? { ...ficha } : {});
    setEditMode(true);
  };

  const handleCancel = () => {
    setEditMode(false);
    setForm(ficha ? { ...ficha } : {});
  };

  const handleSave = async () => {
    if (!ficha) return;
    setSaving(true);
    setError(null);
    try {
      const payload: Record<string, unknown> = {};
      const fields: (keyof FichaItem)[] = [
        'proyectoId', 'agenteId', 'fechaCampo', 'horaInicio', 'horaFin',
        'dniEvaluado', 'nombreEvaluado', 'puestoEvaluado', 'areaEvaluado',
        'valorMin', 'valorMax', 'valorPico', 'valorTwa', 'unidad',
        'limitePermisible', 'superaLimite', 'puntoMonitoreo', 'notasCampo',
      ];
      for (const field of fields) {
        if (form[field] !== ficha[field]) {
          payload[field] = form[field];
        }
      }
      if (Object.keys(payload).length === 0) {
        setEditMode(false);
        return;
      }
      const updated = await fichasService.editarFicha(fichaId, payload as Parameters<typeof fichasService.editarFicha>[1]);
      setFicha(updated);
      setForm(updated);
      setEditMode(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al guardar');
    } finally {
      setSaving(false);
    }
  };

  const handleImportCsv = async (file: File) => {
    setImporting(true);
    setImportError(null);
    try {
      const updated = await fichasService.importarCsv(fichaId, file);
      setFicha(updated);
      setForm(updated);
      setShowImportModal(false);
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Error al importar CSV');
    } finally {
      setImporting(false);
    }
  };

  const handleFirmas = async (data: FirmaData) => {
    setFirmaError(null);
    setFirmaSuccess(false);
    try {
      await fichasService.registrarFirma(fichaId, data);
      setFirmaSuccess(true);
      setTimeout(() => setShowFirmaModal(false), 1500);
    } catch (err) {
      setFirmaError(err instanceof Error ? err.message : 'Error al registrar firma');
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-24">
        <IconLoader2 size={24} className="animate-spin text-[#185FA5]" />
      </div>
    );
  }

  if (error && !ficha) {
    return (
      <div className="max-w-3xl mx-auto">
        <div className="flex items-center gap-3 mb-6">
          <button onClick={() => router.back()} className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-white/[0.05]">
            <IconArrowLeft size={18} className="text-gray-500 dark:text-[#3d5a72]" />
          </button>
          <h1 className="text-[18px] font-semibold text-gray-800 dark:text-[#8ab4cc]">Ficha no encontrada</h1>
        </div>
        <div className="p-4 rounded-lg bg-red-50 dark:bg-red-950/30 text-red-700 dark:text-red-400 text-[13px]">{error}</div>
      </div>
    );
  }

  if (!ficha) return null;

  const selectedAgente = agentes.find((a) => a.id === (editMode ? form.agenteId : ficha.agenteId));
  const selectedProyecto = proyectos.find((p) => p.id === (editMode ? form.proyectoId : ficha.proyectoId));

  return (
    <div className="max-w-4xl mx-auto">
      {/* Header */}
      <div className="flex items-center gap-3 mb-6">
        <button onClick={() => router.back()} className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-white/[0.05]">
          <IconArrowLeft size={18} className="text-gray-500 dark:text-[#3d5a72]" />
        </button>
        <div className="flex-1">
          <h1 className="text-[18px] font-semibold text-gray-800 dark:text-[#8ab4cc]">
            Ficha de campo
          </h1>
          <p className="text-[12px] text-gray-400 dark:text-[#3d5a72]">
            {formatFecha(ficha.fechaCampo)} · {ficha.nombreEvaluado}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {!editMode ? (
            <>
              <button
                onClick={() => setShowImportModal(true)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-gray-200 dark:border-white/[0.08] text-[12px] text-gray-600 dark:text-[#8ab4cc] hover:bg-gray-50 dark:hover:bg-white/[0.05] transition-colors"
              >
                <IconUpload size={13} /> Importar CSV
              </button>
              <button
                onClick={() => setShowFirmaModal(true)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-gray-200 dark:border-white/[0.08] text-[12px] text-gray-600 dark:text-[#8ab4cc] hover:bg-gray-50 dark:hover:bg-white/[0.05] transition-colors"
              >
                <IconSignature size={13} /> Firmas
              </button>
              <button
                onClick={handleEdit}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#185FA5] text-white text-[12px] hover:bg-[#145089] transition-colors"
              >
                <IconEdit size={13} /> Editar
              </button>
            </>
          ) : (
            <>
              <button
                onClick={handleSave}
                disabled={saving}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-green-600 text-white text-[12px] hover:bg-green-700 disabled:opacity-50 transition-colors"
              >
                {saving ? <IconLoader2 size={13} className="animate-spin" /> : <IconCheck size={13} />}
                {saving ? 'Guardando...' : 'Guardar'}
              </button>
              <button
                onClick={handleCancel}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-gray-200 dark:border-white/[0.08] text-[12px] text-gray-600 dark:text-[#8ab4cc] hover:bg-gray-50 dark:hover:bg-white/[0.05] transition-colors"
              >
                <IconX size={13} /> Cancelar
              </button>
            </>
          )}
        </div>
      </div>

      {error && (
        <div className="mb-4 px-4 py-3 rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 text-[13px] text-red-700 dark:text-red-400">
          {error}
        </div>
      )}

      <div className="space-y-5">
        {/* Proyecto y agente */}
        <div className="grid grid-cols-2 gap-4">
          <div className="bg-white dark:bg-[#0e1c2f] rounded-xl border border-gray-200 dark:border-white/[0.08] p-4">
            <label className="block text-[11px] font-medium text-gray-400 dark:text-[#3d5a72] mb-1">Proyecto</label>
            {editMode ? (
              <select
                value={form.proyectoId ?? ''}
                onChange={(e) => setForm({ ...form, proyectoId: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-white/[0.08] bg-white dark:bg-[#0e1c2f] text-[13px] text-gray-700 dark:text-[#8ab4cc] focus:outline-none focus:border-[#185FA5]"
              >
                {proyectos.map((p) => (
                  <option key={p.id} value={p.id}>[{p.codigo ?? '—'}] {p.nombre}</option>
                ))}
              </select>
            ) : (
              <p className="text-[13px] font-medium text-gray-800 dark:text-[#8ab4cc]">
                {selectedProyecto ? `[${selectedProyecto.codigo ?? ''}] ${selectedProyecto.nombre}` : ficha.proyectoNombre ?? ficha.proyectoId}
              </p>
            )}
          </div>
          <div className="bg-white dark:bg-[#0e1c2f] rounded-xl border border-gray-200 dark:border-white/[0.08] p-4">
            <label className="block text-[11px] font-medium text-gray-400 dark:text-[#3d5a72] mb-1">Agente</label>
            {editMode ? (
              <select
                value={form.agenteId ?? ''}
                onChange={(e) => setForm({ ...form, agenteId: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-white/[0.08] bg-white dark:bg-[#0e1c2f] text-[13px] text-gray-700 dark:text-[#8ab4cc] focus:outline-none focus:border-[#185FA5]"
              >
                {agentes.map((a) => (
                  <option key={a.id} value={a.id}>{a.nombre}</option>
                ))}
              </select>
            ) : (
              <p className="text-[13px] font-medium text-gray-800 dark:text-[#8ab4cc]">
                {ficha.agenteNombre ?? selectedAgente?.nombre ?? ficha.agenteId}
              </p>
            )}
          </div>
        </div>

        {/* Datos del evaluado */}
        <div className="bg-white dark:bg-[#0e1c2f] rounded-xl border border-gray-200 dark:border-white/[0.08] p-4">
          <h2 className="text-[13px] font-semibold text-gray-700 dark:text-[#8ab4cc] mb-3">Datos del evaluado</h2>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-[11px] font-medium text-gray-400 dark:text-[#3d5a72]">DNI</label>
              {editMode ? (
                <input
                  type="text"
                  value={form.dniEvaluado ?? ''}
                  onChange={(e) => setForm({ ...form, dniEvaluado: e.target.value })}
                  className="w-full px-3 py-1.5 mt-1 rounded-lg border border-gray-200 dark:border-white/[0.08] bg-white dark:bg-[#0e1c2f] text-[13px] text-gray-700 dark:text-[#8ab4cc] focus:outline-none focus:border-[#185FA5]"
                />
              ) : (
                <p className="text-[13px] text-gray-800 dark:text-[#8ab4cc] mt-1">{ficha.dniEvaluado}</p>
              )}
            </div>
            <div>
              <label className="block text-[11px] font-medium text-gray-400 dark:text-[#3d5a72]">Nombre</label>
              {editMode ? (
                <input
                  type="text"
                  value={form.nombreEvaluado ?? ''}
                  onChange={(e) => setForm({ ...form, nombreEvaluado: e.target.value })}
                  className="w-full px-3 py-1.5 mt-1 rounded-lg border border-gray-200 dark:border-white/[0.08] bg-white dark:bg-[#0e1c2f] text-[13px] text-gray-700 dark:text-[#8ab4cc] focus:outline-none focus:border-[#185FA5]"
                />
              ) : (
                <p className="text-[13px] text-gray-800 dark:text-[#8ab4cc] mt-1">{ficha.nombreEvaluado}</p>
              )}
            </div>
            <div>
              <label className="block text-[11px] font-medium text-gray-400 dark:text-[#3d5a72]">Puesto</label>
              {editMode ? (
                <input
                  type="text"
                  value={form.puestoEvaluado ?? ''}
                  onChange={(e) => setForm({ ...form, puestoEvaluado: e.target.value })}
                  className="w-full px-3 py-1.5 mt-1 rounded-lg border border-gray-200 dark:border-white/[0.08] bg-white dark:bg-[#0e1c2f] text-[13px] text-gray-700 dark:text-[#8ab4cc] focus:outline-none focus:border-[#185FA5]"
                />
              ) : (
                <p className="text-[13px] text-gray-800 dark:text-[#8ab4cc] mt-1">{ficha.puestoEvaluado ?? '—'}</p>
              )}
            </div>
            <div>
              <label className="block text-[11px] font-medium text-gray-400 dark:text-[#3d5a72]">Área</label>
              {editMode ? (
                <input
                  type="text"
                  value={form.areaEvaluado ?? ''}
                  onChange={(e) => setForm({ ...form, areaEvaluado: e.target.value })}
                  className="w-full px-3 py-1.5 mt-1 rounded-lg border border-gray-200 dark:border-white/[0.08] bg-white dark:bg-[#0e1c2f] text-[13px] text-gray-700 dark:text-[#8ab4cc] focus:outline-none focus:border-[#185FA5]"
                />
              ) : (
                <p className="text-[13px] text-gray-800 dark:text-[#8ab4cc] mt-1">{ficha.areaEvaluado ?? '—'}</p>
              )}
            </div>
          </div>
        </div>

        {/* Fecha y horario */}
        <div className="bg-white dark:bg-[#0e1c2f] rounded-xl border border-gray-200 dark:border-white/[0.08] p-4">
          <h2 className="text-[13px] font-semibold text-gray-700 dark:text-[#8ab4cc] mb-3">Fecha y horario</h2>
          <div className="grid grid-cols-3 gap-4">
            <div>
              <label className="block text-[11px] font-medium text-gray-400 dark:text-[#3d5a72]">Fecha</label>
              {editMode ? (
                <input
                  type="date"
                  value={form.fechaCampo ?? ''}
                  onChange={(e) => setForm({ ...form, fechaCampo: e.target.value })}
                  className="w-full px-3 py-1.5 mt-1 rounded-lg border border-gray-200 dark:border-white/[0.08] bg-white dark:bg-[#0e1c2f] text-[13px] text-gray-700 dark:text-[#8ab4cc] focus:outline-none focus:border-[#185FA5]"
                />
              ) : (
                <p className="text-[13px] text-gray-800 dark:text-[#8ab4cc] mt-1">{formatFecha(ficha.fechaCampo)}</p>
              )}
            </div>
            <div>
              <label className="block text-[11px] font-medium text-gray-400 dark:text-[#3d5a72]">Hora inicio</label>
              {editMode ? (
                <input
                  type="time"
                  value={form.horaInicio ?? ''}
                  onChange={(e) => setForm({ ...form, horaInicio: e.target.value })}
                  className="w-full px-3 py-1.5 mt-1 rounded-lg border border-gray-200 dark:border-white/[0.08] bg-white dark:bg-[#0e1c2f] text-[13px] text-gray-700 dark:text-[#8ab4cc] focus:outline-none focus:border-[#185FA5]"
                />
              ) : (
                <p className="text-[13px] text-gray-800 dark:text-[#8ab4cc] mt-1">{ficha.horaInicio}</p>
              )}
            </div>
            <div>
              <label className="block text-[11px] font-medium text-gray-400 dark:text-[#3d5a72]">Hora fin</label>
              {editMode ? (
                <input
                  type="time"
                  value={form.horaFin ?? ''}
                  onChange={(e) => setForm({ ...form, horaFin: e.target.value })}
                  className="w-full px-3 py-1.5 mt-1 rounded-lg border border-gray-200 dark:border-white/[0.08] bg-white dark:bg-[#0e1c2f] text-[13px] text-gray-700 dark:text-[#8ab4cc] focus:outline-none focus:border-[#185FA5]"
                />
              ) : (
                <p className="text-[13px] text-gray-800 dark:text-[#8ab4cc] mt-1">{ficha.horaFin}</p>
              )}
            </div>
          </div>
        </div>

        {/* Valores de medición */}
        <div className="bg-white dark:bg-[#0e1c2f] rounded-xl border border-gray-200 dark:border-white/[0.08] p-4">
          <h2 className="text-[13px] font-semibold text-gray-700 dark:text-[#8ab4cc] mb-3">Valores de medición</h2>
          <div className="grid grid-cols-6 gap-3 mb-4">
            {[
              { label: 'Mín', key: 'valorMin' },
              { label: 'Máx', key: 'valorMax' },
              { label: 'Pico', key: 'valorPico' },
              { label: 'TWA', key: 'valorTwa' },
              { label: 'Límite', key: 'limitePermisible' },
              { label: 'Unidad', key: 'unidad' },
            ].map(({ label, key }) => (
              <div key={key}>
                <label className="block text-[11px] font-medium text-gray-400 dark:text-[#3d5a72]">{label}</label>
                {editMode ? (
                  key === 'unidad' ? (
                    <select
                      value={form.unidad ?? ''}
                      onChange={(e) => setForm({ ...form, unidad: e.target.value })}
                      className="w-full px-3 py-1.5 mt-1 rounded-lg border border-gray-200 dark:border-white/[0.08] bg-white dark:bg-[#0e1c2f] text-[13px] text-gray-700 dark:text-[#8ab4cc] focus:outline-none focus:border-[#185FA5]"
                    >
                      {UNIDADES.map((u) => <option key={u} value={u}>{u}</option>)}
                    </select>
                  ) : (
                    <input
                      type="number"
                      step="any"
                      value={(form as Record<string, string | null | undefined>)[key] ?? ''}
                      onChange={(e) => setForm({ ...form, [key]: e.target.value })}
                      className="w-full px-3 py-1.5 mt-1 rounded-lg border border-gray-200 dark:border-white/[0.08] bg-white dark:bg-[#0e1c2f] text-[13px] text-gray-700 dark:text-[#8ab4cc] focus:outline-none focus:border-[#185FA5]"
                    />
                  )
                ) : (
                  <p className="text-[13px] text-gray-800 dark:text-[#8ab4cc] mt-1">
                    {(ficha as Record<string, string | null>)[key] ?? '—'}
                  </p>
                )}
              </div>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <input
              type="checkbox"
              id="superaLimiteEdit"
              checked={editMode ? (form.superaLimite ?? false) : ficha.superaLimite}
              onChange={(e) => editMode && setForm({ ...form, superaLimite: e.target.checked })}
              disabled={!editMode}
              className="w-4 h-4 rounded border-gray-300 text-[#185FA5] focus:ring-[#185FA5]"
            />
            <label htmlFor="superaLimiteEdit" className="text-[13px] text-gray-700 dark:text-[#8ab4cc]">
              Supera el límite permisible
            </label>
          </div>
        </div>

        {/* Punto de monitoreo y notas */}
        <div className="bg-white dark:bg-[#0e1c2f] rounded-xl border border-gray-200 dark:border-white/[0.08] p-4">
          <h2 className="text-[13px] font-semibold text-gray-700 dark:text-[#8ab4cc] mb-3">Ubicación y notas</h2>
          <div className="space-y-3">
            <div>
              <label className="block text-[11px] font-medium text-gray-400 dark:text-[#3d5a72] mb-1">Punto de monitoreo</label>
              {editMode ? (
                <input
                  type="text"
                  value={form.puntoMonitoreo ?? ''}
                  onChange={(e) => setForm({ ...form, puntoMonitoreo: e.target.value })}
                  className="w-full px-3 py-1.5 rounded-lg border border-gray-200 dark:border-white/[0.08] bg-white dark:bg-[#0e1c2f] text-[13px] text-gray-700 dark:text-[#8ab4cc] focus:outline-none focus:border-[#185FA5]"
                />
              ) : (
                <p className="text-[13px] text-gray-800 dark:text-[#8ab4cc]">{ficha.puntoMonitoreo ?? '—'}</p>
              )}
            </div>
            <div>
              <label className="block text-[11px] font-medium text-gray-400 dark:text-[#3d5a72] mb-1">Notas de campo</label>
              {editMode ? (
                <textarea
                  value={form.notasCampo ?? ''}
                  onChange={(e) => setForm({ ...form, notasCampo: e.target.value })}
                  rows={3}
                  className="w-full px-3 py-1.5 rounded-lg border border-gray-200 dark:border-white/[0.08] bg-white dark:bg-[#0e1c2f] text-[13px] text-gray-700 dark:text-[#8ab4cc] focus:outline-none focus:border-[#185FA5] resize-none"
                />
              ) : (
                <p className="text-[13px] text-gray-600 dark:text-[#6a9bbf] whitespace-pre-wrap">{ficha.notasCampo ?? '—'}</p>
              )}
            </div>
          </div>
        </div>

        {/* Estado */}
        <div className="flex items-center justify-between bg-white dark:bg-[#0e1c2f] rounded-xl border border-gray-200 dark:border-white/[0.08] p-4">
          <div>
            <label className="block text-[11px] font-medium text-gray-400 dark:text-[#3d5a72]">Estado</label>
            <p className="text-[13px] font-medium text-gray-800 dark:text-[#8ab4cc] mt-1">{ficha.estado}</p>
          </div>
          {ficha.equipoNumeroSerie && (
            <div className="text-right">
              <label className="block text-[11px] font-medium text-gray-400 dark:text-[#3d5a72]">Equipo</label>
              <p className="text-[13px] text-gray-800 dark:text-[#8ab4cc] mt-1">{ficha.equipoNumeroSerie}</p>
            </div>
          )}
        </div>
      </div>

      {/* Import CSV Modal */}
      {showImportModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
          <div className="bg-white dark:bg-[#0e1c2f] rounded-xl shadow-xl w-full max-w-md p-6">
            <h2 className="text-[16px] font-semibold text-gray-800 dark:text-[#8ab4cc] mb-4">Importar datos desde CSV</h2>
            {importError && (
              <div className="mb-3 px-3 py-2 rounded-lg bg-red-50 dark:bg-red-950/30 text-red-700 dark:text-red-400 text-[13px]">{importError}</div>
            )}
            <input
              type="file"
              accept=".csv"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleImportCsv(file);
              }}
              className="w-full text-[13px] text-gray-600 dark:text-[#8ab4cc] file:mr-3 file:py-1.5 file:px-4 file:rounded-lg file:border-0 file:text-white file:text-[12px] file:bg-[#185FA5] hover:file:bg-[#145089] cursor-pointer"
            />
            <div className="flex justify-end gap-2 mt-4">
              <button
                onClick={() => { setShowImportModal(false); setImportError(null); }}
                className="px-4 py-2 rounded-lg border border-gray-200 dark:border-white/[0.08] text-[13px] text-gray-600 dark:text-[#8ab4cc] hover:bg-gray-50 dark:hover:bg-white/[0.05]"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Firmas Modal */}
      {showFirmaModal && (
        <FirmaModal
          onClose={() => { setShowFirmaModal(false); setFirmaError(null); setFirmaSuccess(false); }}
          onSubmit={handleFirmas}
          error={firmaError}
          success={firmaSuccess}
        />
      )}
    </div>
  );
}

function FirmaModal({ onClose, onSubmit, error, success }: {
  onClose: () => void;
  onSubmit: (data: FirmaData) => void;
  error: string | null;
  success: boolean;
}) {
  const [tipoFirma, setTipoFirma] = useState('tecnico');
  const [nombreFirmante, setNombreFirmante] = useState('');
  const [dniFirmante, setDniFirmante] = useState('');
  const [cargoFirmante, setCargoFirmante] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSubmit({
      tipoFirma,
      nombreFirmante,
      dniFirmante,
      cargoFirmante: cargoFirmante || undefined,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
      <div className="bg-white dark:bg-[#0e1c2f] rounded-xl shadow-xl w-full max-w-md p-6">
        <h2 className="text-[16px] font-semibold text-gray-800 dark:text-[#8ab4cc] mb-4">Registrar firma</h2>
        {error && (
          <div className="mb-3 px-3 py-2 rounded-lg bg-red-50 dark:bg-red-950/30 text-red-700 dark:text-red-400 text-[13px]">{error}</div>
        )}
        {success && (
          <div className="mb-3 px-3 py-2 rounded-lg bg-green-50 dark:bg-green-950/30 text-green-700 dark:text-green-400 text-[13px]">
            Firma registrada exitosamente
          </div>
        )}
        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label className="block text-[11px] font-medium text-gray-500 dark:text-[#3d5a72] mb-1">Tipo de firma</label>
            <select
              value={tipoFirma}
              onChange={(e) => setTipoFirma(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-white/[0.08] bg-white dark:bg-[#0e1c2f] text-[13px] text-gray-700 dark:text-[#8ab4cc]"
            >
              <option value="tecnico">Técnico</option>
              <option value="responsable">Responsable</option>
              <option value="supervisor">Supervisor</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-medium text-gray-500 dark:text-[#3d5a72] mb-1">Nombre completo</label>
            <input
              type="text"
              value={nombreFirmante}
              onChange={(e) => setNombreFirmante(e.target.value)}
              required
              className="w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-white/[0.08] bg-white dark:bg-[#0e1c2f] text-[13px] text-gray-700 dark:text-[#8ab4cc]"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-gray-500 dark:text-[#3d5a72] mb-1">DNI</label>
            <input
              type="text"
              value={dniFirmante}
              onChange={(e) => setDniFirmante(e.target.value)}
              required
              className="w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-white/[0.08] bg-white dark:bg-[#0e1c2f] text-[13px] text-gray-700 dark:text-[#8ab4cc]"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-gray-500 dark:text-[#3d5a72] mb-1">Cargo</label>
            <input
              type="text"
              value={cargoFirmante}
              onChange={(e) => setCargoFirmante(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-white/[0.08] bg-white dark:bg-[#0e1c2f] text-[13px] text-gray-700 dark:text-[#8ab4cc]"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-gray-200 dark:border-white/[0.08] text-[13px] text-gray-600 dark:text-[#8ab4cc] hover:bg-gray-50 dark:hover:bg-white/[0.05]"
            >
              Cerrar
            </button>
            <button
              type="submit"
              disabled={success}
              className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#185FA5] text-white text-[13px] hover:bg-[#145089] disabled:opacity-50"
            >
              <IconCheck size={13} /> Registrar
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}