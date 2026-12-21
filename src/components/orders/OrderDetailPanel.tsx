import * as DialogPrimitive from '@radix-ui/react-dialog';
import { format, parseISO } from 'date-fns';
import { es } from 'date-fns/locale';
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  CreditCard,
  Mail,
  MapPin,
  MessageCircle,
  MoreHorizontal,
  Pencil,
  Trash,
  Truck,
  User,
  X,
} from 'lucide-react';
import { orderItemName, type Order, type OrderStatus, type ShippingAddress, type ShippingCarrier } from '@/types';
import { PAYMENT_LABELS, formatCurrency, orderCustomerName, orderRecipientName, parseAddress } from '@/lib/dashboard';
import { CHANNEL_DOT, STATUS_ORDER, STATUS_TONES } from '@/lib/order-status';
import { CARRIER_LABELS } from '@/lib/shipping';
import { normalizePhone } from '@/lib/checkout-leads';
import { cn } from '@/lib/utils';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { PostSaleSection } from './PostSaleSection';
import { CustomTextArt } from './CustomTextArt';

/** Pasos de la línea de tiempo; cancelado se muestra aparte. */
const STEPS: OrderStatus[] = ['PENDING', 'PROCESSING', 'PACKED', 'SHIPPED', 'DELIVERED'];

type Addr = ShippingAddress & { shippingCost?: number; postal_code?: string; notes?: string };

const copy = (text: string) => navigator.clipboard?.writeText(text);

function Field({ label, children, muted }: { label: string; children: React.ReactNode; muted?: boolean }) {
  return (
    <div>
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className={cn('text-sm font-medium', muted && 'font-normal text-[#A39A8E]')}>{children}</div>
    </div>
  );
}

function CardTitle({ icon: Icon, children }: { icon: typeof User; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-[0.06em] text-muted-foreground">
      <Icon className="h-3.5 w-3.5" />
      {children}
    </div>
  );
}

export interface OrderDetailPanelProps {
  order: Order | null;
  /** Posición dentro de la lista filtrada, para "4 de 12" y las flechas. */
  index: number;
  total: number;
  onPrev: () => void;
  onNext: () => void;
  onClose: () => void;
  onEdit: (order: Order) => void;
  onShipping: (order: Order) => void;
  onStatusChange: (order: Order, status: OrderStatus) => void;
  onSendReminder: (order: Order) => void;
  onDelete: (order: Order) => void;
  reminderPending: boolean;
}

/**
 * Detalle de la orden como panel lateral: se abre con el ojo de cada fila y
 * deja pasar a la orden anterior o siguiente sin volver a la tabla.
 */
