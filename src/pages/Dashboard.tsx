import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import { ArrowUpRight, ChevronDown, MessageCircle } from 'lucide-react';

import { useOrders } from '@/hooks/useOrders';
import { useProducts } from '@/hooks/useProducts';
import { useCheckoutLeads } from '@/hooks/useCheckoutLeads';
import { useExpenses } from '@/hooks/useExpenses';
import { useUsers } from '@/hooks/useUsers';
import { useUniverses } from '@/hooks/useUniverses';
import { useAuth } from '@/hooks/useAuth';
import { StatusBoard } from '@/components/dashboard/StatusBoard';
import { DashboardInsights } from '@/components/dashboard/DashboardInsights';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  PERIOD_LABELS,
  delta,
  formatCurrency,
  formatNumber,
  isCancelled,
  parseAddress,
  resolveRange,
  type PeriodKey,
} from '@/lib/dashboard';
import { buildWhatsappUrl, leadDisplayName, timeAgo } from '@/lib/checkout-leads';
import { cn } from '@/lib/utils';
import type { Product } from '@/types';

const LOW_STOCK_THRESHOLD = 5;
const PERIODS: PeriodKey[] = ['7d', '30d', '90d', 'year', 'all'];

/** Etiqueta corta del periodo para "Ingresos · 30 días". */
const PERIOD_SHORT: Record<PeriodKey, string> = {
  '7d': '7 días',
  '30d': '30 días',
  '90d': '90 días',
  year: 'este año',
  all: 'histórico',
};

const HATCH = [
  'repeating-linear-gradient(135deg,#DFE9DB 0 6px,#CFDDC9 6px 12px)',
  'repeating-linear-gradient(135deg,#EEE7D4 0 6px,#E3D9C1 6px 12px)',
];

