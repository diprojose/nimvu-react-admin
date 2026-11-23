import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useCheckoutLeads, useUpdateCheckoutLead, useDeleteCheckoutLead } from '@/hooks/useCheckoutLeads';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {
  ArrowRight,
  Check,
  ChevronDown,
  Eye,
  EyeOff,
  FilePlus,
  MessageCircle,
  MoreHorizontal,
  Phone,
  RotateCcw,
  Search,
  Trash,
  X,
} from 'lucide-react';
import { formatCurrency } from '@/lib/dashboard';
import { buildWhatsappUrl, timeAgo, isFresh, leadDisplayName } from '@/lib/checkout-leads';
import { cn } from '@/lib/utils';
import type { CheckoutLead, CheckoutLeadStatus } from '@/types';

const STATUS_LABEL: Record<CheckoutLeadStatus, string> = {
  OPEN: 'Sin contactar',
  CONTACTED: 'Contactado',
  LOST: 'Perdido',
};

type Tab = 'ALL' | 'OPEN' | 'CONTACTED' | 'LOST' | 'CONVERTED';
type SortKey = 'recent' | 'value' | 'oldest';

const SORT_LABELS: Record<SortKey, string> = {
  recent: 'Más recientes',
  value: 'Mayor valor',
  oldest: 'Más antiguos',
};

const PAGE = 25;

const HATCH = [
  'repeating-linear-gradient(135deg,#DFE9DB 0 5px,#CFDDC9 5px 10px)',
  'repeating-linear-gradient(135deg,#EEE7D4 0 5px,#E3D9C1 5px 10px)',
  'repeating-linear-gradient(135deg,#E9DDD3 0 5px,#DDCBBE 5px 10px)',
];

const GRID =
  'grid grid-cols-[minmax(0,1.7fr)_128px_minmax(0,1.6fr)_96px_190px_110px_112px_150px] items-center gap-3 px-3.5';

const phoneOf = (lead: CheckoutLead) => lead.phone || lead.shippingAddress?.phone || '';

function StatusPill({ lead }: { lead: CheckoutLead }) {
  const tone = lead.converted
    ? 'bg-forest text-white'
    : lead.status === 'CONTACTED'
      ? 'bg-sage-soft text-forest'
      : lead.status === 'LOST'
        ? 'bg-[#ECE9E2] text-muted-foreground'
        : 'bg-clay-soft text-clay-ink';
  return (
    <span className={cn('justify-self-start whitespace-nowrap rounded-full px-2.5 py-[5px] text-xs font-medium', tone)}>
      {lead.converted ? 'Compró' : STATUS_LABEL[lead.status]}
    </span>
  );
}

/**
 * Los dos numeros con los que se cierra por WhatsApp: lo que le cuesta el envio
 * y cuanto le falta para que salga gratis. La tarifa la resuelve el backend con
 * la zona de la direccion, asi que no hay que sacar la cuenta a mano lead por
 * lead ni acordarse del umbral.
 */
function ShippingCell({ lead }: { lead: CheckoutLead }) {
  if (lead.shippingCost === null) {
    return <span className="text-[13px] italic text-muted-foreground">Sin dirección</span>;
  }

  if (lead.shippingCost === 0) {
    return (
      <div className="flex min-w-0 flex-col gap-[5px]">
        <span className="text-sm font-medium text-forest">Gratis</span>
        <div className="h-1 rounded-full bg-sage-mid" />
        <span className="truncate text-xs text-muted-foreground">el envío no fue el motivo</span>
      </div>
    );
  }

  // Avance hacia el envío gratis: subtotal sobre el umbral de su zona.
  const gap = lead.freeShippingGap;
  const progress = gap !== null ? Math.min(100, (lead.subtotal / (lead.subtotal + gap)) * 100) : 0;

  return (
    <div className="flex min-w-0 flex-col gap-[5px]">
      <span className="text-sm font-medium">{formatCurrency(lead.shippingCost)}</span>
      {gap !== null && (
        <>
          <div className="h-1 rounded-full bg-[#F0ECE3]">
            <div className="h-1 rounded-full bg-sand-dot" style={{ width: `${progress}%` }} />
          </div>
          <span className="truncate text-xs text-muted-foreground">faltan {formatCurrency(gap)} para envío gratis</span>
        </>
      )}
    </div>
  );
}

