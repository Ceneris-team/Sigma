'use client';

import { useMemo, useRef, useState } from 'react';
import { IconAlertTriangle, IconSignature, IconTrash, IconUpload } from '@tabler/icons-react';
import { getErrorMessage } from '@/lib/api';
import { getApiUrl } from '@/lib/api-url';
import { useAuth } from '@/modules/auth/hooks/useAuth';
import { eliminarMiFirma, guardarMiFirma } from '@/modules/auth/firma.api';
import { buscarMonitoristaPredefinido } from '../campo/firmas-predefinidas';

const FORMATOS_FIRMA = ['image/png', 'image/jpeg'];
const MAX_FIRMA_BYTES = 4 * 1024 * 1024;

function archivoADataUrl(archivo: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const lector = new FileReader();
    lector.onload = () => resolve(lector.result as string);
    lector.onerror = () => reject(new Error('No se pudo leer el archivo.'));
    lector.readAsDataURL(archivo);
  });
}

/**
 * "Mi firma" del monitorista de San Martín: aquí ve la imagen con la que se
 * cierran sus fichas de campo y, si no tiene una asignada, sube una foto o
 * escaneo de la suya.
 *
 * Hay dos orígenes posibles, en este orden de prioridad:
 *  1. La firma que él mismo subió (`usuarios.firma_imagen_url`, /auth/me/firma).
 *  2. La firma predefinida versionada en el servidor para su nombre — solo
 *     existe para parte del equipo (ver `firmas-predefinidas.ts`).
 *
 * Ninguna de las dos es obligatoria para llenar una ficha: si no hay imagen, la
 * ficha se cierra igual a nombre del monitorista (ver `CapturaFirmasPanel`).
 */
