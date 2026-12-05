// How one load moves, in five steps, beside the post-a-load form.
import type { ReactNode } from 'react';

function Icon({ children }: { children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className="size-5"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {children}
    </svg>
  );
}

const STEPS: { icon: ReactNode; title: string; text: string }[] = [
  {
    icon: (
      <Icon>
        <circle cx="10.5" cy="10.5" r="6" />
        <path d="M15 15l5 5M8 10.5h5M10.5 8v5" />
      </Icon>
    ),
    title: 'Carriers found on ENS',
    text: 'The broker reads its fleet from carriers.bilty.eth. Every bid is signed and checked against the carrier ENS address.',
  },
  {
    icon: (
      <Icon>
        <path d="M13.5 4.5l6 6M10.5 7.5l6 6M12 6l-4.5 4.5 6 6L18 12M9 13.5l-5.5 5.5 1.5 1.5 5.5-5.5" />
      </Icon>
    ),
    title: 'Short auction, one counter-offer',
    text: 'Carrier agents bid, then the broker counters once at the median bid minus 5%.',
  },
  {
    icon: (
      <Icon>
        <path d="M8 4h8v5a4 4 0 0 1-8 0zM8 6H5.5a2.5 2.5 0 0 0 2.5 4M16 6h2.5a2.5 2.5 0 0 1-2.5 4M12 13v3.5M8.5 20h7M10 16.5h4" />
      </Icon>
    ),
    title: 'Winner picked by fixed rules',
    text: 'Price, ETA and reputation decide. The LLM only parses text and explains, and its numbers are checked.',
  },
  {
    icon: (
      <Icon>
        <path d="M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6z" />
        <path d="M14 9.6c-.4-.7-1.1-1.1-2-1.1-1.1 0-2 .6-2 1.5s.9 1.3 2 1.5 2 .6 2 1.5-.9 1.5-2 1.5c-.9 0-1.6-.4-2-1.1M12 7.5v1M12 14.5v1" />
      </Icon>
    ),
    title: 'USDC escrow on Hedera',
    text: 'The shipper funds BiltyEscrow. 30% is released at pickup, 70% plus the broker fee at delivery.',
  },
  {
    icon: (
      <Icon>
        <rect x="7" y="2.5" width="10" height="19" rx="2.2" />
        <path d="M9.5 14.5c1.2-2.2 1.8-4 2.6-4s-.6 3 .4 3 1-1 1.8-1M11 18.5h2" />
      </Icon>
    ),
    title: 'Receiver signs on their phone',
    text: 'A signed proof of delivery closes the job, and the carrier reputation is written back to ENS.',
  },
];

export function Flow() {
  return (
    <div className="card p-5 sm:p-6">
      <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-faint">
        How a load moves
      </p>
      <h2 className="mt-1 font-display text-2xl font-bold tracking-tight">
        One load, five agents, zero phone calls
      </h2>
      <ol className="mt-5 space-y-0">
        {STEPS.map((step, i) => (
          <li key={step.title} className="relative flex gap-4 pb-5 last:pb-0">
            {i < STEPS.length - 1 && (
              <span className="absolute left-[19px] top-11 bottom-1 w-px bg-line-2" aria-hidden />
            )}
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-saffron/10 text-saffron ring-1 ring-inset ring-saffron/25">
              {step.icon}
            </span>
            <div className="min-w-0 pt-0.5">
              <p className="font-semibold">
                <span className="num mr-2 text-xs text-saffron">0{i + 1}</span>
                {step.title}
              </p>
              <p className="mt-0.5 text-sm leading-relaxed text-muted">{step.text}</p>
            </div>
          </li>
        ))}
      </ol>
      <p className="mt-5 flex items-center gap-2 border-t border-line pt-4 text-xs text-muted">
        <span className="grid size-6 place-items-center rounded-full bg-text font-display text-[11px] font-extrabold text-ink">
          H
        </span>
        Powered by Hedera: every event, revenue and cost line is public on HCS.
      </p>
    </div>
  );
}
