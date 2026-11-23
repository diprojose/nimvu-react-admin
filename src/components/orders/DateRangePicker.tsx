import { useEffect, useRef, useState } from 'react';
import {
  addMonths,
  differenceInCalendarDays,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isSameMonth,
  isToday,
  parseISO,
  startOfMonth,
  startOfWeek,
} from 'date-fns';
import { es } from 'date-fns/locale';
import { CalendarDays, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { cn } from '@/lib/utils';

/** Fechas en formato yyyy-MM-dd, como las del input nativo. */
export interface DateRangeValue {
  start: string;
  end: string;
}

const iso = (d: Date) => format(d, 'yyyy-MM-dd');
const pretty = (s: string) => format(parseISO(s), 'd MMM yyyy', { locale: es });

interface Props {
  value: DateRangeValue;
  onChange: (v: DateRangeValue) => void;
  /** Abre el calendario apenas se monta (al tocar "Personalizado"). */
  defaultOpen?: boolean;
}

/**
 * Rango de fechas: se elige en el calendario (primer clic inicio, segundo fin)
 * o se escribe en los campos. Solo se aplica al tocar "Aplicar".
 */
export function DateRangePicker({ value, onChange, defaultOpen = false }: Props) {
  const [open, setOpen] = useState(defaultOpen);
  const [draft, setDraft] = useState<DateRangeValue>(value);
  const [month, setMonth] = useState(() => startOfMonth(value.start ? parseISO(value.start) : new Date()));
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const openPicker = () => {
    setDraft(value);
    setOpen(true);
  };

  const pick = (d: Date) => {
    const day = iso(d);
    // Sin inicio, o con un rango ya completo: este clic empieza uno nuevo.
    if (!draft.start || (draft.start && draft.end)) return setDraft({ start: day, end: '' });
    if (day < draft.start) return setDraft({ start: day, end: draft.start });
    setDraft({ start: draft.start, end: day });
  };

  const days = eachDayOfInterval({
    start: startOfWeek(startOfMonth(month), { weekStartsOn: 1 }),
    end: endOfWeek(endOfMonth(month), { weekStartsOn: 1 }),
  });

  const count =
    draft.start && draft.end ? differenceInCalendarDays(parseISO(draft.end), parseISO(draft.start)) + 1 : draft.start ? 1 : 0;

  const fieldClass =
    'h-10 w-full rounded-xl border border-line bg-white px-3 text-sm font-medium outline-none focus:border-forest focus:ring-[3px] focus:ring-sage-soft';

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => (open ? setOpen(false) : openPicker())}
        className={cn(
          'flex h-[38px] items-center gap-2.5 rounded-full border bg-white pl-3.5 pr-2 text-[13px] font-medium',
          open ? 'border-forest shadow-[0_0_0_3px_#DFE9DB]' : 'border-line',
        )}
      >
        <CalendarDays className="h-4 w-4" />
        {value.start ? (
          <>
            <span>{pretty(value.start)}</span>
            <span className="text-[#8A7F72]">→</span>
            <span>{value.end ? pretty(value.end) : '…'}</span>
          </>
        ) : (
          <span className="text-muted-foreground">Elegir rango</span>
        )}
        {value.start && (
          <span
            role="button"
            tabIndex={0}
            aria-label="Limpiar rango"
            onClick={(e) => {
              e.stopPropagation();
              onChange({ start: '', end: '' });
            }}
            className="flex h-6 w-6 items-center justify-center rounded-full bg-cream hover:bg-line"
          >
            <X className="h-3 w-3" />
          </span>
        )}
      </button>

      {open && (
        <div className="absolute left-0 top-[50px] z-30 flex w-[min(372px,calc(100vw-2rem))] flex-col gap-3.5 rounded-[22px] bg-white p-[18px] shadow-[0_24px_60px_-18px_rgba(31,30,26,0.38),0_0_0_1px_rgba(48,39,32,0.06)]">
          <div className="grid grid-cols-2 gap-2.5">
            <label>
              <div className="mb-1.5 text-xs font-medium text-muted-foreground">Desde</div>
              <input
                type="date"
                value={draft.start}
                max={draft.end || undefined}
                onChange={(e) => {
                  setDraft((d) => ({ ...d, start: e.target.value }));
                  if (e.target.value) setMonth(startOfMonth(parseISO(e.target.value)));
                }}
                className={fieldClass}
              />
            </label>
            <label>
              <div className="mb-1.5 text-xs font-medium text-muted-foreground">Hasta</div>
              <input
                type="date"
                value={draft.end}
                min={draft.start || undefined}
                onChange={(e) => setDraft((d) => ({ ...d, end: e.target.value }))}
                className={fieldClass}
              />
            </label>
          </div>

          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => setMonth((m) => addMonths(m, -1))}
              aria-label="Mes anterior"
              className="flex h-8 w-8 items-center justify-center rounded-full border border-line hover:bg-cream"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="font-serif text-lg font-medium capitalize">{format(month, 'MMMM yyyy', { locale: es })}</span>
            <button
              type="button"
              onClick={() => setMonth((m) => addMonths(m, 1))}
              aria-label="Mes siguiente"
              className="flex h-8 w-8 items-center justify-center rounded-full border border-line hover:bg-cream"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          <div className="grid grid-cols-7 gap-y-1">
            {['L', 'M', 'M', 'J', 'V', 'S', 'D'].map((d, i) => (
              <span key={i} className="pb-1 text-center text-xs font-medium text-[#8A7F72]">
                {d}
              </span>
            ))}
            {days.map((d) => {
              const day = iso(d);
              const isStart = draft.start === day;
              const isEnd = draft.end === day;
              const inRange = !!draft.start && !!draft.end && day > draft.start && day < draft.end;
              const edge = isStart || isEnd;
              const band = inRange || (edge && !!draft.end && draft.start !== draft.end);
              return (
                <div
                  key={day}
                  className={cn(
                    'flex h-10 items-center justify-center',
                    band && 'bg-sage-soft',
                    isStart && draft.end && 'rounded-l-full',
                    isEnd && 'rounded-r-full',
                  )}
                >
                  <button
                    type="button"
                    onClick={() => pick(d)}
                    className={cn(
                      'flex h-[38px] w-[38px] items-center justify-center rounded-full text-sm',
                      edge
                        ? 'bg-forest font-semibold text-white'
                        : isToday(d)
                          ? 'border border-clay font-medium text-clay'
                          : 'hover:bg-cream',
                      !isSameMonth(d, month) && !edge && 'text-[#C9C1B4]',
                      inRange && 'text-forest',
                    )}
                    aria-pressed={edge}
                    aria-label={format(d, "d 'de' MMMM", { locale: es })}
                  >
                    {format(d, 'd')}
                  </button>
                </div>
              );
            })}
          </div>

          <div className="flex items-center gap-2 border-t border-[#F0ECE3] pt-3">
            <span className="flex-1 text-[13px] text-muted-foreground">
              {count === 0 ? 'Elige el primer día' : count === 1 ? '1 día seleccionado' : `${count} días seleccionados`}
            </span>
            <button
              type="button"
              onClick={() => setDraft({ start: '', end: '' })}
              className="rounded-full px-3.5 py-2 text-[13px] font-medium hover:bg-cream"
            >
              Limpiar
            </button>
            <button
              type="button"
              disabled={!draft.start}
              onClick={() => {
                // Un solo día elegido cuenta como rango de ese día.
                onChange({ start: draft.start, end: draft.end || draft.start });
                setOpen(false);
              }}
              className="rounded-full bg-black px-[18px] py-2 text-[13px] font-medium text-white hover:bg-forest disabled:opacity-40"
            >
              Aplicar
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

