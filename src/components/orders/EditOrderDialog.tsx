import { useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useProducts } from '@/hooks/useProducts';
import { useEditOrderDetails, type EditOrderDetailsPayload } from '@/hooks/useOrders';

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
  'mt-1 w-full px-3 py-2 text-sm border border-gray-200 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-black focus:border-transparent';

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
  const [lines, setLines] = useState<Record<string, { variantId: string; note: string }>>(() =>
    Object.fromEntries(items.map((i) => [i.id, { variantId: i.variantId ?? '', note: i.note ?? '' }])),
  );

  const variantsOf = (productId: string) =>
    products?.find((p) => p.id === productId)?.variants ?? [];

  const buildPayload = (): EditOrderDetailsPayload | null => {
    const payload: EditOrderDetailsPayload = { id: order.id };

    const addressChanges: NonNullable<EditOrderDetailsPayload['shippingAddress']> = {};
    for (const { key } of ADDRESS_FIELDS) {
      if (address[key].trim() !== (original[key] ?? '').trim()) addressChanges[key] = address[key];
    }
    if (Object.keys(addressChanges).length) payload.shippingAddress = addressChanges;

    const itemChanges = items.flatMap((item) => {
      const line = lines[item.id];
      const change: { id: string; variantId?: string; note?: string } = { id: item.id };
      if (line.variantId && line.variantId !== (item.variantId ?? '')) change.variantId = line.variantId;
      if (line.note.trim() !== (item.note ?? '').trim()) change.note = line.note;
      return Object.keys(change).length > 1 ? [change] : [];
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

  return (
    <Dialog open={!!order} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-w-[640px] max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Editar orden</DialogTitle>
        </DialogHeader>

        {order && (
          <div className="space-y-6 mt-2">
            <section className="space-y-3">
              <h3 className="font-semibold border-b pb-2">Productos</h3>
              {items.map((item) => {
                const variants = variantsOf(item.productId);
                const line = lines[item.id];
                const setLine = (patch: Partial<typeof line>) =>
                  setLines((prev) => ({ ...prev, [item.id]: { ...prev[item.id], ...patch } }));
                return (
                  <div key={item.id} className="rounded-md border p-3 space-y-2">
                    <p className="text-sm font-medium">
                      {item.product?.name ?? 'Producto'}{' '}
                      <span className="text-gray-500 font-normal">× {item.quantity}</span>
                    </p>
                    {variants.length > 0 && (
                      <label className="block text-sm text-gray-700">
                        Variante
                        <select
                          value={line.variantId}
                          onChange={(e) => setLine({ variantId: e.target.value })}
                          className={inputClass}
                        >
                          {/* Una línea sin variante solo puede pasar a tener una. */}
                          {!item.variantId && <option value="">Producto base (sin variante)</option>}
                          {variants.map((v) => (
                            <option key={v.id} value={v.id}>
                              {v.name} — stock {v.stock}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                    <label className="block text-sm text-gray-700">
                      Color o nota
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
                );
              })}
            </section>

            <section className="space-y-3">
              <h3 className="font-semibold border-b pb-2">Dirección de envío</h3>
              <div className="grid grid-cols-2 gap-3">
                {ADDRESS_FIELDS.map(({ key, label, span }) => (
                  <label key={key} className={`block text-sm text-gray-700 ${span === 2 ? 'col-span-2' : ''}`}>
                    {label}
                    <input
                      type="text"
                      value={address[key]}
                      onChange={(e) => setAddress((prev) => ({ ...prev, [key]: e.target.value }))}
                      className={inputClass}
                    />
                  </label>
                ))}
              </div>
              <p className="text-xs text-gray-500">
                El costo de envío no se recalcula. No se envía ningún correo al cliente.
                {labelPrinted && ' Si cambias la dirección, la etiqueta vuelve a quedar pendiente de imprimir.'}
              </p>
            </section>

            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={onClose} disabled={edit.isPending}>
                Cancelar
              </Button>
              <Button
                onClick={handleSave}
                disabled={edit.isPending}
                className="bg-black text-white hover:bg-gray-800"
              >
                {edit.isPending ? 'Guardando...' : 'Guardar cambios'}
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

export default EditOrderDialog;
