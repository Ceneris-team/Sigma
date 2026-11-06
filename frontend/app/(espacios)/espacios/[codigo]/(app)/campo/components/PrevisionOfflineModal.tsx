'use client';

import { useEffect, useState } from 'react';
import {
  actualizarFichaPendiente,
  buscarFichaPendientePorId,
  marcarFichaParaEnvio,
  sincronizarFichaPendientePorId,
  type FirmaOfflineCapturada,
  type FotoOfflineCapturada,
} from '../campo-offline';

const ROL_LABEL: Record<string, string> = {
  trabajador_evaluado: 'Colaborador',
  monitorista: 'Monitorista',
  cliente: 'Jefe SSOMAC / Representante SM',
  soma: 'SOMA',
};

const CAMPOS_OCULTOS = new Set(['_sync', 'pendienteOffline', 'datosAgente', 'personalId']);

/** Subcampos de datosAgente que se muestran/editan de forma especial en vez
 *  de listarse genéricamente (gráficos, series e imágenes ya capturadas). */
const SUBCAMPOS_DATOS_AGENTE_ESPECIALES = new Set([
  'serieTemporal',
  'incluirGraficaPdf',
  'graficaBase64',
  'tareasMonitoreo',
  'proteccionAuditiva',
]);

const LABEL_DATOS_AGENTE: Record<string, string> = {
  respuesta: 'Respuesta',
  tasaCambio: 'Tasa de cambio',
  ponderacion: 'Ponderación',
  precalibracionDb: 'Pre-calibración dB(A)',
  postcalibracionDb: 'Post-calibración dB(A)',
  periodoEvaluacion: 'Horas de exposición',
  estrategiaMuestreo: 'Tiempo de evaluación',
  lmp: 'LMP',
  monitorista: 'Monitorista',
  serieDosimetro: 'Serie dosímetro',
  serieCalibrador: 'Serie calibrador',
  ubicacion: 'Ubicación',
  descripcionAmbiente: 'Descripción del ambiente',
};

function labelDatosAgente(campo: string): string {
  return LABEL_DATOS_AGENTE[campo] ?? campo.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase());
}

const LABEL_CAMPO: Record<string, string> = {
  fechaCampo: 'Fecha campo',
  horaInicio: 'Hora inicio',
  horaFin: 'Hora fin',
  dniEvaluado: 'DNI evaluado',
  nombreEvaluado: 'Nombre evaluado',
  puestoEvaluado: 'Puesto evaluado',
  areaEvaluado: 'Área evaluada',
  puntoMonitoreo: 'Punto de monitoreo',
  valorMin: 'Valor mín.',
  valorMax: 'Valor máx.',
  valorPico: 'Valor pico',
  valorTwa: 'Valor TWA',
  unidad: 'Unidad',
  limitePermisible: 'Límite permisible',
  superaLimite: '¿Supera límite?',
  notasCampo: 'Notas de campo',
  proyectoId: 'Proyecto',
  agenteId: 'Agente',
  vinculacionTipo: 'Vinculación',
};

function labelDe(campo: string): string {
  return LABEL_CAMPO[campo] ?? campo.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase());
}

function valorLegible(v: unknown): string {
  if (v === null || v === undefined || v === '') return '—';
  if (typeof v === 'boolean') return v ? 'Sí' : 'No';
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v);
}

function campoEsEditable(campo: string, valor: unknown): boolean {
  return typeof valor === 'string' || typeof valor === 'number';
}

const PREFIJO_DATOS_AGENTE = '__datosAgente__';

/** Valores iniciales del formulario de edición a partir de la ficha guardada. */
function camposIniciales(f: Record<string, unknown> | null): Record<string, string> {
  const iniciales: Record<string, string> = {};
  if (!f) return iniciales;
  for (const [k, v] of Object.entries(f)) {
    if (CAMPOS_OCULTOS.has(k)) continue;
    if (campoEsEditable(k, v)) iniciales[k] = String(v);
  }
  const datos = (f.datosAgente as Record<string, unknown> | undefined) ?? {};
  for (const [k, v] of Object.entries(datos)) {
    if (SUBCAMPOS_DATOS_AGENTE_ESPECIALES.has(k)) continue;
    if (campoEsEditable(k, v)) iniciales[`${PREFIJO_DATOS_AGENTE}${k}`] = String(v);
  }
  // Campos técnicos conocidos que el backend puede exigir para "generar":
  // se incluyen vacíos si faltan, para que el usuario pueda completarlos
  // aquí antes de reintentar la sincronización.
  for (const k of Object.keys(LABEL_DATOS_AGENTE)) {
    const clave = `${PREFIJO_DATOS_AGENTE}${k}`;
    if (!(clave in iniciales) && !SUBCAMPOS_DATOS_AGENTE_ESPECIALES.has(k)) {
      iniciales[clave] = '';
    }
  }
  return iniciales;
}

