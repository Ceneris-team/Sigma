'use client';

import IconAdjustmentsHorizontal from '@tabler/icons-react/dist/esm/icons/IconAdjustmentsHorizontal';
import type { MenuType, MenuColor } from '@/app/(dashboard)/layout';

interface ConfigPanelProps {
  open: boolean;
  isDark: boolean;
  menuType: MenuType;
  menuColor: MenuColor;
  onMenuTypeChange: (t: MenuType) => void;
  onMenuColorChange: (c: MenuColor) => void;
}

const MENU_TYPES: { value: MenuType; label: string }[] = [
  { value: 'static', label: 'Static' },
  { value: 'horizontal', label: 'Horizontal' },
  { value: 'slim', label: 'Slim' },
];

const MENU_COLORS: { value: MenuColor; label: string }[] = [
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

export default function ConfigPanel({
  open, isDark, menuType, menuColor,
  onMenuTypeChange, onMenuColorChange,
}: ConfigPanelProps) {
  const bg = isDark ? 'bg-[#0e1c2f]' : 'bg-white';
  const border = isDark ? 'border-white/[0.07]' : 'border-black/[0.08]';
  const textMain = isDark ? 'text-[#7a9ab5]' : 'text-[#5b7a8e]';
  const textMuted = isDark ? 'text-[#3d5a72]' : 'text-[#8faab8]';

  return (
    <div
      className={`
        fixed top-0 right-0 h-full w-[220px] z-20
        flex flex-col gap-5 p-5 overflow-y-auto
        border-l transition-transform duration-200
        ${bg} ${border}
        ${open ? 'translate-x-0' : 'translate-x-full'}
      `}
    >
      <div className={`flex items-center gap-2 text-[13px] font-medium ${textMain}`}>
        <IconAdjustmentsHorizontal size={15} className={textMuted} />
        Personalización
      </div>

      <div>
        <p className={`text-[9px] font-medium uppercase tracking-[0.08em] mb-2 ${textMuted}`}>
          Menu type
        </p>
        <div className="flex flex-wrap gap-[5px]">
          {MENU_TYPES.map((t) => (
            <button
              key={t.value}
              onClick={() => onMenuTypeChange(t.value)}
              className={`
                px-3 py-[4px] rounded-full text-[11.5px] border transition-colors
                ${menuType === t.value
                  ? 'bg-[#185FA5] text-white border-[#185FA5]'
                  : `${isDark ? 'border-white/10 text-[#7a9ab5] hover:bg-[#1a3a5c] hover:text-[#5ba3d9]' : 'border-black/10 text-[#5b7a8e] hover:bg-[#deeef9] hover:text-[#185FA5]'}`
                }
              `}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      <div>
        <p className={`text-[9px] font-medium uppercase tracking-[0.08em] mb-2 ${textMuted}`}>
          Menu color
        </p>
        <div className="flex flex-wrap gap-[5px]">
          {MENU_COLORS.map((c) => (
            <button
              key={c.value}
              onClick={() => onMenuColorChange(c.value)}
              className={`
                px-3 py-[4px] rounded-full text-[11.5px] border transition-colors
                ${menuColor === c.value
                  ? 'bg-[#185FA5] text-white border-[#185FA5]'
                  : `${isDark ? 'border-white/10 text-[#7a9ab5] hover:bg-[#1a3a5c] hover:text-[#5ba3d9]' : 'border-black/10 text-[#5b7a8e] hover:bg-[#deeef9] hover:text-[#185FA5]'}`
                }
              `}
            >
              {c.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
