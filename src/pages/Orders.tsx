import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { MoreHorizontal, Eye, Trash, Copy, Plus, Download, Mail, Printer, Search, X, Truck, Wrench, Pencil } from "lucide-react";
import { jsPDF } from 'jspdf';
import { useState, useMemo } from 'react';
import { useOrders, useUpdateOrder, useDeleteOrder, useSendRecoveryEmail, useMarkLabelsPrinted } from '@/hooks/useOrders';
import { PostSaleSection } from '@/components/orders/PostSaleSection';
import { ShippingDialog } from '@/components/orders/ShippingDialog';
import { EditOrderDialog } from '@/components/orders/EditOrderDialog';
import { CustomTextArt } from '@/components/orders/CustomTextArt';
import { CARRIER_LABELS } from '@/lib/shipping';
import { orderRecipientName } from '@/lib/dashboard';
import { useNavigate } from 'react-router-dom';
import * as XLSX from 'xlsx';

import type { OrderStatus, ShippingCarrier } from '@/types';
import { format, isToday, isYesterday, isThisWeek, isThisMonth, isThisYear, isWithinInterval, startOfDay, endOfDay, parseISO } from 'date-fns';
import { es } from 'date-fns/locale';

const STATUS_LABELS: Record<OrderStatus, string> = {
  PENDING: 'Pendiente',
  PROCESSING: 'En preparación',
  PACKED: 'Empacado',
  SHIPPED: 'En camino',
  DELIVERED: 'Entregado',
  CANCELLED: 'Cancelado',
};

const STATUS_COLORS: Record<OrderStatus, string> = {
  PENDING: 'bg-yellow-100 text-yellow-800 hover:bg-yellow-100',
  PROCESSING: 'bg-blue-100 text-blue-800 hover:bg-blue-100',
  PACKED: 'bg-teal-100 text-teal-800 hover:bg-teal-100',
  SHIPPED: 'bg-indigo-100 text-indigo-800 hover:bg-indigo-100',
  DELIVERED: 'bg-green-100 text-green-800 hover:bg-green-100',
  CANCELLED: 'bg-red-100 text-red-800 hover:bg-red-100',
};

const PAYMENT_LABELS: Record<string, string> = {
  WOMPI: 'Wompi',
  CASH_ON_DELIVERY: 'Contra Entrega',
  WHATSAPP: 'WhatsApp',
  MERCADO_LIBRE: 'Mercado Libre',
};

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

type DateFilter = 'all' | 'today' | 'yesterday' | 'week' | 'month' | 'year' | 'custom';

/** Filtro por estado de impresión de la etiqueta de envío. */
type LabelFilter = 'all' | 'pending' | 'printed';

const DATE_FILTER_LABELS: Record<DateFilter, string> = {
  all: 'Todo',
  today: 'Hoy',
  yesterday: 'Ayer',
  week: 'Esta semana',
  month: 'Este mes',
  year: 'Este año',
  custom: 'Personalizado',
};

const LABEL_FILTER_LABELS: Record<LabelFilter, string> = {
  all: 'Todas',
  pending: 'Sin imprimir',
  printed: 'Impresas',
};