export function PrevisionOfflineModal({
  fichaId,
  onClose,
  onSincronizado,
}: {
  fichaId: string | null;
  onClose: () => void;
  onSincronizado: () => void;
}) {
  const [ficha, setFicha] = useState<Record<string, unknown> | null>(null);
  const [campos, setCampos] = useState<Record<string, string>>({});
  const [editando, setEditando] = useState(false);
  const [sincronizando, setSincronizando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fichaIdCargado, setFichaIdCargado] = useState<string | null>(null);
  const [cambiandoEnvio, setCambiandoEnvio] = useState(false);

  // La ficha vive cifrada en IndexedDB: se lee de forma asíncrona.
  useEffect(() => {
    if (!fichaId) return;
    let vivo = true;
    void buscarFichaPendientePorId(fichaId)
      .catch(() => null)
      .then((f) => {
        if (!vivo) return;
        setFicha(f);
        setCampos(camposIniciales(f));
        setEditando(false);
        setError(null);
        setFichaIdCargado(fichaId);
      });
    return () => {
      vivo = false;
    };
  }, [fichaId]);

  if (!fichaId) return null;
  const cargando = fichaId !== fichaIdCargado;

  const sync =
    (ficha?._sync as {
      tipoAgente?: string;
      resumen?: string;
      firmas?: FirmaOfflineCapturada[];
      fotos?: FotoOfflineCapturada[];
      envio?: 'revision' | 'lista';
      ultimoError?: string | null;
    }) ?? {};
  const envioAutomatico = sync.envio === 'lista';
  const firmas = sync.firmas ?? [];
  const fotos = sync.fotos ?? [];
  const datosAgente = (ficha?.datosAgente as Record<string, unknown>) ?? {};
  const serieTemporal = Array.isArray(datosAgente.serieTemporal)
    ? (datosAgente.serieTemporal as { minuto: number; nivel: number }[])
    : [];
  const incluirGraficaPdf = datosAgente.incluirGraficaPdf === true;
  const graficaBase64 = typeof datosAgente.graficaBase64 === 'string' ? datosAgente.graficaBase64 : null;

  const handleToggleIncluirGrafica = async (checked: boolean) => {
    if (!ficha) return;
    const nuevoDatosAgente = { ...datosAgente, incluirGraficaPdf: checked };
    const ok = await actualizarFichaPendiente(fichaId, { datosAgente: nuevoDatosAgente });
    if (ok) setFicha({ ...ficha, datosAgente: nuevoDatosAgente });
  };

  const handleCambiarEnvio = async () => {
    if (!ficha) return;
    setCambiandoEnvio(true);
    setError(null);
    const ok = await marcarFichaParaEnvio(fichaId, !envioAutomatico);
    setCambiandoEnvio(false);
    if (!ok) {
      setError('No se pudo actualizar la ficha en este dispositivo.');
      return;
    }
    setFicha({ ...ficha, _sync: { ...sync, envio: envioAutomatico ? 'revision' : 'lista' } });
  };

  const handleGuardarEdicion = async () => {
    if (!ficha) return;
    const cambios: Record<string, unknown> = {};
    const cambiosDatosAgente: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(campos)) {
      if (k.startsWith(PREFIJO_DATOS_AGENTE)) {
        const campo = k.slice(PREFIJO_DATOS_AGENTE.length);
        const original = datosAgente[campo];
        const pareceNumero = v.trim() !== '' && !Number.isNaN(Number(v));
        const debeSerNumero = typeof original === 'number' || (original === undefined && pareceNumero);
        cambiosDatosAgente[campo] = debeSerNumero ? Number(v) : v;
      } else {
        const original = ficha[k];
        cambios[k] = typeof original === 'number' ? Number(v) : v;
      }
    }
    if (Object.keys(cambiosDatosAgente).length > 0) {
      cambios.datosAgente = { ...datosAgente, ...cambiosDatosAgente };
    }
    const ok = await actualizarFichaPendiente(fichaId, cambios);
    if (!ok) {
      setError('No se pudieron guardar los cambios en este dispositivo.');
      return;
    }
    setFicha({ ...ficha, ...cambios });
    setEditando(false);
  };

  const handleSincronizar = async () => {
    setSincronizando(true);
    setError(null);
    const res = await sincronizarFichaPendientePorId(fichaId);
    setSincronizando(false);
    if (!res.ok) {
      setError(res.error ?? 'No se pudo sincronizar la ficha.');
      return;
    }
    onSincronizado();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
      <div className="bg-white dark:bg-[#0e1c2f] rounded-2xl max-w-3xl w-full max-h-[90vh] overflow-y-auto p-6 shadow-xl">
        <div className="flex items-start justify-between gap-3 mb-4">
          <div>
            <h2 className="text-lg font-bold text-[#0B2341] dark:text-white">
              {sync.tipoAgente ?? 'Ficha de campo'} — pendiente de sincronizar
            </h2>
            {sync.resumen && (
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">{sync.resumen}</p>
            )}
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

        {cargando ? (
          <p className="text-sm text-gray-500 py-8 text-center">Cargando ficha…</p>
        ) : !ficha ? (
          <p className="text-sm text-gray-500 py-8 text-center">
            Esta ficha ya no está pendiente en este dispositivo.
          </p>
        ) : (
          <>
            <section className="mb-5">
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-sm font-bold text-gray-700 dark:text-gray-300">Campos llenados</h3>
                {!editando && (
                  <button
                    type="button"
                    onClick={() => setEditando(true)}
                    className="text-xs font-medium px-3 py-1.5 rounded-full border border-gray-200 dark:border-white/10 text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-white/5"
                  >
                    ✎ Editar
                  </button>
                )}
              </div>

              {!editando ? (
                <div className="grid grid-cols-2 gap-3 text-sm">
                  {Object.entries(ficha)
                    .filter(([k]) => !CAMPOS_OCULTOS.has(k))
                    .map(([k, v]) => (
                      <div key={k}>
                        <p className="text-[10px] text-gray-400">{labelDe(k)}</p>
                        <p className="text-gray-800 dark:text-gray-200 break-words">{valorLegible(v)}</p>
                      </div>
                    ))}
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3 text-sm">
                  {Object.entries(campos)
                    .filter(([k]) => !k.startsWith(PREFIJO_DATOS_AGENTE))
                    .map(([k, v]) => (
                      <label key={k} className="block text-xs text-gray-500 dark:text-gray-400">
                        {labelDe(k)}
                        <input
                          type="text"
                          value={v}
                          onChange={(e) => setCampos({ ...campos, [k]: e.target.value })}
                          className="mt-1 w-full border border-gray-300 dark:border-white/10 rounded-lg px-3 py-2 text-sm bg-white dark:bg-slate-900/50 text-gray-800 dark:text-white"
                        />
                      </label>
                    ))}
                  <div className="col-span-2 flex gap-2 justify-end pt-1">
                    <button
                      type="button"
                      onClick={() => setEditando(false)}
                      className="text-xs font-medium px-3 py-1.5 rounded-full border border-gray-200 dark:border-white/10 text-gray-600 dark:text-gray-300"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleGuardarEdicion()}
                      className="text-xs font-semibold px-3 py-1.5 rounded-full bg-blue-600 text-white"
                    >
                      Guardar cambios
                    </button>
                  </div>
                </div>
              )}
            </section>

            {Object.keys(datosAgente).length > 0 && (
              <section className="mb-5">
                <h3 className="text-sm font-bold text-gray-700 dark:text-gray-300 mb-2">Datos técnicos del agente</h3>
                {!editando ? (
                  <div className="grid grid-cols-2 gap-3 text-sm">
                    {Object.entries(datosAgente)
                      .filter(([k, v]) => !SUBCAMPOS_DATOS_AGENTE_ESPECIALES.has(k) && typeof v !== 'object')
                      .map(([k, v]) => (
                        <div key={k}>
                          <p className="text-[10px] text-gray-400">{labelDatosAgente(k)}</p>
                          <p className="text-gray-800 dark:text-gray-200 break-words">{valorLegible(v)}</p>
                        </div>
                      ))}
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-3 text-sm">
                    {Object.entries(campos)
                      .filter(([k]) => k.startsWith(PREFIJO_DATOS_AGENTE))
                      .map(([k, v]) => (
                        <label key={k} className="block text-xs text-gray-500 dark:text-gray-400">
                          {labelDatosAgente(k.slice(PREFIJO_DATOS_AGENTE.length))}
                          <input
                            type="text"
                            value={v}
                            onChange={(e) => setCampos({ ...campos, [k]: e.target.value })}
                            className="mt-1 w-full border border-gray-300 dark:border-white/10 rounded-lg px-3 py-2 text-sm bg-white dark:bg-slate-900/50 text-gray-800 dark:text-white"
                          />
                        </label>
                      ))}
                  </div>
                )}
              </section>
            )}

            {(serieTemporal.length > 0 || graficaBase64) && (
              <section className="mb-5">
                <div className="flex items-center justify-between mb-2">
                  <h3 className="text-sm font-bold text-gray-700 dark:text-gray-300">Gráfico de evolución temporal</h3>
                  <label className="flex items-center gap-2 text-xs text-gray-600 dark:text-gray-400">
                    <input
                      type="checkbox"
                      checked={incluirGraficaPdf}
                      onChange={(e) => void handleToggleIncluirGrafica(e.target.checked)}
                    />
                    Incluir en el PDF
                  </label>
                </div>
                {graficaBase64 ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={graficaBase64}
                    alt="Gráfico generado"
                    className="max-h-56 mx-auto border border-gray-200 rounded bg-white object-contain"
                  />
                ) : (
                  <SparklineSerie serie={serieTemporal} />
                )}
              </section>
            )}

            {fotos.length > 0 && (
              <section className="mb-5">
                <h3 className="text-sm font-bold text-gray-700 dark:text-gray-300 mb-2">Imágenes adjuntas</h3>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {fotos.map((f, idx) => (
                    <div
                      key={`${f.nombre}-${idx}`}
                      className="rounded-xl border border-gray-200 dark:border-white/10 bg-gray-50 dark:bg-white/5 p-2"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={f.base64}
                        alt={f.nombre}
                        className="w-full h-28 object-cover rounded"
                      />
                      <p className="text-[10px] text-gray-500 mt-1 truncate">{f.nombre}</p>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {firmas.length > 0 && (
              <section className="mb-5">
                <h3 className="text-sm font-bold text-gray-700 dark:text-gray-300 mb-2">Firmas capturadas</h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {firmas.map((f, idx) => (
                    <div
                      key={`${f.rolFirmante}-${idx}`}
                      className="rounded-xl border border-green-200 dark:border-green-700/40 bg-green-50/40 dark:bg-green-900/10 p-3"
                    >
                      <p className="text-xs font-semibold text-green-800 dark:text-green-400 mb-1">
                        {ROL_LABEL[f.rolFirmante] ?? f.rolFirmante}
                      </p>
                      {f.imagenBase64 ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={f.imagenBase64}
                          alt={`Firma ${f.rolFirmante}`}
                          className="max-h-24 mx-auto border border-gray-200 rounded bg-white object-contain"
                        />
                      ) : (
                        <p className="text-[11px] text-gray-400">Sin imagen</p>
                      )}
                      <p className="text-[10px] text-gray-500 mt-1">{f.nombreFirmante ?? '—'}</p>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {!editando && (
              <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-gray-100 dark:border-white/10">
                <button
                  type="button"
                  disabled={cambiandoEnvio}
                  onClick={() => void handleCambiarEnvio()}
                  title={
                    envioAutomatico
                      ? 'Dejará de subirse sola: tendrá que sincronizarla a mano.'
                      : 'Se subirá sola en cuanto vuelva la conexión, desde cualquier pantalla.'
                  }
                  className="mr-auto text-xs font-semibold px-4 py-2 rounded-full border border-sky-300 text-sky-700 dark:border-sky-700/60 dark:text-sky-300 disabled:opacity-50"
                >
                  {envioAutomatico ? '↺ Volver a revisión' : '✓ Ya la revisé: enviar sola'}
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="text-xs font-medium px-4 py-2 rounded-full border border-gray-200 dark:border-white/10 text-gray-600 dark:text-gray-300"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={sincronizando}
                  onClick={() => void handleSincronizar()}
                  className="text-xs font-semibold px-4 py-2 rounded-full bg-blue-600 text-white disabled:opacity-50"
                >
                  {sincronizando ? 'Sincronizando…' : '⇪ Sincronizar'}
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function SparklineSerie({ serie }: { serie: { minuto: number; nivel: number }[] }) {
  if (serie.length < 2) return <p className="text-[11px] text-gray-400">Sin suficientes puntos para graficar.</p>;
  const w = 600;
  const h = 140;
  const pad = 8;
  const niveles = serie.map((p) => p.nivel);
  const min = Math.min(...niveles);
  const max = Math.max(...niveles);
  const rango = max - min || 1;
  const puntos = serie
    .map((p, i) => {
      const x = pad + (i / (serie.length - 1)) * (w - pad * 2);
      const y = h - pad - ((p.nivel - min) / rango) * (h - pad * 2);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-36 bg-gray-50 dark:bg-white/5 rounded border border-gray-200 dark:border-white/10">
      <polyline points={puntos} fill="none" stroke="#2563eb" strokeWidth={2} />
    </svg>
  );
}
