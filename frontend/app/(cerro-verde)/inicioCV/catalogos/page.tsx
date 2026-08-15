'use client';

import { useEffect, useMemo, useState } from 'react';
import { IconCheck, IconEdit, IconListDetails, IconPlus, IconTrash, IconX } from '@tabler/icons-react';
import { useAuth } from '@/modules/auth/hooks/useAuth';
import { ROL_OWNER } from '@/modules/auth/monitorista-access';
import { getErrorMessage } from '@/lib/api';
import {
  actualizarOpcionCatalogo,
  crearOpcionCatalogo,
  eliminarOpcionCatalogo,
  listarTodosCatalogos,
  type OpcionCatalogo,
} from '@/modules/catalogos/api';

const CV_ACCENT = 'rgb(255, 225, 108)';
const ROLES_PERMITIDOS = [ROL_OWNER, 'administrador', 'lider_proyecto', 'monitorista', 'gabinete'];

const CATEGORIAS_DOSIMETRIA: { campo: string; etiqueta: string }[] = [
  { campo: 'dosimetria_jornada_laboral', etiqueta: 'Jornada laboral' },
  { campo: 'dosimetria_regimen', etiqueta: 'Régimen' },
  { campo: 'dosimetria_orejeras_marca_modelo', etiqueta: 'Orejeras: marca y modelo' },
  { campo: 'dosimetria_tapones_marca_modelo', etiqueta: 'Tapones: marca y modelo' },
  { campo: 'dosimetria_obs_epp', etiqueta: 'Observación de uso de EPP auditivo' },
  { campo: 'dosimetria_modelo_calibrador', etiqueta: 'Modelo de calibrador' },
  { campo: 'dosimetria_numero_serie_calibrador', etiqueta: 'N.º de serie de calibrador' },
  { campo: 'dosimetria_periodo_evaluacion', etiqueta: 'Periodo de evaluación' },
  { campo: 'dosimetria_estatus_operacion', etiqueta: 'Estatus de operación' },
  { campo: 'dosimetria_estrategia_muestreo', etiqueta: 'Estrategia de muestreo' },
  { campo: 'dosimetria_fuente_ruido', etiqueta: 'Fuentes de ruido' },
  { campo: 'dosimetria_estado_equipo', etiqueta: 'Estado del equipo (línea amarilla / pesado)' },
  // Sin prefijo de agente: la misma lista la usan los 7 agentes CV con este bloque.
  { campo: 'cv_control_implementado', etiqueta: 'Controles implementados (todos los agentes)' },
  // Paso previo "Condiciones ambientales" (ver CondicionesAmbientalesModal.tsx), también sin prefijo de agente.
  { campo: 'cv_condiciones_ambientales_clima', etiqueta: 'Clima (condiciones ambientales)' },
  { campo: 'dosimetria_supervisor', etiqueta: 'Supervisor (área del colaborador)' },
  // Un solo catálogo para "Supervisor de Ceneris" (paso "Condiciones
  // ambientales") y "Supervisor responsable" (pie de ficha): son el mismo rol,
  // así que comparten lista — administrar uno actualiza el otro.
  { campo: 'dosimetria_supervisor_responsable', etiqueta: 'Supervisor de Ceneris / Supervisor responsable' },
  { campo: 'dosimetria_responsable_revision', etiqueta: 'Responsable de la revisión' },
];

const inputCls =
  'rounded-xl bg-[var(--lg-surface-container)] border border-[var(--lg-overlay-border)] px-4 h-11 text-sm text-[var(--lg-on-surface)] outline-none focus:border-[rgba(255,225,108,0.6)] transition-colors';

