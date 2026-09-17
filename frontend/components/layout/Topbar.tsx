'use client';

import Link from 'next/link';
import { IconBell, IconHelp, IconMoon, IconSun } from '@tabler/icons-react';
import { DemoBadge } from './DemoBadge';

interface TopbarProps {
  isDark:          boolean;
  pageTitle:       string;
  alertasCount?:   number;  // ← nuevo, opcional para no romper nada
  /** Modo día/noche. Solo llega en entornos demo; sin él no se muestra el botón. */
  onToggleTheme?:  () => void;
}

export default function Topbar({ isDark, pageTitle, alertasCount = 0, onToggleTheme }: TopbarProps) {
  const bg        = isDark ? 'bg-[#0e1c2f]'       : 'bg-white';
  const border    = isDark ? 'border-white/[0.07]' : 'border-black/[0.08]';
  const textMain  = isDark ? 'text-[#7a9ab5]'      : 'text-[#5b7a8e]';
  const textMuted = isDark ? 'text-[#3d5a72]'      : 'text-[#8faab8]';
  const btnBorder = isDark ? 'border-white/[0.07]' : 'border-black/[0.08]';
  const btnHover  = isDark
    ? 'hover:bg-[#1a3a5c] hover:text-[#5ba3d9]'
    : 'hover:bg-[#deeef9] hover:text-[#185FA5]';

  return (
    <header className={`h-[50px] flex items-center px-5 gap-2 border-b flex-shrink-0 ${bg} ${border}`}>
      <span className={`text-[12px] ${textMuted}`}>SIGMA</span>
      <span className={`text-[12px] ${textMuted}`}>/</span>
      <span className={`text-[13.5px] font-medium ${textMain}`}>{pageTitle}</span>
      <DemoBadge className="ml-3" />

      <div className="ml-auto flex gap-2">

        {onToggleTheme && (
          <button
            type="button"
            onClick={onToggleTheme}
            className={`w-[30px] h-[30px] rounded-[7px] flex items-center justify-center border transition-colors ${textMain} ${btnBorder} ${btnHover}`}
            aria-label={isDark ? 'Cambiar a modo día' : 'Cambiar a modo noche'}
            title={isDark ? 'Modo día' : 'Modo noche'}
          >
            {isDark ? <IconSun size={15} /> : <IconMoon size={15} />}
          </button>
        )}

        {/* Campana con badge */}
        <Link
          href="/equipos/alertas"
          className={`relative w-[30px] h-[30px] rounded-[7px] flex items-center justify-center border transition-colors ${textMain} ${btnBorder} ${btnHover}`}
          aria-label={alertasCount > 0 ? `${alertasCount} alertas pendientes` : 'Notificaciones'}
        >
          <IconBell size={15} />
          {alertasCount > 0 && (
            <span className="absolute -top-[4px] -right-[4px] min-w-[15px] h-[15px] px-[3px] text-[8px] font-bold rounded-full bg-red-500 text-white flex items-center justify-center leading-none">
              {alertasCount > 99 ? '99+' : alertasCount}
            </span>
          )}
        </Link>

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