import { Inter } from 'next/font/google';
import { AuthGuard } from '@/modules/auth/components/AuthGuard';
import { ThemeProvider } from '@/modules/theme/ThemeContext';
import { AppShell } from '@/components/shell/AppShell';
import '@/components/espacios/theme/lumina-glass.css';

const inter = Inter({ subsets: ['latin'], variable: '--font-inter' });

/**
 * San Martín (y cualquier proyecto con la plantilla SM) con el mismo shell que
 * Cerro Verde: AppShell + ThemeProvider (Fase 3). Antes este layout tenía su
 * propia barra (Sidebar.tsx), su topbar, su diccionario de títulos y un panel
 * de personalización con menú static/slim/horizontal que no se guardaba en
 * ningún sitio: todo eso lo sustituye el shell único.
 */
export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      {/* eslint-disable-next-line @next/next/no-page-custom-font -- regla pensada para Pages Router; en App Router React 19 hace hoist de <link> al <head> automáticamente */}
      <link
        href="https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:wght,FILL@100..700,0..1&display=swap"
        rel="stylesheet"
      />
      <AuthGuard>
        <ThemeProvider className={`min-h-screen w-full ${inter.variable}`}>
          <AppShell contenidoClassName="flex-1 p-6">{children}</AppShell>
        </ThemeProvider>
      </AuthGuard>
    </>
  );
}