export default function CatalogosCerroVerdePage() {
  const { usuario } = useAuth();
  const rolNombre = usuario?.rol?.nombre ?? '';
  const puedeGestionar = ROLES_PERMITIDOS.includes(rolNombre);

  const [opciones, setOpciones] = useState<OpcionCatalogo[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [campoActivo, setCampoActivo] = useState(CATEGORIAS_DOSIMETRIA[0].campo);

  const [nuevoValor, setNuevoValor] = useState('');
  const [guardandoNuevo, setGuardandoNuevo] = useState(false);
  const [editandoId, setEditandoId] = useState<string | null>(null);
  const [valorEditado, setValorEditado] = useState('');
  const [guardandoId, setGuardandoId] = useState<string | null>(null);
  const [eliminandoId, setEliminandoId] = useState<string | null>(null);

  useEffect(() => {
    let activo = true;
    void (async () => {
      if (usuario && !puedeGestionar) {
        if (activo) setCargando(false);
        return;
      }
      setCargando(true);
      setError(null);
      try {
        const data = await listarTodosCatalogos();
        if (!activo) return;
        setOpciones(data);
      } catch (e) {
        if (!activo) return;
        setError(getErrorMessage(e, 'No se pudieron cargar los catálogos.'));
      } finally {
        if (activo) setCargando(false);
      }
    })();
    return () => {
      activo = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [usuario?.rol?.nombre]);

  const itemsCampoActivo = useMemo(
    () =>
      opciones
        .filter((o) => o.campo === campoActivo)
        .sort((a, b) => a.orden - b.orden || a.valor.localeCompare(b.valor)),
    [opciones, campoActivo],
  );

  const categoriaActiva = CATEGORIAS_DOSIMETRIA.find((c) => c.campo === campoActivo);

  const agregar = async () => {
    const valor = nuevoValor.trim();
    if (!valor) return;
    setGuardandoNuevo(true);
    setError(null);
    try {
      const creado = await crearOpcionCatalogo(campoActivo, valor);
      setOpciones((prev) => [...prev, creado]);
      setNuevoValor('');
    } catch (e) {
      setError(getErrorMessage(e, 'No se pudo agregar la opción.'));
    } finally {
      setGuardandoNuevo(false);
    }
  };

  const iniciarEdicion = (o: OpcionCatalogo) => {
    setEditandoId(o.id);
    setValorEditado(o.valor);
  };

  const guardarEdicion = async (id: string) => {
    const valor = valorEditado.trim();
    if (!valor) return;
    setGuardandoId(id);
    setError(null);
    try {
      const actualizado = await actualizarOpcionCatalogo(id, { valor });
      setOpciones((prev) => prev.map((o) => (o.id === id ? actualizado : o)));
      setEditandoId(null);
    } catch (e) {
      setError(getErrorMessage(e, 'No se pudo actualizar la opción.'));
    } finally {
      setGuardandoId(null);
    }
  };

  const eliminar = async (o: OpcionCatalogo) => {
    if (!window.confirm(`¿Eliminar "${o.valor}"? Dejará de aparecer en el formulario.`)) return;
    setEliminandoId(o.id);
    setError(null);
    try {
      await eliminarOpcionCatalogo(o.id);
      setOpciones((prev) => prev.filter((x) => x.id !== o.id));
    } catch (e) {
      setError(getErrorMessage(e, 'No se pudo eliminar la opción.'));
    } finally {
      setEliminandoId(null);
    }
  };

  if (usuario && !puedeGestionar) {
    return (
      <div className="mx-auto w-full max-w-4xl">
        <div className="rounded-xl border border-dashed border-[var(--lg-overlay-border-strong)] bg-[var(--lg-overlay-soft)] px-4 py-3 text-sm text-[var(--lg-on-surface-variant)]">
          No tienes permisos para administrar los catálogos.
        </div>
      </div>
    );
  }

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
          <IconListDetails size={26} />
        </div>
        <div>
          <h1 className="text-2xl md:text-3xl font-semibold text-[var(--lg-on-surface)] leading-tight">
            Catálogos
          </h1>
          <p className="text-sm text-[var(--lg-on-surface-variant)] mt-1">
            Administra las opciones de los campos de selección de la ficha de Dosimetría.
          </p>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-400/40 bg-red-400/10 px-4 py-3 text-sm text-red-300">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-[280px_1fr] gap-6">
        <section className="glass-card rounded-2xl p-4 flex flex-col gap-1 h-fit">
          {CATEGORIAS_DOSIMETRIA.map((c) => {
            const activo = c.campo === campoActivo;
            const total = opciones.filter((o) => o.campo === c.campo).length;
            return (
              <button
                key={c.campo}
                type="button"
                onClick={() => setCampoActivo(c.campo)}
                className="flex items-center justify-between gap-2 rounded-xl px-3.5 py-2.5 text-left text-[13px] font-medium transition-colors"
                style={
                  activo
                    ? { background: 'rgba(255, 225, 108, 0.12)', color: CV_ACCENT }
                    : { color: 'var(--lg-on-surface-variant)' }
                }
              >
                <span>{c.etiqueta}</span>
                <span
                  className="shrink-0 rounded-full px-2 py-0.5 text-[11px]"
                  style={{ background: 'var(--lg-overlay-soft)', color: 'var(--lg-on-surface-variant)' }}
                >
                  {total}
                </span>
              </button>
            );
          })}
        </section>

        <section className="glass-card rounded-2xl p-6">
          <label className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--lg-on-surface-variant)] mb-4">
            {categoriaActiva?.etiqueta}
          </label>

          <div className="flex items-center gap-2 mb-5">
            <input
              type="text"
              value={nuevoValor}
              onChange={(e) => setNuevoValor(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void agregar();
              }}
              placeholder="Nueva opción..."
              className={`flex-1 ${inputCls}`}
            />
            <button
              type="button"
              onClick={() => void agregar()}
              disabled={guardandoNuevo || !nuevoValor.trim()}
              className="shrink-0 inline-flex items-center gap-1.5 rounded-xl px-4 h-11 text-sm font-semibold text-black transition-opacity disabled:opacity-50"
              style={{ background: CV_ACCENT }}
            >
              <IconPlus size={16} />
              Añadir
            </button>
          </div>

          {cargando ? (
            <div className="flex flex-col gap-2">
              <div className="h-11 rounded-xl animate-pulse" style={{ background: 'var(--lg-skeleton)' }} />
              <div className="h-11 rounded-xl animate-pulse" style={{ background: 'var(--lg-skeleton)' }} />
              <div className="h-11 rounded-xl animate-pulse" style={{ background: 'var(--lg-skeleton)' }} />
            </div>
          ) : itemsCampoActivo.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[var(--lg-overlay-border-strong)] bg-[var(--lg-overlay-soft)] px-4 py-3 text-sm text-[var(--lg-on-surface-variant)]">
              Aún no hay opciones en este catálogo. Agrega la primera arriba.
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              {itemsCampoActivo.map((o) => (
                <div
                  key={o.id}
                  className="flex items-center gap-2 rounded-xl border border-[var(--lg-overlay-border)] px-3.5 py-2.5"
                >
                  {editandoId === o.id ? (
                    <>
                      <input
                        type="text"
                        value={valorEditado}
                        onChange={(e) => setValorEditado(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') void guardarEdicion(o.id);
                          if (e.key === 'Escape') setEditandoId(null);
                        }}
                        autoFocus
                        className={`flex-1 h-9 px-3 ${inputCls}`}
                      />
                      <button
                        type="button"
                        onClick={() => void guardarEdicion(o.id)}
                        disabled={guardandoId === o.id}
                        className="shrink-0 text-green-400 hover:text-green-300 transition-colors disabled:opacity-50"
                        aria-label="Guardar"
                        title="Guardar"
                      >
                        <IconCheck size={18} />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditandoId(null)}
                        className="shrink-0 text-[var(--lg-on-surface-variant)] hover:text-[var(--lg-on-surface)] transition-colors"
                        aria-label="Cancelar"
                        title="Cancelar"
                      >
                        <IconX size={18} />
                      </button>
                    </>
                  ) : (
                    <>
                      <span className="flex-1 text-sm text-[var(--lg-on-surface)]">{o.valor}</span>
                      <button
                        type="button"
                        onClick={() => iniciarEdicion(o)}
                        className="shrink-0 text-[var(--lg-on-surface-variant)] hover:text-[var(--lg-on-surface)] transition-colors"
                        aria-label="Editar"
                        title="Editar"
                      >
                        <IconEdit size={16} />
                      </button>
                      <button
                        type="button"
                        onClick={() => void eliminar(o)}
                        disabled={eliminandoId === o.id}
                        className="shrink-0 text-[var(--lg-on-surface-variant)] hover:text-red-400 transition-colors disabled:opacity-50"
                        aria-label="Eliminar"
                        title="Eliminar"
                      >
                        <IconTrash size={16} />
                      </button>
                    </>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
