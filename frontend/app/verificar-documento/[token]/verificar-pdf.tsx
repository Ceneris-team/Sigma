'use client';

import { useState, type FormEvent } from 'react';
import { getApiUrl } from '@/lib/api-url';

type Verificacion = { integro: boolean; firmadoEn: string };

export function VerificarPdf({ token }: { token: string }) {
  const [archivo, setArchivo] = useState<File>();
  const [verificando, setVerificando] = useState(false);
  const [resultado, setResultado] = useState<Verificacion>();
  const [error, setError] = useState('');

  async function verificar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (!archivo || verificando) return;
    setResultado(undefined);
    setError('');
    if (!globalThis.crypto?.subtle) {
      setError('Abre el enlace de SIGMA con HTTPS para verificar el archivo.');
      return;
    }
    setVerificando(true);
    try {
      const hash = await crypto.subtle.digest('SHA-256', await archivo.arrayBuffer());
      const sha256 = Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('');
      const res = await fetch(`${getApiUrl()}/verificar-documento/${encodeURIComponent(token)}`, {
        method: 'POST',
        credentials: 'omit',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sha256 }),
      });
      if (res.status === 404) setError('Este código de verificación no está disponible. Revisa el enlace impreso en el PDF.');
      else if (!res.ok) setError('SIGMA no pudo verificar el documento. Intenta de nuevo.');
      else setResultado(await res.json() as Verificacion);
    } catch {
      setError('No se pudo completar la comprobación. Revisa tu conexión e intenta de nuevo.');
    } finally {
      setVerificando(false);
    }
  }

  return (
    <div className="space-y-5 px-6 py-6 sm:px-9">
      <p id="ayuda-pdf" className="max-w-[54ch] text-sm leading-relaxed text-[#37546a]">
        Selecciona el PDF para comprobar que coincide con el documento firmado. El archivo se lee en tu dispositivo.
      </p>
      <form onSubmit={verificar} className="space-y-3">
        <label htmlFor="archivo-pdf" className="block text-sm font-semibold">Documento PDF</label>
        <input id="archivo-pdf" type="file" accept=".pdf,application/pdf" aria-describedby="ayuda-pdf"
          disabled={verificando}
          className="block w-full rounded-md border border-[#cad6df] px-3 py-2 text-sm file:mr-3 file:rounded file:border-0 file:bg-[#e7eff7] file:px-3 file:py-1 file:font-medium file:text-[#173a58] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#14538f]"
          onChange={(evento) => {
            setArchivo(evento.currentTarget.files?.[0]);
            setResultado(undefined);
            setError('');
          }}
        />
        <button type="submit" disabled={!archivo || verificando}
          className="rounded-md bg-[#14538f] px-4 py-2 text-sm font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#14538f] disabled:opacity-55">
          {verificando ? 'Verificando…' : 'Verificar PDF'}
        </button>
      </form>
      {error && <p role="alert" className="rounded-md bg-[#fff1ed] p-3 text-sm text-[#862b25]">{error}</p>}
      {resultado && (
        <div role="status" className={`space-y-1 rounded-md border p-4 text-sm ${resultado.integro ? 'border-emerald-200 bg-emerald-50 text-emerald-900' : 'border-red-200 bg-red-50 text-red-900'}`}>
          <p className="font-semibold">{resultado.integro ? 'Documento íntegro' : 'El archivo no coincide'}</p>
          <p>{resultado.integro ? 'El PDF coincide con el documento firmado en SIGMA.' : 'El PDF difiere del documento firmado que corresponde a este enlace.'}</p>
          {resultado.integro && (
            <p>Firma registrada el <time dateTime={resultado.firmadoEn}>{new Intl.DateTimeFormat('es-PE', {
              dateStyle: 'medium', timeStyle: 'long', timeZone: 'America/Lima',
            }).format(new Date(resultado.firmadoEn))}</time>.</p>
          )}
        </div>
      )}
    </div>
  );
}
