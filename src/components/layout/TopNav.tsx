import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Bell, LogOut, Plus, Search, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAuth } from '@/hooks/useAuth';
import { useOrders } from '@/hooks/useOrders';
import { useCheckoutLeads } from '@/hooks/useCheckoutLeads';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { primaryNav, railItems, settingsItems } from './nav-items';

const circle =
  'flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-full transition-colors';

/** Búsqueda rápida de órdenes: se despliega en la barra y abre Órdenes filtrado. */
function QuickSearch() {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const navigate = useNavigate();
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        title="Buscar órdenes"
        aria-label="Buscar órdenes"
        className={cn(circle, 'border border-line hover:bg-white')}
      >
        <Search className="h-4 w-4" strokeWidth={1.9} />
      </button>
    );
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const term = q.trim();
        navigate(term ? `/orders?q=${encodeURIComponent(term)}` : '/orders');
        setOpen(false);
        setQ('');
      }}
      className="flex h-[42px] shrink-0 items-center gap-2 rounded-full border border-line bg-white pl-3.5 pr-1.5"
    >
      <Search className="h-4 w-4 text-muted-foreground" strokeWidth={1.9} />
      <input
        ref={inputRef}
        value={q}
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}
        placeholder="Nombre, teléfono o #orden…"
        className="w-44 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
      />
      <button
        type="button"
        onClick={() => setOpen(false)}
        aria-label="Cerrar búsqueda"
        className="flex h-7 w-7 items-center justify-center rounded-full hover:bg-cream"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </form>
  );
}

/** Campana: lo que necesita atención (pagos por confirmar y carritos sin contactar). */
function Notifications() {
  const navigate = useNavigate();
  const { data: orders = [] } = useOrders();
  const { data: leads = [] } = useCheckoutLeads();
  const pending = orders.filter((o) => o.status === 'PENDING').length;
  const uncontacted = leads.filter((l) => l.status === 'OPEN').length;
  const total = pending + uncontacted;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label="Avisos"
        className={cn(circle, 'relative bg-white shadow-[0_2px_6px_rgba(48,39,32,0.08)] hover:bg-paper')}
      >
        <Bell className="h-[17px] w-[17px]" strokeWidth={1.8} />
        {total > 0 && (
          <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-clay ring-2 ring-white" />
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuLabel className="text-xs font-medium text-muted-foreground">Por atender</DropdownMenuLabel>
        <DropdownMenuItem onSelect={() => navigate('/orders?status=PENDING')} className="justify-between">
          Pagos por confirmar
          <span className="rounded-full bg-clay-soft px-2 py-0.5 text-xs font-medium text-clay-ink">{pending}</span>
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => navigate('/checkout-leads')} className="justify-between">
          Carritos sin contactar
          <span className="rounded-full bg-clay-soft px-2 py-0.5 text-xs font-medium text-clay-ink">{uncontacted}</span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function TopNav() {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, logout } = useAuth();

  const isActive = (href: string) =>
    href === '/' ? location.pathname === '/' : location.pathname === href || location.pathname.startsWith(`${href}/`);

  const initial = (user?.name || user?.email || 'N').trim()[0]?.toUpperCase() || 'N';

  return (
    <header className="panel flex items-center gap-2 px-3.5 py-3">
      <Link to="/" className="mr-1 md:hidden">
        <img src="/isologo.png" alt="Nimvu" className="h-8 w-8" />
      </Link>
      <nav className="-my-1 flex min-w-0 items-center gap-2 overflow-x-auto py-1 [scrollbar-width:none]">
        {primaryNav.map((item) => {
          const Icon = item.icon;
          const active = isActive(item.href);
          return (
            <Link
              key={item.href}
              to={item.href}
              className={cn(
                'flex shrink-0 items-center gap-2 rounded-full px-[18px] py-2.5 text-[15px] font-medium transition-colors',
                active
                  ? 'bg-white shadow-[0_2px_8px_rgba(48,39,32,0.1)]'
                  : 'border border-line hover:bg-white',
              )}
            >
              <Icon className="h-4 w-4" strokeWidth={1.8} />
              {item.label}
            </Link>
          );
        })}
        <QuickSearch />
      </nav>
      <div className="flex-1" />
      <Link
        to="/orders/new"
        className="hidden shrink-0 items-center gap-2 rounded-full bg-black px-[18px] py-2.5 text-[15px] font-medium text-white transition-colors hover:bg-forest sm:flex"
      >
        <Plus className="h-[15px] w-[15px]" strokeWidth={2.2} />
        Nueva orden
      </Link>
      <Notifications />
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label="Cuenta"
          className={cn(circle, 'bg-clay font-serif text-[17px] font-medium text-white hover:bg-clay-ink')}
        >
          {initial}
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          {user?.email && (
            <DropdownMenuLabel className="truncate text-xs font-normal text-muted-foreground">{user.email}</DropdownMenuLabel>
          )}
          {/* En móvil el riel no se ve: sus secciones viven aquí. */}
          <div className="md:hidden">
            {[...railItems, ...settingsItems].map((item) => {
              const Icon = item.icon;
              return (
                <DropdownMenuItem key={item.href} onSelect={() => navigate(item.href)} className="gap-2">
                  <Icon className="h-4 w-4" />
                  {item.label}
                </DropdownMenuItem>
              );
            })}
            <DropdownMenuSeparator />
          </div>
          <DropdownMenuItem
            onSelect={() => {
              logout();
              navigate('/login');
            }}
            className="gap-2 text-destructive focus:text-destructive"
          >
            <LogOut className="h-4 w-4" />
            Cerrar sesión
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </header>
  );
}
