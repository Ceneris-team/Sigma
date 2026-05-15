'use client';

import { IconBell, IconHelp } from '@tabler/icons-react';

interface TopbarProps {
  isDark: boolean;
  pageTitle: string;
}

export default function Topbar({ isDark, pageTitle }: TopbarProps) {
  const bg = 'bg-[var(--sb-bg)]';
  const border = 'border-[var(--sb-border)]';
  const textMain = 'text-[var(--text-main)]';
  const textMuted = 'text-[var(--text-muted)]';
  const btnBorder = 'border-[var(--sb-border)]';
  const btnHover = 'hover:bg-[var(--active-bg)] hover:text-[var(--active-text)]';

  return (
    <header className={`h-[50px] flex items-center px-5 gap-2 border-b flex-shrink-0 ${bg} ${border}`}>
      <span className={`text-[12px] ${textMuted}`}>SIGMA</span>
      <span className={`text-[12px] ${textMuted}`}>/</span>
      <span className={`text-[13.5px] font-medium ${textMain}`}>{pageTitle}</span>
      <div className="ml-auto flex gap-2">
        <button
          className={`w-[30px] h-[30px] rounded-[7px] flex items-center justify-center border transition-colors ${textMain} ${btnBorder} ${btnHover}`}
          aria-label="Notificaciones"
        >
          <IconBell size={15} />
        </button>
        <button
          className={`w-[30px] h-[30px] rounded-[7px] flex items-center justify-center border transition-colors ${textMain} ${btnBorder} ${btnHover}`}
          aria-label="Ayuda"
        >
          <IconHelp size={15} />
        </button>
      </div>
    </header>
  );
}
