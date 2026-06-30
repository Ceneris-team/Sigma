export function TransitionOverlay({ visible }: { visible: boolean }) {
  return (
    <div
      className={`transition-overlay fixed inset-0 bg-[var(--lg-background)] z-[1000] pointer-events-none ${
        visible ? 'opacity-100' : 'opacity-0'
      }`}
    />
  );
}
