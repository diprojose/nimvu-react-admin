import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { addDays, differenceInCalendarDays, format, startOfDay } from 'date-fns';
import { es } from 'date-fns/locale';
import { Clock, PackageCheck, Printer, Truck, type LucideIcon } from 'lucide-react';
import type { Order, OrderStatus } from '@/types';
import { formatCurrency, orderCustomerName, parseAddress } from '@/lib/dashboard';
import { STATUS_TONES } from '@/lib/order-status';
import { cn } from '@/lib/utils';

/** Días antes de hoy que muestra el tablero; después de hoy se ven 2 más. */
const PAST_DAYS = 7;
const FUTURE_DAYS = 2;
const COLS = PAST_DAYS + 1 + FUTURE_DAYS;
const TODAY_COL = PAST_DAYS;

/** Filas del tablero: solo los estados que todavía requieren trabajo. */
const ROWS: OrderStatus[] = ['PENDING', 'PROCESSING', 'PACKED', 'SHIPPED'];

const ROW_ICON: Record<string, LucideIcon> = {
  PENDING: Clock,
  PROCESSING: Printer,
  PACKED: PackageCheck,
  SHIPPED: Truck,
};

const PLURAL: Record<string, string> = {
  PENDING: 'pendientes de pago',
  PROCESSING: 'en preparación',
  PACKED: 'empacadas',
  SHIPPED: 'en camino',
};

/** Acción directa del chip cuando agrupa varias órdenes. */
const ROW_ACTION: Partial<Record<OrderStatus, string>> = {
  PROCESSING: 'Imprimir guías',
  PACKED: 'Despachar',
};

interface Run {
  status: OrderStatus;
  start: number;
  end: number;
  orders: Order[];
  /** Incluye órdenes creadas antes de la primera columna. */
  hasOlder: boolean;
}

const units = (o: Order) => o.items?.reduce((s, i) => s + i.quantity, 0) || 0;
const cityOf = (o: Order) => parseAddress(o)?.city?.trim() || '';

function listCities(orders: Order[]): string {
  const cities = [...new Set(orders.map(cityOf).filter(Boolean))];
  if (cities.length <= 4) return cities.join(', ');
  return `${cities.slice(0, 3).join(', ')} y ${cities.length - 3} más`;
}

/**
 * Agrupa las órdenes de un estado en tramos de días consecutivos. Las que son
 * anteriores a la ventana se acumulan en la primera columna: siguen siendo
 * trabajo pendiente y esconderlas sería peor.
 */
function buildRuns(status: OrderStatus, orders: Order[], first: Date): Run[] {
  const byCol = new Map<number, Order[]>();
  let older = false;
  orders.forEach((o) => {
    let col = differenceInCalendarDays(new Date(o.createdAt), first);
    if (col < 0) {
      col = 0;
      older = true;
    }
    col = Math.min(col, TODAY_COL);
    byCol.set(col, [...(byCol.get(col) || []), o]);
  });

  const runs: Run[] = [];
  for (let c = 0; c <= TODAY_COL; c++) {
    const here = byCol.get(c);
    if (!here) continue;
    const last = runs[runs.length - 1];
    if (last && last.end === c - 1) {
      last.end = c;
      last.orders.push(...here);
    } else {
      runs.push({ status, start: c, end: c, orders: [...here], hasOlder: c === 0 && older });
    }
  }

  // Un chip de una sola columna no alcanza a mostrar el texto: se estira a
  // una columna vecina libre (derecha primero, luego izquierda).
  runs.forEach((r, i) => {
    if (r.end > r.start) return;
    const next = runs[i + 1];
    const prev = runs[i - 1];
    if (r.end + 1 < COLS && (!next || next.start > r.end + 1)) r.end += 1;
    else if (r.start - 1 >= 0 && (!prev || prev.end < r.start - 1)) r.start -= 1;
  });

  return runs;
}

function chipClasses(status: OrderStatus, many: boolean) {
  switch (status) {
    case 'PENDING':
      return { box: 'bg-clay-soft border border-clay-line', title: 'text-[#5A2410]', sub: 'text-clay-ink', icon: 'bg-white' };
    case 'PROCESSING':
      return many
        ? { box: 'bg-sage', title: 'text-forest-ink', sub: 'text-forest', icon: 'bg-white' }
        : { box: 'bg-sage-soft border border-sage-line', title: 'text-forest', sub: 'text-[#2F4A3D]', icon: 'bg-white' };
    case 'PACKED':
      return { box: 'bg-forest text-white', title: 'text-white', sub: 'text-sage', icon: 'bg-white/15' };
    default:
      return { box: 'bg-sand border border-sand-line', title: 'text-sand-ink', sub: 'text-[#5C5148]', icon: 'bg-white' };
  }
}

