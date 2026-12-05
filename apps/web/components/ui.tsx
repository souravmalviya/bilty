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
  muted: 'text-muted bg-tint/5 ring-tint/10',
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
      ? 'bg-saffron text-on-accent hover:bg-saffron-2 font-semibold'
      : variant === 'outline'
        ? 'ring-1 ring-inset ring-line-2 hover:bg-tint/5 text-text'
        : 'text-muted hover:text-text hover:bg-tint/5';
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
      className="focus-ring rounded-lg px-3 py-1.5 text-sm text-muted transition hover:bg-tint/5 hover:text-text"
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
      className="inline-block shrink-0 rounded-full ring-1 ring-tint/10"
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

// The Bilty brand mark: a geometric B whose stem is an orange road. The B takes the text colour
// (white on dark, ink on light); the lane dashes are cut-outs, so the mark works on any background.
const MARK_B =
  'M24 4H74C84 4 91 11 91 20C91 27 87 32 82 35C91 38 97 45 97 54C97 65 89 72 77 72H46L65.3 35H72' +
  'C76.5 35 79 31.5 79 27.2C79 22.8 76 19.5 72 19.5H20Z' +
  'M66 46H76C80 46 82.5 48.5 82.5 51.5C82.5 54.5 80 57 76 57H60.3Z';
const MARK_LEAF = 'M10 72C11 52 19 33 34 26.5Q37 25 41 25H68L13.9 72Z';
const MARK_ROAD =
  'M16.5 72L65.9 29.1L43.5 72Z' +
  Array.from({ length: 7 }, (_, i) => {
    // Lane dashes along the road centre line, as thin parallelograms.
    const [ux, uy, nx, ny] = [0.6419, -0.7672, 0.5754, 0.4814];
    const sx = 35 + ux * i * 5.4;
    const sy = 66 + uy * i * 5.4;
    const ex = sx + ux * 2.6;
    const ey = sy + uy * 2.6;
    const p = (x: number, y: number) => `${x.toFixed(2)} ${y.toFixed(2)}`;
    return `M${p(sx + nx, sy + ny)}L${p(ex + nx, ey + ny)}L${p(ex - nx, ey - ny)}L${p(sx - nx, sy - ny)}Z`;
  }).join('');
export const BRAND_ORANGE = '#f7931e';
export const MARK_PATHS = { b: MARK_B, leaf: MARK_LEAF, road: MARK_ROAD };

export function BiltyMark({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="8 2 91 72" className={className} aria-hidden>
      <path d={MARK_B} fill="currentColor" fillRule="evenodd" />
      <path d={MARK_LEAF} fill={BRAND_ORANGE} />
      <path d={MARK_ROAD} fill={BRAND_ORANGE} fillRule="evenodd" />
    </svg>
  );
}

// A container truck glyph (ribbed 40ft box on a trailer, cab with windscreen, four wheels) for
// route lines. One even-odd path, so ribs, windscreen and hubs are true cut-outs.
const wheel = (cx: number) =>
  `M${cx - 2.9} 21a2.9 2.9 0 1 0 5.8 0a2.9 2.9 0 1 0-5.8 0Z` +
  `M${cx - 1.6} 21a1.6 1.6 0 1 0 3.2 0a1.6 1.6 0 1 0-3.2 0Z` +
  `M${cx - 0.9} 21a.9.9 0 1 0 1.8 0a.9.9 0 1 0-1.8 0Z`;

export const TRUCK_PATH = [
  'M2.5 2h26A1.5 1.5 0 0 1 30 3.5V15H1V3.5A1.5 1.5 0 0 1 2.5 2Z',
  ...[5.75, 10.25, 14.75, 19.25, 23.75].map((x) => `M${x} 4.5h1.5v8h-1.5Z`),
  'M1 16h31v1.8H1Z',
  'M33.5 5h7.3a1.5 1.5 0 0 1 1.2.6l4.1 5.4a2 2 0 0 1 .4 1.2v5.6H32.5V6a1 1 0 0 1 1-1Z',
  'M35 7.2h5.3l3.3 4.3H35Z',
  ...[7.5, 13.5, 36, 43].map(wheel),
].join('');

export function TruckIcon({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 24" className={className} aria-hidden>
      <path d={TRUCK_PATH} fill="currentColor" fillRule="evenodd" />
    </svg>
  );
}
