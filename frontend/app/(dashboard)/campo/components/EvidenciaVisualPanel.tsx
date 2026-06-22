'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { IconPhoto, IconTrash } from '@tabler/icons-react';
import { apiFetch, getErrorMessage } from '@/lib/api';

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

function urlEvidencia(path: string | null | undefined): string | null {
  if (!path) return null;
  if (path.startsWith('http')) return path;
  return `${API_URL}${path}`;
}

interface FotoEvidenciaVisual {
  id: string;
  fotoUrl: string;
  fotoNombre: string | null;
  orden: number;
  createdAt: string;
}

interface EvidenciaVisualPanelProps {
  /** Ficha ya guardada (borrador o final). Si es `undefined` y no se pasa `onRequiereGuardarFicha`, el panel queda deshabilitado. */
  fichaId: string | undefined;
  /**
   * Si la ficha aún no se guardó, se invoca al subir la primera imagen para
   * guardarla como borrador y obtener su id. Si no se pasa, el panel exige
   * guardar la ficha manualmente antes de habilitar la subida.
   */
  onRequiereGuardarFicha?: () => Promise<string | null>;
}

/**
 * Sección reutilizable "Evidencia visual": subida múltiple de imágenes
 * asociadas a una ficha de campo, con vista previa y borrado. Reutiliza el
 * endpoint genérico `/monitoreo/fichas/:id/fotos`.
 */
export function EvidenciaVisualPanel({ fichaId, onRequiereGuardarFicha }: EvidenciaVisualPanelProps) {
  const [fotos, setFotos] = useState<FotoEvidenciaVisual[]>([]);
  const [subiendo, setSubiendo] = useState(false);
  const [error, setError] = useState('');
  const subiendoRef = useRef(false);

  const cargarFotos = useCallback(async (id: string) => {
    try {
      const lista = await apiFetch<FotoEvidenciaVisual[]>(`/monitoreo/fichas/${id}/fotos`);
      setFotos(lista);
    } catch {
      // si la ficha aún no existe o falla la carga, se deja la lista como está
    }
  }, []);

  useEffect(() => {
    // No recargar la lista mientras hay una subida en curso: cuando
    // onRequiereGuardarFicha crea la ficha, fichaId pasa de undefined a un
    // valor real y este efecto se dispara EN PARALELO con la subida. Si la
    // recarga (lista vacía, foto aún subiéndose) resuelve después de la
    // recarga correcta que hace subirArchivos al terminar, pisaría el
    // resultado correcto con una lista vacía. subirArchivos ya hace su
    // propio cargarFotos al final, así que es seguro omitir esta recarga.
    if (fichaId && !subiendoRef.current) void cargarFotos(fichaId);
  }, [fichaId, cargarFotos]);

  const subirArchivos = async (files: FileList) => {
    setError('');
    if (!fichaId && !onRequiereGuardarFicha) {
      setError('Guarde la ficha antes de subir evidencia visual.');
      return;
    }
    setSubiendo(true);
    subiendoRef.current = true;
    try {
      const id = fichaId ?? (await onRequiereGuardarFicha?.());
      if (!id) return;
      for (const file of Array.from(files)) {
        const form = new FormData();
        form.append('foto', file);
        await apiFetch<FotoEvidenciaVisual>(`/monitoreo/fichas/${id}/fotos`, {
          method: 'POST',
          body: form,
          isFormData: true,
        });
      }
      await cargarFotos(id);
    } catch (e) {
      console.error('Error al subir evidencia visual:', e);
      setError(getErrorMessage(e, 'No se pudo subir alguna imagen.'));
    } finally {
      subiendoRef.current = false;
      setSubiendo(false);
    }
  };

  const eliminarFoto = async (fotoId: string) => {
    if (!fichaId) return;
    try {
      await apiFetch(`/monitoreo/fichas/${fichaId}/fotos/${fotoId}`, { method: 'DELETE' });
      await cargarFotos(fichaId);
    } catch (e) {
      setError(getErrorMessage(e, 'No se pudo eliminar la imagen.'));
    }
  };

  return (
    <section className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] rounded-xl p-5 space-y-3">
      <h2 className="text-[13px] font-semibold uppercase text-gray-500">Evidencia visual</h2>
      <p className="text-[11px] text-gray-500">
        Adjunte una o varias imágenes o capturas relacionadas con esta ficha (opcional). Se
        incluirán en una sección &quot;Evidencia visual&quot; al final del PDF exportado, antes de
        las firmas.
      </p>
      {!fichaId && !onRequiereGuardarFicha && (
        <p className="text-[11px] text-amber-600 bg-amber-50 dark:bg-amber-900/20 rounded-lg px-3 py-2">
          Guarde la ficha como borrador para poder subir evidencia visual.
        </p>
      )}
      <div className="rounded-lg border border-dashed border-[#185FA5]/40 bg-[#185FA5]/5 p-3 space-y-2">
        <label className="text-[10.5px] font-semibold text-gray-600 dark:text-gray-300 block">
          Subir imagen(es)
        </label>
        <input
          type="file"
          accept="image/png,image/jpeg"
          multiple
          disabled={(!fichaId && !onRequiereGuardarFicha) || subiendo}
          onChange={(e) => {
            const files = e.target.files;
            if (files && files.length > 0) void subirArchivos(files);
            e.target.value = '';
          }}
          className="block w-full text-[11px] text-gray-600 dark:text-gray-300 disabled:opacity-50"
        />
        {subiendo && (
          <p className="text-[10px] text-gray-400">
            {fichaId ? 'Subiendo imagen(es)…' : 'Guardando ficha y subiendo imagen(es)…'}
          </p>
        )}
        {error && <p className="text-[10px] text-red-600">{error}</p>}
      </div>
      {fotos.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-2">
          {fotos.map((foto) => (
            <div
              key={foto.id}
              className="relative group rounded-lg border border-black/[0.08] dark:border-white/10 overflow-hidden bg-gray-50 dark:bg-[#0a1828]/60"
            >
              <a href={urlEvidencia(foto.fotoUrl) ?? '#'} target="_blank" rel="noopener noreferrer">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={urlEvidencia(foto.fotoUrl) ?? ''}
                  alt={foto.fotoNombre ?? 'Evidencia visual'}
                  className="w-full h-28 object-cover"
                />
              </a>
              <button
                type="button"
                onClick={() => void eliminarFoto(foto.id)}
                className="absolute top-1 right-1 p-1 rounded-full bg-black/60 text-white opacity-0 group-hover:opacity-100 transition-opacity"
                title="Eliminar"
              >
                <IconTrash size={13} />
              </button>
            </div>
          ))}
        </div>
      )}
      {fichaId && fotos.length === 0 && !subiendo && (
        <p className="text-[10px] text-gray-400 flex items-center gap-1">
          <IconPhoto size={13} /> Aún no se subió evidencia visual.
        </p>
      )}
    </section>
  );
}
