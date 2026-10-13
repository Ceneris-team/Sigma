import { Inter } from 'next/font/google';
import { AuthGuard } from '@/modules/auth/components/AuthGuard';
import { ThemeProvider } from '@/modules/theme/ThemeContext';
import '@/components/espacios/theme/lumina-glass.css';

const inter = Inter({ subsets: ['latin'], variable: '--font-inter' });

export default function EspaciosLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      {/* eslint-disable-next-line @next/next/no-page-custom-font -- regla pensada para Pages Router; en App Router React 19 hace hoist de <link> al <head> automáticamente */}
      <link
        href="https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:wght,FILL@100..700,0..1&display=swap"
        rel="stylesheet"
      />
      <AuthGuard>
        <ThemeProvider className={`min-h-screen w-full ${inter.variable}`}>
          {children}
        </ThemeProvider>
      </AuthGuard>
    </>
  );
}