export default function CheckoutLeads() {
  const [includeConverted, setIncludeConverted] = useState(false);
  const { data: leads, isLoading, error } = useCheckoutLeads(includeConverted);
  const updateLead = useUpdateCheckoutLead();
  const deleteLead = useDeleteCheckoutLead();
  const navigate = useNavigate();
  const [detail, setDetail] = useState<CheckoutLead | undefined>();
  const [noteDraft, setNoteDraft] = useState('');
  const [tab, setTab] = useState<Tab>('ALL');
  const [query, setQuery] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('recent');
  const [shownState, setShownState] = useState({ key: '', count: PAGE });

  const stats = useMemo(() => {
    const list = leads ?? [];
    const pendientes = list.filter((l) => !l.converted && l.status !== 'LOST');
    return {
      pendientes: pendientes.length,
      enJuego: pendientes.reduce((sum, l) => sum + (l.subtotal || 0), 0),
      recuperados: list.filter((l) => l.converted).length,
      sinContactar: pendientes.filter((l) => l.status === 'OPEN').length,
      contactados: pendientes.filter((l) => l.status === 'CONTACTED').length,
      perdidos: list.filter((l) => !l.converted && l.status === 'LOST').length,
    };
  }, [leads]);

  const visibleLeads = useMemo(() => {
    const q = query.trim().toLowerCase();
    const digits = q.replace(/\D/g, '');
    const list = (leads ?? []).filter((l) => {
      if (tab === 'CONVERTED') {
        if (!l.converted) return false;
      } else if (tab === 'LOST') {
        if (l.converted || l.status !== 'LOST') return false;
      } else {
        // "Todos" son los que siguen por trabajar (sin perdidos ni recuperados).
        if (l.converted || l.status === 'LOST') return false;
        if (tab !== 'ALL' && l.status !== tab) return false;
      }
      if (q) {
        const name = `${leadDisplayName(l)} ${l.email}`.toLowerCase();
        const phone = phoneOf(l).replace(/\D/g, '');
        if (!name.includes(q) && !(digits.length > 2 && phone.includes(digits))) return false;
      }
      return true;
    });
    return list.sort((a, b) => {
      if (sortKey === 'value') return b.subtotal - a.subtotal;
      const diff = +new Date(b.capturedAt) - +new Date(a.capturedAt);
      return sortKey === 'oldest' ? -diff : diff;
    });
  }, [leads, tab, query, sortKey]);

  const filterKey = [tab, query, sortKey, includeConverted].join('|');
  const shown = shownState.key === filterKey ? shownState.count : PAGE;
  const pageLeads = visibleLeads.slice(0, shown);

  const setStatus = (lead: CheckoutLead, status: CheckoutLeadStatus) => updateLead.mutate({ id: lead.id, status });

  /**
   * Cerrar la venta por WhatsApp: abre el editor de órdenes manuales con el
   * carrito ya cargado. Se edita allá y no aquí porque ese editor ya sabe
   * cambiar productos, precios y dirección.
   *
   * No hace falta marcar el lead: cuando la orden se crea, el backend la cruza
   * por correo y el lead sale solo de la lista.
   */
  const convertir = (lead: CheckoutLead) => navigate(`/orders/new?leadId=${lead.id}`);

  const openDetail = (lead: CheckoutLead) => {
    setDetail(lead);
    setNoteDraft(lead.note ?? '');
  };

  const saveNote = () => {
    if (!detail) return;
    updateLead.mutate({ id: detail.id, note: noteDraft }, { onSuccess: () => setDetail(undefined) });
  };

  const toggleConverted = () => {
    setIncludeConverted((v) => !v);
    if (tab === 'CONVERTED') setTab('ALL');
  };

  if (isLoading) {
    return (
      <div className="panel p-6">
        <div className="font-serif text-[46px] leading-none">Carritos abandonados</div>
        <p className="mt-3 text-muted-foreground">Cargando…</p>
      </div>
    );
  }
  if (error) {
    return (
      <div className="panel p-6">
        <h3 className="font-serif text-2xl text-destructive">No pudimos cargar los carritos abandonados</h3>
      </div>
    );
  }

  const tabs: { key: Tab; label: string; count: number; tone?: string }[] = [
    { key: 'ALL', label: 'Todos', count: stats.pendientes },
    { key: 'OPEN', label: 'Sin contactar', count: stats.sinContactar, tone: 'text-clay' },
    { key: 'CONTACTED', label: 'Contactado', count: stats.contactados },
    ...(stats.perdidos > 0 ? [{ key: 'LOST' as Tab, label: 'Perdidos', count: stats.perdidos }] : []),
    ...(includeConverted ? [{ key: 'CONVERTED' as Tab, label: 'Recuperados', count: stats.recuperados, tone: 'text-forest' }] : []),
  ];

  return (
    <div className="panel flex flex-col gap-[18px] p-4 sm:p-6">
      {/* ── Encabezado ── */}
      <div className="flex flex-wrap items-end gap-4">
        <div className="flex min-w-[260px] flex-1 flex-col gap-1.5">
          <h1 className="font-serif text-4xl font-normal leading-[1.05] tracking-tight sm:text-[46px]">Carritos abandonados</h1>
          <p className="max-w-[760px] text-base text-stone-dark">
            Clientes que llenaron el checkout y se fueron sin pagar. No son órdenes: no descuentan stock ni cuentan como
            ventas.
          </p>
        </div>
        <button
          type="button"
          onClick={toggleConverted}
          aria-pressed={includeConverted}
          className={cn('pill h-11 px-[18px]', includeConverted && 'border-forest bg-forest text-white hover:bg-forest-ink')}
        >
          {includeConverted ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          {includeConverted ? 'Ocultar recuperados' : 'Ver recuperados'}
        </button>
      </div>

      {/* ── Resumen ── */}
      <div className="grid gap-3 md:grid-cols-3">
        <div className="flex flex-col gap-2.5 rounded-[20px] bg-forest p-5 text-white">
          <span className="text-sm font-medium text-sage">Por trabajar</span>
          <span className="font-serif text-5xl leading-none tracking-tight sm:text-[56px]">{stats.pendientes}</span>
          <span className="flex items-center gap-2 text-sm">
            <span className="h-2 w-2 rounded-full bg-[#E8A586]" />
            {stats.sinContactar} sin contactar todavía
          </span>
        </div>
        <div className="flex flex-col gap-2.5 rounded-[20px] bg-clay p-5 text-white">
          <span className="text-sm font-medium text-[#FBEDE5]">Valor en juego</span>
          <span className="font-serif text-5xl leading-none tracking-tight sm:text-[56px]">{formatCurrency(stats.enJuego)}</span>
          <span className="text-sm text-[#FBEDE5]">Subtotal, sin envío</span>
        </div>
        <div className="flex flex-col gap-2.5 rounded-[20px] bg-white p-5">
          <span className="text-sm font-medium text-stone-dark">Recuperados</span>
          {includeConverted ? (
            <>
              <span className="font-serif text-5xl leading-none tracking-tight text-forest sm:text-[56px]">{stats.recuperados}</span>
              <span className="text-sm text-muted-foreground">Abandonaron y terminaron comprando</span>
            </>
          ) : (
            <>
              <span className="font-serif text-5xl leading-none text-[#C9C1B3] sm:text-[56px]">—</span>
              <button type="button" onClick={toggleConverted} className="flex items-center gap-1.5 self-start text-sm font-medium text-forest hover:underline">
                Activa "Ver recuperados" <ArrowRight className="h-4 w-4" />
              </button>
            </>
          )}
        </div>
      </div>

      {/* ── Filtros ── */}
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="flex max-w-full overflow-x-auto rounded-full bg-[#ECE9E2] p-[3px]">
          {tabs.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key)}
              className={cn(
                'flex flex-none gap-1.5 whitespace-nowrap rounded-full px-3.5 py-[7px] text-[13px] font-medium',
                tab === t.key ? 'bg-white shadow-[0_1px_3px_rgba(48,39,32,0.12)]' : 'text-stone-dark hover:text-ink',
              )}
            >
              {t.label} <span className={t.tone ?? 'text-muted-foreground'}>{t.count}</span>
            </button>
          ))}
        </div>
        <div className="flex-1" />
        <label className="flex h-10 w-full items-center gap-2.5 rounded-full border border-line bg-white px-4 sm:w-[300px]">
          <Search className="h-4 w-4 flex-none text-[#8A7F72]" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar cliente o teléfono…"
            className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-[#8A7F72]"
          />
          {query && (
            <button type="button" onClick={() => setQuery('')} aria-label="Limpiar búsqueda" className="rounded-full p-1 hover:bg-cream">
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </label>
        <DropdownMenu>
          <DropdownMenuTrigger className="pill px-3.5 text-[13px]">
            {SORT_LABELS[sortKey]} <ChevronDown className="h-3.5 w-3.5" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {(Object.keys(SORT_LABELS) as SortKey[]).map((k) => (
              <DropdownMenuItem key={k} onSelect={() => setSortKey(k)} className={cn(k === sortKey && 'font-semibold')}>
                {SORT_LABELS[k]}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {/* ── Tabla ── */}
      <div className="-mx-1 overflow-x-auto px-1">
        <div className="flex min-w-[1160px] flex-col gap-1.5">
          <div className={cn(GRID, 'h-[30px] text-xs font-medium uppercase tracking-[0.05em] text-muted-foreground')}>
            <span>Cliente</span>
            <span>Teléfono</span>
            <span>Carrito</span>
            <span>Valor</span>
            <span>Envío</span>
            <span>Abandonado</span>
            <span>Estado</span>
            <span />
          </div>

          {pageLeads.length === 0 && (
            <div className="rounded-2xl bg-white py-12 text-center text-sm text-muted-foreground">
              {query ? 'Ningún carrito coincide con la búsqueda.' : 'No hay carritos abandonados por ahora.'}
            </div>
          )}

          {pageLeads.map((lead, idx) => {
            const whatsapp = buildWhatsappUrl(lead);
            const phone = phoneOf(lead);
            const urgent = lead.status === 'OPEN' && !lead.converted;
            const fresh = isFresh(lead);
            const thumb = lead.items.find((i) => i.image)?.image;
            return (
              <div key={lead.id} className={cn(GRID, 'min-h-[70px] rounded-2xl bg-white py-2')}>
                <button type="button" onClick={() => openDetail(lead)} className="min-w-0 text-left">
                  <div className="truncate text-[15px] font-medium hover:text-clay">{leadDisplayName(lead) || 'Sin nombre'}</div>
                  <div className="truncate text-[13px] text-muted-foreground">{lead.email}</div>
                </button>
                <span className="whitespace-nowrap text-sm">
                  {phone || <span className="italic text-muted-foreground">Sin teléfono</span>}
                </span>
                <div className="flex min-w-0 items-center gap-2.5">
                  {thumb ? (
                    <img src={thumb} alt="" loading="lazy" className="h-[34px] w-[34px] flex-none rounded-[9px] object-cover" />
                  ) : (
                    <span className="h-[34px] w-[34px] flex-none rounded-[9px]" style={{ background: HATCH[idx % HATCH.length] }} />
                  )}
                  <span className="truncate text-sm" title={lead.items.map((i) => `${i.quantity}× ${i.name}`).join(', ')}>
                    {lead.items.map((i) => `${i.quantity}× ${i.name}`).join(', ') || '—'}
                  </span>
                </div>
                <span className="font-serif text-[17px] font-medium">{formatCurrency(lead.subtotal)}</span>
                <ShippingCell lead={lead} />
                <div className="flex flex-col">
                  <span className={cn('text-sm', urgent && !fresh ? 'font-semibold text-clay' : 'text-stone-dark')}>
                    {timeAgo(lead.capturedAt)}
                  </span>
                  {fresh && <span className="text-xs text-sand-dot">puede seguir comprando</span>}
                </div>
                <StatusPill lead={lead} />
                <div className="flex items-center justify-end gap-1">
                  {whatsapp ? (
                    <a
                      href={whatsapp}
                      target="_blank"
                      rel="noopener noreferrer"
                      // Abrir el chat ya cuenta como contacto: se marca sin
                      // pedir un segundo click, que en la práctica nadie da.
                      onClick={() => lead.status === 'OPEN' && setStatus(lead, 'CONTACTED')}
                      className={cn(
                        'flex h-9 items-center gap-[7px] rounded-full border px-3.5 text-[13px] font-medium transition-colors',
                        urgent
                          ? 'border-clay bg-clay text-white hover:bg-clay-ink'
                          : 'border-line bg-white text-forest hover:bg-sage-soft',
                      )}
                    >
                      <MessageCircle className="h-4 w-4" /> WhatsApp
                    </a>
                  ) : (
                    <span className="flex h-9 items-center gap-1.5 px-2.5 text-[13px] text-[#8A7F72]">
                      <Phone className="h-3.5 w-3.5" /> sin número
                    </span>
                  )}
                  <DropdownMenu>
                    <DropdownMenuTrigger aria-label="Más acciones" className="flex h-8 w-8 items-center justify-center rounded-full hover:bg-cream">
                      <MoreHorizontal className="h-4 w-4" />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuLabel className="text-xs font-medium text-muted-foreground">{STATUS_LABEL[lead.status]}</DropdownMenuLabel>
                      <DropdownMenuItem onSelect={() => convertir(lead)} className="gap-2">
                        <FilePlus className="h-4 w-4" /> Convertir en orden
                      </DropdownMenuItem>
                      <DropdownMenuItem onSelect={() => openDetail(lead)} className="gap-2">
                        <Eye className="h-4 w-4" /> Ver detalle
                      </DropdownMenuItem>
                      {lead.status !== 'CONTACTED' && (
                        <DropdownMenuItem onSelect={() => setStatus(lead, 'CONTACTED')} className="gap-2">
                          <Check className="h-4 w-4" /> Marcar contactado
                        </DropdownMenuItem>
                      )}
                      {lead.status !== 'LOST' && (
                        <DropdownMenuItem onSelect={() => setStatus(lead, 'LOST')} className="gap-2">
                          <X className="h-4 w-4" /> Marcar perdido
                        </DropdownMenuItem>
                      )}
                      {lead.status !== 'OPEN' && (
                        <DropdownMenuItem onSelect={() => setStatus(lead, 'OPEN')} className="gap-2">
                          <RotateCcw className="h-4 w-4" /> Reabrir
                        </DropdownMenuItem>
                      )}
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        className="gap-2 text-destructive focus:text-destructive"
                        onSelect={() => {
                          if (confirm('¿Eliminar este lead? No se puede deshacer.')) deleteLead.mutate(lead.id);
                        }}
                      >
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

      {visibleLeads.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 px-1">
          <span className="text-sm text-muted-foreground">
            Mostrando {pageLeads.length} de {visibleLeads.length}
          </span>
          {pageLeads.length < visibleLeads.length && (
            <button type="button" onClick={() => setShownState({ key: filterKey, count: shown + PAGE })} className="pill px-[18px] py-2.5">
              Cargar más
            </button>
          )}
        </div>
      )}

      <Dialog open={!!detail} onOpenChange={(open) => !open && setDetail(undefined)}>
        <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="font-serif text-[28px] font-normal">
              {(detail && leadDisplayName(detail)) || 'Carrito abandonado'}
            </DialogTitle>
          </DialogHeader>
          {detail && (
            <div className="space-y-3.5 text-sm">
              <div className="grid grid-cols-2 gap-3 rounded-[18px] bg-white p-4">
                <div>
                  <div className="text-xs text-muted-foreground">Correo</div>
                  <div className="break-all font-medium">{detail.email}</div>
                </div>
                <div>
                  <div className="text-xs text-muted-foreground">Teléfono</div>
                  <div className="font-medium">{phoneOf(detail) || 'Sin teléfono'}</div>
                </div>
                {detail.shippingAddress && (
                  <div className="col-span-2">
                    <div className="text-xs text-muted-foreground">Dirección</div>
                    <div className="font-medium">
                      {[
                        detail.shippingAddress.address_1 || detail.shippingAddress.street,
                        detail.shippingAddress.city,
                        detail.shippingAddress.province || detail.shippingAddress.state,
                      ]
                        .filter(Boolean)
                        .join(', ')}
                    </div>
                  </div>
                )}
              </div>

              <div className="rounded-[18px] bg-white p-4">
                <div className="mb-2 font-serif text-lg">Carrito</div>
                <div className="space-y-1.5">
                  {detail.items.map((item, idx) => (
                    <div key={`${item.productId}-${item.variantId ?? idx}`} className="flex items-start justify-between gap-3">
                      {/* min-w-0 es lo que deja encoger al texto: sin eso el
                          nombre no cede y se monta encima del precio. Se deja
                          envolver en vez de truncar porque en el detalle el
                          vendedor necesita leer qué producto es. */}
                      <span className="min-w-0 flex-1 break-words">
                        {item.quantity}× {item.name}
                        {item.variantName && <span className="text-muted-foreground"> ({item.variantName})</span>}
                      </span>
                      <span className="shrink-0 tabular-nums">{formatCurrency(item.price * item.quantity)}</span>
                    </div>
                  ))}
                </div>
                <div className="mt-2.5 flex justify-between border-t border-[#F0ECE3] pt-2.5 text-stone-dark">
                  <span>Subtotal</span>
                  <span>{formatCurrency(detail.subtotal)}</span>
                </div>
                <div className="flex justify-between text-stone-dark">
                  <span>Envío</span>
                  <span>
                    {detail.shippingCost === null
                      ? 'sin dirección'
                      : detail.shippingCost === 0
                        ? 'Gratis'
                        : formatCurrency(detail.shippingCost)}
                  </span>
                </div>
                {detail.shippingCost !== null && (
                  <div className="mt-2.5 flex items-center justify-between rounded-[14px] bg-forest px-4 py-3 text-white">
                    <span className="font-medium">Total</span>
                    <span className="font-serif text-2xl">{formatCurrency(detail.subtotal + detail.shippingCost)}</span>
                  </div>
                )}
                {/* El upsell que evita regalar el envío: si le faltan pocos
                    miles, sale más barato sugerirle otro producto. */}
                {detail.freeShippingGap !== null && (
                  <p className="mt-2.5 rounded-xl bg-sand px-3 py-2 text-xs text-sand-ink">
                    Agregando {formatCurrency(detail.freeShippingGap)} más, el envío le sale gratis.
                  </p>
                )}
              </div>

              <div>
                <label className="mb-1.5 block text-[13px] font-medium text-stone-dark" htmlFor="lead-note">
                  Nota interna
                </label>
                <textarea
                  id="lead-note"
                  className="min-h-20 w-full rounded-xl border border-line bg-white px-3.5 py-2.5 text-sm outline-none focus:border-forest focus:shadow-[0_0_0_3px_#DFE9DB]"
                  value={noteDraft}
                  onChange={(e) => setNoteDraft(e.target.value)}
                  placeholder="Qué pasó cuando lo contactaste..."
                />
              </div>

              <div className="flex flex-wrap justify-end gap-2">
                <Button variant="outline" onClick={() => setDetail(undefined)}>
                  Cerrar
                </Button>
                <Button variant="outline" onClick={saveNote} disabled={updateLead.isPending}>
                  Guardar nota
                </Button>
                <Button className="hover:bg-forest" onClick={() => convertir(detail)}>
                  <FilePlus className="h-4 w-4" /> Convertir en orden
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
