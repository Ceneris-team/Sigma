'use client';

import dynamic from 'next/dynamic';

const FichasContent = dynamic(
  () => import('./FichasContent'),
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
        Cargando fichas de campo...
      </div>
    ),
  }
);

export default function FichasPage() {
  return <FichasContent />;
}