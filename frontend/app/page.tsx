import Image from "next/image";

export default function Home() {
  return (
    <div className="flex flex-col min-h-screen items-center justify-center bg-zinc-50 font-sans dark:bg-black">
      <main className="flex flex-1 w-full max-w-3xl flex-col items-center justify-center py-20 px-8 bg-white dark:bg-zinc-950 shadow-sm sm:items-start">
        
        {/* Badge o Logo Pequeño */}
        <div className="mb-8 px-3 py-1 rounded-full bg-blue-50 text-blue-600 text-xs font-bold uppercase tracking-wider dark:bg-blue-900/30 dark:text-blue-400">
          Proyecto San Martín
        </div>

        <div className="flex flex-col items-center gap-8 text-center sm:items-start sm:text-left">
          <h1 className="text-4xl sm:text-5xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
            Plataforma <br />
            <span className="text-blue-600">San Martín</span>
          </h1>
          
          <p className="max-w-md text-lg leading-relaxed text-zinc-600 dark:text-zinc-400">
            Impulsando el crecimiento y la innovación tecnológica en la región. 
            Nuestra misión es transformar ideas en soluciones reales para la comunidad.
          </p>
        </div>

        {/* Footer simple */}
        <footer className="mt-20 pt-8 border-t border-zinc-100 w-full dark:border-zinc-800">
          <p className="text-sm text-zinc-500 dark:text-zinc-500">
            © 2026 Proyecto San Martín. En desarrollo. Ceneris
          </p>
        </footer>
      </main>
    </div>
  );
}
