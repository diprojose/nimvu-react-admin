import { useMemo, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import type { Expense, Order, Product, Universe, User } from '@/types';
import {
  PAYMENT_LABELS,
  PERIOD_LABELS,
  delta,
  formatCompactCurrency,
  formatCurrency,
  formatNumber,
  type DateRange,
  type PeriodKey,
} from '@/lib/dashboard';
import { cn } from '@/lib/utils';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

const MONTHS = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
const MONTHS_LONG = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

/** Colores por posición para canales y universos (paleta de marca). */
const SERIES = ['#1F352B', '#B6CCB0', '#B55934', '#B09A6A'];
const UNIVERSE_DOTS = ['#8FB087', '#302720', '#B55934', '#B09A6A'];

const CHART_H = 250;

/** $15,2M — millones con una decimal, como en el diseño. */
const millions = (n: number) =>
  Math.abs(n) >= 1_000_000 ? `$${(n / 1_000_000).toFixed(1).replace('.', ',')}M` : formatCompactCurrency(n);

function DeltaPill({ value }: { value: number | null }) {
  if (value === null || !isFinite(value)) return null;
  const up = value >= 0;
  return (
    <span
      className={cn(
        'whitespace-nowrap rounded-full px-2 py-[3px] text-xs font-medium',
        up ? 'bg-sage-soft text-forest' : 'bg-clay-soft text-clay-ink',
      )}
    >
      {up ? '↗' : '↘'} {up ? '+' : ''}
      {value.toFixed(0)}%
    </span>
  );
}

interface Props {
  orders: Order[];
  expenses: Expense[];
  users: User[];
  products: Product[];
  universes: Universe[];
  period: PeriodKey;
  range: DateRange;
  now: Date;
}

/**
 * Módulos de análisis del Dashboard: ganancias mes a mes, indicadores del
 * periodo, métodos de pago, ventas por universo y usuarios nuevos.
 * `orders` llega ya sin canceladas.
 */
export function DashboardInsights({ orders, expenses, users, products, universes, period, range, now }: Props) {
  const inCurrent = (d: Date) => (range.start ? d >= range.start : true);
  const inPrev = (d: Date) => (range.prevStart && range.prevEnd ? d >= range.prevStart && d < range.prevEnd : false);

  // --- Ganancias mes a mes --------------------------------------------------
  const years = useMemo(() => {
    const ys = new Set<number>([now.getFullYear()]);
    orders.forEach((o) => ys.add(new Date(o.createdAt).getFullYear()));
    expenses.forEach((e) => ys.add(new Date(e.date).getFullYear()));
    return [...ys].sort((a, b) => b - a);
  }, [orders, expenses, now]);
  const [year, setYear] = useState(now.getFullYear());

  const monthly = useMemo(() => {
    const rows = MONTHS.map((m, i) => ({ m, i, ingresos: 0, gastos: 0 }));
    orders.forEach((o) => {
      const d = new Date(o.createdAt);
      if (d.getFullYear() === year) rows[d.getMonth()].ingresos += o.total;
    });
    expenses.forEach((e) => {
      const d = new Date(e.date);
      if (d.getFullYear() === year) rows[d.getMonth()].gastos += e.amount;
    });
    // Del primer mes con movimiento al último (el actual si es este año).
    const lastIdx = year === now.getFullYear() ? now.getMonth() : 11;
    const firstIdx = rows.findIndex((r) => r.ingresos > 0 || r.gastos > 0);
    const from = firstIdx === -1 ? lastIdx : Math.min(firstIdx, lastIdx);
    return rows.slice(from, lastIdx + 1);
  }, [orders, expenses, year, now]);

  const maxBar = Math.max(1, ...monthly.map((r) => Math.max(r.ingresos, r.gastos)));
  // Escala "redonda" en millones para las 5 marcas del eje.
  const step = Math.max(1_000_000, Math.ceil(maxBar / 4 / 1_000_000) * 1_000_000);
  const axisMax = step * 4;
  const px = (v: number) => Math.round((Math.max(0, v) / axisMax) * CHART_H);

  const curIdx = monthly.length - 1;
  const cur = monthly[curIdx];
  const prev = curIdx > 0 ? monthly[curIdx - 1] : undefined;
  const cumulative = monthly.reduce((s, r) => s + (r.ingresos - r.gastos), 0);

  // --- Indicadores del periodo ---------------------------------------------
  const curOrders = orders.filter((o) => inCurrent(new Date(o.createdAt)));
  const prevOrders = orders.filter((o) => inPrev(new Date(o.createdAt)));
  const sum = (os: Order[]) => os.reduce((s, o) => s + o.total, 0);
  const unitsOf = (os: Order[]) => os.reduce((s, o) => s + (o.items?.reduce((a, i) => a + i.quantity, 0) || 0), 0);
  const aov = curOrders.length ? sum(curOrders) / curOrders.length : 0;
  const prevAov = prevOrders.length ? sum(prevOrders) / prevOrders.length : 0;
  const hasPrev = !!range.prevStart;
  const customers = users.filter((u) => u.role !== 'ADMIN');
  const newCustomers = customers.filter((u) => inCurrent(new Date(u.createdAt))).length;
  const prevCustomers = customers.filter((u) => inPrev(new Date(u.createdAt))).length;
  const activeProducts = products.filter((p) => p.isActive !== false).length;
  const periodHint = PERIOD_LABELS[period].toLowerCase();

  const kpis = [
    { label: 'Ticket promedio', value: formatCurrency(aov), hint: 'por orden', d: hasPrev ? delta(aov, prevAov) : null },
    { label: 'Unidades vendidas', value: formatNumber(unitsOf(curOrders)), hint: periodHint, d: hasPrev ? delta(unitsOf(curOrders), unitsOf(prevOrders)) : null },
    { label: 'Clientes nuevos', value: formatNumber(newCustomers), hint: periodHint, d: hasPrev ? delta(newCustomers, prevCustomers) : null },
  ];

  // --- Métodos de pago ------------------------------------------------------
  const payments = useMemo(() => {
    const m = new Map<string, number>();
    curOrders.forEach((o) => {
      const k = o.paymentMethod || 'WOMPI';
      m.set(k, (m.get(k) || 0) + o.total);
    });
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [curOrders]);
  const paymentsTotal = payments.reduce((s, [, v]) => s + v, 0);

  // --- Ventas por universo --------------------------------------------------
  const universeSales = useMemo(() => {
    const productUniverse = new Map<string, string | undefined>();
    products.forEach((p) => productUniverse.set(p.id, p.universeId || p.universe?.id));
    const m = new Map<string, number>();
    curOrders.forEach((o) =>
      o.items?.forEach((i) => {
        const uid = productUniverse.get(i.productId);
        if (uid) m.set(uid, (m.get(uid) || 0) + i.price * i.quantity);
      }),
    );
    // Todos los universos, también los que no vendieron: eso también es dato.
    return [...universes]
      .sort((a, b) => a.order - b.order)
      .map((u, idx) => ({ id: u.id, name: u.name, value: m.get(u.id) || 0, dot: UNIVERSE_DOTS[idx % UNIVERSE_DOTS.length] }))
      .sort((a, b) => b.value - a.value);
  }, [curOrders, products, universes]);
  const universeMax = Math.max(1, ...universeSales.map((u) => u.value));

  // --- Usuarios nuevos (6 meses) -------------------------------------------
  const signups = useMemo(() => {
    const out: { m: string; n: number; current: boolean }[] = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const n = customers.filter((u) => {
        const ud = new Date(u.createdAt);
        return ud.getMonth() === d.getMonth() && ud.getFullYear() === d.getFullYear();
      }).length;
      out.push({ m: MONTHS[d.getMonth()], n, current: i === 0 });
    }
    return out;
  }, [customers, now]);
  const signupMax = Math.max(1, ...signups.map((s) => s.n));

  return (
    <>
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
        {/* Ganancias mes a mes */}
        <section className="panel flex min-w-0 flex-col gap-4 p-5 sm:p-[22px]">
          <div className="flex flex-wrap items-start gap-4">
            <div className="flex min-w-[220px] flex-1 flex-col gap-1.5">
              <h2 className="font-serif text-[30px] font-normal tracking-tight">Ganancias mes a mes</h2>
              <p className="text-sm text-muted-foreground">
                Cada barra es el ingreso del mes: abajo la ganancia neta, arriba los gastos
              </p>
            </div>
            <div className="flex items-center gap-3.5 text-[13px] text-stone-dark">
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-[3px] bg-forest" /> Ganancia neta
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-[3px] bg-clay" /> Gastos
              </span>
            </div>
            <DropdownMenu>
              <DropdownMenuTrigger className="pill px-3.5 text-[13px]">
                {year} <ChevronDown className="h-3.5 w-3.5" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {years.map((y) => (
                  <DropdownMenuItem key={y} onSelect={() => setYear(y)} className={cn(y === year && 'font-semibold')}>
                    {y}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>

          <div className="overflow-x-auto rounded-[18px] bg-white px-[18px] pb-3.5 pt-[22px]">
            <div className="grid min-w-[520px] grid-cols-[44px_minmax(0,1fr)] gap-2.5">
              <div
                className="mt-[26px] flex flex-col justify-between text-right text-xs text-[#8A7F72]"
                style={{ height: CHART_H }}
              >
                {[4, 3, 2, 1, 0].map((k) => (
                  <span key={k} className="leading-none">
                    {formatCompactCurrency(step * k)}
                  </span>
                ))}
              </div>
              <div className="relative">
                {/* Líneas guía */}
                <div className="pointer-events-none absolute inset-x-0 top-[26px] flex flex-col justify-between" style={{ height: CHART_H }}>
                  {[0, 1, 2, 3, 4].map((k) => (
                    <span key={k} className="h-px bg-[#F0ECE3]" />
                  ))}
                </div>
                <div
                  className="relative grid items-end gap-2"
                  style={{ gridTemplateColumns: `repeat(${Math.max(monthly.length, 1)}, minmax(0, 1fr))` }}
                >
                  {monthly.map((r, i) => {
                    const profit = r.ingresos - r.gastos;
                    const current = i === curIdx;
                    const margin = r.ingresos > 0 ? `${Math.round((profit / r.ingresos) * 100)}%` : '—';
                    // Apiladas suman el ingreso; con pérdida solo queda la barra de gastos.
                    const ganH = px(profit);
                    const gasH = px(r.gastos);
                    return (
                      <div key={r.m} className="flex flex-col items-center gap-1.5" title={`${MONTHS_LONG[r.i]}: ingresos ${formatCurrency(r.ingresos)}, gastos ${formatCurrency(r.gastos)}`}>
                        <span
                          className={cn(
                            'whitespace-nowrap text-[13px]',
                            current ? 'font-semibold text-ink' : 'font-medium text-muted-foreground',
                            profit < 0 && 'text-clay',
                          )}
                        >
                          {millions(profit)}
                        </span>
                        <div className="flex w-full max-w-[54px] flex-col justify-end gap-[3px]" style={{ height: CHART_H }}>
                          {gasH > 0 && (
                            <div
                              className={cn('rounded-[10px_10px_4px_4px]', current ? 'bg-clay' : 'bg-clay-line')}
                              style={{ height: gasH }}
                            />
                          )}
                          {ganH > 0 && (
                            <div
                              className={cn('rounded-[4px_4px_10px_10px]', current ? 'bg-forest' : 'bg-sage')}
                              style={{ height: ganH }}
                            />
                          )}
                        </div>
                        <span className={cn('mt-1 text-[13px]', current ? 'font-semibold text-ink' : 'text-muted-foreground')}>
                          {r.m}
                        </span>
                        <span className="text-[11px] text-[#8A7F72]">{margin}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          {cur && (
            <div className="flex flex-wrap items-center gap-y-3 rounded-[18px] bg-white py-3.5">
              <div className="flex flex-col gap-0.5 px-[18px]">
                <span className="text-[13px] font-medium">{MONTHS_LONG[cur.i]}</span>
                {prev && <span className="text-xs text-muted-foreground">vs. {MONTHS_LONG[prev.i].toLowerCase()}</span>}
              </div>
              {[
                { label: 'Ingresos', v: cur.ingresos, p: prev?.ingresos },
                { label: 'Gastos', v: cur.gastos, p: prev?.gastos },
                { label: 'Ganancia neta', v: cur.ingresos - cur.gastos, p: prev ? prev.ingresos - prev.gastos : undefined },
              ].map((k) => (
                <div key={k.label} className="flex flex-col gap-1 border-l border-[#E8E3D8] px-[18px]">
                  <span className="text-xs text-muted-foreground">{k.label}</span>
                  <div className="flex items-center gap-2">
                    <span className="font-serif text-lg font-medium">{millions(k.v)}</span>
                    {k.p !== undefined && <DeltaPill value={k.p > 0 ? delta(k.v, k.p) : null} />}
                  </div>
                </div>
              ))}
              <div className="flex flex-col gap-1 border-l border-[#E8E3D8] px-[18px]">
                <span className="text-xs text-muted-foreground">Ganancia acumulada {year}</span>
                <span className="font-serif text-lg font-medium">{millions(cumulative)}</span>
              </div>
            </div>
          )}
        </section>

        {/* Indicadores del periodo */}
        <section className="panel flex flex-col gap-4 p-5 sm:p-[22px]">
          <h2 className="font-serif text-[26px] font-normal">{PERIOD_LABELS[period]}</h2>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-1">
            {kpis.map((k) => (
              <div key={k.label} className="flex flex-col gap-1.5 rounded-[18px] bg-white px-[18px] py-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[13px] font-medium text-stone-dark">{k.label}</span>
                  <DeltaPill value={k.d} />
                </div>
                <span className="font-serif text-[34px] leading-[1.05] tracking-tight">{k.value}</span>
                <span className="text-xs text-muted-foreground">{k.hint}</span>
              </div>
            ))}
            <div className="flex flex-col gap-1.5 rounded-[18px] bg-white px-[18px] py-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[13px] font-medium text-stone-dark">Productos activos</span>
                <span className="text-xs font-medium text-muted-foreground">de {products.length}</span>
              </div>
              <span className="font-serif text-[34px] leading-[1.05] tracking-tight">{activeProducts}</span>
              <span className="text-xs text-muted-foreground">
                {products.length - activeProducts} inactivos en el catálogo
              </span>
            </div>
          </div>
        </section>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        {/* Métodos de pago */}
        <section className="panel flex flex-col gap-4 p-5 sm:p-[22px]">
          <div className="flex items-baseline justify-between">
            <h2 className="font-serif text-2xl font-normal">Métodos de pago</h2>
            <span className="text-[13px] text-muted-foreground">{millions(paymentsTotal)}</span>
          </div>
          {payments.length === 0 ? (
            <p className="text-sm text-muted-foreground">Sin ventas en este periodo.</p>
          ) : (
            <>
              <div className="flex h-[18px] gap-[3px]">
                {payments.map(([k, v], i) => (
                  <span key={k} className="rounded-md" style={{ flex: v, background: SERIES[i % SERIES.length] }} />
                ))}
              </div>
              <div className="flex flex-col gap-2.5 rounded-2xl bg-white px-4 py-3.5">
                {payments.map(([k, v], i) => (
                  <div key={k} className="flex items-center gap-2.5">
                    <span className="h-2.5 w-2.5 flex-none rounded-[3px]" style={{ background: SERIES[i % SERIES.length] }} />
                    <span className="flex-1 truncate text-sm font-medium">{PAYMENT_LABELS[k] || k}</span>
                    <span className="text-[13px] text-muted-foreground">{Math.round((v / paymentsTotal) * 100)}%</span>
                    <span className="w-24 text-right font-serif text-base font-medium">{formatCurrency(v)}</span>
                  </div>
                ))}
              </div>
            </>
          )}
        </section>

        {/* Ventas por universo */}
        <section className="panel flex flex-col gap-4 p-5 sm:p-[22px]">
          <div className="flex items-baseline justify-between">
            <h2 className="font-serif text-2xl font-normal">Ventas por universo</h2>
            <span className="text-[13px] text-muted-foreground">{periodHint}</span>
          </div>
          <div className="flex flex-col gap-3 rounded-2xl bg-white p-4">
            {universeSales.length === 0 && <p className="text-sm text-muted-foreground">Sin universos.</p>}
            {universeSales.map((u, i) => (
              <div key={u.id} className="flex flex-col gap-2">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="flex items-center gap-2 text-sm font-medium">
                    <span className="h-2 w-2 rounded-full" style={{ background: u.dot }} />
                    {u.name}
                  </span>
                  {u.value > 0 ? (
                    <span className="font-serif text-lg font-medium">{millions(u.value)}</span>
                  ) : (
                    <span className="text-sm text-[#8A7F72]">Sin ventas</span>
                  )}
                </div>
                <div className="h-2.5 rounded-full bg-cream">
                  {u.value > 0 && (
                    <div
                      className="h-2.5 rounded-full"
                      style={{ width: `${Math.max(2, (u.value / universeMax) * 100)}%`, background: i === 0 ? '#1F352B' : u.dot }}
                    />
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Usuarios nuevos */}
        <section className="panel flex flex-col gap-4 p-5 sm:p-[22px]">
          <div className="flex items-baseline justify-between">
            <h2 className="font-serif text-2xl font-normal">Usuarios nuevos</h2>
            <span className="text-[13px] text-muted-foreground">6 meses</span>
          </div>
          <div className="grid h-[150px] grid-cols-6 items-end gap-2 rounded-2xl bg-white p-4">
            {signups.map((s) => (
              <div key={s.m} className="flex flex-col items-center gap-1.5">
                <span className={cn('text-xs font-medium', s.current ? 'text-ink' : 'text-stone-dark')}>{s.n}</span>
                <div
                  className={cn('w-full max-w-[34px] rounded-full', s.current ? 'bg-clay' : 'bg-sand')}
                  style={{ height: Math.max(6, (s.n / signupMax) * 80) }}
                />
                <span className="text-xs text-muted-foreground">{s.m}</span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </>
  );
}
