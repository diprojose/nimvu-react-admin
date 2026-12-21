import { useMemo, useState } from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { Boxes, Check, Copy, X } from 'lucide-react';
import { buildPrintSummary, printSummaryText } from '@/lib/print-summary';
import type { CustomColorSnapshot, Order } from '@/types';

export interface PrintSummaryDialogProps {
  /** Órdenes a resumir; null mantiene el diálogo cerrado. */
  orders: Order[] | null;
  onClose: () => void;
}

function Swatches({ colors }: { colors: CustomColorSnapshot[] }) {
  if (colors.length === 0) return null;
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[13px] text-stone-dark">
      {colors.map((c) => (
        <span key={c.part} className="inline-flex items-center gap-1">
          <span className="h-3 w-3 rounded-full border border-line" style={{ background: c.hex }} />
          {c.part}: {c.name}
        </span>
      ))}
    </span>
  );
}

/**
 * Lo que hay que sacar de la impresora para las órdenes seleccionadas:
 * cantidades sumadas por producto y variante, y los personalizados aparte.
 */
export function PrintSummaryDialog({ orders, onClose }: PrintSummaryDialogProps) {
  const summary = useMemo(() => (orders ? buildPrintSummary(orders) : null), [orders]);
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    if (!summary) return;
    try {
      await navigator.clipboard.writeText(printSummaryText(summary));
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      alert('No se pudo copiar. Intenta de nuevo.');
    }
  };

  return (
    <DialogPrimitive.Root open={!!orders} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-ink/40 backdrop-blur-[2px] data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0" />
        <DialogPrimitive.Content className="fixed left-1/2 top-1/2 z-50 flex max-h-[90vh] w-[calc(100%-1.5rem)] max-w-[600px] -translate-x-1/2 -translate-y-1/2 flex-col gap-[18px] overflow-y-auto rounded-[28px] border border-white bg-card p-6 shadow-[0_40px_90px_-20px_rgba(31,30,26,0.5)] data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 flex-none items-center justify-center rounded-[14px] bg-forest text-white">
              <Boxes className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <DialogPrimitive.Title className="font-serif text-[28px] font-normal leading-tight">
                Qué imprimir
              </DialogPrimitive.Title>
              <DialogPrimitive.Description className="text-sm text-muted-foreground">
                {summary
                  ? `${summary.totalUnits} piezas de ${summary.orderCount} ${summary.orderCount === 1 ? 'orden' : 'órdenes'}`
                  : ''}
              </DialogPrimitive.Description>
            </div>
            <DialogPrimitive.Close
              aria-label="Cerrar"
              className="flex h-[34px] w-[34px] flex-none items-center justify-center rounded-full border border-line bg-white hover:bg-cream"
            >
              <X className="h-4 w-4" />
            </DialogPrimitive.Close>
          </div>

          {summary && summary.skippedCancelled > 0 && (
            <div className="rounded-2xl border border-line bg-paper px-4 py-2.5 text-[13px] text-stone-dark">
              {summary.skippedCancelled === 1
                ? 'Se dejó fuera 1 orden cancelada.'
                : `Se dejaron fuera ${summary.skippedCancelled} órdenes canceladas.`}
            </div>
          )}

          {summary && summary.totalUnits === 0 && (
            <p className="py-6 text-center text-sm text-muted-foreground">No hay nada por imprimir en esta selección.</p>
          )}

          {summary && summary.groups.length > 0 && (
            <div className="flex flex-col gap-2">
              {summary.groups.map((g) => (
                <div key={`${g.productId}:${g.name}`} className="rounded-2xl bg-white p-3.5">
                  <div className="flex items-center gap-3">
                    {g.image ? (
                      <img src={g.image} alt="" className="h-10 w-10 flex-none rounded-[10px] object-cover" />
                    ) : (
                      <span className="h-10 w-10 flex-none rounded-[10px] bg-cream" />
                    )}
                    <span className="min-w-0 flex-1 truncate text-[15px] font-medium">{g.name}</span>
                    <span className="font-serif text-2xl leading-none">{g.quantity}</span>
                  </div>
                  <ul className="mt-2.5 flex flex-col gap-1.5 border-t border-line pt-2.5">
                    {g.lines.map((l) => (
                      <li key={l.key} className="flex items-start gap-3">
                        <span className="w-9 flex-none text-right text-[15px] font-semibold tabular-nums">{l.quantity} ×</span>
                        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                          <span className="text-[15px]">{l.variant}</span>
                          <Swatches colors={l.colors} />
                          {l.note && <span className="text-[13px] text-clay-ink">Nota: {l.note}</span>}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}

          {summary && summary.custom.length > 0 && (
            <div className="flex flex-col gap-2">
              <div className="text-[13px] font-medium uppercase tracking-[0.05em] text-muted-foreground">
                Personalizados · uno por uno
              </div>
              {summary.custom.map((p) => (
                <div key={p.key} className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-3.5">
                  <span className="w-9 flex-none text-right text-[15px] font-semibold tabular-nums">{p.quantity} ×</span>
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="text-[13px] text-stone-dark">
                      {p.productName}
                      {p.variant !== 'Original' && ` · ${p.variant}`} · {p.customer} · #{p.orderId.slice(0, 8)}
                    </span>
                    <span className="select-all whitespace-pre-line break-words font-mono text-lg leading-snug">
                      {p.isPetName ? p.text : `“${p.text}”`}
                    </span>
                    <Swatches colors={p.colors} />
                    {p.note && <span className="text-[13px] text-clay-ink">Nota: {p.note}</span>}
                  </span>
                </div>
              ))}
            </div>
          )}

          {summary && summary.totalUnits > 0 && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleCopy}
                className="flex h-11 items-center gap-2 rounded-full bg-black px-5 text-sm font-medium text-white hover:bg-forest"
              >
                {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                {copied ? 'Copiado' : 'Copiar lista'}
              </button>
            </div>
          )}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
