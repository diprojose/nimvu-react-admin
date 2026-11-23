import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ChevronDown,
  Copy,
  LayoutGrid,
  List,
  MoreHorizontal,
  Pencil,
  Plus,
  Search,
  Trash,
  X,
} from 'lucide-react';

import { useDeleteProduct, useProducts, useUpdateProduct } from '@/hooks/useProducts';
import { useUniverses } from '@/hooks/useUniverses';
import { useCategories } from '@/hooks/useCategories';
import { useOrders } from '@/hooks/useOrders';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { formatCurrency } from '@/lib/dashboard';
import { universeColors } from '@/lib/order-status';
import { cn } from '@/lib/utils';
import type { Product } from '@/types';

type SortKey = 'sales' | 'name' | 'price_asc' | 'price_desc' | 'stock' | 'recent';
type StatusFilter = 'all' | 'active' | 'inactive';

const SORT_LABELS: Record<SortKey, string> = {
  sales: 'Más vendidos',
  name: 'Nombre A–Z',
  price_asc: 'Precio: menor a mayor',
  price_desc: 'Precio: mayor a menor',
  stock: 'Menos stock',
  recent: 'Más recientes',
};

const ALL = '__all__';
const LOW_STOCK = 5;
const PAGE = 20;

const HATCH = [
  'repeating-linear-gradient(135deg,#DFE9DB 0 8px,#CFDDC9 8px 16px)',
  'repeating-linear-gradient(135deg,#EEE7D4 0 8px,#E3D9C1 8px 16px)',
  'repeating-linear-gradient(135deg,#E9DDD3 0 8px,#DDCBBE 8px 16px)',
];

/** Stock efectivo: si hay variantes, manda la suma de sus stocks. */
const stockOf = (p: Product) =>
  p.variants && p.variants.length > 0 ? p.variants.reduce((sum, v) => sum + (v.stock ?? 0), 0) : p.stock;

/** Stock bajo si alguna variante (o el producto sin variantes) quedó en ≤ 5. */
const lowStockOf = (p: Product) =>
  p.variants && p.variants.length > 0
    ? Math.min(...p.variants.map((v) => v.stock ?? 0))
    : p.stock;
const isLow = (p: Product) => lowStockOf(p) <= LOW_STOCK;
const isActive = (p: Product) => p.isActive ?? true;

/** Una promoción solo cuenta si tiene precio y no se ha vencido. */
const hasActiveDiscount = (p: Product) =>
  !!p.discountPrice && p.discountPrice > 0 && (!p.discountEndDate || new Date(p.discountEndDate) >= new Date());

function Toggle({ on, disabled, onClick, label }: { on: boolean; disabled?: boolean; onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      title={on ? 'Activo: visible en la tienda' : 'Inactivo: oculto en la tienda'}
      disabled={disabled}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      className={cn(
        'relative h-[22px] w-9 flex-none rounded-full shadow-[0_1px_3px_rgba(0,0,0,0.12)] transition-colors disabled:opacity-50',
        on ? 'bg-forest' : 'bg-[#CFC8B8]',
      )}
    >
      <span
        className={cn(
          'absolute top-[3px] h-4 w-4 rounded-full bg-white transition-[left]',
          on ? 'left-[17px]' : 'left-[3px]',
        )}
      />
    </button>
  );
}

