'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useState } from 'react';
import { IconLogout, IconMoon, IconSun } from '@tabler/icons-react';
import { useAuth } from '@/modules/auth/hooks/useAuth';
import { useTheme } from '@/modules/theme/ThemeContext';
import { GlassButton } from '@/components/espacios/ui/GlassButton';
import { GlassModal } from '@/components/espacios/ui/GlassModal';
import styles from './Projects.module.css';

export function WorkspaceHeader({ current }: { current: 'projects' | 'organizations' }) {
  const { usuario, logout } = useAuth();
  const { theme, setTheme } = useTheme();
  const [exitModalOpen, setExitModalOpen] = useState(false);
  const admin = usuario?.rol.nombre === 'owner';
  const initials = admin ? 'AD' : [usuario?.nombres[0], usuario?.apellidos[0]].join('').toUpperCase();

  return (
    <>
      <header className={styles.header}>
        <nav className={styles.container} aria-label="Principal">
          <Image src={theme === 'dark' ? '/images/sigma-dark.png' : '/images/sigma-logo.png'} alt="Sigma" width={96} height={54} priority />
          <div className={styles.tabs}>
            <Link href="/seleccionar-espacio" aria-current={current === 'projects' ? 'page' : undefined}>Proyectos</Link>
            <Link href="/organizaciones" aria-current={current === 'organizations' ? 'page' : undefined}>Organizaciones</Link>
          </div>
          <div className={styles.account}>
            <div role="group" aria-label="Apariencia" className={styles.appearance}>
              <button type="button" aria-label="Modo día" aria-pressed={theme === 'light'} onClick={() => setTheme('light')}>
                <IconSun size={17} aria-hidden="true" /><span>Día</span>
              </button>
              <button type="button" aria-label="Modo noche" aria-pressed={theme === 'dark'} onClick={() => setTheme('dark')}>
                <IconMoon size={17} aria-hidden="true" /><span>Noche</span>
              </button>
            </div>
            <span className={styles.avatar}>{initials}</span>
            <span>{admin ? 'Administrador' : usuario?.rol.etiqueta}</span>
            <button type="button" aria-label="Cerrar sesión" title="Cerrar sesión" onClick={() => setExitModalOpen(true)}>
              <IconLogout size={20} aria-hidden="true" />
            </button>
          </div>
        </nav>
      </header>
      <GlassModal open={exitModalOpen} onClose={() => setExitModalOpen(false)} title="Cerrar sesión">
        <p className="mb-8 text-sm text-[var(--lg-on-surface-variant)]">Volverás al inicio de sesión.</p>
        <div className="flex gap-3">
          <GlassButton variant="danger" type="button" className="flex-1" onClick={logout}>
            Cerrar sesión
          </GlassButton>
          <GlassButton variant="ghost" type="button" className="flex-1" onClick={() => setExitModalOpen(false)}>
            Cancelar
          </GlassButton>
        </div>
      </GlassModal>
    </>
  );
}
