// From port to factory, with the truck positioned by job progress.
import { findLane } from '@bilty/shared';
import type { JobStatus } from '@/lib/types';
import { TruckIcon } from './ui';

export function progressOf(status: JobStatus): number {
  switch (status) {
    case 'FUNDED':
      return 6;
    case 'PICKED_UP':
      return 55;
    case 'DELIVERED':
    case 'PAID':
      return 100;
    default:
      return 0;
  }
}

export function RouteLine({
  from,
  to,
  status,
  compact,
}: {
  from: string;
  to: string;
  status: JobStatus;
  compact?: boolean;
}) {
  const lane = findLane(from, to);
  const progress = progressOf(status);
  const moving = status === 'PICKED_UP' || status === 'FUNDED';
  return (
    <div className="flex items-center gap-3">
      <Place code={from} name={lane?.fromName ?? from} compact={compact} />
      <div className="relative h-10 flex-1">
        <div className="absolute inset-x-0 top-1/2 border-t-2 border-dashed border-line-2" />
        <div
          className="absolute left-0 top-1/2 h-0.5 -translate-y-px bg-gradient-to-r from-saffron/40 to-saffron transition-all duration-1000"
          style={{ width: `${progress}%` }}
        />
        <div
          className="absolute top-1/2 -translate-y-1/2 text-saffron transition-all duration-1000"
          style={{ left: `calc(${progress}% - ${progress > 0 ? 36 : 0}px)` }}
        >
          <TruckIcon className={`w-9 ${moving ? 'truck-drive' : ''}`} />
        </div>
        {lane && (
          <span className="num absolute -bottom-2 left-1/2 -translate-x-1/2 text-[10px] text-faint">
            ~{lane.distanceKm} km
          </span>
        )}
      </div>
      <Place code={to} name={lane?.toName ?? to} align="right" compact={compact} />
    </div>
  );
}

function Place({
  code,
  name,
  align,
  compact,
}: {
  code: string;
  name: string;
  align?: 'right';
  compact?: boolean;
}) {
  return (
    <div className={`min-w-0 ${align === 'right' ? 'text-right' : ''}`}>
      <p className="num text-[11px] font-semibold tracking-widest text-saffron">{code}</p>
      {!compact && <p className="max-w-[9rem] truncate text-sm text-muted">{name}</p>}
    </div>
  );
}
