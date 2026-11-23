import { useState } from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { Check, Copy, Info, MessageCircle, Truck, X } from 'lucide-react';
import { parseAddress } from '@/lib/dashboard';
import { cn } from '@/lib/utils';
import { CARRIER_LABELS, buildWhatsappMessage, buildWaLink } from '@/lib/shipping';
import type { ShippingCarrier } from '@/types';

export interface ShippingDialogProps {
  /** Orden que se está despachando; null mantiene el diálogo cerrado. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  order: any | null;
  saving: boolean;
  onClose: () => void;
  onSave: (values: { carrier: ShippingCarrier; tracking: string }) => void;
}

/**
 * Diálogo para registrar transportadora y número de guía.
 *
 * Vive en su propio componente a propósito. Antes el estado de estos dos campos
 * estaba en la página de Órdenes, así que cada tecla del número de guía
 * re-renderizaba la tabla entera —con su menú desplegable por fila— y escribir
 * se sentía congelado. Aquí el estado es local: al teclear solo se repinta el
 * diálogo.
 *
 * El padre lo monta con `key` por orden, así que los campos se inicializan solos
 * al abrirlo con otra orden. Eso evita tener que sincronizarlos con un efecto,
 * que dispara renders en cascada.
 */
export function ShippingDialog({ order, saving, onClose, onSave }: ShippingDialogProps) {
  const [carrier, setCarrier] = useState<ShippingCarrier | ''>(
    (order?.shippingCarrier as ShippingCarrier) || '',
  );
  const [tracking, setTracking] = useState<string>(order?.trackingNumber || '');
  const [copied, setCopied] = useState(false);

  const ready = !!carrier && !!tracking.trim();

  const message = () =>
    buildWhatsappMessage(
      order?.user?.name,
      order?.id ?? '',
      carrier as ShippingCarrier,
      tracking.trim(),
    );

  const handleCopy = async () => {
    if (!ready) return;
    try {
      await navigator.clipboard.writeText(message());
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      alert('No se pudo copiar al portapapeles.');
    }
  };

  const handleOpenWhatsapp = () => {
    if (!ready) return;
    const link = buildWaLink(order?.shippingAddress, message());
    if (!link) {
      alert('Esta orden no tiene un teléfono válido. Usa "Copiar mensaje" y pégalo en WhatsApp.');
      return;
    }
    window.open(link, '_blank');
  };

  const handleSave = () => {
    if (!ready) {
      alert('Selecciona transportadora y escribe el número de guía.');
      return;
    }
    onSave({ carrier: carrier as ShippingCarrier, tracking: tracking.trim() });
  };

  const addr = order ? parseAddress(order) : null;
  const units = order?.items?.reduce((s: number, i: { quantity: number }) => s + i.quantity, 0) || 0;
  const context = [
    order?.user?.name,
    [addr?.city, addr?.province || addr?.state].filter(Boolean).join(', '),
    units ? `${units} productos` : '',
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <DialogPrimitive.Root open={!!order} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-ink/40 backdrop-blur-[2px] data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0" />
        <DialogPrimitive.Content className="fixed left-1/2 top-1/2 z-50 flex max-h-[90vh] w-[calc(100%-1.5rem)] max-w-[540px] -translate-x-1/2 -translate-y-1/2 flex-col gap-[18px] overflow-y-auto rounded-[28px] border border-white bg-card p-6 shadow-[0_40px_90px_-20px_rgba(31,30,26,0.5)] data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 flex-none items-center justify-center rounded-[14px] bg-forest text-white">
              <Truck className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <DialogPrimitive.Title className="font-serif text-[28px] font-normal leading-tight">
                {order?.trackingNumber ? 'Editar envío' : 'Agregar envío'}
              </DialogPrimitive.Title>
              <DialogPrimitive.Description className="truncate text-sm text-muted-foreground">
                {context || 'Transportadora y número de guía'}
              </DialogPrimitive.Description>
            </div>
            <DialogPrimitive.Close
              aria-label="Cerrar"
              className="flex h-[34px] w-[34px] flex-none items-center justify-center rounded-full border border-line bg-white hover:bg-cream"
            >
              <X className="h-4 w-4" />
            </DialogPrimitive.Close>
          </div>

          <div>
            <div className="mb-2 text-[13px] font-medium text-stone-dark">Transportadora</div>
            {/* Solo las que acepta el backend (ShippingCarrier). */}
            <div className="grid grid-cols-2 gap-2">
              {(Object.keys(CARRIER_LABELS) as ShippingCarrier[]).map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setCarrier(key)}
                  aria-pressed={carrier === key}
                  className={cn(
                    'flex h-[46px] items-center justify-center gap-2 rounded-[14px] text-sm font-medium transition-colors',
                    carrier === key ? 'bg-forest text-white' : 'border border-line bg-white hover:bg-paper',
                  )}
                >
                  {carrier === key && <Check className="h-4 w-4" />}
                  {CARRIER_LABELS[key]}
                </button>
              ))}
            </div>
          </div>

          <label className="block">
            <div className="mb-2 text-[13px] font-medium text-stone-dark">Número de guía</div>
            <input
              type="text"
              value={tracking}
              onChange={(e) => setTracking(e.target.value)}
              placeholder="Ej. 1234567890"
              className="h-[50px] w-full rounded-[14px] border border-line bg-white px-4 font-mono text-[17px] font-medium tracking-[0.04em] outline-none placeholder:font-sans placeholder:text-base placeholder:tracking-normal placeholder:text-[#A39A8E] focus:border-forest focus:shadow-[0_0_0_3px_#DFE9DB]"
            />
          </label>

          <div className="flex items-start gap-2.5 rounded-[14px] bg-sage-soft px-3.5 py-3">
            <Info className="mt-0.5 h-4 w-4 flex-none text-forest" />
            <span className="text-[13px] leading-[1.45] text-forest">
              Se enviará un correo al cliente con el número de guía y el enlace de seguimiento al guardar (si cambia).
            </span>
          </div>

          {ready && (
            <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3">
              <span className="mr-auto text-[13px] font-medium text-stone-dark">Mensaje para WhatsApp</span>
              <button type="button" onClick={handleCopy} className="pill">
                {copied ? (
                  <>
                    <Check className="h-4 w-4 text-forest" /> Copiado
                  </>
                ) : (
                  <>
                    <Copy className="h-4 w-4" /> Copiar mensaje
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={handleOpenWhatsapp}
                className="flex items-center gap-2 rounded-full bg-[#5E8F55] px-4 py-2 text-sm font-medium text-white hover:bg-forest"
              >
                <MessageCircle className="h-4 w-4" /> Abrir WhatsApp
              </button>
            </div>
          )}

          <div className="flex justify-end gap-2">
            <button type="button" onClick={onClose} disabled={saving} className="pill px-5 py-3">
              Cancelar
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="rounded-full bg-black px-6 py-3 text-sm font-medium text-white hover:bg-forest disabled:opacity-50"
            >
              {saving ? 'Guardando…' : 'Guardar'}
            </button>
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

export default ShippingDialog;
