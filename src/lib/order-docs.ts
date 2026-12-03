import { jsPDF } from 'jspdf';
import * as XLSX from 'xlsx';
import { format, parseISO } from 'date-fns';
import { es } from 'date-fns/locale';
import type { Order, ShippingAddress, ShippingCarrier } from '@/types';
import { CARRIER_LABELS } from '@/lib/shipping';
import { PAYMENT_LABELS, STATUS_LABELS, formatCurrency, orderRecipientName, parseAddress } from '@/lib/dashboard';

/*
 * Documentos que salen de la página de órdenes: etiquetas de envío en PDF y
 * exportación a Excel. Se movieron tal cual desde Orders.tsx.
 */

/**
 * Fracción del ancho útil que se usa para maquetar el texto.
 *
 * jsPDF calcula los anchos con las métricas de Helvetica pero NO incrusta la
 * fuente en el PDF. Si el visor o la impresora sustituyen la fuente por otra
 * con métricas distintas, el texto se dibuja más ancho de lo calculado. Una
 * línea que ocupaba el 96% del ancho terminaba invadiendo la etiqueta vecina.
 *
 * Con 0.88 el texto aguanta una fuente hasta ~13% más ancha sin tocar el borde.
 * Aun así el contenido va recortado a la celda (ver clip en handlePrintLabels),
 * que es la garantía dura: pase lo que pase, no invade la etiqueta de al lado.
 */
const TEXT_WIDTH_RATIO = 0.88;

/**
 * Marca de versión que se imprime al pie de cada hoja, fuera de las etiquetas.
 * Sirve para saber de un vistazo qué build generó un PDF: sin esto, cuando
 * alguien reporta un problema no hay forma de distinguir un archivo viejo de
 * uno recién generado. Subir el número al cambiar la maquetación.
 */
const LABELS_VERSION = 'v2';

/**
 * Ajusta un texto a una caja de ancho fijo: baja el tamaño de fuente hasta que
 * quepa en `maxLines` sin que ninguna línea exceda `maxWidth`. Solo recorta
 * como último recurso, porque en una etiqueta de envío perder parte de la
 * dirección es peor que tenerla en letra pequeña.
 *
 * Devuelve también el alto de línea usado, para poder apilar los bloques sin
 * que se monten entre sí.
 */
/**
 * Normaliza el texto a caracteres que las fuentes estándar de jsPDF manejan
 * bien.
 *
 * jsPDF calcula los anchos con las métricas de Helvetica, pero ante caracteres
 * tipográficos como `•` algunos visores sustituyen la fuente de ese renglón y
 * lo dibujan mucho más ancho de lo calculado. Fue justo lo que pasó con una
 * dirección que traía un `•`: jsPDF la medía en 217pt (cabía de sobra) y el
 * visor la dibujaba invadiendo la etiqueta vecina.
 */
function sanitizeForPdf(text: string): string {
  return (text || '')
    .replace(/[•·]/g, '-')
    .replace(/[–—]/g, '-')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/…/g, '...')
    // Cualquier otro carácter fuera de Latin-1 corre el mismo riesgo.
    .replace(/[^\x20-\xFF]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function fitTextToBox(
  doc: jsPDF,
  text: string,
  opts: { maxWidth: number; maxLines: number; maxFontSize: number; minFontSize: number },
): { lines: string[]; fontSize: number; lineHeight: number } {
  const { maxWidth, maxLines, maxFontSize, minFontSize } = opts;
  const clean = sanitizeForPdf(text) || 'N/A';

  for (let size = maxFontSize; size >= minFontSize; size--) {
    doc.setFontSize(size);
    const lines: string[] = doc.splitTextToSize(clean, maxWidth);
    const fits =
      lines.length <= maxLines && lines.every((l) => doc.getTextWidth(l) <= maxWidth);
    if (fits) return { lines, fontSize: size, lineHeight: size * 1.2 };
  }

  // Ni en el tamaño mínimo cabe: recortamos la última línea visible.
  doc.setFontSize(minFontSize);
  const lines: string[] = doc.splitTextToSize(clean, maxWidth).slice(0, maxLines);
  const last = lines.length - 1;
  if (last >= 0) {
    // Se usa "..." y no "…" porque el carácter tipográfico tiene el mismo
    // problema de sustitución de fuente que se describe en sanitizeForPdf.
    let s = lines[last];
    while (s.length > 1 && doc.getTextWidth(`${s}...`) > maxWidth) s = s.slice(0, -1);
    lines[last] = `${s}...`;
  }
  return { lines, fontSize: minFontSize, lineHeight: minFontSize * 1.2 };
}

/** Dirección en dos líneas (calle y ciudad) para etiquetas, tabla y Excel. */
export function addressLines(address: unknown): { street: string; city: string } {
  if (!address) return { street: 'N/A', city: 'N/A' };
  let o: Record<string, string>;
  if (typeof address === 'string') {
    try {
      o = JSON.parse(address) as Record<string, string>;
    } catch {
      return { street: address, city: 'N/A' };
    }
  } else {
    o = address as Record<string, string>;
  }
  if (o.address_1 || o.city || o.province) {
    return {
      street: [o.address_1, o.address_2].filter(Boolean).join(', ') || 'N/A',
      city: [o.city, o.province].filter(Boolean).join(', ') || 'N/A',
    };
  }
  if (o.street) {
    return {
      street: o.street || 'N/A',
      city: [o.city, o.state].filter(Boolean).join(', ') || 'N/A',
    };
  }
  return { street: 'N/A', city: 'N/A' };
}

const itemsCount = (order: Order) => order.items?.reduce((sum, item) => sum + item.quantity, 0) || 0;

function loadLogo(): Promise<{ dataUrl: string; w: number; h: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(img, 0, 0);
      resolve({ dataUrl: canvas.toDataURL('image/png'), w: img.naturalWidth, h: img.naturalHeight });
    };
    img.onerror = reject;
    img.src = '/nimvu-logo.png';
  });
}

