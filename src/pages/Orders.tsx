import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  endOfDay,
  format,
  isThisMonth,
  isThisWeek,
  isThisYear,
  isToday,
  isWithinInterval,
  isYesterday,
  parseISO,
  startOfDay,
} from 'date-fns';
import { es } from 'date-fns/locale';
import {
  Boxes,
  CalendarDays,
  Check,
  ChevronDown,
  Copy,
  Download,
  Eye,
  Mail,
  MoreHorizontal,
  Pencil,
  Plus,
  Printer,
  Search,
  Trash,
  Truck,
  Wrench,
  X,
} from 'lucide-react';

import {
  useDeleteOrder,
  useMarkLabelsPrinted,
  useOrders,
  useSendRecoveryEmail,
  useUpdateOrder,
} from '@/hooks/useOrders';
import { ShippingDialog } from '@/components/orders/ShippingDialog';
import { EditOrderDialog } from '@/components/orders/EditOrderDialog';
import { OrderDetailPanel } from '@/components/orders/OrderDetailPanel';
import { PrintSummaryDialog } from '@/components/orders/PrintSummaryDialog';
import { DateRangePicker } from '@/components/orders/DateRangePicker';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { PAYMENT_LABELS, formatCurrency, orderCustomerName, orderRecipientName, parseAddress } from '@/lib/dashboard';
import { CHANNEL_DOT, STATUS_ORDER, STATUS_TONES, avatarBg, initials } from '@/lib/order-status';
import { addressLines, downloadOrdersExcel, downloadShippingLabels } from '@/lib/order-docs';
import { cn } from '@/lib/utils';
import type { Order, OrderStatus, ShippingCarrier } from '@/types';

type DateFilter = 'all' | 'today' | 'yesterday' | 'week' | 'month' | 'year' | 'custom';

/** Filtro por estado de impresión de la etiqueta de envío. */
type LabelFilter = 'all' | 'pending' | 'printed';

const DATE_FILTER_LABELS: Record<Exclude<DateFilter, 'custom'>, string> = {
  all: 'Todo',
  today: 'Hoy',
  yesterday: 'Ayer',
  week: 'Esta semana',
  month: 'Este mes',
  year: 'Este año',
};

/** Cómo se lee el periodo en el resumen: "74 órdenes este mes". */
const PERIOD_PHRASE: Record<DateFilter, string> = {
  all: 'en total',
  today: 'hoy',
  yesterday: 'ayer',
  week: 'esta semana',
  month: 'este mes',
  year: 'este año',
  custom: 'en el rango',
};

const LABEL_FILTER_LABELS: Record<LabelFilter, string> = {
  all: 'Todas',
  pending: 'Sin imprimir',
  printed: 'Impresas',
};

// Todas las órdenes ya vienen del backend; paginar solo evita dibujar cientos
// de filas a la vez. 100 cubre el trabajo de varios días en una sola vista.
const PAGE_SIZE = 100;

/** Combinaciones de estados que se usan a diario. */
const STATUS_PRESETS: { label: string; statuses: OrderStatus[] }[] = [
  { label: 'Por despachar (en preparación + empacado)', statuses: ['PROCESSING', 'PACKED'] },
  { label: 'Activas (sin entregadas ni canceladas)', statuses: ['PENDING', 'PROCESSING', 'PACKED', 'SHIPPED'] },
  { label: 'Despachadas (en camino + entregado)', statuses: ['SHIPPED', 'DELIVERED'] },
];

/** Columnas de la tabla (encabezado y filas comparten la misma plantilla). */
const GRID =
  'grid grid-cols-[28px_minmax(0,2.2fr)_84px_176px_132px_104px_minmax(0,2fr)_104px_72px] items-center gap-3 px-3.5';

const HATCH = [
  'repeating-linear-gradient(135deg,#DFE9DB 0 5px,#CFDDC9 5px 10px)',
  'repeating-linear-gradient(135deg,#EEE7D4 0 5px,#E3D9C1 5px 10px)',
  'repeating-linear-gradient(135deg,#E9DDD3 0 5px,#DDCBBE 5px 10px)',
];

const units = (o: Order) => o.items?.reduce((s, i) => s + i.quantity, 0) || 0;
const channelOf = (o: Order) => o.paymentMethod || 'WEB';
const channelLabel = (key: string) => PAYMENT_LABELS[key] || (key === 'WEB' ? 'Web' : key);

/** Minúsculas sin tildes, para que "bogota" encuentre "Bogotá". */
const stripAccents = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/**
 * Todos los textos de la dirección de envío (calle, barrio, ciudad, departamento…)
 * unidos y sin tildes. Sirve para los dos formatos de dirección que hay en las órdenes.
 */
function addressText(order: Order): string {
  const addr = parseAddress(order);
  if (addr) {
    return stripAccents(
      Object.entries(addr)
        .filter(([key, value]) => key !== 'phone' && typeof value === 'string')
        .map(([, value]) => value)
        .join(' '),
    );
  }
  return typeof order.shippingAddress === 'string' ? stripAccents(order.shippingAddress) : '';
}

