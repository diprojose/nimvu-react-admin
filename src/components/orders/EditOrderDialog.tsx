import { useMemo, useState } from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { ArrowLeft, ChevronDown, Info, X } from 'lucide-react';
import { citiesOf, departments } from '@/lib/colombia';
import { orderCustomerName } from '@/lib/dashboard';
import { useProducts } from '@/hooks/useProducts';
import { useEditOrderDetails, type EditOrderDetailsPayload } from '@/hooks/useOrders';
import { orderItemName } from '@/types';

const ADDRESS_FIELDS = [
  { key: 'first_name', label: 'Nombre', span: 1 },
  { key: 'last_name', label: 'Apellido', span: 1 },
  { key: 'phone', label: 'Teléfono', span: 1 },
  { key: 'city', label: 'Ciudad', span: 1 },
  { key: 'province', label: 'Departamento', span: 2 },
  { key: 'address_1', label: 'Dirección', span: 2 },
  { key: 'address_2', label: 'Complemento (apto, barrio…)', span: 2 },
  { key: 'notes', label: 'Notas de entrega', span: 2 },
] as const;

type AddressKey = (typeof ADDRESS_FIELDS)[number]['key'];

const inputClass =
  'h-11 w-full rounded-xl border border-line bg-white px-3.5 text-sm outline-none placeholder:text-[#A39A8E] focus:border-forest focus:shadow-[0_0_0_3px_#DFE9DB]';

const labelClass = 'mb-1.5 block text-[13px] font-medium text-stone-dark';

function readAddress(raw: unknown): Record<string, string> {
  let value = raw;
  if (typeof value === 'string') {
    try { value = JSON.parse(value); } catch { return {}; }
  }
  if (!value || typeof value !== 'object') return {};
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(value)) {
    if (typeof v === 'string' || typeof v === 'number') out[k] = String(v);
  }
  // Órdenes viejas usaban street/state en lugar de address_1/province.
  if (!out.address_1 && out.street) out.address_1 = out.street;
  if (!out.province && out.state) out.province = out.state;
  return out;
}

