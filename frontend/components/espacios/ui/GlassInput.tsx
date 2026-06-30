import type { InputHTMLAttributes, LabelHTMLAttributes, ReactNode } from 'react';

export function GlassLabel({ className = '', ...props }: LabelHTMLAttributes<HTMLLabelElement>) {
  return (
    <label
      className={`block text-xs font-semibold uppercase tracking-wider text-[var(--lg-on-surface-variant)] mb-2 ${className}`}
      {...props}
    />
  );
}

export function GlassInput({ className = '', ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={`w-full bg-white/5 border-b border-white/10 rounded-t-md px-4 py-3 text-[var(--lg-on-surface)] focus:outline-none focus:border-[var(--lg-primary-fixed-dim)] focus:bg-white/10 transition-colors text-base ${className}`}
      {...props}
    />
  );
}

export function GlassField({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div>
      <GlassLabel>{label}</GlassLabel>
      {children}
    </div>
  );
}
