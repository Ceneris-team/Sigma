'use client';
import { useEffect, useRef, useState } from 'react';
import { abrirPdf, type DocumentoPdf } from '@/modules/fichas-plantilla/pdf-local';
import { getErrorMessage } from '@/lib/api';

/** Visor del PDF producido por el servidor; no depende del plugin PDF del navegador. */
export function VistaPreviaPdf({ url }: { url: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [documento, setDocumento] = useState<DocumentoPdf | null>(null);
  const [pagina, setPagina] = useState(1);
  const [error, setError] = useState('');
  const [renderizando, setRenderizando] = useState(true);
  useEffect(() => {
    let vigente = true;
    let doc: DocumentoPdf | null = null;
    void (async () => {
      const response = await fetch(url);
      doc = await abrirPdf(new File([await response.blob()], 'vista-previa.pdf', { type: 'application/pdf' }));
      if (vigente) setDocumento(doc);
      else void doc.loadingTask.destroy();
    })().catch(e => { if (vigente) { setError(getErrorMessage(e, 'No se pudo mostrar el PDF. Puede abrirlo con el enlace de arriba.')); setRenderizando(false); } });
    return () => { vigente = false; if (doc) void doc.loadingTask.destroy(); };
  }, [url]);
  useEffect(() => {
    if (!documento) return;
    let vigente = true;
    let cancelar: (() => void) | undefined;
    void (async () => {
      const page = await documento.getPage(pagina);
      if (!vigente || !canvas.current) return;
      const viewport = page.getViewport({ scale: 1.6 });
      canvas.current.width = viewport.width;
      canvas.current.height = viewport.height;
      const tarea = page.render({ canvas: canvas.current, viewport });
      cancelar = () => tarea.cancel();
      await tarea.promise;
      if (vigente) setRenderizando(false);
    })().catch(e => { if (vigente) { setError(getErrorMessage(e, 'No se pudo mostrar esta página.')); setRenderizando(false); } });
    return () => { vigente = false; cancelar?.(); };
  }, [documento, pagina]);
  function cambiar(delta: number) { setRenderizando(true); setError(''); setPagina(p => p + delta); }
  return <div className="rounded-lg border border-slate-400/30 p-3">
    {documento && <div className="mb-3 flex items-center justify-between gap-2 text-sm"><button type="button" className="underline disabled:opacity-30" disabled={pagina <= 1 || renderizando} onClick={() => cambiar(-1)}>Página anterior</button><span aria-live="polite">Página {pagina} de {documento.numPages}</span><button type="button" className="underline disabled:opacity-30" disabled={pagina >= documento.numPages || renderizando} onClick={() => cambiar(1)}>Página siguiente</button></div>}
    {renderizando && <p role="status" className="py-3 text-sm">Preparando vista previa…</p>}
    {error && <p role="alert" className="py-3 text-sm text-red-500">{error}</p>}
    <div className="max-h-[650px] overflow-auto bg-slate-100"><canvas ref={canvas} aria-label={`PDF de ejemplo, página ${pagina}`} className="h-auto w-full bg-white" /></div>
  </div>;
}
