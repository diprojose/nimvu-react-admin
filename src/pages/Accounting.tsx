import { useState, useMemo, useCallback } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Plus, Trash2, TrendingUp, TrendingDown, Download, ChevronLeft, ChevronRight } from 'lucide-react';
import { useOrders } from '@/hooks/useOrders';
import { useExpenses, useCreateExpense, useDeleteExpense } from '@/hooks/useExpenses';
import type { Expense, ExpenseCategory, Order } from '@/types';
import {
  format,
  parseISO,
  isSameMonth,
  isSameYear,
  isToday,
  isYesterday,
  startOfMonth,
  addMonths,
  subMonths,
  addYears,
  subYears,
  getYear,
} from 'date-fns';
import { es } from 'date-fns/locale';
import * as XLSX from 'xlsx';
import { PAYMENT_LABELS, formatCurrency, orderCustomerName } from '@/lib/dashboard';
import { CHANNEL_DOT, STATUS_TONES, avatarBg, initials } from '@/lib/order-status';
import { cn } from '@/lib/utils';

const CATEGORY_LABELS: Record<ExpenseCategory, string> = {
  FILAMENT: 'Filamento',
  PACKAGING: 'Empaque',
  ADVERTISING: 'Publicidad',
  SHIPPING: 'Envíos',
  TOOLS: 'Herramientas',
  MAINTENANCE: 'Mantenimiento',
  SOFTWARE: 'Software',
  OTHER: 'Otro',
};

/** Colores de la paleta para el reparto de gastos, por posición. */
const SERIES = ['#1F352B', '#B6CCB0', '#B55934', '#B09A6A', '#8FB087', '#302720', '#E6C3B1', '#A39A8E'];

type Tab = 'income' | 'expenses';
type PeriodMode = 'month' | 'year' | 'all';

const MODE_LABELS: Record<PeriodMode, string> = {
  month: 'Mes',
  year: 'Año',
  all: 'Todo',
};

const paymentLabel = (m?: string) => PAYMENT_LABELS[m || ''] || 'Wompi';
const statusLabel = (s?: string) => STATUS_TONES[s as keyof typeof STATUS_TONES]?.label || 'Pendiente';

/** Días que se muestran de entrada en el libro; el resto con "Cargar más". */
const DAYS_PAGE = 15;