/** Foto del producto o, si no tiene, un rayado de la paleta. */
function Thumb({ src, className, hatch = 0 }: { src?: string; className?: string; hatch?: number }) {
  return src ? (
    <img src={src} alt="" loading="lazy" className={cn('flex-none object-cover', className)} />
  ) : (
    <div className={cn('flex-none', className)} style={{ background: HATCH[hatch % HATCH.length] }} />
  );
}

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export default function Dashboard() {
  const [period, setPeriod] = useState<PeriodKey>('30d');
  const user = useAuth((s) => s.user);

  const { data: orders = [] } = useOrders();
  const { data: products = [] } = useProducts();
  const { data: leads = [] } = useCheckoutLeads();
  const { data: expenses = [] } = useExpenses();
  const { data: users = [] } = useUsers();
  const { data: universes = [] } = useUniverses();

  const now = useMemo(() => new Date(), []);
  const range = useMemo(() => resolveRange(period, now), [period, now]);

  const productById = useMemo(() => {
    const m = new Map<string, Product>();
    products.forEach((p) => m.set(p.id, p));
    return m;
  }, [products]);

  const validOrders = useMemo(() => orders.filter((o) => !isCancelled(o)), [orders]);
  const currentOrders = useMemo(
    () => validOrders.filter((o) => (range.start ? new Date(o.createdAt) >= range.start : true)),
    [validOrders, range],
  );
  const prevOrders = useMemo(
    () =>
      validOrders.filter((o) => {
        if (!range.prevStart || !range.prevEnd) return false;
        const d = new Date(o.createdAt);
        return d >= range.prevStart && d < range.prevEnd;
      }),
    [validOrders, range],
  );

  const revenue = currentOrders.reduce((s, o) => s + o.total, 0);
  const prevRevenue = prevOrders.reduce((s, o) => s + o.total, 0);
  const revenueDelta = range.prevStart ? delta(revenue, prevRevenue) : null;

  const processing = orders.filter((o) => o.status === 'PROCESSING').length;
  const packed = orders.filter((o) => o.status === 'PACKED').length;

  // --- Top productos del periodo --------------------------------------------
  const topProducts = useMemo(() => {
    const map = new Map<string, { id: string; name: string; units: number; revenue: number }>();
    currentOrders.forEach((o) =>
      o.items?.forEach((i) => {
        const cur = map.get(i.productId) || {
          id: i.productId,
          name: i.product?.name || productById.get(i.productId)?.name || 'Producto',
          units: 0,
          revenue: 0,
        };
        cur.units += i.quantity;
        cur.revenue += i.price * i.quantity;
        map.set(i.productId, cur);
      }),
    );
    return [...map.values()].sort((a, b) => b.units - a.units).slice(0, 3);
  }, [currentOrders, productById]);

  // --- Stock bajo (variante o producto sin variantes) -----------------------
  const lowStock = useMemo(() => {
    const items: { key: string; productId: string; name: string; detail: string; stock: number; image?: string }[] = [];
    products.forEach((p) => {
      if (p.isActive === false) return;
      if (p.variants && p.variants.length > 0) {
        p.variants.forEach((v) => {
          if (v.stock <= LOW_STOCK_THRESHOLD)
            items.push({ key: v.id, productId: p.id, name: p.name, detail: v.name, stock: v.stock, image: v.images?.[0] || p.images?.[0] });
        });
      } else if (p.stock <= LOW_STOCK_THRESHOLD) {
        items.push({ key: p.id, productId: p.id, name: p.name, detail: p.category?.name || 'Sin variantes', stock: p.stock, image: p.images?.[0] });
      }
    });
    return items.sort((a, b) => a.stock - b.stock);
  }, [products]);

  // --- Carritos abandonados -------------------------------------------------
  const openLeads = useMemo(() => leads.filter((l) => l.status !== 'LOST'), [leads]);
  const uncontacted = openLeads.filter((l) => l.status === 'OPEN');
  const leadsValue = openLeads.reduce((s, l) => s + l.subtotal, 0);
  const leadsToShow = useMemo(
    () =>
      [...openLeads]
        .sort((a, b) => {
          if (a.status !== b.status) return a.status === 'OPEN' ? -1 : 1;
          return +new Date(b.capturedAt) - +new Date(a.capturedAt);
        })
        .slice(0, 3),
    [openLeads],
  );

  // --- Departamentos --------------------------------------------------------
  const departments = useMemo(() => {
    const map = new Map<string, number>();
    currentOrders.forEach((o) => {
      const addr = parseAddress(o);
      const dept = (addr?.province || addr?.state || '').trim();
      if (dept) map.set(dept, (map.get(dept) || 0) + 1);
    });
    return [...map.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
  }, [currentOrders]);
  const maxDept = departments[0]?.[1] || 1;

  const greetingName = user?.name?.trim().split(/\s+/)[0] || 'Nimvu';

  return (
    <div className="flex flex-col gap-4">
      {/* Saludo + tablero de estados */}
      <section className="panel flex flex-col gap-5 p-5 sm:px-6 sm:pb-[22px] sm:pt-6">
        <div className="flex flex-wrap items-end gap-x-6 gap-y-4">
          <div className="flex min-w-[260px] flex-1 flex-col gap-1.5">
            <h1 className="font-serif text-4xl font-normal leading-[1.05] tracking-tight sm:text-[46px]">
              Hola, {greetingName}
            </h1>
            <p className="text-[17px] text-stone-dark">
              {capitalize(format(now, "EEEE d 'de' MMMM", { locale: es }))}. Hay{' '}
              <b className="font-semibold text-ink">{processing + packed} órdenes por despachar</b>, {packed} ya empacadas.
            </p>
          </div>
          <div className="flex flex-col items-start gap-0.5 sm:mr-1 sm:items-end sm:border-r sm:border-line sm:pr-3">
            <span className="text-[13px] text-muted-foreground">Ingresos · {PERIOD_SHORT[period]}</span>
            <span className="font-serif text-[28px] font-medium tracking-tight">
              {formatCurrency(revenue)}{' '}
              {revenueDelta !== null && (
                <span
                  className={cn(
                    'rounded-full px-2 py-[3px] align-middle font-sans text-[13px] font-medium',
                    revenueDelta >= 0 ? 'bg-sage-soft text-forest' : 'bg-clay-soft text-clay-ink',
                  )}
                >
                  {revenueDelta >= 0 ? '+' : ''}
                  {revenueDelta.toFixed(0)}%
                </span>
              )}
            </span>
          </div>
          <div className="flex gap-2">
            <DropdownMenu>
              <DropdownMenuTrigger className="pill">
                {PERIOD_LABELS[period]} <ChevronDown className="h-4 w-4" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {PERIODS.map((p) => (
                  <DropdownMenuItem key={p} onSelect={() => setPeriod(p)} className={cn(p === period && 'font-semibold')}>
                    {PERIOD_LABELS[p]}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
            <Link to="/orders" className="pill">
              Ver órdenes <ArrowUpRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
        <StatusBoard orders={orders} now={now} />
      </section>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)]">
        {/* Top productos */}
        <section className="panel flex flex-col gap-3 p-5">
          <div className="flex items-center justify-between">
            <h2 className="font-serif text-[26px] font-normal">Top productos</h2>
            <Link to="/products" className="pill px-3 py-1.5 text-[13px]">
              <ArrowUpRight className="h-3.5 w-3.5" /> Ver todos
            </Link>
          </div>
          {topProducts.length === 0 && <p className="text-sm text-muted-foreground">Sin ventas en este periodo.</p>}
          {topProducts.map((p, i) => {
            const product = productById.get(p.id);
            const variants = product?.variants?.length || 0;
            if (i === 0) {
              return (
                <Link
                  key={p.id}
                  to={`/products/${p.id}/edit`}
                  className="flex items-center gap-3.5 rounded-[18px] bg-clay p-3.5 text-white transition-colors hover:bg-[#A44F2D]"
                >
                  {product?.images?.[0] ? (
                    <img src={product.images[0]} alt="" className="h-[72px] w-[72px] flex-none rounded-[14px] object-cover" />
                  ) : (
                    <div className="h-[72px] w-[72px] flex-none rounded-[14px] bg-[repeating-linear-gradient(135deg,#C9714D_0_7px,#BE6541_7px_14px)]" />
                  )}
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <div className="flex justify-between gap-2">
                      <span className="text-xs font-medium text-[#FBEDE5]">#1 · {PERIOD_LABELS[period].toLowerCase()}</span>
                      {variants > 0 && (
                        <span className="rounded-full bg-white px-2 py-0.5 text-xs font-medium text-clay-ink">
                          {variants} variantes
                        </span>
                      )}
                    </div>
                    <div className="line-clamp-2 font-serif text-[17px] font-medium leading-tight">{p.name}</div>
                    <div className="text-[13px] text-[#FBEDE5]">
                      {formatNumber(p.units)} uds · {formatCurrency(p.revenue)}
                    </div>
                  </div>
                </Link>
              );
            }
            return (
              <Link
                key={p.id}
                to={`/products/${p.id}/edit`}
                className="flex items-center gap-3 rounded-2xl bg-white px-3 py-2.5 transition-colors hover:bg-cream"
              >
                <Thumb src={product?.images?.[0]} hatch={i - 1} className="h-10 w-10 rounded-[10px]" />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium">{p.name}</div>
                  <div className="text-xs text-muted-foreground">
                    {formatNumber(p.units)} uds · {formatCurrency(p.revenue)}
                  </div>
                </div>
              </Link>
            );
          })}
        </section>

        {/* Stock bajo */}
        <section className="panel flex flex-col gap-3 p-5">
          <div className="flex items-center justify-between">
            <h2 className="font-serif text-[26px] font-normal">Stock bajo</h2>
            <span className="rounded-full bg-clay-soft px-2.5 py-1 text-xs font-medium text-clay-ink">
              ≤ {LOW_STOCK_THRESHOLD} uds
            </span>
          </div>
          {lowStock.length === 0 ? (
            <p className="text-sm text-muted-foreground">Todo el catálogo activo tiene stock.</p>
          ) : (
            <div className="grid flex-1 grid-cols-2 gap-2.5">
              {lowStock.slice(0, 2).map((item, i) => (
                <div key={item.key} className="flex flex-col gap-2 rounded-2xl bg-white p-2.5">
                  <Thumb src={item.image} hatch={i} className="h-[92px] w-full rounded-xl" />
                  <div className="line-clamp-2 text-[13px] font-medium leading-snug">{item.name}</div>
                  <div className="truncate text-xs text-muted-foreground">{item.detail}</div>
                  <div className="mt-auto flex items-center justify-between">
                    <span className="text-[13px] font-semibold text-clay">{item.stock} uds</span>
                    <Link
                      to={`/products/${item.productId}/edit`}
                      className="rounded-full bg-cream px-2.5 py-1 text-xs font-medium hover:bg-line"
                    >
                      Reponer
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          )}
          {lowStock.length > 2 && (
            <Link to="/products?stock=low" className="text-[13px] font-medium text-clay hover:text-forest">
              Ver {lowStock.length - 2} más →
            </Link>
          )}
        </section>

        {/* Carritos */}
        <section className="flex flex-col gap-3 rounded-3xl bg-forest p-5 text-white">
          <Link to="/checkout-leads" className="font-serif text-[26px] font-normal hover:underline">
            Carritos
          </Link>
          <div>
            <div className="font-serif text-[40px] leading-none tracking-tight">{formatCurrency(leadsValue)}</div>
            <div className="mt-1.5 text-[13px] text-sage">
              {openLeads.length} por trabajar · {uncontacted.length} sin contactar
            </div>
          </div>
          <div className="mt-1 flex flex-col gap-2">
            {leadsToShow.map((lead) => {
              const wa = buildWhatsappUrl(lead);
              return (
                <div key={lead.id} className="flex items-center gap-2.5 rounded-[14px] bg-white/[0.07] px-2.5 py-2">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[13px] font-medium">{leadDisplayName(lead) || lead.email}</div>
                    <div className="text-xs text-sage">
                      {formatCurrency(lead.subtotal)} · {timeAgo(lead.capturedAt)}
                    </div>
                  </div>
                  {wa && (
                    <a
                      href={wa}
                      target="_blank"
                      rel="noreferrer"
                      title="Escribir por WhatsApp"
                      className="flex h-8 w-8 flex-none items-center justify-center rounded-full bg-sage text-forest-ink transition-colors hover:bg-white"
                    >
                      <MessageCircle className="h-4 w-4" />
                    </a>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* Departamentos */}
        <section className="panel flex flex-col gap-3 p-5">
          <h2 className="font-serif text-[26px] font-normal">Departamentos</h2>
          {departments.length === 0 && <p className="text-sm text-muted-foreground">Sin envíos en este periodo.</p>}
          {departments.map(([name, count], i) => (
            <div key={name} className="flex items-center gap-2.5">
              <span className="w-24 truncate text-[13px] font-medium" title={name}>
                {name}
              </span>
              <div className="h-[22px] flex-1 rounded-lg bg-white">
                <div
                  className={cn('h-[22px] rounded-lg', i === 0 ? 'bg-clay' : 'bg-sage')}
                  style={{ width: `${Math.max(4, (count / maxDept) * 100)}%` }}
                />
              </div>
              <span className="w-6 text-right text-[13px] font-medium">{count}</span>
            </div>
          ))}
        </section>
      </div>

      <DashboardInsights
        orders={validOrders}
        expenses={expenses}
        users={users}
        products={products}
        universes={universes}
        period={period}
        range={range}
        now={now}
      />
    </div>
  );
}