export default function Products() {
  const { data: products = [], isLoading, error } = useProducts();
  const { data: universes = [] } = useUniverses();
  const { data: categories = [] } = useCategories();
  const { data: orders = [] } = useOrders();
  const deleteProduct = useDeleteProduct();
  const updateProduct = useUpdateProduct();
  const navigate = useNavigate();
  const [params] = useSearchParams();

  const [query, setQuery] = useState('');
  const [universeId, setUniverseId] = useState<string>(ALL);
  const [categoryId, setCategoryId] = useState<string>(ALL);
  const [status, setStatus] = useState<StatusFilter>('all');
  // El Dashboard enlaza aquí con ?stock=low desde la tarjeta de stock bajo.
  const [lowOnly, setLowOnly] = useState(() => params.get('stock') === 'low');
  const [promoOnly, setPromoOnly] = useState(false);
  const [sortKey, setSortKey] = useState<SortKey>('sales');
  const [view, setView] = useState<'grid' | 'list'>('grid');
  const [shownState, setShownState] = useState({ key: '', count: PAGE });

  const colors = useMemo(() => universeColors(universes), [universes]);

  /** Unidades vendidas por producto (sin canceladas), para "Más vendidos". */
  const sold = useMemo(() => {
    const m = new Map<string, number>();
    orders.forEach((o) => {
      if (o.status === 'CANCELLED') return;
      o.items?.forEach((i) => m.set(i.productId, (m.get(i.productId) || 0) + i.quantity));
    });
    return m;
  }, [orders]);

  const universeOf = (p: Product) => p.universeId ?? p.universe?.id;

  const universeStats = useMemo(
    () =>
      [...universes]
        .sort((a, b) => a.order - b.order)
        .map((u) => ({
          ...u,
          count: products.filter((p) => universeOf(p) === u.id).length,
          categories: categories.filter((c) => c.universeId === u.id).length,
        })),
    [universes, products, categories],
  );

  // Al cambiar de universo, la categoría elegida puede dejar de pertenecerle.
  const visibleCategories = useMemo(
    () => categories.filter((c) => universeId === ALL || c.universeId === universeId),
    [categories, universeId],
  );

  const pickUniverse = (id: string) => {
    setUniverseId(id);
    if (categoryId !== ALL && !categories.some((c) => c.id === categoryId && (id === ALL || c.universeId === id))) {
      setCategoryId(ALL);
    }
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const result = products.filter((p) => {
      if (q) {
        const haystack = [p.name, p.description ?? '', ...(p.variants ?? []).map((v) => `${v.name} ${v.sku}`)]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      if (universeId !== ALL && universeOf(p) !== universeId) return false;
      if (categoryId !== ALL && (p.categoryId ?? p.category?.id) !== categoryId) return false;
      if (status === 'active' && !isActive(p)) return false;
      if (status === 'inactive' && isActive(p)) return false;
      if (lowOnly && !isLow(p)) return false;
      if (promoOnly && !hasActiveDiscount(p)) return false;
      return true;
    });

    return result.sort((a, b) => {
      switch (sortKey) {
        case 'sales':
          return (sold.get(b.id) || 0) - (sold.get(a.id) || 0) || a.name.localeCompare(b.name, 'es');
        case 'price_asc':
          return a.price - b.price;
        case 'price_desc':
          return b.price - a.price;
        case 'stock':
          return lowStockOf(a) - lowStockOf(b);
        case 'recent':
          return (b.createdAt ?? '').localeCompare(a.createdAt ?? '');
        default:
          return a.name.localeCompare(b.name, 'es');
      }
    });
  }, [products, query, universeId, categoryId, status, lowOnly, promoOnly, sortKey, sold]);

  const filterKey = [query, universeId, categoryId, status, lowOnly, promoOnly, sortKey].join('|');
  const shown = shownState.key === filterKey ? shownState.count : PAGE;
  const visible = filtered.slice(0, shown);

  const activeCount = products.filter(isActive).length;
  const lowCount = products.filter((p) => isActive(p) && isLow(p)).length;
  const promoCount = products.filter(hasActiveDiscount).length;
  const isFiltered = query !== '' || universeId !== ALL || categoryId !== ALL || status !== 'all' || lowOnly || promoOnly;

  const clearFilters = () => {
    setQuery('');
    setUniverseId(ALL);
    setCategoryId(ALL);
    setStatus('all');
    setLowOnly(false);
    setPromoOnly(false);
  };

  const toggleActive = (p: Product) => updateProduct.mutate({ id: p.id, isActive: !isActive(p) });
  const remove = (p: Product) => {
    if (confirm(`¿Eliminar "${p.name}"? Esta acción no se puede deshacer.`)) deleteProduct.mutate(p.id);
  };

  const actions = (p: Product, className?: string) => (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label="Acciones del producto"
        onClick={(e) => e.stopPropagation()}
        className={cn('flex h-8 w-8 items-center justify-center rounded-full hover:bg-cream', className)}
      >
        <MoreHorizontal className="h-4 w-4" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" onClick={(e) => e.stopPropagation()}>
        <DropdownMenuItem onSelect={() => navigate(`/products/${p.id}/edit`)} className="gap-2">
          <Pencil className="h-4 w-4" /> Editar
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => navigate(`/products/new?from=${p.id}`)} className="gap-2">
          <Copy className="h-4 w-4" /> Duplicar
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => remove(p)} className="gap-2 text-destructive focus:text-destructive">
          <Trash className="h-4 w-4" /> Eliminar
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  const priceBlock = (p: Product, size: 'lg' | 'sm') =>
    hasActiveDiscount(p) ? (
      <span className="flex items-baseline gap-1.5">
        <span className={cn('font-serif font-medium text-clay', size === 'lg' ? 'text-[19px]' : 'text-base')}>
          {formatCurrency(p.discountPrice!)}
        </span>
        <span className="text-xs text-muted-foreground line-through">{formatCurrency(p.price)}</span>
      </span>
    ) : (
      <span className={cn('font-serif font-medium', size === 'lg' ? 'text-[19px]' : 'text-base')}>{formatCurrency(p.price)}</span>
    );

  const stockBadge = (p: Product) => {
    const total = stockOf(p);
    const low = isLow(p);
    const tone = total === 0 ? { fg: '#B23A2A', dot: '#B23A2A' } : low ? { fg: '#B55934', dot: '#B55934' } : { fg: '#1F352B', dot: '#8FB087' };
    return (
      <span className="flex items-center gap-1.5 whitespace-nowrap text-xs font-medium" style={{ color: tone.fg }}>
        <span className="h-[7px] w-[7px] rounded-full" style={{ background: tone.dot }} />
        {total === 0 ? 'Agotado' : `${total} uds`}
      </span>
    );
  };

  if (isLoading) {
    return (
      <div className="panel p-6">
        <div className="font-serif text-[46px] leading-none">Productos</div>
        <p className="mt-3 text-muted-foreground">Cargando productos…</p>
      </div>
    );
  }
  if (error) {
    return (
      <div className="panel p-6">
        <h3 className="font-serif text-2xl text-destructive">No pudimos cargar los productos</h3>
      </div>
    );
  }

  return (
    <div className="panel flex flex-col gap-[18px] p-4 sm:p-6">
      {/* ── Encabezado ── */}
      <div className="flex flex-wrap items-end gap-4">
        <div className="flex min-w-[240px] flex-1 flex-col gap-1.5">
          <h1 className="font-serif text-4xl font-normal leading-[1.05] tracking-tight sm:text-[46px]">Productos</h1>
          <p className="text-base text-stone-dark">
            {products.length} en el catálogo · {activeCount} activos
            {lowCount > 0 && (
              <>
                {' · '}
                <button type="button" onClick={() => setLowOnly(true)} className="font-semibold text-clay hover:underline">
                  {lowCount} con stock bajo
                </button>
              </>
            )}
          </p>
        </div>
        <label className="flex h-11 w-full items-center gap-2.5 rounded-full border border-line bg-white px-4 sm:w-[340px]">
          <Search className="h-4 w-4 flex-none text-[#8A7F72]" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar por nombre, descripción o SKU…"
            className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-[#8A7F72]"
          />
          {query && (
            <button type="button" onClick={() => setQuery('')} aria-label="Limpiar búsqueda" className="rounded-full p-1 hover:bg-cream">
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </label>
        <button
          type="button"
          onClick={() => navigate('/products/new')}
          className="flex h-11 items-center gap-2 rounded-full bg-black px-5 text-sm font-medium text-white hover:bg-forest"
        >
          <Plus className="h-4 w-4" /> Crear producto
        </button>
      </div>

      {/* ── Universos ── */}
      <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
        <button
          type="button"
          onClick={() => pickUniverse(ALL)}
          className={cn(
            'flex items-center gap-3.5 rounded-[18px] px-4 py-3.5 text-left transition-colors',
            universeId === ALL ? 'bg-black text-white' : 'bg-white hover:bg-cream',
          )}
        >
          <div className="flex-1">
            <div className={cn('text-[13px] font-medium', universeId === ALL ? 'text-[#D9D3C8]' : 'text-stone-dark')}>
              Todos los universos
            </div>
            <div className="font-serif text-[30px] leading-[1.1]">{products.length}</div>
          </div>
        </button>
        {universeStats.map((u) => {
          const active = universeId === u.id;
          return (
            <button
              key={u.id}
              type="button"
              onClick={() => pickUniverse(active ? ALL : u.id)}
              className={cn(
                'flex items-center gap-3.5 rounded-[18px] px-4 py-3.5 text-left transition-colors',
                active ? 'bg-black text-white' : 'bg-white hover:bg-cream',
              )}
            >
              <div className="flex-1">
                <div className={cn('flex items-center gap-[7px] text-[13px] font-medium', active ? 'text-[#D9D3C8]' : 'text-stone-dark')}>
                  <span className="h-2 w-2 rounded-full" style={{ background: colors.get(u.id) }} />
                  {u.name}
                </div>
                <div className="font-serif text-[30px] leading-[1.1]">{u.count}</div>
              </div>
              <div className={cn('text-right text-[13px]', active ? 'text-[#D9D3C8]' : 'text-muted-foreground')}>
                {u.categories} {u.categories === 1 ? 'categoría' : 'categorías'}
              </div>
            </button>
          );
        })}
      </div>

      {/* ── Filtros ── */}
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="flex rounded-full bg-[#ECE9E2] p-[3px]">
          {(
            [
              ['all', 'Todos'],
              ['active', 'Activos'],
              ['inactive', 'Inactivos'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setStatus(key)}
              className={cn(
                'rounded-full px-3.5 py-[7px] text-[13px] font-medium',
                status === key ? 'bg-white shadow-[0_1px_3px_rgba(48,39,32,0.12)]' : 'text-stone-dark hover:text-ink',
              )}
            >
              {label}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => setLowOnly((v) => !v)}
          aria-pressed={lowOnly}
          className={cn(
            'rounded-full border px-3.5 py-2 text-[13px] font-medium',
            lowOnly ? 'border-clay bg-clay text-white' : 'border-clay-line bg-clay-soft text-clay-ink hover:bg-[#EBCFC0]',
          )}
        >
          Stock bajo · {lowCount}
        </button>
        {promoCount > 0 && (
          <button
            type="button"
            onClick={() => setPromoOnly((v) => !v)}
            aria-pressed={promoOnly}
            className={cn(
              'rounded-full border px-3.5 py-2 text-[13px] font-medium',
              promoOnly ? 'border-forest bg-forest text-white' : 'border-sage-line bg-sage-soft text-forest hover:bg-sage',
            )}
          >
            En promoción · {promoCount}
          </button>
        )}
        <DropdownMenu>
          <DropdownMenuTrigger className={cn('pill px-3.5 text-[13px]', categoryId !== ALL && 'border-sage-line bg-sage-soft text-forest')}>
            {categoryId === ALL ? 'Categoría' : categories.find((c) => c.id === categoryId)?.name ?? 'Categoría'}
            <ChevronDown className="h-3.5 w-3.5" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="max-h-80">
            <DropdownMenuItem onSelect={() => setCategoryId(ALL)}>Todas las categorías</DropdownMenuItem>
            <DropdownMenuSeparator />
            {visibleCategories.map((c) => (
              <DropdownMenuItem key={c.id} onSelect={() => setCategoryId(c.id)}>
                {c.name}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
        <DropdownMenu>
          <DropdownMenuTrigger className="pill px-3.5 text-[13px]">
            Ordenar: {SORT_LABELS[sortKey]} <ChevronDown className="h-3.5 w-3.5" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            {(Object.keys(SORT_LABELS) as SortKey[]).map((k) => (
              <DropdownMenuItem key={k} onSelect={() => setSortKey(k)} className={cn(k === sortKey && 'font-semibold')}>
                {SORT_LABELS[k]}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
        {isFiltered && (
          <button type="button" onClick={clearFilters} className="flex items-center gap-1 rounded-full px-3 py-2 text-[13px] font-medium hover:bg-cream">
            <X className="h-3.5 w-3.5" /> Limpiar
          </button>
        )}
        <div className="flex-1" />
        <div className="flex rounded-full bg-[#ECE9E2] p-[3px]">
          {(
            [
              ['grid', LayoutGrid, 'Ver en tarjetas'],
              ['list', List, 'Ver en lista'],
            ] as const
          ).map(([key, Icon, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setView(key)}
              aria-label={label}
              aria-pressed={view === key}
              className={cn(
                'flex h-8 w-9 items-center justify-center rounded-full',
                view === key ? 'bg-white shadow-[0_1px_3px_rgba(48,39,32,0.12)]' : 'text-muted-foreground hover:text-ink',
              )}
            >
              <Icon className="h-4 w-4" />
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 && (
        <div className="rounded-2xl bg-white py-12 text-center text-sm text-muted-foreground">
          {isFiltered ? 'Ningún producto coincide con los filtros.' : 'Todavía no hay productos en el catálogo.'}
        </div>
      )}

      {/* ── Tarjetas ── */}
      {view === 'grid' && filtered.length > 0 && (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5">
          {visible.map((p, i) => {
            const active = isActive(p);
            const low = isLow(p);
            const uid = universeOf(p);
            const uName = p.universe?.name ?? universes.find((u) => u.id === uid)?.name;
            return (
              <div
                key={p.id}
                role="link"
                tabIndex={0}
                onClick={() => navigate(`/products/${p.id}/edit`)}
                onKeyDown={(e) => e.key === 'Enter' && navigate(`/products/${p.id}/edit`)}
                className={cn(
                  'group flex cursor-pointer flex-col gap-2.5 rounded-[20px] border bg-white p-2.5 transition-shadow hover:shadow-[0_10px_24px_-12px_rgba(48,39,32,0.35)]',
                  low && active ? 'border-clay-line' : 'border-transparent',
                  !active && 'opacity-60 hover:opacity-100',
                )}
              >
                <div className="relative aspect-[4/3.6] overflow-hidden rounded-[14px] sm:aspect-auto sm:h-[180px]">
                  {p.images?.[0] ? (
                    <img src={p.images[0]} alt="" loading="lazy" className="h-full w-full object-cover" />
                  ) : (
                    <div className="h-full w-full" style={{ background: HATCH[i % HATCH.length] }} />
                  )}
                  {uName && (
                    <span className="absolute left-2.5 top-2.5 flex items-center gap-1.5 rounded-full bg-white/90 px-2.5 py-1 text-xs font-medium text-ink backdrop-blur-sm">
                      <span className="h-1.5 w-1.5 rounded-full" style={{ background: colors.get(uid || '') || '#B09A6A' }} />
                      {uName}
                    </span>
                  )}
                  <span className="absolute right-2.5 top-2.5">
                    <Toggle on={active} disabled={updateProduct.isPending} onClick={() => toggleActive(p)} label={`Activar ${p.name}`} />
                  </span>
                  {!active ? (
                    <span className="absolute bottom-2.5 left-2.5 rounded-full bg-sand-ink px-2.5 py-[5px] text-xs font-medium text-white">
                      Inactivo
                    </span>
                  ) : low ? (
                    <span className="absolute bottom-2.5 left-2.5 flex items-center gap-1.5 rounded-full bg-clay px-2.5 py-[5px] text-xs font-medium text-white">
                      <AlertTriangle className="h-3 w-3" />
                      {lowStockOf(p) === 0 ? 'Sin stock' : `Quedan ${lowStockOf(p)}`}
                      {p.variants && p.variants.length > 0 ? ' en una variante' : ''}
                    </span>
                  ) : null}
                  <span className="absolute bottom-2 right-2 rounded-full bg-white/90 opacity-100 transition-opacity sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
                    {actions(p)}
                  </span>
                </div>
                <div className="flex min-h-[58px] flex-col gap-[3px] px-1">
                  <div className="line-clamp-2 text-sm font-medium leading-[1.35]">{p.name}</div>
                  <div className="truncate text-xs text-muted-foreground">
                    {p.category?.name ?? 'Sin categoría'}
                    {p.variants && p.variants.length > 0 ? ` · ${p.variants.length} variantes` : ''}
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2 border-t border-[#F0ECE3] px-1 pb-0.5 pt-2">
                  {priceBlock(p, 'lg')}
                  {stockBadge(p)}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ── Lista ── */}
      {view === 'list' && filtered.length > 0 && (
        <div className="-mx-1 overflow-x-auto px-1">
          <div className="flex min-w-[760px] flex-col gap-1.5">
            <div className="grid grid-cols-[56px_minmax(0,2.4fr)_minmax(0,1fr)_140px_110px_60px_40px] items-center gap-3 px-3.5 text-xs font-medium uppercase tracking-[0.05em] text-muted-foreground">
              <span />
              <span>Producto</span>
              <span>Categoría</span>
              <span>Precio</span>
              <span>Stock</span>
              <span>Activo</span>
              <span />
            </div>
            {visible.map((p, i) => (
              <div
                key={p.id}
                role="link"
                tabIndex={0}
                onClick={() => navigate(`/products/${p.id}/edit`)}
                onKeyDown={(e) => e.key === 'Enter' && navigate(`/products/${p.id}/edit`)}
                className={cn(
                  'grid cursor-pointer grid-cols-[56px_minmax(0,2.4fr)_minmax(0,1fr)_140px_110px_60px_40px] items-center gap-3 rounded-2xl border border-transparent bg-white px-3.5 py-2 hover:border-line',
                  !isActive(p) && 'opacity-60',
                )}
              >
                {p.images?.[0] ? (
                  <img src={p.images[0]} alt="" loading="lazy" className="h-11 w-11 rounded-xl object-cover" />
                ) : (
                  <span className="h-11 w-11 rounded-xl" style={{ background: HATCH[i % HATCH.length] }} />
                )}
                <div className="min-w-0">
                  <div className="truncate text-sm font-medium">{p.name}</div>
                  <div className="truncate text-xs text-muted-foreground">
                    {p.universe?.name ?? '—'}
                    {p.variants && p.variants.length > 0 ? ` · ${p.variants.length} variantes` : ''}
                  </div>
                </div>
                <span className="truncate text-[13px] text-stone-dark">{p.category?.name ?? '—'}</span>
                {priceBlock(p, 'sm')}
                {stockBadge(p)}
                <Toggle on={isActive(p)} disabled={updateProduct.isPending} onClick={() => toggleActive(p)} label={`Activar ${p.name}`} />
                {actions(p)}
              </div>
            ))}
          </div>
        </div>
      )}

      {filtered.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 px-1 pt-1">
          <span className="text-sm text-muted-foreground">
            Mostrando {visible.length} de {filtered.length}
          </span>
          {visible.length < filtered.length && (
            <button
              type="button"
              onClick={() => setShownState({ key: filterKey, count: shown + PAGE })}
              className="pill px-[18px] py-2.5"
            >
              Cargar más
            </button>
          )}
        </div>
      )}
    </div>
  );
}
