// Small UI building blocks shared by every screen.
import Link from 'next/link';
import type { ReactNode } from 'react';
import type { Tone } from '@/lib/format';

const TONES: Record<Tone, string> = {
  saffron: 'text-saffron bg-saffron/10 ring-saffron/25',
  go: 'text-go bg-go/10 ring-go/25',
  stop: 'text-stop bg-stop/10 ring-stop/25',
  info: 'text-info bg-info/10 ring-info/25',
  warn: 'text-warn bg-warn/10 ring-warn/25',
  muted: 'text-muted bg-white/5 ring-white/10',
};

export function Pill({
  tone = 'muted',
  live,
  children,
}: {
  tone?: Tone;
  live?: boolean;
  children: ReactNode;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${TONES[tone]}`}
    >
      {live && <span className="size-1.5 rounded-full bg-current animate-pulse-dot" />}
      {children}
    </span>
  );
}

export function Card({ className = '', children }: { className?: string; children: ReactNode }) {
  return <div className={`card ${className}`}>{children}</div>;
}

export function Eyebrow({ children }: { children: ReactNode }) {
  return (
    <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-faint">{children}</p>
  );
}

export function SectionTitle({
  eyebrow,
  title,
  action,
}: {
  eyebrow?: string;
  title: string;
  action?: ReactNode;
}) {
  return (
    <div className="mb-4 flex items-end justify-between gap-4">
      <div>
        {eyebrow && <Eyebrow>{eyebrow}</Eyebrow>}
        <h2 className="mt-1 font-display text-xl font-bold tracking-tight">{title}</h2>
      </div>
      {action}
    </div>
  );
}

export function Stat({
  label,
  value,
  sub,
  tone,
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  tone?: 'go' | 'stop' | 'saffron';
}) {
  const color =
    tone === 'go'
      ? 'text-go'
      : tone === 'stop'
        ? 'text-stop'
        : tone === 'saffron'
          ? 'text-saffron'
          : '';
  return (
    <div className="card px-4 py-3.5">
      <p className="text-xs text-muted">{label}</p>
      <p className={`num mt-1 text-2xl font-semibold tracking-tight ${color}`}>{value}</p>
      {sub && <p className="mt-0.5 text-xs text-faint">{sub}</p>}
    </div>
  );
}

type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'ghost' | 'outline';
  busy?: boolean;
};

export function Button({
  variant = 'primary',
  busy,
  className = '',
  children,
  disabled,
  ...props
}: ButtonProps) {
  const styles =
    variant === 'primary'
      ? 'bg-saffron text-ink hover:bg-saffron-2 font-semibold'
      : variant === 'outline'
        ? 'ring-1 ring-inset ring-line-2 hover:bg-white/5 text-text'
        : 'text-muted hover:text-text hover:bg-white/5';
  return (
    <button
      {...props}
      disabled={disabled || busy}
      className={`focus-ring inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm transition disabled:cursor-not-allowed disabled:opacity-50 ${styles} ${className}`}
    >
      {busy && (
        <span className="size-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />
      )}
      {children}
    </button>
  );
}

export function ExtLink({
  href,
  children,
  className = '',
}: {
  href: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className={`focus-ring inline-flex items-center gap-1 text-info hover:underline ${className}`}
    >
      {children}
      <svg viewBox="0 0 16 16" className="size-3 opacity-70" aria-hidden>
        <path d="M6 3h7v7M13 3 4 12" stroke="currentColor" strokeWidth="1.6" fill="none" />
      </svg>
    </a>
  );
}

export function NavLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link
      href={href}
      className="focus-ring rounded-lg px-3 py-1.5 text-sm text-muted transition hover:bg-white/5 hover:text-text"
    >
      {children}
    </Link>
  );
}

/** A deterministic gradient avatar for an address or ENS name. */
export function Identicon({ seed, size = 32 }: { seed: string; size?: number }) {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  const h1 = hash % 360;
  const h2 = (h1 + 40 + (hash % 80)) % 360;
  return (
    <span
      aria-hidden
      className="inline-block shrink-0 rounded-full ring-1 ring-white/10"
      style={{
        width: size,
        height: size,
        background: `radial-gradient(circle at 30% 30%, hsl(${h1} 85% 65%), hsl(${h2} 70% 38%))`,
      }}
    />
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return (
    <div className="card grid place-items-center px-6 py-12 text-center text-sm text-muted">
      {children}
    </div>
  );
}

export function TruckIcon({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 24" className={className} aria-hidden>
      <rect x="1" y="5" width="30" height="13" rx="2" fill="currentColor" opacity="0.9" />
      <path d="M32 9h7l6 5v4H32z" fill="currentColor" />
      <rect x="35" y="10.5" width="4.5" height="3.2" rx="0.6" fill="#0a0c0f" opacity="0.6" />
      <circle cx="9" cy="20" r="3" fill="#0a0c0f" stroke="currentColor" strokeWidth="2" />
      <circle cx="23" cy="20" r="3" fill="#0a0c0f" stroke="currentColor" strokeWidth="2" />
      <circle cx="39" cy="20" r="3" fill="#0a0c0f" stroke="currentColor" strokeWidth="2" />
    </svg>
  );
}