export function OrderDetailPanel({
  order,
  index,
  total,
  onPrev,
  onNext,
  onClose,
  onEdit,
  onShipping,
  onStatusChange,
  onSendReminder,
  onDelete,
  reminderPending,
}: OrderDetailPanelProps) {
  return (
    <DialogPrimitive.Root open={!!order} onOpenChange={(open) => !open && onClose()}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-ink/25 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0" />
        <DialogPrimitive.Content
          onKeyDown={(e) => {
            if (e.key === 'ArrowLeft' && !(e.target instanceof HTMLInputElement)) onPrev();
            if (e.key === 'ArrowRight' && !(e.target instanceof HTMLInputElement)) onNext();
          }}
          className="fixed inset-y-2 right-2 z-50 flex w-[calc(100%-1rem)] max-w-[660px] flex-col overflow-hidden rounded-[28px] border border-white bg-card shadow-[-30px_0_80px_-20px_rgba(31,30,26,0.45)] duration-300 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:slide-out-to-right data-[state=open]:slide-in-from-right sm:inset-y-4 sm:right-4"
        >
          {order && (
            <PanelBody
              order={order}
              index={index}
              total={total}
              onPrev={onPrev}
              onNext={onNext}
              onEdit={onEdit}
              onShipping={onShipping}
              onStatusChange={onStatusChange}
              onSendReminder={onSendReminder}
              onDelete={onDelete}
              reminderPending={reminderPending}
            />
          )}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

function PanelBody({
  order,
  index,
  total,
  onPrev,
  onNext,
  onEdit,
  onShipping,
  onStatusChange,
  onSendReminder,
  onDelete,
  reminderPending,
}: Omit<OrderDetailPanelProps, 'order' | 'onClose'> & { order: Order }) {
  const addr = (parseAddress(order) || {}) as Addr;
  const name = orderCustomerName(order);
  const tone = STATUS_TONES[order.status];
  const phone = addr.phone || '';
  const waPhone = normalizePhone(phone);
  const items = order.items ?? [];
  const units = items.reduce((s, i) => s + i.quantity, 0);
  const subtotal = items.reduce((s, i) => s + i.price * i.quantity, 0);
  const shipCost = Number(addr.shippingCost) || 0;
  const street = [addr.address_1 || addr.street, addr.address_2].filter(Boolean).join(', ');
  const dept = addr.province || addr.state;
  const channel = PAYMENT_LABELS[order.paymentMethod || ''] || order.paymentMethod || 'Web';
  const canRemind = order.status === 'PENDING' && order.paymentMethod === 'WOMPI';
  const stepIdx = STEPS.indexOf(order.status);

  return (
    <>
      {/* Encabezado */}
      <div className="flex flex-col gap-4 border-b border-[#E8E3D8] px-5 pb-[18px] pt-5 sm:px-6">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => copy(order.id)}
            title="Copiar ID completo"
            className="flex items-center gap-2 rounded-[10px] border border-line bg-white px-2.5 py-1.5 font-mono text-[13px] font-medium hover:bg-cream"
          >
            #{order.id.slice(0, 8).toUpperCase()}
            <Copy className="h-3.5 w-3.5 text-muted-foreground" />
          </button>
          <span className="flex-1 truncate text-sm text-muted-foreground">
            {format(parseISO(order.createdAt), "d MMM yyyy '·' HH:mm", { locale: es })}
          </span>
          {total > 0 && index >= 0 && (
            <span className="hidden text-[13px] text-muted-foreground sm:inline">
              {index + 1} de {total}
            </span>
          )}
          <button
            type="button"
            onClick={onPrev}
            disabled={index <= 0}
            aria-label="Orden anterior"
            className="flex h-[34px] w-[34px] items-center justify-center rounded-full border border-line bg-white hover:bg-cream disabled:opacity-40"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onNext}
            disabled={index < 0 || index >= total - 1}
            aria-label="Orden siguiente"
            className="flex h-[34px] w-[34px] items-center justify-center rounded-full border border-line bg-white hover:bg-cream disabled:opacity-40"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
          <DialogPrimitive.Close
            aria-label="Cerrar"
            className="ml-1 flex h-[34px] w-[34px] items-center justify-center rounded-full bg-black text-white hover:bg-forest"
          >
            <X className="h-4 w-4" />
          </DialogPrimitive.Close>
        </div>

        <div className="flex flex-wrap items-end gap-4">
          <div className="flex min-w-0 flex-1 flex-col gap-2.5">
            <DialogPrimitive.Title className="truncate font-serif text-[32px] font-normal leading-none tracking-tight sm:text-[40px]">
              {name}
            </DialogPrimitive.Title>
            <DialogPrimitive.Description asChild>
              <div className="flex flex-wrap items-center gap-2.5">
                <DropdownMenu>
                  <DropdownMenuTrigger
                    className="flex h-8 items-center gap-2 rounded-[10px] border px-3 text-[13px] font-medium"
                    style={{ background: tone.bg, color: tone.fg, borderColor: tone.border }}
                  >
                    <span className="h-2 w-2 rounded-full" style={{ background: tone.dot }} />
                    {tone.label}
                    <ChevronDown className="h-3.5 w-3.5" />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start">
                    {STATUS_ORDER.map((s) => (
                      <DropdownMenuItem key={s} onSelect={() => s !== order.status && onStatusChange(order, s)} className="gap-2">
                        <span className="h-2 w-2 rounded-full" style={{ background: STATUS_TONES[s].dot }} />
                        {STATUS_TONES[s].label}
                        {s === order.status && <Check className="ml-auto h-3.5 w-3.5" />}
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
                <span className="inline-flex items-center gap-[7px] text-[13px] font-medium text-sand-ink">
                  <span className="h-[7px] w-[7px] rounded-full" style={{ background: CHANNEL_DOT[order.paymentMethod || ''] || '#302720' }} />
                  {channel}
                </span>
                <span className="text-[13px] text-muted-foreground">
                  · {units} productos{addr.city ? ` · ${addr.city}` : ''}
                </span>
              </div>
            </DialogPrimitive.Description>
          </div>
          <div className="text-right">
            <div className="text-[13px] text-muted-foreground">Total</div>
            <div className="font-serif text-[36px] leading-[1.1] tracking-tight">{formatCurrency(order.total)}</div>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => onEdit(order)}
            className="flex h-10 items-center gap-2 rounded-full bg-black px-4 text-sm font-medium text-white hover:bg-forest"
          >
            <Pencil className="h-4 w-4" /> Editar
          </button>
          <button type="button" onClick={() => onShipping(order)} className="pill h-10">
            <Truck className="h-4 w-4" /> {order.trackingNumber ? 'Editar envío' : 'Agregar envío'}
          </button>
          {waPhone && (
            <a href={`https://wa.me/${waPhone}`} target="_blank" rel="noreferrer" className="pill h-10">
              <MessageCircle className="h-4 w-4" /> WhatsApp
            </a>
          )}
          {canRemind && (
            <button
              type="button"
              onClick={() => onSendReminder(order)}
              disabled={reminderPending || order.recoveryEmailSent}
              className="pill h-10 disabled:opacity-50"
            >
              <Mail className="h-4 w-4" /> {order.recoveryEmailSent ? 'Recordatorio enviado' : 'Recordatorio'}
            </button>
          )}
          <DropdownMenu>
            <DropdownMenuTrigger
              aria-label="Más acciones"
              className="ml-auto flex h-10 w-10 items-center justify-center rounded-full border border-line bg-white hover:bg-cream"
            >
              <MoreHorizontal className="h-4 w-4" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={() => copy(order.id)} className="gap-2">
                <Copy className="h-4 w-4" /> Copiar ID
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => onDelete(order)} className="gap-2 text-destructive focus:text-destructive">
                <Trash className="h-4 w-4" /> Eliminar orden
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {/* Cuerpo */}
      <div className="flex flex-1 flex-col gap-3.5 overflow-y-auto px-5 py-[18px] sm:px-6">
        {order.status === 'CANCELLED' ? (
          <div className="rounded-[18px] border border-line bg-[#ECE9E2] px-[18px] py-3.5 text-sm text-muted-foreground">
            Orden cancelada · actualizada el {format(parseISO(order.updatedAt), "d 'de' MMMM", { locale: es })}
          </div>
        ) : (
          <div className="relative grid grid-cols-5 rounded-[18px] bg-white px-3 pb-3.5 pt-[18px]">
            <div className="absolute left-[10%] right-[10%] top-[30px] h-0.5 bg-[#E8E3D8]" />
            <div
              className="absolute left-[10%] top-[30px] h-0.5 bg-forest"
              style={{ width: `${(Math.max(stepIdx, 0) / (STEPS.length - 1)) * 80}%` }}
            />
            {STEPS.map((s, i) => {
              const done = i < stepIdx;
              const current = i === stepIdx;
              // No hay historial de estados: solo se conocen la creación y la
              // última actualización (que corresponde al estado actual).
              const date = i === 0 ? order.createdAt : current ? order.updatedAt : null;
              return (
                <div key={s} className="relative flex flex-col items-center gap-1.5 text-center">
                  {done ? (
                    <span className="flex h-[26px] w-[26px] items-center justify-center rounded-full bg-forest">
                      <Check className="h-3.5 w-3.5 text-white" strokeWidth={2.5} />
                    </span>
                  ) : current ? (
                    <span className="h-[26px] w-[26px] rounded-full border-4 border-white bg-sage shadow-[0_0_0_2px_#1F352B]" />
                  ) : (
                    <span className="h-[26px] w-[26px] rounded-full border-2 border-line bg-white" />
                  )}
                  <span className={cn('text-[13px]', current ? 'font-semibold' : 'font-medium', !done && !current && 'text-muted-foreground')}>
                    {STATUS_TONES[s].label}
                  </span>
                  <span className={cn('text-xs', date ? 'text-muted-foreground' : 'text-[#A39A8E]')}>
                    {date ? format(parseISO(date), 'd MMM', { locale: es }) : done ? '✓' : '—'}
                  </span>
                </div>
              );
            })}
          </div>
        )}

        <div className="grid gap-3.5 sm:grid-cols-2">
          <div className="flex flex-col gap-3 rounded-[18px] bg-white px-[18px] py-4">
            <CardTitle icon={User}>Cliente</CardTitle>
            <div>
              <div className="text-xs text-muted-foreground">Email</div>
              {order.user?.email ? (
                <button
                  type="button"
                  onClick={() => copy(order.user!.email)}
                  title="Copiar"
                  className="flex max-w-full items-center gap-1.5 text-left text-sm font-medium hover:text-clay"
                >
                  <span className="truncate">{order.user.email}</span>
                  <Copy className="h-3 w-3 flex-none text-muted-foreground" />
                </button>
              ) : (
                <div className="text-sm text-[#A39A8E]">No registrado</div>
              )}
            </div>
            <div className="flex items-end gap-2">
              <div className="flex-1">
                <Field label="Teléfono" muted={!phone}>
                  {phone || 'No registrado'}
                </Field>
              </div>
              {waPhone && (
                <a
                  href={`https://wa.me/${waPhone}`}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center gap-1.5 rounded-full bg-sage-soft px-2.5 py-1.5 text-xs font-medium text-forest hover:bg-sage"
                >
                  <MessageCircle className="h-3.5 w-3.5" /> Escribir
                </a>
              )}
            </div>
            <Field label="Documento C.C." muted={!order.user?.taxId}>
              {order.user?.taxId || 'No registrado'}
            </Field>
          </div>

          <div className="flex flex-col gap-3 rounded-[18px] bg-white px-[18px] py-4">
            <CardTitle icon={MapPin}>Envío</CardTitle>
            {/* Es el nombre que sale en la guía; se cambia con "Editar". */}
            <Field label="Recibe">{orderRecipientName(order)}</Field>
            <Field label="Dirección" muted={!street}>
              <span className="leading-snug">{street || 'Sin dirección'}</span>
            </Field>
            <div className="grid grid-cols-[1fr_auto] gap-2">
              <Field label="Ciudad / Dpto." muted={!addr.city}>
                {[addr.city, dept].filter(Boolean).join(', ') || '—'}
              </Field>
              <Field label="ZIP" muted={!(addr.postal_code || addr.zip)}>
                {addr.postal_code || addr.zip || '—'}
              </Field>
            </div>
            {addr.notes && <Field label="Notas">{addr.notes}</Field>}
            {order.trackingNumber ? (
              <button
                type="button"
                onClick={() => onShipping(order)}
                className="flex items-center gap-2.5 rounded-xl bg-sage-soft px-3 py-2.5 text-left hover:bg-sage"
              >
                <Truck className="h-4 w-4 flex-none text-forest" />
                <span className="min-w-0 flex-1 text-[13px] text-forest">
                  {order.shippingCarrier ? CARRIER_LABELS[order.shippingCarrier as ShippingCarrier] : 'Transportadora'} ·{' '}
                  <span className="font-mono">{order.trackingNumber}</span>
                </span>
                <span className="text-[13px] font-semibold text-forest">Editar</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onShipping(order)}
                className="flex items-center gap-2.5 rounded-xl border-[1.5px] border-dashed border-clay-line bg-[#FBF3EE] px-3 py-2.5 text-left hover:bg-clay-soft"
              >
                <Truck className="h-4 w-4 flex-none text-clay" />
                <span className="flex-1 text-[13px] text-clay-ink">Sin transportadora ni guía</span>
                <span className="text-[13px] font-semibold text-clay">Agregar</span>
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-[18px] bg-white px-[18px] py-3.5">
          <CardTitle icon={CreditCard}>Pago</CardTitle>
          <Field label="Canal">{channel}</Field>
          <div className="min-w-0 flex-1">
            <div className="text-xs text-muted-foreground">Referencia</div>
            {order.paymentId ? (
              <button
                type="button"
                onClick={() => copy(order.paymentId!)}
                title="Copiar"
                className="flex max-w-full items-center gap-1.5 font-mono text-[13px] font-medium hover:text-clay"
              >
                <span className="truncate">{order.paymentId}</span>
                <Copy className="h-3 w-3 flex-none text-muted-foreground" />
              </button>
            ) : (
              <div className="text-sm text-[#A39A8E]">Sin referencia</div>
            )}
          </div>
        </div>

        <div className="flex flex-col gap-3 rounded-[18px] bg-white px-[18px] py-4">
          <div className="flex items-center justify-between">
            <span className="font-serif text-[22px]">Productos</span>
            <span className="rounded-full bg-cream px-2.5 py-1 text-xs font-medium">{units}</span>
          </div>
          {items.map((item, i) => {
            const img = item.variant?.images?.[0] || item.product?.images?.[0];
            const variant = item.variantName || item.variant?.name;
            return (
              <div key={item.id} className="flex items-start gap-3.5">
                {img ? (
                  <img src={img} alt="" className="h-14 w-14 flex-none rounded-[14px] object-cover" />
                ) : (
                  <div
                    className="h-14 w-14 flex-none rounded-[14px]"
                    style={{
                      background:
                        i % 2
                          ? 'repeating-linear-gradient(135deg,#EFE4DB 0 6px,#E6D6CA 6px 12px)'
                          : 'repeating-linear-gradient(135deg,#DFE9DB 0 6px,#CFDDC9 6px 12px)',
                    }}
                  />
                )}
                <div className="min-w-0 flex-1">
                  <div className="text-[15px] font-medium">{orderItemName(item)}</div>
                  <div className="text-[13px] text-muted-foreground">
                    {variant || 'Producto base'} · {item.quantity} × {formatCurrency(item.price)}
                  </div>
                  {item.note && (
                    <span className="mt-1 inline-block rounded-md bg-sand px-1.5 py-0.5 text-xs font-medium text-sand-ink">
                      {item.note}
                    </span>
                  )}
                  {item.customColors && item.customColors.length > 0 && (
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {item.customColors.map((c) => (
                        <span
                          key={c.part}
                          className="flex items-center gap-1.5 rounded-full border border-line bg-white py-0.5 pl-1 pr-2.5 text-xs"
                        >
                          <span className="h-4 w-4 rounded-full border border-black/10" style={{ background: c.hex }} />
                          <span className="text-muted-foreground">{c.part}:</span>
                          <span className="font-medium">{c.name}</span>
                        </span>
                      ))}
                    </div>
                  )}
                  {item.customText && item.product?.customKind === 'PET_BOWL' && (
                    <div className="mt-1.5 rounded-[12px] border border-amber-200 bg-amber-50 px-3 py-2">
                      <p className="text-xs font-semibold uppercase tracking-wide text-amber-800">Nombre a grabar</p>
                      <p className="mt-0.5 select-all font-mono text-lg">{item.customText}</p>
                      <p className="mt-1 text-xs text-amber-900/80">
                        En OpenSCAD: plato-mascotas.scad → Customizer → nombre, pieza "funda".
                      </p>
                    </div>
                  )}
                  {item.customText && item.product?.customKind !== 'PET_BOWL' && (
                    <CustomTextArt text={item.customText} fileName={`tote-${order.id.slice(0, 8)}-${item.id.slice(0, 4)}`} />
                  )}
                </div>
                <span className="font-serif text-[17px] font-medium">{formatCurrency(item.price * item.quantity)}</span>
              </div>
            );
          })}
          <div className="flex flex-col gap-1.5 border-t border-[#F0ECE3] pt-3 text-sm text-stone-dark">
            <div className="flex justify-between">
              <span>Subtotal</span>
              <span>{formatCurrency(subtotal)}</span>
            </div>
            {shipCost > 0 && (
              <div className="flex justify-between">
                <span>Envío cobrado</span>
                <span>{formatCurrency(shipCost)}</span>
              </div>
            )}
          </div>
          <div className="flex items-center justify-between rounded-[14px] bg-forest px-4 py-3.5 text-white">
            <span className="text-[15px] font-medium">Total neto</span>
            <span className="font-serif text-[28px] leading-none tracking-tight">{formatCurrency(order.total)}</span>
          </div>
        </div>

        <PostSaleSection order={order} />
      </div>
    </>
  );
}