function Checkbox({ checked, onChange, label }: { checked: boolean; onChange: () => void; label: string }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      onClick={onChange}
      className={cn(
        'flex h-[18px] w-[18px] items-center justify-center rounded-md border-[1.5px]',
        checked ? 'border-forest bg-forest text-white' : 'border-[#CFC8B8] bg-white hover:border-forest',
      )}
    >
      {checked && <Check className="h-3 w-3" strokeWidth={3} />}
    </button>
  );
}

function StatusSelect({
  order,
  disabled,
  onChange,
}: {
  order: Order;
  disabled: boolean;
  onChange: (status: OrderStatus) => void;
}) {
  const tone = STATUS_TONES[order.status];
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        disabled={disabled}
        className="flex h-9 w-full items-center gap-2 rounded-xl border px-3 text-[13px] font-medium disabled:opacity-60"
        style={{ background: tone.bg, color: tone.fg, borderColor: tone.border }}
      >
        <span className="h-2 w-2 flex-none rounded-full" style={{ background: tone.dot }} />
        <span className="flex-1 truncate text-left">{tone.label}</span>
        <ChevronDown className="h-3.5 w-3.5 flex-none opacity-70" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        {STATUS_ORDER.map((s) => (
          <DropdownMenuItem key={s} onSelect={() => s !== order.status && onChange(s)} className="gap-2">
            <span className="h-2 w-2 rounded-full" style={{ background: STATUS_TONES[s].dot }} />
            {STATUS_TONES[s].label}
            {s === order.status && <Check className="ml-auto h-3.5 w-3.5" />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export default function Orders() {
  const { data: orders = [], isLoading, error } = useOrders();
  const updateOrder = useUpdateOrder();
  const deleteOrder = useDeleteOrder();
  const sendRecovery = useSendRecoveryEmail();
  const markLabelsPrinted = useMarkLabelsPrinted();
  const navigate = useNavigate();

  // La URL manda en búsqueda, estado y orden abierta: así el Dashboard, la
  // campana y la búsqueda rápida pueden abrir esta página ya filtrada.
  const [params, setParams] = useSearchParams();
  const searchQuery = params.get('q') ?? '';
  // Varios estados a la vez, separados por coma: ?status=PROCESSING,PACKED.
  // El Dashboard enlaza con uno solo, que es el mismo formato.
  const statusFilter = useMemo(
    () =>
      new Set(
        (params.get('status') ?? '')
          .split(',')
          .filter((s): s is OrderStatus => !!STATUS_TONES[s as OrderStatus]),
      ),
    [params],
  );
  const allStatuses = statusFilter.size === 0;
  const setStatuses = (next: Set<OrderStatus>) =>
    setParam('status', next.size ? STATUS_ORDER.filter((s) => next.has(s)).join(',') : null);
  const toggleStatus = (s: OrderStatus) => {
    const next = new Set(statusFilter);
    if (next.has(s)) next.delete(s);
    else next.add(s);
    setStatuses(next);
  };
  const openOrderId = params.get('order');

  const setParam = (key: string, value: string | null) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (value) next.set(key, value);
        else next.delete(key);
        return next;
      },
      { replace: true },
    );

  const [shippingOrder, setShippingOrder] = useState<Order | null>(null);
  const [editingOrder, setEditingOrder] = useState<Order | null>(null);
  const [printSummaryOrders, setPrintSummaryOrders] = useState<Order[] | null>(null);
  const [dateFilter, setDateFilter] = useState<DateFilter>('all');
  const [customRange, setCustomRange] = useState({ start: '', end: '' });
  const [labelFilter, setLabelFilter] = useState<LabelFilter>('all');
  const [channelFilter, setChannelFilter] = useState<string>('ALL');
  const [cityFilter, setCityFilter] = useState<string>('ALL');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [pageState, setPageState] = useState({ key: '', page: 1 });

  // --- Filtros (todo menos el estado, que define las pestañas) --------------
  const baseFiltered = useMemo(() => {
    const normalizedQuery = searchQuery.trim().toLowerCase();
    const phoneDigits = normalizedQuery.replace(/\D/g, '');
    const idQuery = normalizedQuery.replace(/^#/, '');
    const plainQuery = stripAccents(normalizedQuery).replace(/\s+/g, ' ');
    const queryWords = plainQuery.split(' ').filter(Boolean);

    return orders.filter((order) => {
      if (dateFilter !== 'all') {
        const date = parseISO(order.createdAt);
        let dateMatch = false;
        if (dateFilter === 'custom') {
          if (customRange.start && customRange.end) {
            dateMatch = isWithinInterval(date, {
              start: startOfDay(parseISO(customRange.start)),
              end: endOfDay(parseISO(customRange.end)),
            });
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

      // Búsqueda por nombre, correo, teléfono, número de orden o dirección.
      if (normalizedQuery) {
        // Palabra por palabra y sin tildes: muchos nombres vienen con espacios
        // dobles ("Diana  Toro") o con tildes, y "diana toro" o "maria" deben
        // encontrarlos. También sirve "diana toro" para "Diana Carolina Toro".
        const nameText = stripAccents(`${orderCustomerName(order)} ${orderRecipientName(order)} ${order.user?.email || ''}`);
        const phone = (parseAddress(order)?.phone || '').replace(/\D/g, '');
        const nameMatch = queryWords.every((w) => nameText.includes(w));
        const phoneMatch = phoneDigits.length > 0 && phone.includes(phoneDigits);
        const idMatch = idQuery.length >= 4 && order.id.toLowerCase().startsWith(idQuery);
        const addressMatch = plainQuery.length >= 3 && addressText(order).includes(plainQuery);
        if (!nameMatch && !phoneMatch && !idMatch && !addressMatch) return false;
      }

      if (labelFilter === 'pending' && order.labelPrintedAt) return false;
      if (labelFilter === 'printed' && !order.labelPrintedAt) return false;
      if (channelFilter !== 'ALL' && channelOf(order) !== channelFilter) return false;
      if (cityFilter !== 'ALL' && (parseAddress(order)?.city || '').trim() !== cityFilter) return false;

      return true;
    });
  }, [orders, dateFilter, customRange, searchQuery, labelFilter, channelFilter, cityFilter]);

  const statusCounts = useMemo(() => {
    const counts = Object.fromEntries(STATUS_ORDER.map((s) => [s, 0])) as Record<OrderStatus, number>;
    baseFiltered.forEach((o) => (counts[o.status] += 1));
    return counts;
  }, [baseFiltered]);

  const filteredOrders = useMemo(
    () => (allStatuses ? baseFiltered : baseFiltered.filter((o) => statusFilter.has(o.status))),
    [baseFiltered, statusFilter, allStatuses],
  );

  // Opciones de canal y ciudad salen de los datos, ordenadas por frecuencia.
  const channelOptions = useMemo(() => {
    const m = new Map<string, number>();
    orders.forEach((o) => m.set(channelOf(o), (m.get(channelOf(o)) || 0) + 1));
    return [...m.entries()].sort((a, b) => b[1] - a[1]).map(([k]) => k);
  }, [orders]);

  const cityOptions = useMemo(() => {
    const m = new Map<string, number>();
    orders.forEach((o) => {
      const c = (parseAddress(o)?.city || '').trim();
      if (c) m.set(c, (m.get(c) || 0) + 1);
    });
    return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 30).map(([k]) => k);
  }, [orders]);

  // --- Resumen (sin canceladas) --------------------------------------------
  const activeOrders = filteredOrders.filter((o) => o.status !== 'CANCELLED');
  const periodTotal = activeOrders.reduce((s, o) => s + o.total, 0);
  const periodUnits = activeOrders.reduce((s, o) => s + units(o), 0);

  // --- Paginación: vuelve a la 1 cuando cambian los filtros -----------------
  const filterKey = [searchQuery, [...statusFilter].join(','), dateFilter, customRange.start, customRange.end, labelFilter, channelFilter, cityFilter].join('|');
  const pageCount = Math.max(1, Math.ceil(filteredOrders.length / PAGE_SIZE));
  const page = Math.min(pageState.key === filterKey ? pageState.page : 1, pageCount);
  const setPage = (p: number) => setPageState({ key: filterKey, page: p });
  const pageOrders = filteredOrders.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  // --- Selección ------------------------------------------------------------
  const selected = filteredOrders.filter((o) => selectedIds.has(o.id));
  const allPageSelected = pageOrders.length > 0 && pageOrders.every((o) => selectedIds.has(o.id));

  const toggleSelect = (id: string) =>
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const togglePage = () =>
    setSelectedIds((prev) => {
      const next = new Set(prev);
      pageOrders.forEach((o) => (allPageSelected ? next.delete(o.id) : next.add(o.id)));
      return next;
    });

  // --- Detalle --------------------------------------------------------------
  const openOrder = openOrderId ? orders.find((o) => o.id === openOrderId) ?? null : null;
  const openIndex = openOrder ? filteredOrders.findIndex((o) => o.id === openOrder.id) : -1;
  const goTo = (i: number) => {
    const o = filteredOrders[i];
    if (o) setParam('order', o.id);
  };

  // --- Acciones -------------------------------------------------------------
  const handleStatusChange = (order: Order, status: OrderStatus) => updateOrder.mutate({ id: order.id, status });

  const handleDelete = (order: Order) => {
    if (window.confirm('¿Estás seguro de que deseas eliminar permanentemente esta orden?')) {
      deleteOrder.mutate(order.id);
      if (openOrderId === order.id) setParam('order', null);
    }
  };

  const handleSendReminder = (order: Order) =>
    sendRecovery.mutate(order.id, {
      onSuccess: () => alert('Email de recuperación enviado correctamente'),
      onError: () => alert('Error al enviar el email. Intenta de nuevo.'),
    });

  const handleSaveShipping = ({ carrier, tracking }: { carrier: ShippingCarrier; tracking: string }) => {
    if (!shippingOrder) return;
    updateOrder.mutate(
      { id: shippingOrder.id, shippingCarrier: carrier, trackingNumber: tracking },
      {
        onSuccess: () => setShippingOrder(null),
        onError: () => alert('Error al guardar el envío. Intenta de nuevo.'),
      },
    );
  };

  const handlePrintLabels = async () => {
    if (selected.length === 0) {
      alert('Selecciona al menos una orden para imprimir etiquetas.');
      return;
    }

    // Reimprimir es válido (una etiqueta se arruga, la impresora falla), pero
    // meter sin darse cuenta una ya impresa en el lote es justo el error que
    // esta marca existe para evitar, así que se avisa antes de generar el PDF.
    const alreadyPrinted = selected.filter((o) => o.labelPrintedAt);
    if (alreadyPrinted.length > 0) {
      const detail = alreadyPrinted
        .slice(0, 5)
        .map((o) => `· ${o.user?.name || 'Cliente'} — ${format(parseISO(o.labelPrintedAt!), 'd MMM h:mm a', { locale: es })}`)
        .join('\n');
      const more = alreadyPrinted.length > 5 ? `\n… y ${alreadyPrinted.length - 5} más.` : '';
      const ok = window.confirm(
        `${alreadyPrinted.length} de las ${selected.length} seleccionadas ya tienen etiqueta impresa:\n\n${detail}${more}\n\n¿Imprimirlas de nuevo?`,
      );
      if (!ok) return;
    }

    await downloadShippingLabels(selected);

    // Solo después de que el PDF se generó sin excepciones: si algo falla arriba
    // no se marca nada y el lote se puede reintentar limpio. Que el archivo
    // exista no garantiza que la impresora respondiera, así que la marca se
    // puede deshacer desde la fila.
    try {
      await markLabelsPrinted.mutateAsync({ orderIds: selected.map((o) => o.id) });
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

  const handleBulkStatus = async (status: OrderStatus) => {
    const ok = window.confirm(`¿Pasar ${selected.length} órdenes a "${STATUS_TONES[status].label}"?`);
    if (!ok) return;
    const results = await Promise.allSettled(
      selected.map((o) => updateOrder.mutateAsync({ id: o.id, status })),
    );
    const failed = results.filter((r) => r.status === 'rejected').length;
    if (failed > 0) alert(`${failed} órdenes no se pudieron actualizar. Revisa la conexión e intenta de nuevo.`);
    else setSelectedIds(new Set());
  };

  const exportLabel = dateFilter === 'custom' ? 'Personalizado' : DATE_FILTER_LABELS[dateFilter];

  if (isLoading) {
    return (
      <div className="panel p-6">
        <div className="font-serif text-[46px] leading-none">Órdenes</div>
        <p className="mt-3 text-muted-foreground">Cargando órdenes…</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="panel p-6">
        <h3 className="font-serif text-2xl text-destructive">No pudimos cargar las órdenes</h3>
        <p className="mt-2 text-sm text-muted-foreground">Revisa la conexión con el backend o vuelve a iniciar sesión.</p>
      </div>
    );
  }

  return (
    <div className="panel relative flex flex-col gap-[18px] p-4 sm:p-6">
      {/* ── Encabezado ── */}
      <div className="flex flex-wrap items-end gap-4">
        <div className="flex min-w-[240px] flex-1 flex-col gap-1.5">
          <h1 className="font-serif text-4xl font-normal leading-[1.05] tracking-tight sm:text-[46px]">Órdenes</h1>
          <p className="text-base text-stone-dark">
            {activeOrders.length} órdenes {PERIOD_PHRASE[dateFilter]} · {periodUnits} productos ·{' '}
            <b className="font-semibold text-ink">{formatCurrency(periodTotal)}</b>
          </p>
        </div>
        <label className="flex h-11 w-full items-center gap-2.5 rounded-full border border-line bg-white px-4 sm:w-80">
          <Search className="h-4 w-4 flex-none text-[#8A7F72]" />
          <input
            type="text"
            placeholder="Buscar por nombre, teléfono, dirección o #orden…"
            value={searchQuery}
            onChange={(e) => setParam('q', e.target.value || null)}
            className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-[#8A7F72]"
          />
          {searchQuery && (
            <button type="button" onClick={() => setParam('q', null)} aria-label="Limpiar búsqueda" className="rounded-full p-1 hover:bg-cream">
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </label>
        <button type="button" onClick={() => downloadOrdersExcel(filteredOrders, exportLabel)} className="pill h-11 px-[18px]">
          <Download className="h-4 w-4" /> Exportar Excel
        </button>
        <button
          type="button"
          onClick={() => navigate('/orders/new')}
          className="flex h-11 items-center gap-2 rounded-full bg-black px-5 text-sm font-medium text-white hover:bg-forest"
        >
          <Plus className="h-4 w-4" /> Nueva orden
        </button>
      </div>

      {/* ── Estados como pestañas con conteo: se pueden combinar ── */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
        <button
          type="button"
          onClick={() => setStatuses(new Set())}
          className={cn(
            'flex flex-col gap-1.5 rounded-2xl px-3.5 py-3 text-left transition-colors',
            allStatuses ? 'bg-black text-white' : 'bg-white hover:bg-cream',
          )}
        >
          <span className={cn('text-[13px] font-medium', allStatuses ? 'text-[#D9D3C8]' : 'text-stone-dark')}>
            {allStatuses ? 'Todas' : `${statusFilter.size} estados · ver todas`}
          </span>
          <span className="font-serif text-[28px] leading-none">{allStatuses ? baseFiltered.length : filteredOrders.length}</span>
        </button>
        {STATUS_ORDER.map((s) => {
          const tone = STATUS_TONES[s];
          const active = statusFilter.has(s);
          return (
            <button
              key={s}
              type="button"
              aria-pressed={active}
              title={active ? 'Quitar del filtro' : 'Agregar al filtro'}
              onClick={() => toggleStatus(s)}
              className={cn(
                'flex flex-col gap-1.5 rounded-2xl px-3.5 py-3 text-left transition-colors',
                active ? 'bg-black text-white' : 'bg-white hover:bg-cream',
              )}
            >
              <span className={cn('flex items-center gap-[7px] text-[13px] font-medium', active ? 'text-[#D9D3C8]' : 'text-stone-dark')}>
                <span
                  className="h-2 w-2 rounded-full"
                  style={s === 'DELIVERED' ? { border: `2px solid ${active ? '#fff' : tone.dot}` } : { background: tone.dot }}
                />
                {tone.label}
              </span>
              <span className={cn('font-serif text-[28px] leading-none', s === 'CANCELLED' && !active && 'text-muted-foreground')}>
                {statusCounts[s]}
              </span>
            </button>
          );
        })}
      </div>

      {/* ── Filtros ── */}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-[13px] text-muted-foreground">Fecha</span>
          {(Object.keys(DATE_FILTER_LABELS) as Exclude<DateFilter, 'custom'>[]).map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => setDateFilter(key)}
              className={cn(
                'rounded-full border px-3.5 py-2 text-[13px] font-medium transition-colors',
                dateFilter === key ? 'border-sage-line bg-sage-soft text-forest' : 'border-line bg-white hover:bg-paper',
              )}
            >
              {DATE_FILTER_LABELS[key]}
            </button>
          ))}
          {dateFilter === 'custom' ? (
            <>
              <button
                type="button"
                onClick={() => setDateFilter('all')}
                className="flex items-center gap-1.5 rounded-full border border-black bg-black px-3.5 py-2 text-[13px] font-medium text-white"
              >
                <CalendarDays className="h-3.5 w-3.5" /> Personalizado
              </button>
              <DateRangePicker value={customRange} onChange={setCustomRange} defaultOpen={!customRange.start} />
            </>
          ) : (
            <button
              type="button"
              onClick={() => setDateFilter('custom')}
              className="flex items-center gap-1.5 rounded-full border border-line bg-white px-3.5 py-2 text-[13px] font-medium hover:bg-paper"
            >
              <CalendarDays className="h-3.5 w-3.5" /> Personalizado
            </button>
          )}
        </div>

        <div className="hidden h-6 w-px bg-line md:block" />

        {/* Estado de impresión: separado de las fechas porque se combinan
            (p. ej. "de hoy, pendientes de imprimir"). */}
        <div className="flex items-center gap-1.5">
          <span className="mr-1 text-[13px] text-muted-foreground">Guía</span>
          <div className="flex rounded-full bg-[#ECE9E2] p-[3px]">
            {(Object.keys(LABEL_FILTER_LABELS) as LabelFilter[]).map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => setLabelFilter(key)}
                className={cn(
                  'rounded-full px-3.5 py-1.5 text-[13px] font-medium',
                  labelFilter === key ? 'bg-white shadow-[0_1px_3px_rgba(48,39,32,0.12)]' : 'text-stone-dark hover:text-ink',
                )}
              >
                {LABEL_FILTER_LABELS[key]}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1" />

        <DropdownMenu>
          <DropdownMenuTrigger
            className={cn('pill px-3.5 text-[13px]', !allStatuses && 'border-sage-line bg-sage-soft text-forest')}
          >
            {allStatuses
              ? 'Estado'
              : statusFilter.size === 1
                ? STATUS_TONES[[...statusFilter][0]].label
                : `${statusFilter.size} estados`}
            <ChevronDown className="h-3.5 w-3.5" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuLabel className="text-xs font-medium text-muted-foreground">Atajos</DropdownMenuLabel>
            {STATUS_PRESETS.map((p) => (
              <DropdownMenuItem key={p.label} onSelect={() => setStatuses(new Set(p.statuses))}>
                {p.label}
              </DropdownMenuItem>
            ))}
            <DropdownMenuSeparator />
            <DropdownMenuLabel className="text-xs font-medium text-muted-foreground">Elegir estados</DropdownMenuLabel>
            {STATUS_ORDER.map((s) => (
              <DropdownMenuCheckboxItem
                key={s}
                checked={statusFilter.has(s)}
                // Se queda abierto para marcar varios seguidos.
                onSelect={(e) => e.preventDefault()}
                onCheckedChange={() => toggleStatus(s)}
                className="gap-2"
              >
                <span className="h-2 w-2 rounded-full" style={{ background: STATUS_TONES[s].dot }} />
                {STATUS_TONES[s].label}
                <span className="ml-auto text-xs text-muted-foreground">{statusCounts[s]}</span>
              </DropdownMenuCheckboxItem>
            ))}
            {!allStatuses && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => setStatuses(new Set())}>Todos los estados</DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>

        <DropdownMenu>
          <DropdownMenuTrigger
            className={cn('pill px-3.5 text-[13px]', channelFilter !== 'ALL' && 'border-sage-line bg-sage-soft text-forest')}
          >
            {channelFilter === 'ALL' ? 'Canal' : channelLabel(channelFilter)} <ChevronDown className="h-3.5 w-3.5" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => setChannelFilter('ALL')}>Todos los canales</DropdownMenuItem>
            <DropdownMenuSeparator />
            {channelOptions.map((c) => (
              <DropdownMenuItem key={c} onSelect={() => setChannelFilter(c)} className="gap-2">
                <span className="h-[7px] w-[7px] rounded-full" style={{ background: CHANNEL_DOT[c] || '#A39A8E' }} />
                {channelLabel(c)}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>

        <DropdownMenu>
          <DropdownMenuTrigger
            className={cn('pill px-3.5 text-[13px]', cityFilter !== 'ALL' && 'border-sage-line bg-sage-soft text-forest')}
          >
            {cityFilter === 'ALL' ? 'Ciudad' : cityFilter} <ChevronDown className="h-3.5 w-3.5" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="max-h-80">
            <DropdownMenuItem onSelect={() => setCityFilter('ALL')}>Todas las ciudades</DropdownMenuItem>
            <DropdownMenuSeparator />
            {cityOptions.map((c) => (
              <DropdownMenuItem key={c} onSelect={() => setCityFilter(c)}>
                {c}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {/* ── Tabla ── */}
      <div className="-mx-1 overflow-x-auto px-1">
        <div className="flex min-w-[1080px] flex-col gap-1.5">
          <div className={cn(GRID, 'h-8 text-xs font-medium uppercase tracking-[0.05em] text-muted-foreground')}>
            <Checkbox checked={allPageSelected} onChange={togglePage} label="Seleccionar página" />
            <span>Cliente</span>
            <span>Fecha</span>
            <span>Estado</span>
            <span>Canal</span>
            <span>Productos</span>
            <span>Destino</span>
            <span className="text-right">Total</span>
            <span />
          </div>

          {pageOrders.length === 0 && (
            <div className="rounded-2xl bg-white py-12 text-center text-sm text-muted-foreground">
              No hay órdenes con estos filtros.
            </div>
          )}

          {pageOrders.map((order) => {
            const name = orderCustomerName(order);
            // Solo se muestra si recibe otra persona distinta a la cuenta.
            const recipient = orderRecipientName(order);
            const otherRecipient = stripAccents(recipient) !== stripAccents(name.replace(/\s+/g, ' ')) ? recipient : null;
            const isSel = selectedIds.has(order.id);
            const addr = addressLines(order.shippingAddress);
            const city = parseAddress(order)?.city || addr.city;
            const thumb = order.items?.[0]?.variant?.images?.[0] || order.items?.[0]?.product?.images?.[0];
            const cases = order.postSaleCases ?? [];
            const pendingCases = cases.filter((c) => c.status !== 'RESOLVED' && c.status !== 'CANCELLED').length;
            const ch = channelOf(order);

            return (
              <div
                key={order.id}
                className={cn(
                  GRID,
                  'min-h-[66px] rounded-2xl border py-2 transition-colors',
                  isSel ? 'border-sage-line bg-sage-soft/60' : 'border-transparent bg-white hover:border-line',
                )}
              >
                <Checkbox checked={isSel} onChange={() => toggleSelect(order.id)} label={`Seleccionar orden de ${name}`} />

                <button
                  type="button"
                  onClick={() => setParam('order', order.id)}
                  className="flex min-w-0 items-center gap-3 text-left"
                >
                  <span
                    className="flex h-9 w-9 flex-none items-center justify-center rounded-full font-serif text-sm font-medium"
                    style={{ background: avatarBg(name) }}
                  >
                    {initials(name)}
                  </span>
                  <span className="min-w-0">
                    <span className="flex items-center gap-1.5">
                      <span className="truncate text-[15px] font-medium">{name}</span>
                      {cases.length > 0 && (
                        <span
                          title={pendingCases > 0 ? `${pendingCases} caso(s) de postventa sin resolver` : 'Postventa resuelta'}
                          className={cn(
                            'inline-flex flex-none items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-medium',
                            pendingCases > 0 ? 'bg-clay-soft text-clay-ink' : 'bg-cream text-muted-foreground',
                          )}
                        >
                          <Wrench className="h-2.5 w-2.5" />
                          {pendingCases > 0 ? pendingCases : cases.length}
                        </span>
                      )}
                    </span>
                    <span className="block truncate text-[13px] text-muted-foreground">{order.user?.email || 'Sin correo'}</span>
                  </span>
                </button>

                <div className="flex flex-col items-start gap-1">
                  <span className="text-sm">{format(parseISO(order.createdAt), 'd MMM', { locale: es })}</span>
                  {order.labelPrintedAt && (
                    <span
                      title={`Etiqueta impresa el ${format(parseISO(order.labelPrintedAt), "d 'de' MMMM 'a las' h:mm a", { locale: es })}`}
                      className="inline-flex items-center gap-1 rounded-full bg-sage-soft py-0.5 pl-1.5 pr-0.5 text-[10px] font-medium text-forest"
                    >
                      <Printer className="h-2.5 w-2.5" />
                      {format(parseISO(order.labelPrintedAt), 'dd/MM')}
                      <button
                        type="button"
                        onClick={() => handleUnmarkLabel(order.id)}
                        disabled={markLabelsPrinted.isPending}
                        title="Quitar la marca de impresa"
                        aria-label="Quitar la marca de impresa"
                        className="rounded-full p-0.5 hover:bg-sage disabled:opacity-50"
                      >
                        <X className="h-2.5 w-2.5" />
                      </button>
                    </span>
                  )}
                </div>

                <StatusSelect order={order} disabled={updateOrder.isPending} onChange={(s) => handleStatusChange(order, s)} />

                <span className="inline-flex items-center gap-[7px] text-[13px] font-medium text-sand-ink">
                  <span className="h-[7px] w-[7px] rounded-full" style={{ background: CHANNEL_DOT[ch] || '#A39A8E' }} />
                  {channelLabel(ch)}
                </span>

                <div className="flex items-center gap-2">
                  {thumb ? (
                    <img src={thumb} alt="" loading="lazy" className="h-8 w-8 flex-none rounded-[9px] object-cover" />
                  ) : (
                    <span className="h-8 w-8 flex-none rounded-[9px]" style={{ background: HATCH[order.id.charCodeAt(0) % HATCH.length] }} />
                  )}
                  <span className="text-sm font-medium">× {units(order)}</span>
                </div>

                <div className="min-w-0">
                  <div className="truncate text-sm font-medium" title={addr.city}>
                    {city || '—'}
                  </div>
                  <div className="truncate text-[13px] text-muted-foreground" title={addr.street}>
                    {otherRecipient && <span className="font-medium text-ink">Recibe {otherRecipient} · </span>}
                    {addr.street}
                  </div>
                </div>

                <span className="text-right font-serif text-[17px] font-medium">{formatCurrency(order.total)}</span>

                <div className="flex justify-end gap-1">
                  <button
                    type="button"
                    title="Ver detalle"
                    aria-label="Ver detalle"
                    onClick={() => setParam('order', order.id)}
                    className="flex h-[34px] w-[34px] items-center justify-center rounded-full bg-cream hover:bg-line"
                  >
                    <Eye className="h-4 w-4" />
                  </button>
                  <DropdownMenu>
                    <DropdownMenuTrigger
                      aria-label="Más acciones"
                      className="flex h-8 w-8 items-center justify-center rounded-full hover:bg-cream"
                    >
                      <MoreHorizontal className="h-4 w-4" />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuLabel className="text-xs font-medium text-muted-foreground">Acciones</DropdownMenuLabel>
                      <DropdownMenuItem onSelect={() => setEditingOrder(order)} className="gap-2">
                        <Pencil className="h-4 w-4" /> Editar color / dirección
                      </DropdownMenuItem>
                      <DropdownMenuItem onSelect={() => setShippingOrder(order)} className="gap-2">
                        <Truck className="h-4 w-4" /> {order.trackingNumber ? 'Editar envío' : 'Agregar envío'}
                      </DropdownMenuItem>
                      {order.status === 'PENDING' && order.paymentMethod === 'WOMPI' && (
                        <DropdownMenuItem
                          onSelect={() => handleSendReminder(order)}
                          disabled={sendRecovery.isPending || order.recoveryEmailSent}
                          className="gap-2"
                        >
                          <Mail className="h-4 w-4" /> {order.recoveryEmailSent ? 'Email ya enviado' : 'Enviar recordatorio'}
                        </DropdownMenuItem>
                      )}
                      <DropdownMenuItem onSelect={() => navigator.clipboard.writeText(order.id)} className="gap-2">
                        <Copy className="h-4 w-4" /> Copiar ID
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem onSelect={() => handleDelete(order)} className="gap-2 text-destructive focus:text-destructive">
                        <Trash className="h-4 w-4" /> Eliminar
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* ── Paginación ── */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-1 pt-1">
        <span className="text-sm text-muted-foreground">
          Mostrando {pageOrders.length} de {filteredOrders.length}
        </span>
        {pageCount > 1 && (
          <div className="flex gap-1.5">
            {Array.from({ length: pageCount }, (_, i) => i + 1)
              .filter((p) => p === 1 || p === pageCount || Math.abs(p - page) <= 1)
              .reduce<(number | '…')[]>((acc, p, i, arr) => {
                if (i > 0 && p - (arr[i - 1] as number) > 1) acc.push('…');
                acc.push(p);
                return acc;
              }, [])
              .map((p, i) =>
                p === '…' ? (
                  <span key={`gap-${i}`} className="flex h-9 items-center px-1.5 text-sm font-medium text-muted-foreground">
                    …
                  </span>
                ) : (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setPage(p)}
                    className={cn(
                      'flex h-9 w-9 items-center justify-center rounded-full text-sm font-medium',
                      p === page ? 'bg-black text-white' : 'border border-line bg-white hover:bg-paper',
                    )}
                  >
                    {p}
                  </button>
                ),
              )}
          </div>
        )}
      </div>

      {/* ── Acciones masivas ── */}
      {selected.length > 0 && (
        <div className="fixed bottom-6 left-1/2 z-40 flex max-w-[calc(100vw-1rem)] -translate-x-1/2 items-center gap-1.5 overflow-x-auto whitespace-nowrap rounded-full bg-forest py-2 pl-5 pr-2 text-sm font-medium text-white shadow-[0_20px_40px_-12px_rgba(31,53,43,0.5)]">
          <span className="mr-2.5">{selected.length} seleccionadas</span>
          <button
            type="button"
            onClick={handlePrintLabels}
            className="flex items-center gap-2 rounded-full bg-sage px-4 py-2.5 text-forest-ink hover:bg-white"
          >
            <Printer className="h-4 w-4" /> Imprimir guías
          </button>
          <button
            type="button"
            onClick={() => setPrintSummaryOrders(selected)}
            className="flex items-center gap-2 rounded-full bg-white/10 px-4 py-2.5 hover:bg-white/20"
          >
            <Boxes className="h-4 w-4" /> Qué imprimir
          </button>
          <DropdownMenu>
            <DropdownMenuTrigger className="flex items-center gap-1.5 rounded-full bg-white/10 px-4 py-2.5 hover:bg-white/20">
              Cambiar estado <ChevronDown className="h-3.5 w-3.5" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="center" side="top">
              {STATUS_ORDER.map((s) => (
                <DropdownMenuItem key={s} onSelect={() => handleBulkStatus(s)} className="gap-2">
                  <span className="h-2 w-2 rounded-full" style={{ background: STATUS_TONES[s].dot }} />
                  {STATUS_TONES[s].label}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
          <button
            type="button"
            onClick={() => downloadOrdersExcel(selected, 'seleccion')}
            className="rounded-full bg-white/10 px-4 py-2.5 hover:bg-white/20"
          >
            Exportar
          </button>
          <button
            type="button"
            onClick={() => setSelectedIds(new Set())}
            aria-label="Quitar selección"
            className="flex h-9 w-9 items-center justify-center rounded-full text-sage hover:bg-white/10"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      <OrderDetailPanel
        order={openOrder}
        index={openIndex}
        total={filteredOrders.length}
        onPrev={() => goTo(openIndex - 1)}
        onNext={() => goTo(openIndex + 1)}
        onClose={() => setParam('order', null)}
        onEdit={setEditingOrder}
        onShipping={setShippingOrder}
        onStatusChange={handleStatusChange}
        onSendReminder={handleSendReminder}
        onDelete={handleDelete}
        reminderPending={sendRecovery.isPending}
      />

      {/* key por orden: reinicia los campos al abrirlo con otra orden, sin
          necesidad de sincronizarlos con un efecto. */}
      <ShippingDialog
        key={shippingOrder?.id ?? 'closed'}
        order={shippingOrder}
        saving={updateOrder.isPending}
        onClose={() => setShippingOrder(null)}
        onSave={handleSaveShipping}
      />

      <PrintSummaryDialog orders={printSummaryOrders} onClose={() => setPrintSummaryOrders(null)} />

      <EditOrderDialog
        key={editingOrder?.id ?? 'closed-edit'}
        order={editingOrder}
        onClose={() => setEditingOrder(null)}
        onSaved={() => setEditingOrder(null)}
      />
    </div>
  );
}
