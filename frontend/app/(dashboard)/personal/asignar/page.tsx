'use client';

import dynamic from 'next/dynamic';

const PersonalAsignarContent = dynamic(
  () => import('./PersonalAsignarContent'),
  {
    ssr: false,
    loading: () => (
      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        minHeight: '300px',
        color: 'var(--text-muted, #94a3b8)',
        fontSize: '0.9rem',
      }}>
        Cargando módulo...
      </div>
    ),
  }
);

export default function PersonalAsignarPage() {
  return <PersonalAsignarContent />;
}
