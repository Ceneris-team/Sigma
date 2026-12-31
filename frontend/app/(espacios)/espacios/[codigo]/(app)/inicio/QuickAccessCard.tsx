import Link from 'next/link';
import { IconArrowRight } from '@tabler/icons-react';

export function QuickAccessCard({
  href,
  icon,
  title,
  subtitle,
  foto,
  children,
}: {
  href: string;
  icon: React.ReactNode;
  title: string;
  subtitle: string;
  foto: string;
  /** Conteos de lo que espera en el módulo. */
  children?: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      className="group relative isolate flex min-h-48 flex-col justify-between gap-7 overflow-hidden rounded-2xl bg-[#06101c] p-5 text-white focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--lg-primary)] sm:p-6"
    >
      <span
        aria-hidden="true"
        className="absolute inset-0 -z-10 bg-cover bg-center motion-safe:transition-transform motion-safe:duration-500 motion-safe:group-hover:scale-105"
        style={{ backgroundImage: `linear-gradient(0deg, #060e18 0%, #06101ce6 33%, #04101b33 85%), url(${foto})` }}
      />
      <div className="flex items-start justify-between gap-3">
        <span className="rounded-xl border border-white/20 bg-[#061421]/85 p-2.5 text-[var(--lg-accent-on-photo)]">{icon}</span>
        <div className="flex flex-wrap justify-end gap-2">{children}</div>
      </div>
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-2xl font-bold tracking-tight">{title}</p>
          <p className="mt-1 text-sm text-slate-200">{subtitle}</p>
        </div>
        <IconArrowRight size={22} className="shrink-0 text-[var(--lg-accent-on-photo)] motion-safe:transition-transform motion-safe:group-hover:translate-x-1" />
      </div>
    </Link>
  );
}
