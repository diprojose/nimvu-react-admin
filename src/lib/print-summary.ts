import { orderCustomerName } from '@/lib/dashboard';
import { orderItemName, type CustomColorSnapshot, type Order, type OrderItem } from '@/types';

/** Una combinación concreta a imprimir: mismo producto, variante, colores y nota. */
export interface PrintLine {
  key: string;
  /** Variante elegida, o "Original" si es el producto base (como en la tienda). */
  variant: string;
  colors: CustomColorSnapshot[];
  note: string | null;
  quantity: number;
}

export interface PrintProductGroup {
  productId: string;
  name: string;
  image?: string;
  quantity: number;
  lines: PrintLine[];
}

/** Un personalizado se imprime pieza por pieza: cada nombre o frase es distinto. */
export interface PrintCustomPiece {
  key: string;
  productName: string;
  variant: string;
  text: string;
  isPetName: boolean;
  colors: CustomColorSnapshot[];
  note: string | null;
  quantity: number;
  customer: string;
  orderId: string;
}

export interface PrintSummary {
  groups: PrintProductGroup[];
  custom: PrintCustomPiece[];
  totalUnits: number;
  orderCount: number;
  /** Órdenes seleccionadas que se dejaron fuera por estar canceladas. */
  skippedCancelled: number;
}

const variantLabel = (item: OrderItem) => item.variantName || item.variant?.name || 'Original';

export const colorsText = (colors: CustomColorSnapshot[]) =>
  colors.map((c) => `${c.part}: ${c.name}`).join(' · ');

/**
 * Suma lo que hay que imprimir en un grupo de órdenes. Las canceladas no
 * cuentan. La nota del ítem entra en la combinación porque ahí se anota el
 * color acordado después de la compra.
 */
export function buildPrintSummary(orders: Order[]): PrintSummary {
  const active = orders.filter((o) => o.status !== 'CANCELLED');
  const groups = new Map<string, PrintProductGroup>();
  const custom: PrintCustomPiece[] = [];
  let totalUnits = 0;

  for (const order of active) {
    for (const item of order.items ?? []) {
      totalUnits += item.quantity;
      const colors = item.customColors ?? [];
      const note = item.note?.trim() || null;
      const productName = orderItemName(item);

      if (item.customText) {
        custom.push({
          key: item.id,
          productName,
          variant: variantLabel(item),
          text: item.customText,
          isPetName: item.product?.customKind === 'PET_BOWL',
          colors,
          note,
          quantity: item.quantity,
          customer: orderCustomerName(order),
          orderId: order.id,
        });
        continue;
      }

      // Los pedidos a medida comparten producto ("Otro") pero son piezas
      // distintas: se agrupan por el nombre que se les puso.
      const groupKey = item.customName ? `${item.productId}:${item.customName}` : item.productId;
      let group = groups.get(groupKey);
      if (!group) {
        group = {
          productId: item.productId,
          name: productName,
          image: item.product?.images?.[0],
          quantity: 0,
          lines: [],
        };
        groups.set(groupKey, group);
      }
      group.quantity += item.quantity;

      const variant = variantLabel(item);
      const key = [variant, colors.map((c) => `${c.part}=${c.colorId}`).join(','), note ?? ''].join('|');
      const line = group.lines.find((l) => l.key === key);
      if (line) line.quantity += item.quantity;
      else group.lines.push({ key, variant, colors, note, quantity: item.quantity });
    }
  }

  const sorted = [...groups.values()]
    .map((g) => ({ ...g, lines: [...g.lines].sort((a, b) => b.quantity - a.quantity || a.variant.localeCompare(b.variant)) }))
    .sort((a, b) => b.quantity - a.quantity || a.name.localeCompare(b.name));

  return {
    groups: sorted,
    custom,
    totalUnits,
    orderCount: active.length,
    skippedCancelled: orders.length - active.length,
  };
}

/** Texto plano para pegar en WhatsApp o en una nota. */
export function printSummaryText(summary: PrintSummary): string {
  const out: string[] = [`Por imprimir: ${summary.totalUnits} piezas de ${summary.orderCount} órdenes`];

  for (const g of summary.groups) {
    out.push('', `${g.name} (${g.quantity})`);
    for (const l of g.lines) {
      const extra = [l.colors.length ? colorsText(l.colors) : '', l.note ? `nota: ${l.note}` : '']
        .filter(Boolean)
        .join(' · ');
      out.push(`  ${l.quantity} × ${l.variant}${extra ? ` (${extra})` : ''}`);
    }
  }

  if (summary.custom.length) {
    out.push('', 'Personalizados');
    for (const p of summary.custom) {
      const extra = [p.colors.length ? colorsText(p.colors) : '', p.note ? `nota: ${p.note}` : '']
        .filter(Boolean)
        .join(' · ');
      out.push(
        `  ${p.quantity} × ${p.productName}${p.variant !== 'Original' ? ` ${p.variant}` : ''}: "${p.text}"` +
          `${extra ? ` (${extra})` : ''} — ${p.customer}`,
      );
    }
  }

  return out.join('\n');
}
