import type { ButtonHTMLAttributes } from 'react';

type Variant = 'primary' | 'ghost' | 'danger';

const VARIANT_CLASSES: Record<Variant, string> = {
  primary:
    'bg-[var(--lg-primary)] text-[var(--lg-on-primary)] shadow-[0_0_15px_rgba(0,245,255,0.3)] hover:shadow-[0_0_25px_rgba(0,245,255,0.5)] hover:scale-[1.02]',
  ghost:
    'bg-[var(--lg-surface-variant,rgba(255,255,255,0.05))] border border-[var(--lg-primary-fixed-dim)]/30 text-[var(--lg-primary-fixed-dim)] hover:bg-[var(--lg-primary-fixed-dim)]/10 hover:border-[var(--lg-primary-fixed-dim)]',
  danger:
    'bg-[var(--lg-error)]/10 border border-[var(--lg-error)]/30 text-[var(--lg-error)] hover:bg-[var(--lg-error)]/20',
};

interface GlassButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
}

export function GlassButton({ variant = 'primary', className = '', ...props }: GlassButtonProps) {
  return (
    <button
      className={`px-6 py-3 rounded-lg font-medium text-sm transition-all duration-200 flex items-center justify-center gap-2 ${VARIANT_CLASSES[variant]} ${className}`}
      {...props}
    />
  );
}
