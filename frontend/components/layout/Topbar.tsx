'use client';

import IconBell from '@tabler/icons-react/dist/esm/icons/IconBell';
import IconHelp from '@tabler/icons-react/dist/esm/icons/IconHelp';

interface TopbarProps {
  isDark: boolean;
  pageTitle: string;
}

export default function Topbar({ isDark, pageTitle }: TopbarProps) {
  const bg = isDark ? 'bg-[#0e1c2f]' : 'bg-white';
  const border = isDark ? 'border-white/[0.07]' : 'border-black/[0.08]';
  const textMain = isDark ? 'text-[#7a9ab5]' : 'text-[#5b7a8e]';
  const textMuted = isDark ? 'text-[#3d5a72]' : 'text-[#8faab8]';
  const btnBorder = isDark ? 'border-white/[0.07]' : 'border-black/[0.08]';
  const btnHover = isDark ? 'hover:bg-[#1a3a5c] hover:text-[#5ba3d9]' : 'hover:bg-[#deeef9] hover:text-[#185FA5]';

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