/** "Hoy · 23 nov", "Ayer · 22 nov", "Viernes 20 nov". */
function dayLabel(d: Date): string {
  const short = format(d, 'd MMM', { locale: es });
  if (isToday(d)) return `Hoy · ${short}`;
  if (isYesterday(d)) return `Ayer · ${short}`;
  const s = format(d, "EEEE d MMM", { locale: es });
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function groupByDay<T>(items: T[], dateOf: (t: T) => string) {
  const map = new Map<string, T[]>();
  items.forEach((it) => {
    const key = format(parseISO(dateOf(it)), 'yyyy-MM-dd');
    map.set(key, [...(map.get(key) || []), it]);
  });
  return [...map.entries()].sort((a, b) => b[0].localeCompare(a[0])).map(([key, rows]) => ({ key, rows }));
}

export default function Accounting() {
  const [tab, setTab] = useState<Tab>('income');
  const [mode, setMode] = useState<PeriodMode>('month');
  const [selectedMonth, setSelectedMonth] = useState<Date>(startOfMonth(new Date()));
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [daysState, setDaysState] = useState({ key: '', count: DAYS_PAGE });

  // Form state
  const [formDesc, setFormDesc] = useState('');
  const [formAmount, setFormAmount] = useState('');
  const [formCategory, setFormCategory] = useState<ExpenseCategory>('FILAMENT');
  const [formDate, setFormDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [formNotes, setFormNotes] = useState('');

  const { data: orders = [] } = useOrders();
  const { data: expenses = [], isLoading: expensesLoading } = useExpenses();
  const createExpense = useCreateExpense();
  const deleteExpense = useDeleteExpense();

  const filterByPeriod = useCallback(
    <T extends { date?: string; createdAt?: string }>(items: T[]) => {
      if (mode === 'all') return items;
      return items.filter((item) => {
        const d = parseISO(item.date || item.createdAt || '');
        return mode === 'month' ? isSameMonth(d, selectedMonth) : isSameYear(d, selectedMonth);
      });
    },
    [mode, selectedMonth],
  );

  // Ingresos: órdenes no canceladas
  const activeOrders = useMemo(() => filterByPeriod(orders.filter((o) => o.status !== 'CANCELLED')), [orders, filterByPeriod]);
  const totalIncome = useMemo(() => activeOrders.reduce((sum, o) => sum + o.total, 0), [activeOrders]);

  // Gastos
  const filteredExpenses = useMemo(() => filterByPeriod(expenses), [expenses, filterByPeriod]);
  const totalExpenses = useMemo(() => filteredExpenses.reduce((sum, e) => sum + e.amount, 0), [filteredExpenses]);

  const expensesByCategory = useMemo(() => {
    const map: Record<string, number> = {};
    filteredExpenses.forEach((e) => {
      map[e.category] = (map[e.category] || 0) + e.amount;
    });
    return Object.entries(map)
      .map(([cat, total]) => ({ category: cat as ExpenseCategory, total }))
      .sort((a, b) => b.total - a.total);
  }, [filteredExpenses]);

  const profit = totalIncome - totalExpenses;
  const margin = totalIncome > 0 ? Math.round((profit / totalIncome) * 100) : null;
  const expenseShare = totalIncome > 0 ? Math.min(100, (totalExpenses / totalIncome) * 100) : totalExpenses > 0 ? 100 : 0;

  const incomeDays = useMemo(() => groupByDay<Order>(activeOrders, (o) => o.createdAt), [activeOrders]);
  const expenseDays = useMemo(() => groupByDay<Expense>(filteredExpenses, (e) => e.date), [filteredExpenses]);

  const filterKey = [tab, mode, selectedMonth.toISOString()].join('|');
  const daysShown = daysState.key === filterKey ? daysState.count : DAYS_PAGE;
  const days = tab === 'income' ? incomeDays : expenseDays;

  // Period label + navigation
  const periodLabel =
    mode === 'all' ? 'Todo' : mode === 'year' ? format(selectedMonth, 'yyyy') : format(selectedMonth, 'MMMM yyyy', { locale: es });

  const goPrev = () => setSelectedMonth(mode === 'year' ? subYears(selectedMonth, 1) : subMonths(selectedMonth, 1));
  const goNext = () => setSelectedMonth(mode === 'year' ? addYears(selectedMonth, 1) : addMonths(selectedMonth, 1));

  // Disable "next" once we reach the current month/year (no future data)
  const now = new Date();
  const isAtCurrentPeriod =
    mode === 'year' ? getYear(selectedMonth) >= getYear(now) : startOfMonth(selectedMonth) >= startOfMonth(now);

  const handleExportExcel = () => {
    if (activeOrders.length === 0 && filteredExpenses.length === 0) {
      alert('No hay datos en este período para exportar.');
      return;
    }

    // Sheet 1: Resumen
    const summaryRows: (string | number)[][] = [
      ['Contabilidad Nimvu'],
      ['Período', periodLabel],
      ['Generado', format(new Date(), 'dd MMM yyyy HH:mm', { locale: es })],
      [],
      ['Ingresos', totalIncome],
      ['Gastos', totalExpenses],
      ['Ganancia Neta', profit],
      [],
      ['Gastos por categoría', ''],
      ...expensesByCategory.map(({ category, total }) => [CATEGORY_LABELS[category], total]),
    ];
    const wsResumen = XLSX.utils.aoa_to_sheet(summaryRows);
    wsResumen['!cols'] = [{ wch: 28 }, { wch: 20 }];

    // Sheet 2: Ingresos
    const incomeRows = activeOrders.map((o) => ({
      'Fecha': format(parseISO(o.createdAt), 'dd/MM/yyyy', { locale: es }),
      'Cliente': o.user?.name || 'Cliente',
      'Email': o.user?.email || '',
      'Canal': paymentLabel(o.paymentMethod),
      'Estado': statusLabel(o.status),
      'Total (COP)': o.total,
    }));
    const wsIngresos = XLSX.utils.json_to_sheet(incomeRows);
    wsIngresos['!cols'] = [{ wch: 12 }, { wch: 28 }, { wch: 28 }, { wch: 16 }, { wch: 16 }, { wch: 14 }];

    // Sheet 3: Gastos
    const expenseRows = filteredExpenses.map((e) => ({
      'Fecha': format(parseISO(e.date), 'dd/MM/yyyy', { locale: es }),
      'Descripción': e.description,
      'Categoría': CATEGORY_LABELS[e.category],
      'Notas': e.notes || '',
      'Monto (COP)': e.amount,
    }));
    const wsGastos = XLSX.utils.json_to_sheet(expenseRows);
    wsGastos['!cols'] = [{ wch: 12 }, { wch: 32 }, { wch: 16 }, { wch: 32 }, { wch: 14 }];

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, wsResumen, 'Resumen');
    XLSX.utils.book_append_sheet(wb, wsIngresos, 'Ingresos');
    XLSX.utils.book_append_sheet(wb, wsGastos, 'Gastos');

    const safeLabel = periodLabel.replace(/ /g, '_');
    XLSX.writeFile(wb, `contabilidad_${safeLabel}_${format(new Date(), 'yyyy-MM-dd')}.xlsx`);
  };

  const handleSubmit = () => {
    if (!formDesc || !formAmount) return;
    createExpense.mutate(
      {
        description: formDesc,
        amount: parseFloat(formAmount),
        category: formCategory,
        date: new Date(formDate).toISOString(),
        notes: formNotes || undefined,
      },
      {
        onSuccess: () => {
          setIsFormOpen(false);
          setFormDesc('');
          setFormAmount('');
          setFormCategory('FILAMENT');
          setFormDate(format(new Date(), 'yyyy-MM-dd'));
          setFormNotes('');
        },
      },
    );
  };

  const handleDeleteExpense = (id: string) => {
    if (window.confirm('¿Eliminar este gasto?')) {
      deleteExpense.mutate(id);
    }
  };

  return (
    <div className="panel flex flex-col gap-[18px] p-4 sm:p-6">
      {/* ── Encabezado ── */}
      <div className="flex flex-wrap items-end gap-4">
        <div className="flex min-w-[260px] flex-1 flex-col gap-3">
          <h1 className="font-serif text-4xl font-normal leading-[1.05] tracking-tight sm:text-[46px]">Contabilidad</h1>
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex flex-none rounded-full bg-[#ECE9E2] p-[3px]">
              {(Object.keys(MODE_LABELS) as PeriodMode[]).map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setMode(key)}
                  className={cn(
                    'rounded-full px-4 py-[7px] text-[13px] font-medium',
                    mode === key ? 'bg-white shadow-[0_1px_3px_rgba(48,39,32,0.12)]' : 'text-stone-dark hover:text-ink',
                  )}
                >
                  {MODE_LABELS[key]}
                </button>
              ))}
            </div>
            {mode !== 'all' && (
              <div className="flex flex-none items-center gap-1 rounded-full border border-line bg-white p-[3px]">
                <button type="button" onClick={goPrev} aria-label="Periodo anterior" className="flex h-[30px] w-[30px] items-center justify-center rounded-full hover:bg-cream">
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <span className="min-w-[120px] select-none whitespace-nowrap px-2 text-center text-sm font-medium capitalize">{periodLabel}</span>
                <button
                  type="button"
                  onClick={goNext}
                  disabled={isAtCurrentPeriod}
                  aria-label="Periodo siguiente"
                  className="flex h-[30px] w-[30px] items-center justify-center rounded-full hover:bg-cream disabled:text-[#C9C1B3] disabled:hover:bg-transparent"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            )}
          </div>
        </div>
        <button type="button" onClick={handleExportExcel} className="pill h-11 px-[18px]">
          <Download className="h-4 w-4" /> Exportar Excel
        </button>
        <button
          type="button"
          onClick={() => setIsFormOpen(true)}
          className="flex h-11 items-center gap-2 rounded-full bg-black px-5 text-sm font-medium text-white hover:bg-forest"
        >
          <Plus className="h-4 w-4" /> Agregar gasto
        </button>
      </div>

      {/* ── Resumen ── */}
      <div className="grid gap-3 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)_minmax(0,1fr)]">
        <div className="flex flex-col gap-3 rounded-[20px] bg-forest p-[22px] text-white">
          <div className="flex items-center justify-between gap-2">
            <span className="whitespace-nowrap text-sm font-medium text-sage">Ganancia neta</span>
            {margin !== null && (
              <span
                className={cn(
                  'rounded-full px-2.5 py-1 text-xs font-medium',
                  margin >= 0 ? 'bg-sage text-forest-ink' : 'bg-[#E8A586] text-[#5A2410]',
                )}
              >
                Margen {margin}%
              </span>
            )}
          </div>
          <span className={cn('font-serif text-5xl leading-none tracking-tight sm:text-[60px]', profit < 0 && 'text-[#E8A586]')}>
            {formatCurrency(profit)}
          </span>
          <div className="mt-1 flex h-2.5 gap-[3px] overflow-hidden rounded-full">
            {100 - expenseShare > 0 && <span className="rounded-full bg-sage" style={{ flex: 100 - expenseShare }} />}
            {expenseShare > 0 && <span className="rounded-full bg-[#E8A586]" style={{ flex: expenseShare }} />}
            {expenseShare === 0 && totalIncome === 0 && <span className="flex-1 rounded-full bg-white/15" />}
          </div>
          <div className="flex flex-wrap gap-4 text-[13px] text-[#DDE7D8]">
            <span className="flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-sage" /> Ingresos − Gastos
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-[#E8A586]" /> Gastos {Math.round(expenseShare)}%
            </span>
          </div>
        </div>
        <div className="flex flex-col gap-3 rounded-[20px] bg-white p-[22px]">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-stone-dark">Ingresos</span>
            <span className="flex h-[34px] w-[34px] items-center justify-center rounded-full bg-sage-soft text-forest">
              <TrendingUp className="h-4 w-4" />
            </span>
          </div>
          <span className="font-serif text-4xl leading-none tracking-tight sm:text-[42px]">{formatCurrency(totalIncome)}</span>
          <span className="mt-auto text-sm text-muted-foreground">{activeOrders.length} órdenes activas</span>
        </div>
        <div className="flex flex-col gap-3 rounded-[20px] bg-white p-[22px]">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-stone-dark">Gastos</span>
            <span className="flex h-[34px] w-[34px] items-center justify-center rounded-full bg-clay-soft text-clay">
              <TrendingDown className="h-4 w-4" />
            </span>
          </div>
          <span className="font-serif text-4xl leading-none tracking-tight sm:text-[42px]">{formatCurrency(totalExpenses)}</span>
          <span className="mt-auto text-sm text-muted-foreground">{filteredExpenses.length} gastos registrados</span>
        </div>
      </div>

      {/* ── Gastos por categoría ── */}
      {expensesByCategory.length > 0 && (
        <div className="grid items-center gap-5 rounded-[20px] bg-white px-[22px] py-5 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] lg:gap-9">
          <div className="flex flex-col gap-3.5">
            <span className="font-serif text-[22px]">Gastos por categoría</span>
            <div className="flex h-[18px] gap-1">
              {expensesByCategory.map(({ category, total }, i) => (
                <span key={category} className="rounded-md" style={{ flex: total, background: SERIES[i % SERIES.length] }} />
              ))}
            </div>
          </div>
          <div className="flex flex-col gap-2.5">
            {expensesByCategory.map(({ category, total }, i) => (
              <div key={category} className="flex items-center gap-3">
                <span className="h-2.5 w-2.5 flex-none rounded-[3px]" style={{ background: SERIES[i % SERIES.length] }} />
                <span className="flex-1 text-sm font-medium">{CATEGORY_LABELS[category]}</span>
                <span className="text-[13px] text-muted-foreground">{Math.round((total / totalExpenses) * 100)}%</span>
                <span className="w-[110px] text-right font-serif text-[17px] font-medium">{formatCurrency(total)}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── Pestañas ── */}
      <div className="flex items-center gap-6 border-b border-line">
        {(
          [
            ['income', 'Ingresos', activeOrders.length],
            ['expenses', 'Gastos', filteredExpenses.length],
          ] as const
        ).map(([key, label, count]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={cn(
              '-mb-px border-b-2 px-1 py-2.5 text-[15px] font-medium transition-colors',
              tab === key ? 'border-ink text-ink' : 'border-transparent text-muted-foreground hover:text-ink',
            )}
          >
            {label} <span className="text-muted-foreground">{count}</span>
          </button>
        ))}
      </div>

      {/* ── Libro agrupado por día ── */}
      <div className="flex flex-col gap-3.5">
        {tab === 'expenses' && expensesLoading && <p className="py-8 text-center text-sm text-muted-foreground">Cargando gastos…</p>}
        {days.length === 0 && !(tab === 'expenses' && expensesLoading) && (
          <div className="rounded-2xl bg-white py-12 text-center text-sm text-muted-foreground">
            {tab === 'income' ? 'No hay ingresos en este período' : 'No hay gastos registrados en este período'}
          </div>
        )}

        {tab === 'income' &&
          (days as { key: string; rows: Order[] }[]).slice(0, daysShown).map((g) => (
            <div key={g.key} className="flex flex-col gap-1.5">
              <div className="flex items-baseline gap-2.5 px-1.5">
                <span className="font-serif text-lg">{dayLabel(parseISO(g.key))}</span>
                <span className="flex-1 text-[13px] text-muted-foreground">
                  {g.rows.length} {g.rows.length === 1 ? 'orden' : 'órdenes'}
                </span>
                <span className="text-[15px] font-medium">{formatCurrency(g.rows.reduce((s, o) => s + o.total, 0))}</span>
              </div>
              <div className="-mx-1 overflow-x-auto px-1">
                <div className="flex min-w-[600px] flex-col gap-1.5">
                  {g.rows.map((order) => {
                    const name = orderCustomerName(order);
                    const tone = STATUS_TONES[order.status];
                    return (
                      <div
                        key={order.id}
                        className="grid h-14 grid-cols-[minmax(0,2fr)_160px_180px_140px] items-center gap-3 rounded-[14px] bg-white px-3.5"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <span
                            className="flex h-8 w-8 flex-none items-center justify-center rounded-full font-serif text-[13px] font-medium"
                            style={{ background: avatarBg(name) }}
                          >
                            {initials(name)}
                          </span>
                          <span className="truncate text-[15px] font-medium">{name}</span>
                        </div>
                        <span className="inline-flex items-center gap-[7px] text-[13px] font-medium text-sand-ink">
                          <span className="h-[7px] w-[7px] rounded-full" style={{ background: CHANNEL_DOT[order.paymentMethod || 'WOMPI'] || '#302720' }} />
                          {paymentLabel(order.paymentMethod)}
                        </span>
                        <span
                          className="flex items-center gap-[7px] justify-self-start rounded-full border px-2.5 py-[5px] text-xs font-medium"
                          style={{ background: tone.bg, color: tone.fg, borderColor: tone.border }}
                        >
                          <span className="h-[7px] w-[7px] rounded-full" style={{ background: tone.dot }} />
                          {tone.label}
                        </span>
                        <span className="text-right font-serif text-[17px] font-medium">{formatCurrency(order.total)}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          ))}

        {tab === 'expenses' &&
          !expensesLoading &&
          (days as { key: string; rows: Expense[] }[]).slice(0, daysShown).map((g) => (
            <div key={g.key} className="flex flex-col gap-1.5">
              <div className="flex items-baseline gap-2.5 px-1.5">
                <span className="font-serif text-lg">{dayLabel(parseISO(g.key))}</span>
                <span className="flex-1 text-[13px] text-muted-foreground">
                  {g.rows.length} {g.rows.length === 1 ? 'gasto' : 'gastos'}
                </span>
                <span className="text-[15px] font-medium text-clay">{formatCurrency(g.rows.reduce((s, e) => s + e.amount, 0))}</span>
              </div>
              <div className="-mx-1 overflow-x-auto px-1">
                <div className="flex min-w-[600px] flex-col gap-1.5">
                  {g.rows.map((expense) => {
                    const i = expensesByCategory.findIndex((c) => c.category === expense.category);
                    return (
                      <div
                        key={expense.id}
                        className="grid h-14 grid-cols-[minmax(0,1.6fr)_150px_minmax(0,1.2fr)_130px_40px] items-center gap-3 rounded-[14px] bg-white px-3.5"
                      >
                        <span className="truncate text-[15px] font-medium">{expense.description}</span>
                        <span className="flex items-center gap-[7px] text-[13px] font-medium">
                          <span className="h-2.5 w-2.5 flex-none rounded-[3px]" style={{ background: SERIES[Math.max(i, 0) % SERIES.length] }} />
                          {CATEGORY_LABELS[expense.category]}
                        </span>
                        <span className="truncate text-[13px] text-muted-foreground">{expense.notes || '—'}</span>
                        <span className="text-right font-serif text-[17px] font-medium text-clay">{formatCurrency(expense.amount)}</span>
                        <button
                          type="button"
                          onClick={() => handleDeleteExpense(expense.id)}
                          aria-label="Eliminar gasto"
                          className="flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground hover:bg-clay-soft hover:text-clay"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          ))}

        {days.length > daysShown && (
          <button
            type="button"
            onClick={() => setDaysState({ key: filterKey, count: daysShown + DAYS_PAGE })}
            className="pill self-center px-[18px] py-2.5"
          >
            Cargar más días
          </button>
        )}
      </div>

      {/* New Expense Dialog */}
      <Dialog open={isFormOpen} onOpenChange={setIsFormOpen}>
        <DialogContent className="max-w-[500px]">
          <DialogHeader>
            <DialogTitle className="font-serif text-[28px] font-normal">Agregar gasto</DialogTitle>
          </DialogHeader>
          <div className="mt-2 space-y-4">
            <div>
              <label className="mb-1.5 block text-[13px] font-medium text-stone-dark">Descripción *</label>
              <Input placeholder="Ej: Rollo PLA blanco 1kg" value={formDesc} onChange={(e) => setFormDesc(e.target.value)} />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="mb-1.5 block text-[13px] font-medium text-stone-dark">Monto (COP) *</label>
                <Input type="number" placeholder="0" value={formAmount} onChange={(e) => setFormAmount(e.target.value)} />
              </div>
              <div>
                <label className="mb-1.5 block text-[13px] font-medium text-stone-dark">Fecha *</label>
                <Input type="date" value={formDate} onChange={(e) => setFormDate(e.target.value)} />
              </div>
            </div>
            <div>
              <label className="mb-1.5 block text-[13px] font-medium text-stone-dark">Categoría *</label>
              <Select value={formCategory} onValueChange={(v) => setFormCategory(v as ExpenseCategory)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(Object.keys(CATEGORY_LABELS) as ExpenseCategory[]).map((key) => (
                    <SelectItem key={key} value={key}>
                      {CATEGORY_LABELS[key]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <label className="mb-1.5 block text-[13px] font-medium text-stone-dark">Notas</label>
              <Input placeholder="Notas opcionales..." value={formNotes} onChange={(e) => setFormNotes(e.target.value)} />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => setIsFormOpen(false)}>
                Cancelar
              </Button>
              <Button onClick={handleSubmit} disabled={!formDesc || !formAmount || createExpense.isPending} className="hover:bg-forest">
                {createExpense.isPending ? 'Guardando…' : 'Guardar gasto'}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
