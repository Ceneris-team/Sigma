import type { Metadata } from 'next';
import { VerificarPdf } from './verificar-pdf';

export const metadata: Metadata = {
  title: 'Verificar cadena de custodia',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

export default async function VerificarDocumentoPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return (
    <main className="min-h-screen bg-[#eef3f7] px-4 py-12 text-[#132a3d] sm:py-24">
      <div className="mx-auto max-w-xl overflow-hidden rounded-xl border border-[#cad6df] bg-white">
        <header className="border-b border-[#dbe4ec] px-6 py-6 sm:px-9">
          <p className="mb-1 text-sm font-semibold text-[#315e80]">SIGMA · Cadena de custodia</p>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Verificar integridad del PDF</h1>
        </header>
        <VerificarPdf token={token} />
      </div>
    </main>
  );
}
