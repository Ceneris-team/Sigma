'use client';

// components/proyectos/EditarProyectoModal.tsx
// HU-12: formulario de edición de la información básica del proyecto.
// Valida el rango de fechas, avisa de recursos que quedarían en conflicto y de
// días ya registrados fuera del nuevo rango, y confirma antes de descartar.

import { useEffect, useMemo, useState } from 'react';
import {
  IconAlertTriangle,
  IconCalendarOff,
  IconLoader2,
  IconPencil,
  IconUsers,
  IconX,
} from '@tabler/icons-react';
import {
  AdvertenciasEdicionError,
  TIPO_DIA_LABEL,
  guardarEdicionBasica,
  previewEdicionBasica,
  type AdvertenciasEdicion,
  type EdicionBasicaInput,
} from '@/modules/proyectos/edicion-basica.api';
import { clientesService, type Cliente } from '@/modules/clientes/clientes.service';

export interface ProyectoEditable {
  id: string;
  nombre: string;
  clienteId: string;
  clienteNombre: string;
  fechaInicio: string;
  fechaFin: string;
  tipoServicio: string | null;
}

interface Props {
  proyecto: ProyectoEditable;
  onClose: () => void;
  onGuardado: (proyectoActualizado: Record<string, unknown>) => void;
}

interface FormState {
  nombre: string;
  cliente: string;
  fechaInicio: string;
  fechaFin: string;
  tipoServicio: string;
}

const INPUT_CLS =
  'w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] ' +
  'bg-white dark:bg-[#0a1828] text-gray-700 dark:text-[#7a9ab5] outline-none focus:border-[#185FA5] disabled:opacity-50';

const LABEL_CLS =
  'text-[10.5px] font-medium text-gray-500 dark:text-[#5a7a95] mb-1 block';