export default function Orders() {
  const { data: orders = [], isLoading, error } = useOrders();
  const updateOrder = useUpdateOrder();
  const deleteOrder = useDeleteOrder();
  const sendRecovery = useSendRecoveryEmail();
  const markLabelsPrinted = useMarkLabelsPrinted();
  const navigate = useNavigate();

  const [selectedOrder, setSelectedOrder] = useState<any>(null);
  const [isDetailOpen, setIsDetailOpen] = useState(false);
  const [shippingOrder, setShippingOrder] = useState<any>(null);
  const [editingOrder, setEditingOrder] = useState<any>(null);
  const [dateFilter, setDateFilter] = useState<DateFilter>('all');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [labelFilter, setLabelFilter] = useState<LabelFilter>('all');

  const toggleSelect = (id: string) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  };

  const toggleAll = () => {
    if (selectedIds.size === filteredOrders.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filteredOrders.map(o => o.id)));
    }
  };

  const filteredOrders = useMemo(() => {
    const normalizedQuery = searchQuery.trim().toLowerCase();
    const phoneDigits = normalizedQuery.replace(/\D/g, '');

    return orders.filter((order) => {
      // Date filter
      if (dateFilter !== 'all') {
        const date = parseISO(order.createdAt);
        let dateMatch = false;
        if (dateFilter === 'custom') {
          if (customStart && customEnd) {
            const start = startOfDay(parseISO(customStart));
            const end = endOfDay(parseISO(customEnd));
            dateMatch = isWithinInterval(date, { start, end });
          } else {
            dateMatch = true;
          }
        } else {
          dateMatch =
            (dateFilter === 'today' && isToday(date)) ||
            (dateFilter === 'yesterday' && isYesterday(date)) ||
            (dateFilter === 'week' && isThisWeek(date, { locale: es })) ||
            (dateFilter === 'month' && isThisMonth(date)) ||
            (dateFilter === 'year' && isThisYear(date));
        }
        if (!dateMatch) return false;
      }

      // Search filter (name or phone)
      if (normalizedQuery) {
        // Cuenta y destinatario: el que recibe puede ser otra persona.
        const name = `${order.user?.name || ''} ${orderRecipientName(order)}`.toLowerCase();
        const addr = typeof order.shippingAddress === 'string'
          ? (() => { try { return JSON.parse(order.shippingAddress); } catch { return {}; } })()
          : (order.shippingAddress || {});
        const phone = (addr.phone || '').replace(/\D/g, '');

        const nameMatch = name.includes(normalizedQuery);
        const phoneMatch = phoneDigits.length > 0 && phone.includes(phoneDigits);
        if (!nameMatch && !phoneMatch) return false;
      }

      // Estado de impresión de la etiqueta
      if (labelFilter === 'pending' && order.labelPrintedAt) return false;
      if (labelFilter === 'printed' && !order.labelPrintedAt) return false;

      return true;
    });
  }, [orders, dateFilter, customStart, customEnd, searchQuery, labelFilter]);

  // Totales del período filtrado (excluye CANCELLED)
  const activeOrders = useMemo(
    () => filteredOrders.filter(o => o.status !== 'CANCELLED'),
    [filteredOrders]
  );
  const periodTotal = useMemo(
    () => activeOrders.reduce((sum, o) => sum + o.total, 0),
    [activeOrders]
  );
  const periodProductCount = useMemo(
    () => activeOrders.reduce(
      (sum, o) => sum + (o.items?.reduce((s: number, i: any) => s + i.quantity, 0) || 0),
      0
    ),
    [activeOrders]
  );

  const handleStatusChange = (orderId: string, newStatus: string) => {
    updateOrder.mutate({ id: orderId, status: newStatus });
  };

  const handleDelete = (orderId: string) => {
    if (window.confirm('¿Estás seguro de que deseas eliminar permanentemente esta orden?')) {
      deleteOrder.mutate(orderId);
    }
  };

  const navigateDetails = (order: any) => {
    setSelectedOrder(order);
    setIsDetailOpen(true);
  };

  // Los campos del envío ya no viven aquí: los maneja ShippingDialog con estado
  // propio, para que teclear la guía no repinte la tabla completa.
  const openShipping = (order: any) => setShippingOrder(order);

  const closeShipping = () => setShippingOrder(null);

  const handleSaveShipping = ({
    carrier,
    tracking,
  }: {
    carrier: ShippingCarrier;
    tracking: string;
  }) => {
    if (!shippingOrder) return;
    updateOrder.mutate(
      {
        id: shippingOrder.id,
        shippingCarrier: carrier,
        trackingNumber: tracking,
      },
      {
        onSuccess: () => closeShipping(),
        onError: () => alert('Error al guardar el envío. Intenta de nuevo.'),
      },
    );
  };

  const formatCurrency = (amount: number) =>
    new Intl.NumberFormat('es-CO', {
      style: 'currency',
      currency: 'COP',
      minimumFractionDigits: 0,
    }).format(amount);

  const parseAddress = (address: any) => {
    if (!address) return { street: 'N/A', city: 'N/A' };
    if (typeof address === 'string') {
      try { address = JSON.parse(address); } catch { return { street: address, city: 'N/A' }; }
    }
    if (address.address_1 || address.city || address.province) {
      return {
        street: [address.address_1, address.address_2].filter(Boolean).join(', ') || 'N/A',
        city: [address.city, address.province].filter(Boolean).join(', ') || 'N/A',
      };
    }
    if (address.street) {
      return {
        street: address.street || 'N/A',
        city: [address.city, address.state].filter(Boolean).join(', ') || 'N/A',
      };
    }
    return { street: 'N/A', city: 'N/A' };
  };

  const getItemsCount = (order: any) => {
    if (!order.items || order.items.length === 0) return 0;
    return order.items.reduce((sum: number, item: any) => sum + item.quantity, 0);
  };

  const loadLogo = (): Promise<{ dataUrl: string; w: number; h: number }> => {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        const ctx = canvas.getContext('2d')!;
        ctx.drawImage(img, 0, 0);
        resolve({
          dataUrl: canvas.toDataURL('image/png'),
          w: img.naturalWidth,
          h: img.naturalHeight,
        });
      };
      img.onerror = reject;
      img.src = '/nimvu-logo.png';
    });
  };

  const handlePrintLabels = async () => {
    const selected = filteredOrders.filter(o => selectedIds.has(o.id));
    if (selected.length === 0) {
      alert('Selecciona al menos una orden para imprimir etiquetas.');
      return;
    }

    // Reimprimir es válido (una etiqueta se arruga, la impresora falla), pero
    // meter sin darse cuenta una ya impresa en el lote es justo el error que
    // esta marca existe para evitar, así que se avisa antes de generar el PDF.
    const alreadyPrinted = selected.filter(o => o.labelPrintedAt);
    if (alreadyPrinted.length > 0) {
      const detail = alreadyPrinted
        .slice(0, 5)
        .map(o => `· ${o.user?.name || 'Cliente'} — ${format(parseISO(o.labelPrintedAt!), "d MMM h:mm a", { locale: es })}`)
        .join('\n');
      const more = alreadyPrinted.length > 5 ? `\n… y ${alreadyPrinted.length - 5} más.` : '';
      const ok = window.confirm(
        `${alreadyPrinted.length} de las ${selected.length} seleccionadas ya tienen etiqueta impresa:\n\n${detail}${more}\n\n¿Imprimirlas de nuevo?`,
      );
      if (!ok) return;
    }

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
      doc.text(
        `Nimvu · etiquetas ${LABELS_VERSION} · ${format(new Date(), 'dd/MM/yyyy HH:mm')}`,
        offsetX,
        pageH - 12,
      );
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

      const addr = typeof order.shippingAddress === 'string'
        ? JSON.parse(order.shippingAddress) : order.shippingAddress;
      const parsed = parseAddress(order.shippingAddress);
      const phone = addr?.phone || 'N/A';
      const isCOD = order.paymentMethod === 'CASH_ON_DELIVERY';

      // Ancho de texto con holgura: ver el comentario de TEXT_WIDTH_RATIO.
      const textW = (LABEL_W - MARGIN * 2) * TEXT_WIDTH_RATIO;

      // Nombre de quien recibe (el de la dirección, editable por pedido), no
      // el de la cuenta: pueden ser personas distintas.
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
        doc.text(
          sanitizeForPdf(`COBRAR: ${formatCurrency(order.total)}`),
          x,
          labelY + LABEL_H - MARGIN - 10,
        );
        doc.setTextColor(0, 0, 0);
      }

      doc.restoreGraphicsState();

      // Reset para que el tamaño de una etiqueta no se filtre a la siguiente.
      doc.setFontSize(10);
      doc.setFont('helvetica', 'normal');
    });

    doc.save(`etiquetas_${format(new Date(), 'yyyy-MM-dd')}.pdf`);

    // Solo después de que el PDF se generó sin excepciones: si algo falla arriba
    // no se marca nada y el lote se puede reintentar limpio. Que el archivo
    // exista no garantiza que la impresora respondiera, así que la marca se
    // puede deshacer desde la fila.
    try {
      await markLabelsPrinted.mutateAsync({ orderIds: selected.map(o => o.id) });
    } catch {
      alert(
        'Las etiquetas se generaron, pero no pudimos marcarlas como impresas. ' +
        'Revisa la conexión: el PDF ya está descargado.',
      );
    }
  };

  const handleUnmarkLabel = async (orderId: string) => {
    try {
      await markLabelsPrinted.mutateAsync({ orderIds: [orderId], printed: false });
    } catch {
      alert('No pudimos quitar la marca de impresa. Intenta de nuevo.');
    }
  };

  const handleExportExcel = () => {
    const rows = filteredOrders.map((order) => {
      const addr = typeof order.shippingAddress === 'string'
        ? JSON.parse(order.shippingAddress) : order.shippingAddress;
      const parsed = parseAddress(order.shippingAddress);
      return {
        'ID': order.id.slice(0, 8),
        'Cliente': order.user?.name || 'N/A',
        'Recibe': orderRecipientName(order),
        'Email': order.user?.email || 'N/A',
        'Teléfono': addr?.phone || 'N/A',
        'Fecha': format(parseISO(order.createdAt), 'dd/MM/yyyy HH:mm', { locale: es }),
        'Estado': STATUS_LABELS[order.status],
        'Método de Pago': PAYMENT_LABELS[order.paymentMethod || ''] || order.paymentMethod || 'N/A',
        'Cant. Productos': getItemsCount(order),
        'Dirección': parsed.street,
        'Ciudad': parsed.city,
        'Productos': order.items?.map((i: any) =>
          `${i.product?.name || 'Producto'}${i.variantName ? ` (${i.variantName})` : ''} x${i.quantity}${i.note ? ` — ${i.note}` : ''}`
        ).join(' | ') || '',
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
    const label = DATE_FILTER_LABELS[dateFilter].replace(/ /g, '_');
    XLSX.writeFile(wb, `ordenes_${label}_${format(new Date(), 'yyyy-MM-dd')}.xlsx`);
  };

  if (isLoading) return <div>Cargando ordenes...</div>;

  if (error) {
    const user = JSON.parse(localStorage.getItem('auth-storage') || '{}')?.state?.user;
    return (
      <div className="p-4 text-red-500 bg-red-50 rounded">
        <h3 className="font-bold">Error al cargar ordenes</h3>
        <div className="mt-2 text-sm text-gray-600">
          <p>Current Role: <strong>{user?.role || 'No Role Found'}</strong></p>
          <p>User ID: {user?.id}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* ── HEADER ── */}
      <div className="flex flex-wrap justify-between items-center gap-3">
        <h1 className="text-3xl font-bold">Órdenes</h1>

        <div className="flex-1 flex justify-center min-w-[260px]">
          <div className="relative w-full max-w-md">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400 pointer-events-none" />
            <input
              type="text"
              placeholder="Buscar por nombre o teléfono..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-9 py-2 text-sm border border-gray-200 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-black focus:border-transparent"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded hover:bg-gray-100"
                aria-label="Limpiar búsqueda"
              >
                <X className="h-3.5 w-3.5 text-gray-400" />
              </button>
            )}
          </div>
        </div>

        <div className="flex gap-2">
          {selectedIds.size > 0 && (
            <Button variant="outline" onClick={handlePrintLabels} className="gap-2">
              <Printer className="h-4 w-4" />
              Imprimir Etiquetas ({selectedIds.size})
            </Button>
          )}
          <Button variant="outline" onClick={handleExportExcel} className="gap-2">
            <Download className="h-4 w-4" />
            Exportar Excel
          </Button>
          <Button onClick={() => navigate('/orders/new')} className="bg-black text-white hover:bg-gray-800 gap-2">
            <Plus className="h-4 w-4" />
            Nueva Orden
          </Button>
        </div>
      </div>

      {/* ── FILTROS DE FECHA ── */}
      <div className="flex flex-wrap items-center gap-2">
        {(Object.keys(DATE_FILTER_LABELS) as DateFilter[]).map((key) => (
          <button
            key={key}
            onClick={() => setDateFilter(key)}
            className={`px-3 py-1.5 rounded-full text-sm font-medium transition-colors ${
              dateFilter === key
                ? 'bg-black text-white'
                : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
            }`}
          >
            {DATE_FILTER_LABELS[key]}
          </button>
        ))}

        {dateFilter === 'custom' && (
          <div className="flex items-center gap-2 ml-1">
            <input
              type="date"
              value={customStart}
              max={customEnd || undefined}
              onChange={(e) => setCustomStart(e.target.value)}
              className="px-2 py-1 text-sm border border-gray-200 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-black focus:border-transparent"
            />
            <span className="text-sm text-gray-500">a</span>
            <input
              type="date"
              value={customEnd}
              min={customStart || undefined}
              onChange={(e) => setCustomEnd(e.target.value)}
              className="px-2 py-1 text-sm border border-gray-200 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-black focus:border-transparent"
            />
            {(customStart || customEnd) && (
              <button
                onClick={() => { setCustomStart(''); setCustomEnd(''); }}
                className="p-1 rounded hover:bg-gray-100"
                aria-label="Limpiar rango"
              >
                <X className="h-3.5 w-3.5 text-gray-400" />
              </button>
            )}
          </div>
        )}

        {/* Estado de impresión: separado de las fechas porque se combinan
            (p. ej. "de hoy, pendientes de imprimir"). */}
        <span className="h-5 w-px bg-gray-200" aria-hidden="true" />
        {(Object.keys(LABEL_FILTER_LABELS) as LabelFilter[]).map((key) => (
          <button
            key={key}
            onClick={() => setLabelFilter(key)}
            className={`px-3 py-1.5 rounded-full text-sm font-medium transition-colors ${
              labelFilter === key
                ? 'bg-black text-white'
                : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
            }`}
          >
            {LABEL_FILTER_LABELS[key]}
          </button>
        ))}

        {/* Resumen del período */}
        <div className="ml-auto flex items-center gap-4 text-sm text-gray-600">
          <span>
            <span className="font-semibold text-gray-900">{activeOrders.length}</span>
            <span className="text-gray-500"> activas</span>
            {filteredOrders.length !== activeOrders.length && (
              <span className="text-gray-400 ml-1">({filteredOrders.length} total)</span>
            )}
          </span>
          <span>
            <span className="font-semibold text-gray-900">{periodProductCount}</span>
            <span className="text-gray-500"> productos</span>
          </span>
          <span>
            Total: <span className="font-semibold text-gray-900">{formatCurrency(periodTotal)}</span>
          </span>
        </div>
      </div>

      {/* ── TABLA ── */}
      <div className="rounded-md border bg-white">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-[40px]">
                <input
                  type="checkbox"
                  checked={filteredOrders.length > 0 && selectedIds.size === filteredOrders.length}
                  onChange={toggleAll}
                  className="rounded border-gray-300"
                />
              </TableHead>
              <TableHead>Cliente</TableHead>
              <TableHead>Fecha</TableHead>
              <TableHead>Estado</TableHead>
              <TableHead>Canal</TableHead>
              <TableHead className="text-center">Productos</TableHead>
              <TableHead>Dirección</TableHead>
              <TableHead>Ciudad</TableHead>
              <TableHead className="text-right">Total</TableHead>
              <TableHead className="w-[80px]"></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filteredOrders.length === 0 ? (
              <TableRow>
                <TableCell colSpan={10} className="text-center text-gray-400 py-10">
                  No hay órdenes para el período seleccionado
                </TableCell>
              </TableRow>
            ) : (
              filteredOrders.map((order) => (
                <TableRow key={order.id}>
                  <TableCell>
                    <input
                      type="checkbox"
                      checked={selectedIds.has(order.id)}
                      onChange={() => toggleSelect(order.id)}
                      className="rounded border-gray-300"
                    />
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-col">
                      <div className="flex items-center gap-1.5">
                        <span className="font-medium">{order.user?.name || 'Usuario'}</span>
                        {(() => {
                          const cases = order.postSaleCases ?? [];
                          if (cases.length === 0) return null;
                          const pending = cases.filter(
                            (c) => c.status !== 'RESOLVED' && c.status !== 'CANCELLED',
                          ).length;
                          return (
                            <span
                              title={
                                pending > 0
                                  ? `${pending} caso(s) de postventa sin resolver`
                                  : 'Postventa resuelta'
                              }
                              className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[10px] font-medium ${
                                pending > 0
                                  ? 'bg-orange-100 text-orange-700'
                                  : 'bg-gray-100 text-gray-500'
                              }`}
                            >
                              <Wrench className="h-2.5 w-2.5" />
                              {pending > 0 ? pending : cases.length}
                            </span>
                          );
                        })()}
                      </div>
                      <span className="text-xs text-muted-foreground">{order.user?.email || 'No email'}</span>
                    </div>
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-col gap-1">
                      <span>{format(parseISO(order.createdAt), 'dd MMM yyyy', { locale: es })}</span>
                      {order.labelPrintedAt && (
                        <span
                          title={`Etiqueta impresa el ${format(
                            parseISO(order.labelPrintedAt),
                            "d 'de' MMMM 'a las' h:mm a",
                            { locale: es },
                          )}`}
                          className="inline-flex items-center gap-1 self-start pl-1.5 pr-1 py-0.5 rounded-full text-[10px] font-medium bg-blue-100 text-blue-700"
                        >
                          <Printer className="h-2.5 w-2.5" />
                          {format(parseISO(order.labelPrintedAt), 'dd/MM h:mm a', { locale: es })}
                          <button
                            onClick={() => handleUnmarkLabel(order.id)}
                            disabled={markLabelsPrinted.isPending}
                            title="Quitar la marca de impresa"
                            aria-label="Quitar la marca de impresa"
                            className="rounded-full p-0.5 hover:bg-blue-200 disabled:opacity-50"
                          >
                            <X className="h-2.5 w-2.5" />
                          </button>
                        </span>
                      )}
                    </div>
                  </TableCell>
                  <TableCell>
                    <Select
                      defaultValue={order.status}
                      onValueChange={(value) => handleStatusChange(order.id, value)}
                      disabled={updateOrder.isPending}
                    >
                      <SelectTrigger className={`w-[150px] h-8 border-0 ${STATUS_COLORS[order.status]}`}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {Object.entries(STATUS_LABELS).map(([key, label]) => (
                          <SelectItem key={key} value={key}>{label}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </TableCell>
                  <TableCell>
                    <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${
                      order.paymentMethod === 'WHATSAPP'
                        ? 'bg-green-100 text-green-700'
                        : order.paymentMethod === 'CASH_ON_DELIVERY'
                        ? 'bg-orange-100 text-orange-700'
                        : order.paymentMethod === 'MERCADO_LIBRE'
                        ? 'bg-yellow-100 text-yellow-800'
                        : 'bg-purple-100 text-purple-700'
                    }`}>
                      {PAYMENT_LABELS[order.paymentMethod || ''] || order.paymentMethod || 'Web'}
                    </span>
                  </TableCell>
                  <TableCell className="text-center">
                    <span className="text-sm font-medium">{getItemsCount(order)}</span>
                  </TableCell>
                  <TableCell className="max-w-[200px] truncate" title={parseAddress(order.shippingAddress).street}>
                    {parseAddress(order.shippingAddress).street}
                  </TableCell>
                  <TableCell className="max-w-[150px] truncate" title={parseAddress(order.shippingAddress).city}>
                    {parseAddress(order.shippingAddress).city}
                  </TableCell>
                  <TableCell className="text-right font-medium">{formatCurrency(order.total)}</TableCell>
                  <TableCell>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" className="h-8 w-8 p-0">
                          <span className="sr-only">Abrir menú</span>
                          <MoreHorizontal className="h-4 w-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuLabel>Acciones</DropdownMenuLabel>
                        <DropdownMenuItem onClick={() => navigator.clipboard.writeText(order.id)}>
                          <Copy className="mr-2 h-4 w-4" /> Copiar ID
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem onClick={() => navigateDetails(order)}>
                          <Eye className="mr-2 h-4 w-4" /> Ver Detalles
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => setEditingOrder(order)}>
                          <Pencil className="mr-2 h-4 w-4" /> Editar color / dirección
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => openShipping(order)}>
                          <Truck className="mr-2 h-4 w-4" />
                          {order.trackingNumber ? 'Editar envío' : 'Agregar envío'}
                        </DropdownMenuItem>
                        {order.status === 'PENDING' && order.paymentMethod === 'WOMPI' && (
                          <DropdownMenuItem
                            onClick={() =>
                              sendRecovery.mutate(order.id, {
                                onSuccess: () => alert('Email de recuperación enviado correctamente'),
                                onError: () => alert('Error al enviar el email. Intenta de nuevo.'),
                              })
                            }
                            disabled={sendRecovery.isPending || order.recoveryEmailSent}
                          >
                            <Mail className="mr-2 h-4 w-4" />
                            {order.recoveryEmailSent ? 'Email ya enviado' : 'Enviar recordatorio'}
                          </DropdownMenuItem>
                        )}
                        <DropdownMenuItem onClick={() => handleDelete(order.id)} className="text-red-600">
                          <Trash className="mr-2 h-4 w-4" /> Eliminar
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      {/* ── MODAL DETALLE ── */}
      <Dialog open={isDetailOpen} onOpenChange={setIsDetailOpen}>
        <DialogContent className="max-w-[800px] max-h-[90vh] overflow-y-auto">
          <DialogHeader className="flex-row items-center justify-between gap-4 pr-8">
            <DialogTitle>Detalle de la Orden</DialogTitle>
            {selectedOrder && (
              <Button variant="outline" size="sm" className="gap-2" onClick={() => setEditingOrder(selectedOrder)}>
                <Pencil className="h-4 w-4" /> Editar
              </Button>
            )}
          </DialogHeader>

          {selectedOrder && (
            <div className="space-y-6 mt-4">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 pb-4 border-b">
                <div>
                  <p className="text-sm text-gray-500">ID de Orden</p>
                  <p className="font-mono text-xs">{selectedOrder.id}</p>
                </div>
                <div>
                  <p className="text-sm text-gray-500">Fecha</p>
                  <p className="font-medium text-sm">
                    {format(parseISO(selectedOrder.createdAt), 'dd MMM yyyy, HH:mm', { locale: es })}
                  </p>
                </div>
                <div>
                  <p className="text-sm text-gray-500">Estado</p>
                  <div className="mt-1">
                    <span className={`px-2 py-1 text-xs rounded-full ${STATUS_COLORS[selectedOrder.status as OrderStatus]}`}>
                      {STATUS_LABELS[selectedOrder.status as OrderStatus]}
                    </span>
                  </div>
                </div>
                <div>
                  <p className="text-sm text-gray-500">Total</p>
                  <p className="font-bold text-sm">{formatCurrency(selectedOrder.total)}</p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="space-y-3">
                  <h3 className="font-semibold text-lg border-b pb-2">Datos del Cliente</h3>
                  <div className="text-sm flex flex-col gap-2">
                    <p><strong>Nombre:</strong> {selectedOrder.user?.name || 'Invitado/Anónimo'}</p>
                    <p><strong>Recibe:</strong> {orderRecipientName(selectedOrder)}</p>
                    <p><strong>Email:</strong> {selectedOrder.user?.email || 'N/A'}</p>
                    <p><strong>Teléfono:</strong> {
                      selectedOrder.shippingAddress?.phone ||
                      (typeof selectedOrder.shippingAddress === 'string' ? JSON.parse(selectedOrder.shippingAddress)?.phone : 'N/A')
                    }</p>
                    <p><strong>Documento C.C:</strong> {selectedOrder.user?.taxId || 'N/A'}</p>
                  </div>
                </div>

                <div className="space-y-3">
                  <h3 className="font-semibold text-lg border-b pb-2">Información de Envío</h3>
                  <div className="text-sm flex flex-col gap-2">
                    <p><strong>Dirección:</strong> {
                      selectedOrder.shippingAddress?.address_1 || selectedOrder.shippingAddress?.street || 'N/A'
                    } {selectedOrder.shippingAddress?.address_2 ? `- ${selectedOrder.shippingAddress.address_2}` : ''}</p>
                    <p><strong>Ciudad/Dpto:</strong> {
                      selectedOrder.shippingAddress?.city || 'N/A'
                    }, {selectedOrder.shippingAddress?.province || selectedOrder.shippingAddress?.state || 'N/A'}</p>
                    <p><strong>ZIP:</strong> {selectedOrder.shippingAddress?.postal_code || selectedOrder.shippingAddress?.zip || 'N/A'}</p>
                    <p><strong>Canal:</strong> {PAYMENT_LABELS[selectedOrder.paymentMethod || ''] || selectedOrder.paymentMethod || 'N/A'}</p>
                    <p><strong>Ref. Pago:</strong> <span className="font-mono">{selectedOrder.paymentId || 'N/A'}</span></p>
                    <p><strong>Transportadora:</strong> {selectedOrder.shippingCarrier ? CARRIER_LABELS[selectedOrder.shippingCarrier as ShippingCarrier] : 'N/A'}</p>
                    <p><strong>Guía:</strong> <span className="font-mono">{selectedOrder.trackingNumber || 'N/A'}</span></p>
                    {selectedOrder.shippingAddress?.notes && (
                      <p><strong>Notas:</strong> {selectedOrder.shippingAddress.notes}</p>
                    )}
                  </div>
                </div>
              </div>

              <div className="space-y-3">
                <h3 className="font-semibold text-lg border-b pb-2">Productos ({selectedOrder.items?.length || 0})</h3>
                <div className="rounded-md border">
                  <Table>
                    <TableHeader className="bg-gray-50">
                      <TableRow>
                        <TableHead>Artículo</TableHead>
                        <TableHead className="text-center">Cant.</TableHead>
                        <TableHead className="text-right">P.U.</TableHead>
                        <TableHead className="text-right">Subtotal</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {selectedOrder.items?.map((item: any) => (
                        <TableRow key={item.id}>
                          <TableCell className="font-medium">
                            <div className="flex items-center gap-3">
                              <img
                                src={item.variant?.images?.[0] || item.product?.images?.[0] || 'https://via.placeholder.com/40'}
                                alt="Producto"
                                className="w-10 h-10 object-cover rounded-md border"
                              />
                              <div className="flex flex-col">
                                <span>{item.product?.name || 'Producto Desconocido'}</span>
                                {(item.variantName || item.variant?.name) && <span className="text-xs text-gray-500">Var: {item.variantName || item.variant?.name}</span>}
                                {item.note && (
                                  <span className="mt-0.5 w-fit rounded bg-amber-100 px-1.5 py-0.5 text-xs font-medium text-amber-900">
                                    {item.note}
                                  </span>
                                )}
                                {item.customText && (
                                  <CustomTextArt
                                    text={item.customText}
                                    fileName={`tote-${selectedOrder.id.slice(0, 8)}-${item.id.slice(0, 4)}`}
                                  />
                                )}
                              </div>
                            </div>
                          </TableCell>
                          <TableCell className="text-center">{item.quantity}</TableCell>
                          <TableCell className="text-right">{formatCurrency(item.price)}</TableCell>
                          <TableCell className="text-right font-semibold">{formatCurrency(item.price * item.quantity)}</TableCell>
                        </TableRow>
                      ))}
                      {(() => {
                        const addrObj = typeof selectedOrder.shippingAddress === 'string'
                          ? JSON.parse(selectedOrder.shippingAddress) : selectedOrder.shippingAddress;
                        const shipCost = addrObj?.shippingCost || 0;
                        if (shipCost > 0) return (
                          <TableRow className="bg-gray-50">
                            <TableCell colSpan={3} className="text-right text-gray-500">Envío cobrado</TableCell>
                            <TableCell className="text-right text-gray-500 font-semibold">{formatCurrency(shipCost)}</TableCell>
                          </TableRow>
                        );
                        return null;
                      })()}
                    </TableBody>
                  </Table>
                </div>
                <div className="flex justify-end pt-2">
                  <p className="text-xl font-bold bg-gray-100 px-4 py-2 rounded-md">
                    Total Neto: {formatCurrency(selectedOrder.total)}
                  </p>
                </div>
              </div>

              <PostSaleSection order={selectedOrder} />
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* ── MODAL NUEVA ORDEN MANUAL ── */}

      {/* key por orden: reinicia los campos al abrirlo con otra orden, sin
          necesidad de sincronizarlos con un efecto. */}
      <ShippingDialog
        key={shippingOrder?.id ?? 'closed'}
        order={shippingOrder}
        saving={updateOrder.isPending}
        onClose={closeShipping}
        onSave={handleSaveShipping}
      />

      <EditOrderDialog
        key={editingOrder?.id ?? 'closed-edit'}
        order={editingOrder}
        onClose={() => setEditingOrder(null)}
        onSaved={(updated) => {
          setEditingOrder(null);
          // Si el detalle de esa orden está abierto, que muestre lo nuevo.
          if (selectedOrder?.id === updated.id) setSelectedOrder(updated);
        }}
      />
    </div>
  );
}