/**
 * Genera y descarga el PDF de etiquetas de envío (10 × 7 cm, carta, 2 × 3).
 * No marca nada como impreso: eso lo hace quien llama, solo si esto no falló.
 */
export async function downloadShippingLabels(selected: Order[]): Promise<void> {
  let logo: { dataUrl: string; w: number; h: number } | null = null;
  try {
    logo = await loadLogo();
  } catch {
    // Continue without logo if it fails to load
  }

  // Label size: 10cm x 7cm = ~283pt x ~198pt
  const LABEL_W = 283;
  const LABEL_H = 198;
  const MARGIN = 14;
  const LOGO_H = 36;
  // Page: Letter portrait to fit 2 columns x 3 rows
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'letter' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();

  const cols = Math.floor(pageW / LABEL_W);
  const rows = Math.floor(pageH / LABEL_H);
  const perPage = cols * rows;
  const offsetX = (pageW - cols * LABEL_W) / 2;
  const offsetY = (pageH - rows * LABEL_H) / 2;

  // Marca de versión al pie de cada hoja, en el margen inferior.
  const stampPage = () => {
    doc.setFontSize(6);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(160);
    doc.text(`Nimvu · etiquetas ${LABELS_VERSION} · ${format(new Date(), 'dd/MM/yyyy HH:mm')}`, offsetX, pageH - 12);
    doc.setTextColor(0);
    doc.setFontSize(10);
  };
  stampPage();

  selected.forEach((order, i) => {
    if (i > 0 && i % perPage === 0) {
      doc.addPage();
      stampPage();
    }
    const posInPage = i % perPage;
    const col = posInPage % cols;
    const row = Math.floor(posInPage / cols);
    const labelX = offsetX + col * LABEL_W;
    const labelY = offsetY + row * LABEL_H;
    const x = labelX + MARGIN;

    // Draw label border
    doc.setDrawColor(200);
    doc.rect(labelX, labelY, LABEL_W, LABEL_H);

    // Todo el contenido queda recortado a su celda. Es la garantía dura
    // contra el desborde: aunque el visor sustituya la fuente y dibuje más
    // ancho de lo calculado, el texto se corta en el borde en vez de
    // invadir la etiqueta vecina.
    // El `null` es imprescindible: sin él, rect() traza el rectángulo (`re S`)
    // y cierra el trazado, dejando al `W` sin nada que recortar. El recorte
    // quedaría escrito en el PDF pero sin ningún efecto.
    doc.saveGraphicsState();
    doc.rect(labelX, labelY, LABEL_W, LABEL_H, null);
    doc.clip();
    doc.discardPath();

    // Logo centered at top
    let contentTop = labelY + MARGIN;
    if (logo) {
      const aspect = logo.w / logo.h;
      const logoW = LOGO_H * aspect;
      const logoX = labelX + (LABEL_W - logoW) / 2;
      doc.addImage(logo.dataUrl, 'PNG', logoX, contentTop, logoW, LOGO_H);
      contentTop += LOGO_H + 8;
    }

    const addr = parseAddress(order);
    const parsed = addressLines(order.shippingAddress);
    const phone = addr?.phone || 'N/A';
    const isCOD = order.paymentMethod === 'CASH_ON_DELIVERY';

    // Ancho de texto con holgura: ver el comentario de TEXT_WIDTH_RATIO.
    const textW = (LABEL_W - MARGIN * 2) * TEXT_WIDTH_RATIO;

    // Quien recibe (nombre de la dirección, editable por pedido), no la cuenta.
    doc.setFont('helvetica', 'bold');
    const name = fitTextToBox(doc, orderRecipientName(order), {
      maxWidth: textW,
      maxLines: 2,
      maxFontSize: 13,
      minFontSize: 9,
    });
    doc.text(name.lines, x, contentTop + 12);
    const nameHeight = name.lines.length * name.lineHeight;

    // Phone
    doc.setFontSize(10);
    doc.setFont('helvetica', 'normal');
    const phoneY = contentTop + 12 + nameHeight + 6;
    doc.text(sanitizeForPdf(`Tel: ${phone}`), x, phoneY);

    // Address
    doc.setFont('helvetica', 'normal');
    const address = fitTextToBox(doc, parsed.street, {
      maxWidth: textW,
      // En contra entrega hay que dejarle sitio al "COBRAR" del pie: una
      // línea menos, y fitTextToBox baja la fuente para que quepa igual.
      maxLines: isCOD ? 3 : 4,
      maxFontSize: 10,
      minFontSize: 6,
    });
    const addressY = phoneY + 16;
    doc.text(address.lines, x, addressY);
    const addressHeight = address.lines.length * address.lineHeight;

    // City / Dept
    doc.setFont('helvetica', 'bold');
    const city = fitTextToBox(doc, parsed.city, {
      maxWidth: textW,
      maxLines: 2,
      maxFontSize: 10,
      minFontSize: 7,
    });
    doc.text(city.lines, x, addressY + addressHeight + 4);

    // COD amount
    if (isCOD) {
      doc.setFontSize(14);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(220, 50, 50);
      // formatCurrency usa espacio duro (U+00A0) entre el símbolo y el monto.
      doc.text(sanitizeForPdf(`COBRAR: ${formatCurrency(order.total)}`), x, labelY + LABEL_H - MARGIN - 10);
      doc.setTextColor(0, 0, 0);
    }

    doc.restoreGraphicsState();

    // Reset para que el tamaño de una etiqueta no se filtre a la siguiente.
    doc.setFontSize(10);
    doc.setFont('helvetica', 'normal');
  });

  doc.save(`etiquetas_${format(new Date(), 'yyyy-MM-dd')}.pdf`);
}

