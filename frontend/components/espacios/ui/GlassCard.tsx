import type { HTMLAttributes } from 'react';

export function GlassCard({ className = '', ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={`glass-card rounded-xl p-6 ${className}`} {...props} />;
}