export default function MiFirmaPage() {
  const { usuario } = useAuth();
  const inputRef = useRef<HTMLInputElement>(null);

  // `useAuth` resuelve la sesión de forma asíncrona, así que la firma llega
  // después del primer render. Se sincroniza durante el render (estado
  // derivado) para no mostrar el cuadro vacío un instante y luego la imagen.
  const firmaDeLaSesion = usuario?.firmaImagenUrl ?? null;
  const [firmaGuardada, setFirmaGuardada] = useState<string | null>(firmaDeLaSesion);
  const [firmaSesionPrevia, setFirmaSesionPrevia] = useState(firmaDeLaSesion);
  if (firmaDeLaSesion !== firmaSesionPrevia) {
    setFirmaSesionPrevia(firmaDeLaSesion);
    setFirmaGuardada(firmaDeLaSesion);
  }

  const [previa, setPrevia] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [eliminando, setEliminando] = useState(false);
  const [error, setError] = useState('');
  const [exito, setExito] = useState('');
  // Reemplazar la firma reescribe el mismo archivo (<usuarioId>.png): la URL no
  // cambia y el navegador seguiría mostrando la anterior desde su caché.
  const [sello, setSello] = useState(0);

  const nombreCompleto = usuario
    ? [usuario.apellidos, usuario.nombres].filter(Boolean).join(', ')
    : '';

  const predefinida = useMemo(
    () => (nombreCompleto ? buscarMonitoristaPredefinido(nombreCompleto) : undefined),
    [nombreCompleto],
  );

  const urlFirmaGuardada = firmaGuardada
    ? `${getApiUrl()}${firmaGuardada}${sello ? `?v=${sello}` : ''}`
    : null;
  const urlPredefinida = predefinida
    ? `${getApiUrl()}/uploads/firmas_monitoristas/${encodeURIComponent(predefinida.archivo)}`
    : null;

  // La firma propia manda sobre la predefinida: es la misma prioridad que aplica
  // el panel de firmas al precargar la imagen en una ficha.
  const urlMostrada = urlFirmaGuardada ?? urlPredefinida;
  const esPredefinida = !urlFirmaGuardada && !!urlPredefinida;

  const elegirArchivo = () => inputRef.current?.click();

  const onArchivoSeleccionado = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const archivo = e.target.files?.[0];
    e.target.value = '';
    if (!archivo) return;
    setError('');
    setExito('');
    if (!FORMATOS_FIRMA.includes(archivo.type)) {
      setError('Formato no permitido. Suba una imagen JPG o PNG (foto o escaneo de su firma).');
      return;
    }
    if (archivo.size > MAX_FIRMA_BYTES) {
      setError('La imagen pesa más de 4 MB. Use una foto o escaneo más liviano.');
      return;
    }
    setPrevia(await archivoADataUrl(archivo));
  };

  const guardar = async () => {
    if (!previa) return;
    setGuardando(true);
    setError('');
    setExito('');
    try {
      const { firmaImagenUrl } = await guardarMiFirma(previa);
      setFirmaGuardada(firmaImagenUrl);
      setSello(Date.now());
      setPrevia(null);
      setExito('Firma guardada. Se cargará sola en sus próximas fichas de campo.');
    } catch (e) {
      setError(getErrorMessage(e, 'No se pudo guardar la firma.'));
    } finally {
      setGuardando(false);
    }
  };

  const eliminar = async () => {
    if (!window.confirm('Se eliminará su firma cargada. ¿Continuar?')) return;
    setEliminando(true);
    setError('');
    setExito('');
    try {
      await eliminarMiFirma();
      setFirmaGuardada(null);
      setSello(Date.now());
      setExito('Firma eliminada. Puede subir otra cuando quiera.');
    } catch (e) {
      setError(getErrorMessage(e, 'No se pudo eliminar la firma.'));
    } finally {
      setEliminando(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto px-4 py-6 space-y-5">
      <header className="flex items-center gap-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-project/10 text-project">
          <IconSignature size={20} />
        </span>
        <div>
          <h1 className="text-lg font-bold text-[#0B2341] dark:text-white">Mi firma</h1>
          <p className="text-[12px] text-gray-500 dark:text-project-muted">
            {nombreCompleto || 'Cargando…'}
          </p>
        </div>
      </header>

      {error && (
        <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[12px] text-red-700 dark:border-red-700/40 dark:bg-red-900/20 dark:text-red-300">
          <IconAlertTriangle size={15} className="mt-0.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {exito && (
        <div className="rounded-lg border border-green-200 bg-green-50 px-3 py-2 text-[12px] text-green-700 dark:border-green-700/40 dark:bg-green-900/20 dark:text-green-300">
          {exito}
        </div>
      )}

      <section className="rounded-2xl border border-black/[0.06] dark:border-white/[0.08] bg-white dark:bg-project-input p-5 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-[13px] font-semibold text-[#0B2341] dark:text-white">
            Firma asignada
          </h2>
          {esPredefinida && (
            <span className="rounded-full bg-project/10 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wide text-project">
              Predefinida
            </span>
          )}
        </div>

        {urlMostrada ? (
          <>
            <div className="flex min-h-[160px] items-center justify-center rounded-xl border border-dashed border-black/[0.12] dark:border-white/[0.12] bg-gray-50 dark:bg-project-panel p-4">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={urlMostrada}
                alt={`Firma de ${nombreCompleto}`}
                className="max-h-40 max-w-full object-contain"
              />
            </div>
            <p className="text-[11.5px] text-gray-500 dark:text-project-muted">
              {esPredefinida
                ? 'Esta es la firma registrada en el servidor a su nombre. Se estampa sola cuando usted llena una ficha de campo; no hace falta que suba nada.'
                : 'Se estampa sola cuando usted llena una ficha de campo.'}
            </p>
          </>
        ) : (
          <div className="flex min-h-[160px] flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-black/[0.12] dark:border-white/[0.12] bg-gray-50 dark:bg-project-panel p-4 text-center">
            <IconSignature size={26} className="text-gray-400" />
            <p className="text-[12px] font-medium text-gray-600 dark:text-project-muted">
              Todavía no tiene una firma cargada
            </p>
            <p className="max-w-sm text-[11.5px] text-gray-500 dark:text-project-muted">
              Suba una foto o escaneo de su firma para que se estampe sola en sus fichas. Es
              opcional: puede guardar borradores y enviar fichas a Informes sin ella.
            </p>
          </div>
        )}
      </section>

      {/* Las firmas predefinidas se dejan tal cual: son las que ya venían
          versionadas en el servidor y no se reemplazan desde aquí. */}
      {!esPredefinida && (
        <section className="rounded-2xl border border-black/[0.06] dark:border-white/[0.08] bg-white dark:bg-project-input p-5 space-y-4">
          <h2 className="text-[13px] font-semibold text-[#0B2341] dark:text-white">
            {firmaGuardada ? 'Reemplazar mi firma' : 'Subir mi firma'}
          </h2>

          {previa && (
            <div className="flex min-h-[140px] items-center justify-center rounded-xl border border-dashed border-project/40 bg-project/[0.04] p-4">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={previa} alt="Vista previa de la firma" className="max-h-32 object-contain" />
            </div>
          )}

          <input
            ref={inputRef}
            type="file"
            accept={FORMATOS_FIRMA.join(',')}
            onChange={(e) => void onArchivoSeleccionado(e)}
            className="hidden"
          />

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={elegirArchivo}
              disabled={guardando || eliminando}
              className="inline-flex items-center gap-1.5 rounded-lg border border-project px-3.5 py-2 text-[12px] font-semibold text-project disabled:opacity-50"
            >
              <IconUpload size={15} />
              {previa ? 'Elegir otra imagen' : 'Elegir imagen'}
            </button>
            {previa && (
              <button
                type="button"
                onClick={() => void guardar()}
                disabled={guardando}
                className="rounded-lg bg-project px-4 py-2 text-[12px] font-semibold text-on-project hover:bg-project-hover disabled:opacity-50"
              >
                {guardando ? 'Guardando…' : 'Guardar firma'}
              </button>
            )}
            {previa && (
              <button
                type="button"
                onClick={() => setPrevia(null)}
                disabled={guardando}
                className="rounded-lg px-3 py-2 text-[12px] font-medium text-gray-500 disabled:opacity-50"
              >
                Cancelar
              </button>
            )}
            {firmaGuardada && !previa && (
              <button
                type="button"
                onClick={() => void eliminar()}
                disabled={eliminando}
                className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 px-3.5 py-2 text-[12px] font-semibold text-red-600 disabled:opacity-50 dark:border-red-700/50 dark:text-red-400"
              >
                <IconTrash size={15} />
                {eliminando ? 'Eliminando…' : 'Eliminar firma'}
              </button>
            )}
          </div>

          <p className="text-[11px] text-gray-500 dark:text-project-muted">
            Formatos JPG o PNG, hasta 4 MB. Use fondo claro y recorte solo la firma o el sello.
          </p>
        </section>
      )}
    </div>
  );
}