/** Descarga el Excel de las órdenes dadas. `label` va en el nombre del archivo. */
export function downloadOrdersExcel(orders: Order[], label: string): void {
  const rows = orders.map((order) => {
    const addr = parseAddress(order) as (ShippingAddress & { shippingCost?: number }) | null;
    const parsed = addressLines(order.shippingAddress);
    return {
      'ID': order.id.slice(0, 8),
      'Cliente': order.user?.name || 'N/A',
      'Recibe': orderRecipientName(order),
      'Email': order.user?.email || 'N/A',
      'Teléfono': addr?.phone || 'N/A',
      'Fecha': format(parseISO(order.createdAt), 'dd/MM/yyyy HH:mm', { locale: es }),
      'Estado': STATUS_LABELS[order.status],
      'Método de Pago': PAYMENT_LABELS[order.paymentMethod || ''] || order.paymentMethod || 'N/A',
      'Cant. Productos': itemsCount(order),
      'Dirección': parsed.street,
      'Ciudad': parsed.city,
      'Productos':
        order.items
          ?.map(
            (i) =>
              `${i.product?.name || 'Producto'}${i.variantName ? ` (${i.variantName})` : ''} x${i.quantity}${i.note ? ` — ${i.note}` : ''}`,
          )
          .join(' | ') || '',
      'Envío': addr?.shippingCost || 0,
      'Transportadora': order.shippingCarrier ? CARRIER_LABELS[order.shippingCarrier as ShippingCarrier] : '',
      'Guía': order.trackingNumber || '',
      'Total (COP)': order.total,
    };
  });

  const ws = XLSX.utils.json_to_sheet(rows);

  // Ancho de columnas
  ws['!cols'] = [
    { wch: 10 }, { wch: 25 }, { wch: 30 }, { wch: 15 },
    { wch: 18 }, { wch: 16 }, { wch: 18 }, { wch: 12 },
    { wch: 35 }, { wch: 20 }, { wch: 50 }, { wch: 12 }, { wch: 16 }, { wch: 22 }, { wch: 14 },
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Órdenes');
  XLSX.writeFile(wb, `ordenes_${label.replace(/ /g, '_')}_${format(new Date(), 'yyyy-MM-dd')}.xlsx`);
}
