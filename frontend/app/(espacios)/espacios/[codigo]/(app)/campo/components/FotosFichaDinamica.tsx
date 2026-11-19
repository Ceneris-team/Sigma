'use client';

import { useEffect, useRef, useState } from 'react';
import { IconLoader2, IconPhotoPlus, IconTrash } from '@tabler/icons-react';
import { apiFetch, getErrorMessage } from '@/lib/api';
import { urlFotoFicha, type FotoFicha } from '@/modules/monitoreo/useFotosGuardadas';
import { validarArchivoFoto } from '@/modules/campo/ficha-dinamica';

interface Props {
  fichaId?: string;
  /**
   * Devuelve el id de la ficha, guardándola como borrador si todavía no
   * existe (las fotos cuelgan de una ficha). `null` si no se pudo guardar.
   */
  asegurarFicha: () => Promise<string | null>;
  soloLectura?: boolean;
}

/**
 * HT-43-T03 (SIG-344): fotos de la ficha única. Usa los mismos endpoints que
 * el resto de fichas (`/monitoreo/fichas/:id/fotos`), así que las fotos salen
 * en revisión, PDF e informes igual que las de una ficha hecha a mano.
 */
export function FotosFichaDinamica({ fichaId, asegurarFicha, soloLectura = false }: Props) {
  const [fotos, setFotos] = useState<FotoFicha[]>([]);
  const [version, setVersion] = useState(0);
  const [subiendo, setSubiendo] = useState(false);
  const [eliminandoId, setEliminandoId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [descripcion, setDescripcion] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let vigente = true;
    void (async () => {
      // Sin ficha (cadena nueva) no hay fotos: no se arrastran las de la anterior.
      if (!fichaId) {
        setFotos([]);
        return;
      }
      try {
        const lista = await apiFetch<FotoFicha[]>(`/monitoreo/fichas/${fichaId}/fotos`);
        if (vigente) setFotos(lista);
      } catch (e) {
        if (vigente) setError(getErrorMessage(e, 'No se pudieron cargar las fotos.'));
      }
    })();
    return () => {
      vigente = false;
    };
  }, [fichaId, version]);

  const subir = async (archivos: FileList | null) => {
    if (!archivos?.length) return;
    const lista = Array.from(archivos);
    const invalido = lista.map(validarArchivoFoto).find(Boolean);
    if (invalido) {
      setError(invalido);
      return;
    }
    setError(null);
    setSubiendo(true);
    try {
      const id = fichaId ?? (await asegurarFicha());
      if (!id) return;
      let n = fotos.length;
      for (const archivo of lista) {
        n += 1;
        const form = new FormData();
        form.append('foto', archivo);
        form.append('fotoNombre', descripcion.trim() || `Fotografía ${n}`);
        await apiFetch(`/monitoreo/fichas/${id}/fotos`, {
          method: 'POST',
          body: form,
          isFormData: true,
        });
      }
      setDescripcion('');
      setVersion((v) => v + 1);
    } catch (e) {
      setError(getErrorMessage(e, 'No se pudo subir la foto.'));
    } finally {
      setSubiendo(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  const eliminar = async (fotoId: string) => {
    if (!fichaId) return;
    setEliminandoId(fotoId);
    setError(null);
    try {
      await apiFetch(`/monitoreo/fichas/${fichaId}/fotos/${fotoId}`, { method: 'DELETE' });
      setFotos((prev) => prev.filter((f) => f.id !== fotoId));
    } catch (e) {
      setError(getErrorMessage(e, 'No se pudo eliminar la foto.'));
    } finally {
      setEliminandoId(null);
    }
  };

  return (
    <section
      aria-labelledby="fd-fotos"
      className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] dark:border-white/[0.08] rounded-xl p-4 space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="fd-fotos" className="text-[13px] font-semibold text-gray-800 dark:text-[#8ab4cc]">
          Fotografías
        </h2>
        <span className="text-[11px] text-gray-500">JPG o PNG, máx. 15 MB</span>
      </div>

      {!soloLectura && (
        <div className="flex flex-wrap items-end gap-2">
          <div className="grow min-w-[180px]">
            <label htmlFor="fd-foto-desc" className="text-[12px] font-medium text-gray-700 dark:text-gray-300">
              Descripción (opcional)
            </label>
            <input
              id="fd-foto-desc"
              value={descripcion}
              maxLength={120}
              onChange={(e) => setDescripcion(e.target.value)}
              placeholder="Ej.: Punto de medición"
              className="mt-1 w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-[#0a1828] text-gray-900 dark:text-gray-100"
            />
          </div>
          <input
            ref={inputRef}
            id="fd-foto-archivo"
            type="file"
            accept="image/jpeg,image/png"
            capture="environment"
            multiple
            className="sr-only"
            onChange={(e) => void subir(e.target.files)}
          />
          <label
            htmlFor="fd-foto-archivo"
            aria-disabled={subiendo}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-[12px] font-semibold border border-[#185FA5] text-[#185FA5] hover:bg-blue-50 dark:hover:bg-blue-900/20 cursor-pointer ${subiendo ? 'pointer-events-none opacity-60' : ''}`}
          >
            {subiendo ? <IconLoader2 size={14} className="animate-spin" /> : <IconPhotoPlus size={14} />}
            {subiendo ? 'Subiendo…' : 'Agregar fotos'}
          </label>
        </div>
      )}

      {!fichaId && !soloLectura && (
        <p className="text-[11px] text-gray-500">
          Al agregar la primera foto la ficha se guarda como borrador.
        </p>
      )}
      {error && (
        <p role="alert" className="text-[11px] text-red-600">
          {error}
        </p>
      )}

      {fotos.length > 0 && (
        <ul className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
          {fotos.map((f) => (
            <li key={f.id} className="rounded-lg border border-black/[0.07] dark:border-white/[0.08] overflow-hidden">
              {/* eslint-disable-next-line @next/next/no-img-element -- archivo servido por el API */}
              <img src={urlFotoFicha(f.fotoUrl)} alt={f.fotoNombre ?? 'Fotografía de campo'} className="w-full h-28 object-cover" />
              <div className="flex items-center justify-between gap-1 px-2 py-1">
                <span className="truncate text-[11px] text-gray-600 dark:text-gray-300">{f.fotoNombre ?? 'Foto'}</span>
                {!soloLectura && (
                  <button
                    type="button"
                    onClick={() => void eliminar(f.id)}
                    disabled={eliminandoId === f.id}
                    aria-label={`Eliminar ${f.fotoNombre ?? 'foto'}`}
                    className="p-1 rounded text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20 disabled:opacity-50"
                  >
                    {eliminandoId === f.id ? <IconLoader2 size={13} className="animate-spin" /> : <IconTrash size={13} />}
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