function fmtFecha(iso: string) {
  return new Date(iso + 'T12:00:00').toLocaleDateString('es-PE', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export default function EditarProyectoModal({ proyecto, onClose, onGuardado }: Props) {
  const inicial = useMemo<FormState>(
    () => ({
      nombre: proyecto.nombre,
      cliente: proyecto.clienteNombre,
      fechaInicio: proyecto.fechaInicio,
      fechaFin: proyecto.fechaFin,
      tipoServicio: proyecto.tipoServicio ?? '',
    }),
    [proyecto],
  );

  const [form, setForm] = useState<FormState>(inicial);
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');
  const [advertencias, setAdvertencias] = useState<AdvertenciasEdicion | null>(null);
  const [confirmandoCancelar, setConfirmandoCancelar] = useState(false);

  useEffect(() => {
    let vivo = true;
    void (async () => {
      try {
        const cs = await clientesService.listarActivos();
        if (!vivo) return;
        setClientes(cs);
      } catch {
        // El catálogo es una ayuda: si falla, el campo sigue siendo texto
        // libre y el backend resuelve el nombre igual.
      }
    })();
    return () => {
      vivo = false;
    };
  }, []);

  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => {
    setForm((f) => ({ ...f, [k]: v }));
    // Cualquier cambio invalida las advertencias ya calculadas.
    setAdvertencias(null);
    setError('');
  };

  const hayCambios = useMemo(
    () => (Object.keys(inicial) as (keyof FormState)[]).some((k) => form[k] !== inicial[k]),
    [form, inicial],
  );

  const rangoInvalido = Boolean(
    form.fechaInicio && form.fechaFin && form.fechaInicio > form.fechaFin,
  );

  const nombreInvalido = form.nombre.trim().length < 3;

  /** Solo se envían los campos que realmente cambiaron. */
  const construirPayload = (confirmar: boolean): EdicionBasicaInput => {
    const payload: EdicionBasicaInput = {};
    if (form.nombre.trim() !== inicial.nombre) payload.nombre = form.nombre.trim();
    if (form.cliente.trim() !== inicial.cliente) payload.clienteNombre = form.cliente.trim();
    if (form.fechaInicio !== inicial.fechaInicio) payload.fechaInicio = form.fechaInicio;
    if (form.fechaFin !== inicial.fechaFin) payload.fechaFin = form.fechaFin;
    if (form.tipoServicio.trim() !== inicial.tipoServicio) {
      payload.tipoServicio = form.tipoServicio.trim();
    }
    if (confirmar) payload.confirmarAdvertencias = true;
    return payload;
  };

  const guardar = async (confirmar: boolean) => {
    if (rangoInvalido || nombreInvalido) return;
    setGuardando(true);
    setError('');
    try {
      // Sin confirmar todavía: se consulta primero el preview para poder
      // mostrar las advertencias antes de tocar nada.
      if (!confirmar) {
        const preview = await previewEdicionBasica(proyecto.id, construirPayload(false));
        if (preview.advertencias.tieneAdvertencias) {
          setAdvertencias(preview.advertencias);
          return;
        }
      }
      const actualizado = await guardarEdicionBasica(
        proyecto.id,
        construirPayload(confirmar),
      );
      onGuardado(actualizado);
    } catch (e) {
      if (e instanceof AdvertenciasEdicionError) {
        setAdvertencias(e.advertencias);
        setError(e.message);
      } else {
        setError((e as Error).message ?? 'No se pudo guardar la edición.');
      }
    } finally {
      setGuardando(false);
    }
  };

  const intentarCancelar = () => {
    if (hayCambios && !confirmandoCancelar) {
      setConfirmandoCancelar(true);
      return;
    }
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm"
      onClick={intentarCancelar}
    >
      <div
        className="w-full max-w-lg bg-white dark:bg-[#0e1c2f] rounded-2xl shadow-xl border border-black/[0.07] dark:border-white/[0.07] max-h-[90vh] overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between p-4 border-b border-black/[0.06] dark:border-white/[0.06]">
          <div className="flex items-center gap-2">
            <IconPencil size={15} className="text-[#185FA5] dark:text-[#5ba3d9]" />
            <h3 className="text-[13.5px] font-semibold text-gray-800 dark:text-[#8ab4cc]">
              Editar proyecto
            </h3>
          </div>
          <button
            type="button"
            onClick={intentarCancelar}
            className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 p-1"
          >
            <IconX size={16} />
          </button>
        </div>

        <div className="p-4 overflow-y-auto flex-1 space-y-3">
          <div>
            <label className={LABEL_CLS}>Nombre del proyecto</label>
            <input
              value={form.nombre}
              onChange={(e) => set('nombre', e.target.value)}
              disabled={guardando}
              maxLength={300}
              className={INPUT_CLS}
            />
            {nombreInvalido && (
              <p className="text-[10.5px] text-red-600 dark:text-red-400 mt-1">
                El nombre debe tener al menos 3 caracteres.
              </p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={LABEL_CLS}>Cliente</label>
              <input
                list="edicion-clientes"
                value={form.cliente}
                onChange={(e) => set('cliente', e.target.value)}
                disabled={guardando}
                maxLength={200}
                placeholder="Selecciona o escribe"
                className={INPUT_CLS}
              />
              <datalist id="edicion-clientes">
                {clientes.map((c) => (
                  <option key={c.id} value={c.razonSocial} />
                ))}
              </datalist>
            </div>
            <div>
              <label className={LABEL_CLS}>Sede minera</label>
              <input
                list="edicion-sedes"
                value={form.sede}
                onChange={(e) => set('sede', e.target.value)}
                disabled={guardando}
                maxLength={200}
                placeholder="Selecciona o escribe"
                className={INPUT_CLS}
              />
              <datalist id="edicion-sedes">
                {sedes.map((s) => (
                  <option key={s.id} value={s.nombre} />
                ))}
              </datalist>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={LABEL_CLS}>Fecha de inicio</label>
              <input
                type="date"
                value={form.fechaInicio}
                onChange={(e) => set('fechaInicio', e.target.value)}
                disabled={guardando}
                className={INPUT_CLS}
              />
            </div>
            <div>
              <label className={LABEL_CLS}>Fecha de fin</label>
              <input
                type="date"
                value={form.fechaFin}
                onChange={(e) => set('fechaFin', e.target.value)}
                disabled={guardando}
                className={INPUT_CLS}
              />
            </div>
          </div>

          {rangoInvalido && (
            <div className="flex items-start gap-2 px-3 py-2 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 text-[11px] text-red-600 dark:text-red-400">
              <IconAlertTriangle size={13} className="flex-shrink-0 mt-px" />
              La fecha de inicio no puede ser posterior a la fecha de fin.
            </div>
          )}

          <div>
            <label className={LABEL_CLS}>Tipo de servicio</label>
            <input
              value={form.tipoServicio}
              onChange={(e) => set('tipoServicio', e.target.value)}
              disabled={guardando}
              maxLength={150}
              placeholder="Ej. Monitoreo ambiental"
              className={INPUT_CLS}
            />
          </div>

          <p className="text-[10px] text-gray-400 dark:text-[#3d5a72]">
            La reasignación de equipos y personal se gestiona desde las secciones de
            recursos del proyecto. Al cambiar de sede se recargan headcount, traslado e
            inducción preconfigurados.
          </p>

          {error && !advertencias && (
            <div className="px-3 py-2 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 text-[11px] text-red-600 dark:text-red-400">
              {error}
            </div>
          )}

          {advertencias && <PanelAdvertencias advertencias={advertencias} />}
        </div>

        <div className="p-4 border-t border-black/[0.06] dark:border-white/[0.06]">
          {confirmandoCancelar ? (
            <div className="space-y-2">
              <p className="text-[11.5px] text-gray-600 dark:text-[#7a9ab5]">
                Hay cambios sin guardar. ¿Descartarlos y mantener la información
                original del proyecto?
              </p>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmandoCancelar(false)}
                  className="px-3 py-2 rounded-lg border border-gray-200 dark:border-white/10 text-[12px] text-gray-600 dark:text-[#7a9ab5]"
                >
                  Seguir editando
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3 py-2 rounded-lg bg-red-600 text-white text-[12px] font-medium hover:bg-red-700"
                >
                  Descartar cambios
                </button>
              </div>
            </div>
          ) : (
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={guardando}
                onClick={intentarCancelar}
                className="px-3 py-2 rounded-lg border border-gray-200 dark:border-white/10 text-[12px] text-gray-600 dark:text-[#7a9ab5] disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={guardando || rangoInvalido || nombreInvalido || !hayCambios}
                onClick={() => void guardar(advertencias !== null)}
                className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#0B2341] dark:bg-[#185FA5] text-white text-[12px] font-medium hover:opacity-90 disabled:opacity-50"
              >
                {guardando && <IconLoader2 size={13} className="animate-spin" />}
                {advertencias ? 'Guardar de todas formas' : 'Guardar cambios'}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ── Advertencias ──────────────────────────────────────────────────────────

function PanelAdvertencias({ advertencias }: { advertencias: AdvertenciasEdicion }) {
  const { conflictosRecursos, diasFueraDeRango, bloquesFueraDeRango } = advertencias;

  return (
    <div className="space-y-2">
      {conflictosRecursos.tieneConflictos && (
        <div className="px-3 py-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60">
          <p className="flex items-center gap-1.5 text-[11.5px] font-semibold text-amber-700 dark:text-amber-400 mb-1.5">
            <IconUsers size={13} /> Recursos asignados con posibles conflictos
          </p>
          <p className="text-[11px] text-amber-700/80 dark:text-amber-300/80 mb-2">
            Con las nuevas fechas estos recursos podrían quedar en conflicto. Revísalos
            en las secciones de equipos y personal del proyecto.
          </p>
          <ul className="text-[11px] text-gray-600 dark:text-[#8ab4cc] space-y-0.5">
            {conflictosRecursos.personales.map((p) => (
              <li key={`p-${p.personalId}-${p.proyectoId}`}>
                · {p.nombres} {p.apellidos} ({p.dni}) — también en{' '}
                <strong>{p.proyectoNombre}</strong>
              </li>
            ))}
            {conflictosRecursos.equipos.map((e) => (
              <li key={`e-${e.equipoId}-${e.proyectoId}`}>
                · Equipo {e.equipoCodigo} — también en <strong>{e.proyectoNombre}</strong>
              </li>
            ))}
            {conflictosRecursos.ausencias.map((a) => (
              <li key={`a-${a.personalId}-${a.fechaInicio}`}>
                · {a.nombres} {a.apellidos} — ausencia ({a.tipoAusencia}) del{' '}
                {fmtFecha(a.fechaInicio)} al {fmtFecha(a.fechaFin)}
              </li>
            ))}
          </ul>
        </div>
      )}

      {diasFueraDeRango.total > 0 && (
        <div className="px-3 py-2.5 rounded-lg bg-orange-50 dark:bg-orange-950/30 border border-orange-200 dark:border-orange-800/60">
          <p className="flex items-center gap-1.5 text-[11.5px] font-semibold text-orange-700 dark:text-orange-400 mb-1.5">
            <IconCalendarOff size={13} /> {diasFueraDeRango.total} día(s) registrado(s)
            quedarían fuera del nuevo rango
          </p>
          <ul className="text-[11px] text-gray-600 dark:text-[#8ab4cc] space-y-0.5">
            {diasFueraDeRango.porTipo.map((t) => (
              <li key={t.tipoDia}>
                · <strong>{TIPO_DIA_LABEL[t.tipoDia] ?? t.tipoDia}</strong> ({t.cantidad}):{' '}
                {t.fechas.slice(0, 6).map(fmtFecha).join(', ')}
                {t.fechas.length > 6 && ` y ${t.fechas.length - 6} más`}
              </li>
            ))}
          </ul>
        </div>
      )}

      {bloquesFueraDeRango.length > 0 && (
        <div className="px-3 py-2.5 rounded-lg bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800/60">
          <p className="flex items-center gap-1.5 text-[11.5px] font-semibold text-blue-700 dark:text-blue-400 mb-1.5">
            <IconAlertTriangle size={13} /> El cronograma activado quedaría desalineado
          </p>
          <p className="text-[11px] text-blue-700/80 dark:text-blue-300/80 mb-2">
            Esta edición no recalcula los bloques. Usa <strong>Reprogramar</strong> para
            ajustarlos a las nuevas fechas.
          </p>
          <ul className="text-[11px] text-gray-600 dark:text-[#8ab4cc] space-y-0.5">
            {bloquesFueraDeRango.map((b) => (
              <li key={`${b.tipoBloque}-${b.fechaInicio}`}>
                · {b.tipoBloque}: {fmtFecha(b.fechaInicio)} → {fmtFecha(b.fechaFin)}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
