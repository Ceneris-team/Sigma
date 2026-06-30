'use client';

import { LuminaThemeContext, useLuminaThemeState } from '@/modules/espacios/useLuminaTheme';

interface LuminaThemeWrapperProps {
  children: React.ReactNode;
  className?: string;
}

export function LuminaThemeWrapper({ children, className }: LuminaThemeWrapperProps) {
  const theme = useLuminaThemeState();

  return (
    <LuminaThemeContext.Provider value={theme}>
      <div className={`${className ?? ''} ${theme.modoClaro ? 'lumina-light' : ''}`}>{children}</div>
    </LuminaThemeContext.Provider>
  );
}
