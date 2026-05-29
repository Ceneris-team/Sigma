'use client';

import { useEffect, useMemo, useState, useCallback } from 'react';
import Link from 'next/link';
import { apiFetch, ApiError } from '@/lib/api';

interface FichaResumen {
  id: string;
  fechaCampo: string;
  nombreEvaluado: string;
  dniEvaluado: string;
  equipoId: string;
  numeroSerie?: string | null;
  agenteId: string;
}

type PlantillaPrueba = { href: string; label: string; escenario: string };

const PLANTILLAS_POR_SERIE: Record<string, PlantillaPrueba[]> = {
  'CA-2025-01': [
    {
      escenario: 'Extracción OK (bajo límite)',
      href: '/samples/datos-equipo-prueba.csv',
      label: 'datos-equipo-prueba.csv',
    },
    {
      escenario: 'Prueba con alerta de límite (TWA 89.3)',
      href: '/samples/datos-equipo-prueba-alerta-limite.csv',
      label: 'datos-equipo-prueba-alerta-limite.csv',
    },
  ],
  'SN-2025': [
    {
      escenario: 'Extracción OK (bajo límite)',
      href: '/samples/datos-equipo-prueba-SN-2025.csv',
      label: 'datos-equipo-prueba-SN-2025.csv',
    },
    {
      escenario: 'Prueba con alerta de límite (TWA 88.7)',
      href: '/samples/datos-equipo-prueba-alerta-limite-SN-2025.csv',
      label: 'datos-equipo-prueba-alerta-limite-SN-2025.csv',
    },
  ],
};

interface ValoresExtraidos {
  min: number | null;
  max: number | null;
  pico: number | null;
  twa: number | null;
  unidad: string;
  limitePermisible: number | null;
  superaLimite: boolean;
}

interface ArchivoEquipo {
  id: string;
  archivoUrl: string;
  archivoNombre: string;
  formato: string | null;
  extraccionOk: boolean;
  valorMinExtraido: string | null;
  valorMaxExtraido: string | null;
  valorTwaExtraido: string | null;
  graficaUrl: string | null;
  alertaLimite: boolean;
  errorExtraccion: string | null;
  createdAt: string;
  valoresExtraidos?: ValoresExtraidos;
  mensaje?: string;
}

interface SustentoFicha {
  ficha: {
    nombreEvaluado: string;
    dniEvaluado: string;
    fechaCampo: string;
    valorTwa: string | null;
    valorMax: string | null;
    valorMin: string | null;
    valorPico: string | null;
    unidad: string;
    limitePermisible: string | null;
    superaLimite: boolean;
    proyectoNombre: string | null;
    proyectoCodigo: string | null;
    agenteNombre: string | null;
  };
  equipo: {
    numeroSerie: string;
    marca: string | null;
    nombreModelo: string | null;
    estadoCalibracion: string;
    fechaProximaCalibracion: string | null;
  } | null;
  certificadoVigente: {
    numeroCertificado: string;
    laboratorio: string;
    fechaEmision: string;
    fechaVencimiento: string;
    archivoPdfUrl: string;
    archivoPdfNombre: string | null;
  } | null;
  certificadoMensaje: string | null;
  archivosEquipo: ArchivoEquipo[];
  resumenCliente: {
    resultadoPrincipal: string | null;
    unidad: string;
    superaLimite: boolean;
    numeroSerieEquipo: string | null;
    certificadoNumero: string | null;
    certificadoVigenteHasta: string | null;
  };
  eficienciaGabinete: {
    explicacion: string;
    tieneValoresExtraidos: boolean;
    valoresAutomatizadosEnFicha: {
      valorMin: string | null;
      valorMax: string | null;
      valorPico: string | null;
      valorTwa: string | null;
      limitePermisible: string | null;
      superaLimite: boolean;
      unidad: string;
    };
    informeAutomaticoDisponible: boolean;
    informesProyecto: { id: string; titulo: string; estado: string }[];
  };
}

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

function recargarArchivos(fichaId: string) {
  return apiFetch<ArchivoEquipo[]>(`/monitoreo/fichas/${fichaId}/archivos-equipo`);
}

