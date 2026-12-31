'use client';

import { useRef, useState } from 'react';
import { IconMenu2, IconMoon, IconPalette, IconSun, IconLogout, IconCheck } from '@tabler/icons-react';
import { useAuth } from '@/modules/auth/hooks/useAuth';
import { ROL_OWNER } from '@/modules/auth/monitorista-access';
import { useTheme } from '@/modules/theme/ThemeContext';
import { COLORES_PROYECTO, paletaProyecto } from '@/modules/theme/acento';
import { useEspacioContext } from '@/modules/espacios/EspacioContext';
import { EspacioSidebar } from '@/components/espacios/panel/EspacioSidebar';
import { GlassModal } from '@/components/espacios/ui/GlassModal';
import { getErrorMessage } from '@/lib/api';

interface AppHeaderProps {
  onSalirDelProyecto: () => void;
  onPreview: (color: string | null) => void;
}

export function AppHeader({ onSalirDelProyecto, onPreview }: AppHeaderProps) {
  const { usuario } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { espacio, actualizar } = useEspacioContext();
  const [menu, setMenu] = useState(false);
  const picker = useRef<HTMLDivElement>(null);
  const [color, setColor] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const light = theme === 'light';
  const selected = paletaProyecto(color ?? espacio.colorRgb);
  const owner = usuario?.rol?.nombre === ROL_OWNER;

  function preview(rgb: string | null) {
    setError('');
    setColor(rgb);
    onPreview(rgb);
  }

  async function save() {
    if (!color || saving) return;
    setSaving(true);
    try {
      await actualizar({ colorRgb: color });
      picker.current?.hidePopover();
      preview(null);
    } catch (e) {
      setError(getErrorMessage(e, 'No se pudo guardar el color.'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <header className="lg-top">
        <button className="lg-mobile" aria-label="Abrir menú" onClick={() => setMenu(true)}><IconMenu2 /></button>
        <span className="lg-brand"><b>Σ</b> SIGMA</span>
        <span className="lg-title">Administración</span>
        <span className="lg-mobile lg-name">{espacio.nombre}</span>
        <span className="lg-account">{usuario?.nombres} {usuario?.apellidos}　·　{usuario?.rol?.etiqueta}</span>
        {owner && <>
          <button popoverTarget="project-color" aria-label="Color del proyecto" title="Color del proyecto" disabled={saving}>
            <IconPalette size={21} color="var(--lg-primary)" />
          </button>
          <div id="project-color" className="lg-picker" ref={picker} popover="auto"
            onToggle={e => { if (e.newState === 'closed') preview(null); }}>
            <strong>Color del proyecto</strong>
            <p>Se aplicará a todos los usuarios de {espacio.nombre}.</p>
            <div className="lg-swatches">
              {COLORES_PROYECTO.map(c => (
                <button key={c.rgb} disabled={saving} aria-pressed={selected === c} aria-label={c.nombre} title={c.nombre}
                  style={{ background: light ? c.claro : c.oscuro }} onClick={() => preview(c.rgb)}>
                  {selected === c && <IconCheck size={20} />}
                </button>
              ))}
            </div>
            <p aria-live="polite">{selected?.nombre ?? 'Personalizado'}</p>
            {error && <p role="alert">{error}</p>}
            <div className="flex gap-2">
              <button className="lg-action" disabled={saving} onClick={() => picker.current?.hidePopover()}>Cancelar</button>
              <button className="lg-action lg-primary" disabled={saving || !color || selected === paletaProyecto(espacio.colorRgb)} onClick={save}>
                {saving ? 'Guardando…' : 'Guardar color'}
              </button>
            </div>
          </div>
        </>}
        <button onClick={toggleTheme} aria-label={light ? 'Cambiar a modo oscuro' : 'Cambiar a modo claro'}>
          {light ? <IconMoon size={19} /> : <IconSun size={19} />}
        </button>
        <button onClick={onSalirDelProyecto} title="Salir del proyecto" aria-label="Salir del proyecto"><IconLogout size={19} /></button>
      </header>
      <GlassModal open={menu} title="Administración" onClose={() => setMenu(false)}>
        <div onClick={e => { if ((e.target as Element).closest('a')) setMenu(false); }}>
          <EspacioSidebar mobile espacio={espacio} onSalir={() => { setMenu(false); onSalirDelProyecto(); }} />
        </div>
      </GlassModal>
    </>
  );
}
