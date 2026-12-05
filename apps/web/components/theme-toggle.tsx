'use client';
// Dark and light theme switch for the top bar. Dark is the default; the choice is saved in this
// browser and applied before first paint by the script in app/layout.tsx.
import { useSyncExternalStore } from 'react';

type Theme = 'dark' | 'light';
export const THEME_KEY = 'bilty-theme';

const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function current(): Theme {
  return document.documentElement.dataset['theme'] === 'light' ? 'light' : 'dark';
}

function apply(theme: Theme): void {
  document.documentElement.dataset['theme'] = theme;
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // Storage can be blocked (private window); the theme still applies for this visit.
  }
  listeners.forEach((listener) => listener());
}

function SunIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="size-4"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      aria-hidden
    >
      <circle cx="12" cy="12" r="4" />
      <path
        d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"
        strokeLinecap="round"
      />
    </svg>
  );
}

function MoonIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="size-4"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      aria-hidden
    >
      <path d="M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5a8.5 8.5 0 1 0 11 11z" strokeLinejoin="round" />
    </svg>
  );
}

export function ThemeToggle() {
  // null on the server: the saved theme is only known in the browser.
  const theme = useSyncExternalStore<Theme | null>(subscribe, current, () => null);
  const next: Theme = theme === 'light' ? 'dark' : 'light';
  return (
    <button
      type="button"
      onClick={() => apply(next)}
      aria-label={`Switch to ${next} mode`}
      title={`Switch to ${next} mode`}
      className="focus-ring grid size-7 place-items-center rounded-full text-muted ring-1 ring-line-2 transition-colors hover:bg-tint/5 hover:text-text"
    >
      {theme === 'light' ? <MoonIcon /> : theme === 'dark' ? <SunIcon /> : null}
    </button>
  );
}
