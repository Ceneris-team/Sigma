'use client';

import { ReactNode } from 'react';
import { ThemeProvider } from '@/modules/theme/ThemeContext';

export function CerroVerdeWrapper({
  children,
  className = '',
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <ThemeProvider className={`min-h-screen w-full ${className}`}>
      {children}
    </ThemeProvider>
  );
}
