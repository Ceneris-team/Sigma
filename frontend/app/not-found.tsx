import Link from 'next/link';

/**
 * 404 de toda la app, con el aspecto de SIGMA (tema Lumina Glass). Lo ven,
 * entre otros, quienes abren un módulo que su espacio no tiene: proxy.ts
 * reescribe esa ruta a una que no existe (HT-03, OBS-53). Mismo diseño que la
 * página 503 de lib/pagina-error.ts.
 */
export default function NotFound() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-[#0d1515] px-4 text-[#dce4e4]">
      <div className="w-full max-w-[440px] rounded-2xl border border-[#3a494a] bg-[#192121] px-7 py-8 text-center">
        <p className="mb-5 text-[13px] font-semibold tracking-[0.18em] text-[#22d3ee]">SIGMA</p>
        <p className="mb-3 text-[44px] font-bold leading-none">404</p>
        <h1 className="mb-2.5 text-[19px] font-semibold">Página no disponible</h1>
        <p className="mb-6 text-sm leading-relaxed text-[#b9caca]">
          Esta página no existe o el módulo no está habilitado en este espacio.
        </p>
        <Link
          href="/"
          className="inline-block rounded-[10px] border border-[#22d3ee] bg-[#22d3ee] px-[18px] py-2.5 text-sm font-medium text-[#003739]"
        >
          Ir al inicio
        </Link>
      </div>
    </main>
  );
}
