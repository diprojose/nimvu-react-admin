import type { OrderStatus } from '@/types';
import { STATUS_TONES } from '@/lib/order-status';
import { cn } from '@/lib/utils';

/** Píldora de estado de orden con el color del sistema de estados. */
export function StatusPill({ status, className }: { status: OrderStatus; className?: string }) {
  const tone = STATUS_TONES[status] ?? STATUS_TONES.PENDING;
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-xs font-medium',
        className,
      )}
      style={{ background: tone.bg, color: tone.fg, borderColor: tone.border }}
    >
      <span className="h-1.5 w-1.5 rounded-full" style={{ background: tone.dot }} />
      {tone.label}
    </span>
  );
}
