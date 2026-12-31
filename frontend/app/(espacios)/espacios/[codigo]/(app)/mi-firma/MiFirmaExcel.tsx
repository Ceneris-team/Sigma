'use client';

import { useRef, useState } from 'react';
import { IconSignature, IconUpload } from '@tabler/icons-react';
import { useAuth } from '@/modules/auth/hooks/useAuth';
import { guardarMiFirma, eliminarMiFirma } from '@/modules/auth/firma.api';
import { getErrorMessage } from '@/lib/api';
import { getApiUrl } from '@/lib/api-url';
import { comprimirFotoPlantilla } from '@/modules/fichas-plantilla/fotos-plantilla';

const PLANTILLA_ACCENT = 'var(--lg-primary)';
const FORMATOS_PERMITIDOS = ['image/png', 'image/jpeg'];

function urlFirma(path: string | null | undefined): string | null {
  if (!path) return null;
  return `${getApiUrl()}${path}`;
}

function archivoADataUrl(archivo: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const lector = new FileReader();
    lector.onload = () => resolve(lector.result as string);
    lector.onerror = () => reject(new Error('No se pudo leer el archivo.'));
    lector.readAsDataURL(archivo);
  });
}

export default function MiFirmaPage() {
  const { usuario } = useAuth();
  const inputRef = useRef<HTMLInputElement>(null);
  const [firmaGuardada, setFirmaGuardada] = useState<string | null>(usuario?.firmaImagenUrl ?? null);
  const [subiendo, setSubiendo] = useState(false);
  // `useAuth` resuelve la sesión (y con ella `firmaImagenUrl`) de forma
  // asíncrona después del primer render — el valor inicial de arriba casi
  // siempre captura `usuario` todavía en null. Sin esto, la firma ya guardada
  // en el backend nunca se reflejaba al recargar la página: se veía el cuadro
  // de "Sube tu firma" vacío aunque el archivo sí estuviera guardado. El ajuste
  // va durante el render y no en un efecto (patrón recomendado por React para
  // estado derivado): así no hay un render intermedio con el cuadro vacío.
  const firmaDeLaSesion = usuario?.firmaImagenUrl ?? null;
  const [firmaSesionPrevia, setFirmaSesionPrevia] = useState(firmaDeLaSesion);
  if (firmaDeLaSesion !== firmaSesionPrevia) {
    setFirmaSesionPrevia(firmaDeLaSesion);
    setFirmaGuardada(firmaDeLaSesion);
  }
  const [previa, setPrevia] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [exito, setExito] = useState<string | null>(null);

  const elegirArchivo = () => inputRef.current?.click();

  const onArchivoSeleccionado = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const archivo = e.target.files?.[0];
    e.target.value = '';
    if (!archivo) return;
    setError(null);
    setExito(null);
    if (!FORMATOS_PERMITIDOS.includes(archivo.type)) {
      setError('Formato no permitido. Sube una imagen JPG o PNG (foto o escaneo de tu firma/sello).');
      return;
    }
    if (archivo.size > 4 * 1024 * 1024) {
      setError('La imagen pesa más de 4 MB. Usa una foto o escaneo más liviano.');
      return;
    }
    // La firma viaja como base64 DENTRO del JSON, así que la petición pesa ~1.33x
    // el archivo: un escaneo de 4 MB sale como ~5.3 MB y el proxy de producción
    // lo rechaza con una página HTML que el cliente no puede interpretar.
    // `conservarTransparencia` es imprescindible aquí: muchas firmas son PNG con
    // fondo transparente y pasarlas a JPEG las dejaría con un recuadro negro.
    const liviana = await comprimirFotoPlantilla(archivo, { conservarTransparencia: true });
    setPrevia(await archivoADataUrl(liviana));
  };

  const guardar = async () => {
    if (!previa) return;
    setGuardando(true);
    setError(null);
    setExito(null);
    try {
      const res = await guardarMiFirma(previa);
      setFirmaGuardada(res.firmaImagenUrl);
      setPrevia(null);
      setSubiendo(false);
      setExito('Firma guardada. Se usará en el PDF de las cadenas que decidas firmar.');
    } catch (e) {
      setError(getErrorMessage(e, 'No se pudo guardar la firma.'));
    } finally {
      setGuardando(false);
    }
  };

  const eliminar = async () => {
    if (!window.confirm('¿Eliminar tu firma registrada? Las próximas cadenas que firmes se exportarán sin firma hasta que registres una nueva.')) return;
    setGuardando(true);
    setError(null);
    setExito(null);
    try {
      await eliminarMiFirma();
      setFirmaGuardada(null);
      setPrevia(null);
      setSubiendo(true);
      setExito('Firma eliminada.');
    } catch (e) {
      setError(getErrorMessage(e, 'No se pudo eliminar la firma.'));
    } finally {
      setGuardando(false);
    }
  };

  const mostrarUpload = subiendo || !firmaGuardada;

  return (
    <div className="mx-auto w-full max-w-2xl flex flex-col gap-8">
      <div className="flex items-start gap-4">
        <div
          className="w-14 h-14 rounded-2xl flex items-center justify-center shrink-0"
          style={{
            border: '1px solid color-mix(in srgb, var(--lg-primary) 45%, transparent)',
            color: PLANTILLA_ACCENT,
            boxShadow: '0 0 24px color-mix(in srgb, var(--lg-primary) 25%, transparent)',
            background: 'color-mix(in srgb, var(--lg-primary) 6%, transparent)',
          }}
        >
          <IconSignature size={26} />
        </div>
        <div>
          <h1 className="text-2xl md:text-3xl font-semibold text-[var(--lg-on-surface)] leading-tight">
            Mi firma
          </h1>
          <p className="text-sm text-[var(--lg-on-surface-variant)] mt-1">
            Sube una foto o escaneo de tu firma/sello. Se estampa en el PDF de las cadenas que decidas firmar desde &quot;Cadenas por firmar&quot; — el Excel se exporta sin ninguna firma.
          </p>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-400/40 bg-red-400/10 px-4 py-3 text-sm text-red-300">{error}</div>
      )}
      {exito && (
        <div className="rounded-xl border border-emerald-400/40 bg-emerald-400/10 px-4 py-3 text-sm text-emerald-300">{exito}</div>
      )}

      <section className="glass-card rounded-2xl p-6 flex flex-col gap-4">
        {!mostrarUpload && firmaGuardada ? (
          <div className="flex flex-col gap-3">
            <label className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--lg-on-surface-variant)]">
              Firma registrada
            </label>
            <div className="rounded-xl border border-[var(--lg-overlay-border)] bg-white p-4 flex items-center justify-center h-40">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={urlFirma(firmaGuardada) ?? ''} alt="Tu firma" className="max-h-32 object-contain" />
            </div>
            <div className="flex items-center gap-2 justify-end">
              <button
                type="button"
                onClick={() => setSubiendo(true)}
                className="text-xs font-semibold px-4 py-2 rounded-full border border-[var(--lg-overlay-border-strong)] text-[var(--lg-on-surface-variant)] hover:text-[var(--lg-on-surface)] transition-colors"
              >
                Reemplazar
              </button>
              <button
                type="button"
                disabled={guardando}
                onClick={() => void eliminar()}
                className="text-xs font-semibold px-4 py-2 rounded-full border border-red-500/40 text-red-400 hover:bg-red-500/10 transition-colors disabled:opacity-50"
              >
                Eliminar
              </button>
            </div>
          </div>
        ) : (
          <>
            <label className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--lg-on-surface-variant)]">
              {previa ? 'Vista previa' : 'Sube tu firma'}
            </label>
            <input
              ref={inputRef}
              type="file"
              accept="image/png,image/jpeg"
              className="hidden"
              onChange={(e) => void onArchivoSeleccionado(e)}
            />
            <button
              type="button"
              onClick={elegirArchivo}
              className="rounded-xl border-2 border-dashed border-[var(--lg-overlay-border-strong)] bg-[var(--lg-overlay-soft)] hover:border-project/50 transition-colors h-40 flex items-center justify-center"
            >
              {previa ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={previa} alt="Vista previa de tu firma" className="max-h-32 object-contain" />
              ) : (
                <span className="flex flex-col items-center gap-2 text-[var(--lg-on-surface-variant)]">
                  <IconUpload size={22} />
                  <span className="text-xs">JPG o PNG · foto o escaneo de tu firma/sello · máx. 4 MB</span>
                </span>
              )}
            </button>
            <div className="flex items-center justify-end gap-2">
              {firmaGuardada && (
                <button
                  type="button"
                  onClick={() => {
                    setSubiendo(false);
                    setPrevia(null);
                  }}
                  className="text-xs font-medium px-3 py-1.5 rounded-full border border-[var(--lg-overlay-border)] text-[var(--lg-on-surface-variant)]"
                >
                  Cancelar
                </button>
              )}
              <button
                type="button"
                disabled={guardando || !previa}
                onClick={() => void guardar()}
                className="text-xs font-semibold px-4 py-2 rounded-full text-black disabled:opacity-50"
                style={{ background: PLANTILLA_ACCENT, color: 'var(--lg-on-primary)' }}
              >
                {guardando ? 'Guardando…' : 'Guardar firma'}
              </button>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