export interface EditOrderDialogProps {
  /** Orden a editar; null mantiene el diálogo cerrado. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  order: any | null;
  onClose: () => void;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  onSaved: (order: any) => void;
}

/**
 * Cambios que pide el cliente después de comprar: otro color u otra dirección.
 *
 * El color se cambia de dos formas: si el producto tiene variantes, eligiendo
 * otra (el inventario se mueve solo); si no, escribiéndolo en la nota de la
 * línea, que es lo que verá quien imprime. No se envía nada al cliente.
 *
 * El padre lo monta con `key` por orden para que los campos arranquen con los
 * datos de esa orden sin sincronizarlos con un efecto.
 */
export function EditOrderDialog({ order, onClose, onSaved }: EditOrderDialogProps) {
  const { data: products } = useProducts();
  const edit = useEditOrderDetails();

  const original = useMemo(() => readAddress(order?.shippingAddress), [order]);
  const [address, setAddress] = useState<Record<AddressKey, string>>(() =>
    Object.fromEntries(ADDRESS_FIELDS.map(({ key }) => [key, original[key] ?? ''])) as Record<AddressKey, string>,
  );

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const items: any[] = order?.items ?? [];
  // `units`: a cuántas unidades de la línea aplica el cambio. Menos que la
  // cantidad separa esas unidades en una línea nueva (1 de 3 anturios a morado).
  const [lines, setLines] = useState<Record<string, { variantId: string; note: string; customName: string; units: number }>>(() =>
    Object.fromEntries(
      items.map((i) => [
        i.id,
        { variantId: i.variantId ?? '', note: i.note ?? '', customName: i.customName ?? '', units: i.quantity },
      ]),
    ),
  );

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const nameChanged = (item: any) => {
    const name = lines[item.id].customName.trim();
    return !!name && name !== (item.customName ?? '');
  };

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const lineChanged = (item: any) => {
    const line = lines[item.id];
    return (
      (!!line.variantId && line.variantId !== (item.variantId ?? '')) ||
      line.note.trim() !== (item.note ?? '').trim() ||
      nameChanged(item)
    );
  };

  const variantsOf = (productId: string) =>
    products?.find((p) => p.id === productId)?.variants ?? [];

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const isMadeToOrder = (item: any): boolean =>
    !!(item.product?.isMadeToOrder ?? products?.find((p) => p.id === item.productId)?.isMadeToOrder);

  const buildPayload = (): EditOrderDetailsPayload | null => {
    const payload: EditOrderDetailsPayload = { id: order.id };

    const addressChanges: NonNullable<EditOrderDetailsPayload['shippingAddress']> = {};
    for (const { key } of ADDRESS_FIELDS) {
      if (address[key].trim() !== (original[key] ?? '').trim()) addressChanges[key] = address[key];
    }
    if (Object.keys(addressChanges).length) payload.shippingAddress = addressChanges;

    const itemChanges = items.flatMap((item) => {
      const line = lines[item.id];
      if (!lineChanged(item)) return [];
      const change: { id: string; variantId?: string; note?: string; customName?: string; quantity?: number } = { id: item.id };
      if (line.variantId && line.variantId !== (item.variantId ?? '')) change.variantId = line.variantId;
      if (line.note.trim() !== (item.note ?? '').trim()) change.note = line.note;
      if (nameChanged(item)) change.customName = line.customName.trim();
      if (line.units < item.quantity) change.quantity = line.units;
      return [change];
    });
    if (itemChanges.length) payload.items = itemChanges;

    return payload.shippingAddress || payload.items ? payload : null;
  };

  const handleSave = () => {
    const payload = buildPayload();
    if (!payload) {
      onClose();
      return;
    }
    edit.mutate(payload, {
      onSuccess: (updated) => onSaved(updated),
      onError: (err: unknown) => {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const message = (err as any)?.response?.data?.message;
        alert(typeof message === 'string' ? message : 'No se pudo guardar. Intenta de nuevo.');
      },
    });
  };

  const labelPrinted = !!order?.labelPrintedAt;

  const field = (key: AddressKey, label: React.ReactNode, opts: { placeholder?: string; list?: string; multiline?: boolean } = {}) => (
    <label className="block">
      <span className={labelClass}>{label}</span>
      {opts.multiline ? (
        <textarea
          value={address[key]}
          onChange={(e) => setAddress((prev) => ({ ...prev, [key]: e.target.value }))}
          placeholder={opts.placeholder}
          rows={2}
          className={`${inputClass} h-[72px] resize-none py-3`}
        />
      ) : (
        <input
          type="text"
          value={address[key]}
          list={opts.list}
          onChange={(e) => setAddress((prev) => ({ ...prev, [key]: e.target.value }))}
          placeholder={opts.placeholder}
          className={inputClass}
        />
      )}
    </label>
  );

  return (
    <DialogPrimitive.Root open={!!order} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-ink/25 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0" />
        <DialogPrimitive.Content className="fixed inset-y-2 right-2 z-50 flex w-[calc(100%-1rem)] max-w-[660px] flex-col overflow-hidden rounded-[28px] border border-white bg-card shadow-[-30px_0_80px_-20px_rgba(31,30,26,0.45)] duration-300 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:slide-out-to-right data-[state=open]:slide-in-from-right sm:inset-y-4 sm:right-4">
          <div className="flex items-center gap-3.5 border-b border-[#E8E3D8] px-5 pb-[18px] pt-5 sm:px-6">
            <DialogPrimitive.Close
              aria-label="Volver"
              className="flex h-9 w-9 flex-none items-center justify-center rounded-full border border-line bg-white hover:bg-cream"
            >
              <ArrowLeft className="h-4 w-4" />
            </DialogPrimitive.Close>
            <div className="min-w-0 flex-1">
              <DialogPrimitive.Title className="font-serif text-[30px] font-normal leading-[1.1] tracking-tight">
                Editar orden
              </DialogPrimitive.Title>
              <DialogPrimitive.Description className="truncate text-sm text-muted-foreground">
                {order ? `${orderCustomerName(order)} · #${String(order.id).slice(0, 8).toUpperCase()}` : ''}
              </DialogPrimitive.Description>
            </div>
            <DialogPrimitive.Close
              aria-label="Cerrar"
              className="flex h-[34px] w-[34px] flex-none items-center justify-center rounded-full bg-black text-white hover:bg-forest"
            >
              <X className="h-4 w-4" />
            </DialogPrimitive.Close>
          </div>

          {order && (
            <div className="flex flex-1 flex-col gap-[22px] overflow-y-auto px-5 py-5 sm:px-6">
              <section className="flex flex-col gap-2.5">
                <div className="flex flex-wrap items-baseline gap-2.5">
                  <span className="flex-1 font-serif text-[22px]">Productos</span>
                  <span className="text-[13px] text-muted-foreground">Variante y color de cada artículo</span>
                </div>
                {items.map((item, idx) => {
                  const variants = variantsOf(item.productId);
                  const line = lines[item.id];
                  const setLine = (patch: Partial<typeof line>) =>
                    setLines((prev) => ({ ...prev, [item.id]: { ...prev[item.id], ...patch } }));
                  const img = item.variant?.images?.[0] || item.product?.images?.[0];
                  return (
                    <div key={item.id} className="flex flex-col gap-3 rounded-[18px] bg-white p-3.5">
                      <div className="flex items-center gap-3">
                        {img ? (
                          <img src={img} alt="" className="h-11 w-11 flex-none rounded-xl object-cover" />
                        ) : (
                          <div
                            className="h-11 w-11 flex-none rounded-xl"
                            style={{
                              background:
                                idx % 2
                                  ? 'repeating-linear-gradient(135deg,#EFE4DB 0 6px,#E6D6CA 6px 12px)'
                                  : 'repeating-linear-gradient(135deg,#DFE9DB 0 6px,#CFDDC9 6px 12px)',
                            }}
                          />
                        )}
                        <span className="flex-1 text-[15px] font-medium">{orderItemName(item)}</span>
                        <span className="rounded-full bg-cream px-2.5 py-1 text-[13px] font-medium">× {item.quantity}</span>
                      </div>
                      {isMadeToOrder(item) && (
                        <label className="block">
                          <span className={labelClass}>Nombre del producto a medida</span>
                          <input
                            type="text"
                            value={line.customName}
                            maxLength={120}
                            onChange={(e) => setLine({ customName: e.target.value })}
                            placeholder="Ej. Llavero con logo de Café Aroma"
                            className={inputClass}
                          />
                        </label>
                      )}
                      <div className={`grid gap-2.5 ${variants.length > 0 ? 'sm:grid-cols-2' : ''}`}>
                        {variants.length > 0 && (
                          <label className="block">
                            <span className={labelClass}>Variante</span>
                            <span className="relative block">
                              <select
                                value={line.variantId}
                                onChange={(e) => setLine({ variantId: e.target.value })}
                                className={`${inputClass} appearance-none pr-9`}
                              >
                                {/* Una línea sin variante solo puede pasar a tener una. */}
                                {!item.variantId && <option value="">Producto base (sin variante)</option>}
                                {variants.map((v) => (
                                  <option key={v.id} value={v.id}>
                                    {v.name} — stock {v.stock}
                                  </option>
                                ))}
                              </select>
                              <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                            </span>
                          </label>
                        )}
                        <label className="block">
                          <span className={labelClass}>Color o nota</span>
                          <input
                            type="text"
                            value={line.note}
                            maxLength={200}
                            onChange={(e) => setLine({ note: e.target.value })}
                            placeholder="Ej. Lo quiere en azul"
                            className={inputClass}
                          />
                        </label>
                      </div>
                      {item.quantity > 1 && lineChanged(item) && (
                        <div className="flex flex-wrap items-center gap-2 rounded-xl bg-cream px-3 py-2 text-[13px] text-stone-dark">
                          <span>Aplicar el cambio a</span>
                          <span className="relative">
                            <select
                              value={line.units}
                              onChange={(e) => setLine({ units: Number(e.target.value) })}
                              aria-label="Unidades a las que aplica el cambio"
                              className="h-8 appearance-none rounded-lg border border-line bg-white pl-2.5 pr-7 text-[13px] outline-none focus:border-forest"
                            >
                              {Array.from({ length: item.quantity }, (_, n) => n + 1).map((n) => (
                                <option key={n} value={n}>{n}</option>
                              ))}
                            </select>
                            <ChevronDown className="pointer-events-none absolute right-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                          </span>
                          <span>
                            de {item.quantity} unidades.
                            {line.units < item.quantity &&
                              ` Las otras ${item.quantity - line.units} quedan como están.`}
                          </span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </section>

              <section className="flex flex-col gap-3">
                <span className="font-serif text-[22px]">Dirección de envío</span>
                <div className="grid gap-2.5 sm:grid-cols-3">
                  {field('first_name', 'Nombre')}
                  {field('last_name', 'Apellido', { placeholder: 'Apellido' })}
                  {field('phone', 'Teléfono')}
                </div>
                {/* Sugerencias del listado oficial; se puede escribir otro valor. */}
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {field('province', 'Departamento', { list: 'edit-order-departments' })}
                  {field('city', 'Ciudad', { list: 'edit-order-cities' })}
                </div>
                <datalist id="edit-order-departments">
                  {departments.map((d) => (
                    <option key={d} value={d} />
                  ))}
                </datalist>
                <datalist id="edit-order-cities">
                  {citiesOf(address.province).map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
                {field('address_1', 'Dirección')}
                {field(
                  'address_2',
                  <>
                    Complemento <span className="font-normal text-[#8A7F72]">(apto, barrio…)</span>
                  </>,
                  { placeholder: 'Opcional' },
                )}
                {field('notes', 'Notas de entrega', { placeholder: 'Ej. Dejar en portería', multiline: true })}
              </section>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3 border-t border-[#E8E3D8] bg-[#F2EFE8] px-5 py-4 sm:px-6">
            <Info className="h-4 w-4 flex-none text-[#5C5148]" />
            <span className="min-w-[200px] flex-1 text-[13px] leading-[1.4] text-[#5C5148]">
              El costo de envío no se recalcula. No se envía ningún correo al cliente.
              {labelPrinted && ' Si cambias la dirección, la etiqueta vuelve a quedar pendiente de imprimir.'}
            </span>
            <button type="button" onClick={onClose} disabled={edit.isPending} className="pill px-[18px] py-3">
              Cancelar
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={edit.isPending}
              className="rounded-full bg-black px-5 py-3 text-sm font-medium text-white hover:bg-forest disabled:opacity-50"
            >
              {edit.isPending ? 'Guardando…' : 'Guardar cambios'}
            </button>
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

export default EditOrderDialog;
