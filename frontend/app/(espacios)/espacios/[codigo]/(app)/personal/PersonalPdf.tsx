'use client';

import dynamic from 'next/dynamic';

// ── Dynamic import with SSR disabled ──
// This component reads localStorage for cache on mount.
// By disabling SSR, we avoid hydration mismatches (server renders 0,
// client reads 9 from cache → mismatch error).
// It also means the component initializes with cached data immediately
// on the client — no "flash of zeros" when navigating back.
const PersonalContent = dynamic(
  () => import('./PersonalContent'),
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
        Cargando módulo de personal...
      </div>
    ),
  }
);

export default function PersonalPage({ vista = 'trabajadores' }: { vista?: 'trabajadores' | 'monitoristas' }) {
  return <PersonalContent vista={vista} />;
}