export function StatusBoard({ orders, now }: { orders: Order[]; now: Date }) {
  const navigate = useNavigate();
  const first = useMemo(() => startOfDay(addDays(now, -PAST_DAYS)), [now]);

  const days = useMemo(
    () =>
      Array.from({ length: COLS }, (_, i) => {
        const d = addDays(first, i);
        return { date: d, sunday: d.getDay() === 0, today: i === TODAY_COL };
      }),
    [first],
  );

  const byStatus = useMemo(() => {
    const m = new Map<OrderStatus, Order[]>();
    ROWS.forEach((s) => m.set(s, []));
    orders.forEach((o) => m.get(o.status)?.push(o));
    return m;
  }, [orders]);

  const runs = useMemo(
    () => ROWS.flatMap((s) => buildRuns(s, byStatus.get(s) || [], first)),
    [byStatus, first],
  );

  const gridCols = `190px repeat(${COLS}, minmax(0, 1fr))`;
  const gridRows = `52px repeat(${ROWS.length}, 62px)`;

  return (
    <div className="-mx-1 overflow-x-auto px-1 pb-1">
      <div className="relative grid min-w-[900px] gap-1.5" style={{ gridTemplateColumns: gridCols, gridTemplateRows: gridRows }}>
        {/* Encabezado de días */}
        <div className="flex items-end pb-2 text-sm font-medium text-muted-foreground" style={{ gridRow: 1, gridColumn: 1 }}>
          Estado
        </div>
        {days.map((d, i) => (
          <div
            key={i}
            className={cn(
              'flex flex-col items-center justify-center rounded-xl text-xs',
              d.today ? 'z-[2] bg-clay text-[#FBEDE5]' : d.sunday ? 'bg-[#E4E0D6] text-muted-foreground' : 'bg-white text-muted-foreground',
            )}
            style={{ gridRow: 1, gridColumn: i + 2 }}
          >
            {d.today ? 'Hoy' : format(d.date, 'EEE', { locale: es }).replace('.', '').replace(/^\w/, (c) => c.toUpperCase())}
            <b className={cn('text-base', d.today ? 'font-semibold text-white' : 'font-medium text-ink')}>
              {format(d.date, 'd')}
            </b>
          </div>
        ))}

        {/* Etiquetas de fila con el total del estado */}
        {ROWS.map((s, r) => {
          const tone = STATUS_TONES[s];
          return (
            <button
              key={s}
              type="button"
              onClick={() => navigate(`/orders?status=${s}`)}
              className="flex items-center gap-2.5 rounded-[14px] bg-white px-3.5 text-left transition-colors hover:bg-cream"
              style={{ gridRow: r + 2, gridColumn: 1 }}
            >
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: tone.dot }} />
              <span className="flex-1 text-[15px] font-medium">{tone.label}</span>
              <span className="font-serif text-xl font-medium">{byStatus.get(s)?.length || 0}</span>
            </button>
          );
        })}

        {/* Celdas de fondo; el domingo va rayado porque no se despacha */}
        {days.map((d, i) =>
          d.sunday ? (
            <div
              key={`bg-${i}`}
              className="rounded-xl bg-[repeating-linear-gradient(135deg,#E4E0D6_0_5px,#EDEAE2_5px_10px)]"
              style={{ gridRow: `2 / ${ROWS.length + 2}`, gridColumn: i + 2 }}
            />
          ) : (
            ROWS.map((_, r) => (
              <div
                key={`bg-${i}-${r}`}
                className="rounded-xl border border-[#EFEBE2] bg-[#FDFCF9]"
                style={{ gridRow: r + 2, gridColumn: i + 2 }}
              />
            ))
          ),
        )}

        {/* Línea de hoy */}
        <div
          className="z-[1] w-0 justify-self-center border-l-2 border-dashed border-clay"
          style={{ gridRow: `2 / ${ROWS.length + 2}`, gridColumn: TODAY_COL + 2 }}
        />

        {/* Chips de órdenes */}
        {runs.map((run) => {
          const many = run.orders.length > 1;
          const c = chipClasses(run.status, many);
          const Icon = ROW_ICON[run.status];
          const wide = run.end - run.start >= 1;
          const action = many ? ROW_ACTION[run.status] : undefined;
          const single = run.orders[0];
          const title = many
            ? `${run.orders.length} órdenes ${PLURAL[run.status]}`
            : orderCustomerName(single);
          const sub = many
            ? listCities(run.orders) || `${run.orders.reduce((s, o) => s + units(o), 0)} productos`
            : run.status === 'PENDING'
              ? 'Pago por confirmar'
              : [`${units(single)} productos`, cityOf(single) || formatCurrency(single.total)].join(' · ');

          return (
            <button
              key={`${run.status}-${run.start}`}
              type="button"
              onClick={() =>
                navigate(many ? `/orders?status=${run.status}` : `/orders?order=${single.id}`)
              }
              title={run.hasOlder ? `Incluye órdenes anteriores al ${format(first, "d 'de' MMMM", { locale: es })}` : undefined}
              className={cn(
                'z-[3] flex h-[50px] min-w-0 items-center gap-2.5 self-center rounded-[14px] px-3 text-left transition-transform hover:-translate-y-0.5',
                c.box,
              )}
              style={{ gridRow: ROWS.indexOf(run.status) + 2, gridColumn: `${run.start + 2} / ${run.end + 3}` }}
            >
              {wide && (
                <span className={cn('flex h-[30px] w-[30px] flex-none items-center justify-center rounded-[9px]', c.icon)}>
                  <Icon className={cn('h-4 w-4', run.status === 'PACKED' ? 'text-white' : 'text-ink')} strokeWidth={1.8} />
                </span>
              )}
              <span className="min-w-0 flex-1">
                <span className={cn('block truncate text-sm font-medium', c.title)}>{title}</span>
                <span className={cn('block truncate text-xs', c.sub)}>
                  {run.hasOlder ? `Desde antes · ${sub}` : sub}
                </span>
              </span>
              {action && wide && (
                <span
                  className={cn(
                    'hidden flex-none rounded-full px-2.5 py-1 text-xs font-medium xl:inline',
                    run.status === 'PACKED' ? 'bg-sage text-forest-ink' : 'bg-white text-forest',
                  )}
                >
                  {action}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