export default function CargaDataEquipoPage() {
  const [fichas, setFichas] = useState<FichaResumen[]>([]);
  const [fichaId, setFichaId] = useState('');
  const [archivo, setArchivo] = useState<File | null>(null);
  const [archivos, setArchivos] = useState<ArchivoEquipo[]>([]);
  const [archivoDetalle, setArchivoDetalle] = useState<ArchivoEquipo | null>(null);
  const [loading, setLoading] = useState(false);
  const [procesandoId, setProcesandoId] = useState<string | null>(null);
  const [loadingFichas, setLoadingFichas] = useState(true);
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sustento, setSustento] = useState<SustentoFicha | null>(null);
  const [loadingSustento, setLoadingSustento] = useState(false);

  useEffect(() => {
    let mounted = true;
    apiFetch<FichaResumen[]>('/monitoreo/fichas')
      .then((rows) => {
        if (!mounted) return;
        setFichas(rows);
      })
      .catch(() => {
        if (!mounted) return;
        setError('No se pudo cargar la lista de fichas.');
      })
      .finally(() => {
        if (!mounted) return;
        setLoadingFichas(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  const cargarListaArchivos = useCallback(async (id: string) => {
    const lista = await recargarArchivos(id);
    setArchivos(lista);
    return lista;
  }, []);

  const cargarSustento = useCallback(async (id: string) => {
    setLoadingSustento(true);
    try {
      const data = await apiFetch<SustentoFicha>(`/monitoreo/fichas/${id}/sustento`);
      setSustento(data);
    } catch {
      setSustento(null);
    } finally {
      setLoadingSustento(false);
    }
  }, []);

  const handleFichaChange = (id: string) => {
    setFichaId(id);
    setArchivoDetalle(null);
    if (!id) {
      setArchivos([]);
      setSustento(null);
      return;
    }
    void cargarListaArchivos(id).catch(() => setError('No se pudo cargar los archivos de la ficha.'));
    void cargarSustento(id);
  };

  const fichaSeleccionada = useMemo(
    () => fichas.find((f) => f.id === fichaId) ?? null,
    [fichas, fichaId],
  );

  const subirArchivo = async () => {
    setMensaje(null);
    setError(null);
    setArchivoDetalle(null);
    if (!fichaId) {
      setError('Selecciona una ficha digital antes de subir el archivo.');
      return;
    }
    if (!archivo) {
      setError('Selecciona un archivo para continuar.');
      return;
    }

    const form = new FormData();
    form.append('archivo', archivo);

    setLoading(true);
    try {
      const resultado = await apiFetch<ArchivoEquipo>(`/monitoreo/fichas/${fichaId}/archivos-equipo`, {
        method: 'POST',
        body: form,
        isFormData: true,
      });
      const lista = await cargarListaArchivos(fichaId);
      await cargarSustento(fichaId);
      const actual = lista.find((a) => a.id === resultado.id) ?? resultado;
      setArchivoDetalle(actual);
      setMensaje(
        resultado.mensaje ??
          (resultado.extraccionOk
            ? 'Archivo cargado, extraído y vinculado correctamente.'
            : 'Archivo cargado y vinculado. Procesa el archivo si la extracción no se completó.'),
      );
      setArchivo(null);
      const input = document.getElementById('archivo_data_equipo') as HTMLInputElement | null;
      if (input) input.value = '';
    } catch (e) {
      const msg = e instanceof ApiError ? e.message : 'Error al subir archivo';
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  const procesarArchivo = async (archivoId: string) => {
    if (!fichaId) return;
    setProcesandoId(archivoId);
    setMensaje(null);
    setError(null);
    try {
      const resultado = await apiFetch<ArchivoEquipo>(
        `/monitoreo/fichas/${fichaId}/archivos-equipo/${archivoId}/procesar`,
        { method: 'POST' },
      );
      await cargarListaArchivos(fichaId);
      await cargarSustento(fichaId);
      setArchivoDetalle(resultado);
      setMensaje(resultado.mensaje ?? 'Extracción completada.');
    } catch (e) {
      const msg = e instanceof ApiError ? e.message : 'Error al procesar archivo';
      setError(msg);
      await cargarListaArchivos(fichaId).catch(() => undefined);
    } finally {
      setProcesandoId(null);
    }
  };

  const detalle = archivoDetalle ?? archivos.find((a) => a.extraccionOk && a.graficaUrl) ?? null;

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-gray-800 dark:text-white">Carga de data de equipo</h1>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            Sube el archivo, extracción automática de parámetros y gráfica de exposición.
          </p>
        </div>
        <Link
          href="/campo"
          className="px-3 py-2 rounded-lg border border-gray-300 dark:border-white/15 text-sm text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-white/5"
        >
          Volver a Fichas de campo
        </Link>
      </div>

      <div className="bg-white dark:bg-[#0e1c2f] border border-gray-200 dark:border-white/10 rounded-2xl p-6 space-y-5">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div>
            <label className="text-xs text-gray-500 dark:text-gray-400 mb-1 block">Ficha digital</label>
            <select
              value={fichaId}
              onChange={(e) => handleFichaChange(e.target.value)}
              className="w-full border border-gray-300 dark:border-white/10 rounded-xl px-4 py-3 text-sm bg-white dark:bg-slate-900/50 text-gray-800 dark:text-white"
              disabled={loadingFichas}
            >
              <option value="">— Seleccionar ficha —</option>
              {fichas.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.fechaCampo} · {f.nombreEvaluado} ({f.dniEvaluado})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="text-xs text-gray-500 dark:text-gray-400 mb-1 block">Archivo de descarga del equipo</label>
            <input
              id="archivo_data_equipo"
              type="file"
              onChange={(e) => setArchivo(e.target.files?.[0] ?? null)}
              className="w-full border border-gray-300 dark:border-white/10 rounded-xl px-4 py-2.5 text-sm bg-white dark:bg-slate-900/50 text-gray-800 dark:text-white"
              accept=".csv,.txt,.xls,.xlsx,.xml,.json,.zip,.dat"
            />
            <p className="text-[11px] text-gray-400 mt-1">
              CSV, TXT o XLSX. La fila <span className="font-mono">Device_Serial</span> debe coincidir con el N°
              serie de la ficha.
            </p>
          </div>
        </div>

        {fichaSeleccionada && (
          <div className="text-xs px-3 py-2 rounded-lg bg-blue-50 dark:bg-blue-900/20 border border-blue-100 dark:border-blue-800/40 text-blue-700 dark:text-blue-300 space-y-1">
            <p>
              Ficha: <span className="font-semibold">{fichaSeleccionada.nombreEvaluado}</span> · N° serie esperado
              en archivo:{' '}
              <span className="font-mono font-semibold">
                {fichaSeleccionada.numeroSerie ?? '— sin equipo vinculado —'}
              </span>
            </p>
            {fichaSeleccionada.numeroSerie && PLANTILLAS_POR_SERIE[fichaSeleccionada.numeroSerie] && (
              <ul className="list-disc list-inside space-y-0.5">
                {PLANTILLAS_POR_SERIE[fichaSeleccionada.numeroSerie].map((p) => (
                  <li key={p.href}>
                    <span className="opacity-90">{p.escenario}:</span>{' '}
                    <a href={p.href} download className="underline font-medium">
                      {p.label}
                    </a>
                  </li>
                ))}
              </ul>
            )}
            {fichaSeleccionada.numeroSerie && !PLANTILLAS_POR_SERIE[fichaSeleccionada.numeroSerie] && (
              <p className="opacity-90">
                En el CSV use <span className="font-mono">Device_Serial,{fichaSeleccionada.numeroSerie}</span>
              </p>
            )}
            <p className="opacity-90 pt-1 border-t border-blue-200/60 dark:border-blue-700/40 mt-1">
              Tras subir, use <span className="font-semibold">Descargar original</span> en la tabla para obtener el
              archivo del equipo como evidencia.
            </p>
          </div>
        )}

        {mensaje && (
          <div className="text-sm px-3 py-2 rounded-lg bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800/40 text-green-700 dark:text-green-300">
            {mensaje}
          </div>
        )}

        {error && (
          <div className="text-sm px-3 py-2 rounded-lg bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800/40 text-red-700 dark:text-red-300">
            {error}
          </div>
        )}

        <button
          type="button"
          onClick={() => void subirArchivo()}
          disabled={loading || loadingFichas}
          className="px-4 py-3 rounded-xl bg-gradient-to-r from-blue-600 to-cyan-500 text-white text-sm font-semibold disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {loading ? 'Subiendo y procesando...' : 'Cargar, vincular y extraer'}
        </button>
      </div>

      {fichaId && (
        <div className="bg-white dark:bg-[#0e1c2f] border border-gray-200 dark:border-white/10 rounded-2xl p-6 space-y-4">
          <h2 className="text-sm font-semibold text-gray-800 dark:text-white">Resumen de medición y sustento</h2>
          {loadingSustento && (
            <p className="text-sm text-gray-500 dark:text-gray-400">Cargando resumen…</p>
          )}
          {!loadingSustento && sustento && (
            <>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
                <div className="rounded-xl border border-gray-200 dark:border-white/10 p-4 space-y-2">
                  <p className="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
                    Resultado de medición
                  </p>
                  <p className="text-2xl font-bold text-gray-900 dark:text-white">
                    {sustento.resumenCliente.resultadoPrincipal ?? '—'}{' '}
                    <span className="text-base font-normal">{sustento.resumenCliente.unidad}</span>
                  </p>
                  <p className="text-gray-600 dark:text-gray-300">
                    Min {sustento.ficha.valorMin ?? '—'} · Max {sustento.ficha.valorMax ?? '—'} · Pico{' '}
                    {sustento.ficha.valorPico ?? '—'} · Límite {sustento.ficha.limitePermisible ?? '—'}
                  </p>
                  {sustento.resumenCliente.superaLimite && (
                    <p className="text-amber-600 dark:text-amber-400 text-xs font-medium">
                      Supera límite — requiere revisión de gabinete
                    </p>
                  )}
                  <p className="text-xs text-gray-500">
                    {sustento.ficha.proyectoCodigo ?? ''} {sustento.ficha.proyectoNombre} ·{' '}
                    {sustento.ficha.agenteNombre}
                  </p>
                </div>
                <div className="rounded-xl border border-gray-200 dark:border-white/10 p-4 space-y-2">
                  <p className="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
                    Equipo y certificado de calibración
                  </p>
                  {sustento.equipo ? (
                    <p className="text-gray-800 dark:text-white">
                      Serie <span className="font-mono font-semibold">{sustento.equipo.numeroSerie}</span>
                      {sustento.equipo.marca ? ` · ${sustento.equipo.marca}` : ''}
                      {sustento.equipo.nombreModelo ? ` ${sustento.equipo.nombreModelo}` : ''}
                    </p>
                  ) : (
                    <p className="text-gray-500">Sin equipo vinculado</p>
                  )}
                  {sustento.certificadoVigente ? (
                    <div className="space-y-1">
                      <p className="text-gray-700 dark:text-gray-200">
                        Cert. <span className="font-semibold">{sustento.certificadoVigente.numeroCertificado}</span>{' '}
                        · {sustento.certificadoVigente.laboratorio}
                      </p>
                      <p className="text-xs text-gray-500">
                        Vigente hasta {sustento.certificadoVigente.fechaVencimiento}
                      </p>
                      <a
                        href={`${API_URL}${sustento.certificadoVigente.archivoPdfUrl}`}
                        target="_blank"
                        rel="noreferrer"
                        className="text-blue-600 dark:text-cyan-400 text-sm hover:underline"
                      >
                        Descargar certificado PDF
                      </a>
                    </div>
                  ) : (
                    <p className="text-amber-700 dark:text-amber-400 text-xs">{sustento.certificadoMensaje}</p>
                  )}
                </div>
              </div>
              {sustento.archivosEquipo.length > 0 && (
                <p className="text-xs text-gray-500">
                  {sustento.archivosEquipo.length} archivo(s) vinculado(s). Use &quot;Descargar original&quot; en la
                  tabla para la evidencia del equipo.
                </p>
              )}
            </>
          )}
        </div>
      )}

      {detalle?.extraccionOk && (
        <div className="bg-white dark:bg-[#0e1c2f] border border-gray-200 dark:border-white/10 rounded-2xl p-6 space-y-4">
          <h2 className="text-sm font-semibold text-gray-800 dark:text-white">Resultados extraídos</h2>
          {detalle.errorExtraccion && (
            <div className="text-sm px-3 py-2 rounded-lg bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-700/40 text-amber-800 dark:text-amber-300">
              <p className="font-medium">Trazabilidad</p>
              <p className="mt-0.5">{detalle.errorExtraccion}</p>
              <p className="mt-1 text-xs opacity-90">
                Los datos se extrajeron igual. Si el archivo es correcto, ignore esta nota o corrija Device_Serial en el CSV.
              </p>
            </div>
          )}
          {detalle.alertaLimite && (
            <div className="text-sm px-3 py-2 rounded-lg bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800/40 text-red-700 dark:text-red-300">
              <p className="font-medium">Límite permisible superado</p>
              <p className="mt-0.5">
                TWA {detalle.valorTwaExtraido} supera el límite configurado. Requiere revisión del analista de gabinete.
              </p>
            </div>
          )}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
            <div className="rounded-lg bg-gray-50 dark:bg-white/5 p-3">
              <p className="text-gray-500 dark:text-gray-400 text-xs">Mínimo</p>
              <p className="font-semibold text-gray-800 dark:text-white">{detalle.valorMinExtraido ?? '—'}</p>
            </div>
            <div className="rounded-lg bg-gray-50 dark:bg-white/5 p-3">
              <p className="text-gray-500 dark:text-gray-400 text-xs">Máximo</p>
              <p className="font-semibold text-gray-800 dark:text-white">{detalle.valorMaxExtraido ?? '—'}</p>
            </div>
            <div className="rounded-lg bg-gray-50 dark:bg-white/5 p-3">
              <p className="text-gray-500 dark:text-gray-400 text-xs">TWA</p>
              <p className="font-semibold text-gray-800 dark:text-white">{detalle.valorTwaExtraido ?? '—'}</p>
            </div>
            <div className="rounded-lg bg-gray-50 dark:bg-white/5 p-3">
              <p className="text-gray-500 dark:text-gray-400 text-xs">Estado</p>
              <p className={`font-semibold ${detalle.alertaLimite ? 'text-amber-600' : 'text-green-600'}`}>
                {detalle.alertaLimite ? 'Revisar' : 'OK'}
              </p>
            </div>
          </div>
          {detalle.graficaUrl && (
            <div>
              <p className="text-xs text-gray-500 dark:text-gray-400 mb-2">Gráfica de niveles de exposición</p>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={`${API_URL}${detalle.graficaUrl}`}
                alt="Gráfica de exposición"
                className="w-full rounded-xl border border-gray-200 dark:border-white/10"
              />
            </div>
          )}
        </div>
      )}

      <div className="bg-white dark:bg-[#0e1c2f] border border-gray-200 dark:border-white/10 rounded-2xl p-6">
        <h2 className="text-sm font-semibold text-gray-800 dark:text-white mb-3">Archivos vinculados</h2>
        {!fichaId ? (
          <p className="text-sm text-gray-500 dark:text-gray-400">Selecciona una ficha para ver sus archivos.</p>
        ) : archivos.length === 0 ? (
          <p className="text-sm text-gray-500 dark:text-gray-400">Aún no hay archivos vinculados para esta ficha.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead>
                <tr className="text-left text-gray-500 dark:text-gray-400 border-b border-gray-200 dark:border-white/10">
                  <th className="py-2 pr-3">Archivo</th>
                  <th className="py-2 pr-3">Extracción</th>
                  <th className="py-2 pr-3">Alerta</th>
                  <th className="py-2 pr-3">Fecha</th>
                  <th className="py-2">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {archivos.map((a) => (
                  <tr key={a.id} className="border-b border-gray-100 dark:border-white/5">
                    <td className="py-2 pr-3 text-gray-700 dark:text-gray-200">{a.archivoNombre}</td>
                    <td className="py-2 pr-3">
                      {a.extraccionOk ? (
                        <span
                          className={a.errorExtraccion ? 'text-amber-600 dark:text-amber-400' : 'text-green-600 dark:text-green-400'}
                          title={a.errorExtraccion ?? undefined}
                        >
                          {a.errorExtraccion ? 'OK*' : 'OK'}
                        </span>
                      ) : a.errorExtraccion ? (
                        <span className="text-red-600 dark:text-red-400" title={a.errorExtraccion}>
                          Error
                        </span>
                      ) : (
                        <span className="text-gray-500">Pendiente</span>
                      )}
                    </td>
                    <td className="py-2 pr-3">
                      {a.alertaLimite ? (
                        <span className="text-amber-600 dark:text-amber-400 font-medium">Sí</span>
                      ) : (
                        <span className="text-gray-400">No</span>
                      )}
                    </td>
                    <td className="py-2 pr-3 text-gray-500 dark:text-gray-400 whitespace-nowrap">
                      {new Date(a.createdAt).toLocaleString('es-PE')}
                    </td>
                    <td className="py-2 flex flex-wrap gap-2">
                      <a
                        href={`${API_URL}${a.archivoUrl}`}
                        download={a.archivoNombre}
                        target="_blank"
                        rel="noreferrer"
                        className="text-blue-600 dark:text-cyan-400 hover:underline"
                        title="Archivo original del equipo"
                      >
                        Descargar original
                      </a>
                      <button
                        type="button"
                        onClick={() => void procesarArchivo(a.id)}
                        disabled={procesandoId === a.id}
                        className="text-cyan-600 dark:text-cyan-400 hover:underline disabled:opacity-50"
                      >
                        {procesandoId === a.id ? 'Procesando...' : 'Procesar'}
                      </button>
                      {a.graficaUrl && (
                        <button
                          type="button"
                          onClick={() => setArchivoDetalle(a)}
                          className="text-gray-600 dark:text-gray-300 hover:underline"
                        >
                          Ver gráfica
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
