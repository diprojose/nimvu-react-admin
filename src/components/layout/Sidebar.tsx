import { Link, useLocation, useNavigate } from 'react-router-dom';
import { LogOut, SlidersHorizontal } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAuth } from '@/hooks/useAuth';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { railItems, settingsItems } from './nav-items';

const iconBtn =
  'flex h-[42px] w-[42px] items-center justify-center rounded-full bg-white shadow-[0_2px_6px_rgba(48,39,32,0.08)] transition-colors hover:bg-sage-soft hover:text-forest';

export function Sidebar() {
  const location = useLocation();
  const navigate = useNavigate();
  const logout = useAuth((state) => state.logout);

  const isActive = (href: string) => location.pathname === href || location.pathname.startsWith(`${href}/`);
  const settingsActive = settingsItems.some((i) => isActive(i.href));

  return (
    <aside className="panel sticky top-4 hidden h-[calc(100vh-2rem)] flex-col items-center gap-3 py-4 md:flex">
      <Link to="/" title="Dashboard" className="mb-1">
        <img src="/isologo.png" alt="Nimvu" className="h-9 w-9" />
      </Link>
      <div className="flex-1" />
      {railItems.map((item) => {
        const Icon = item.icon;
        const active = isActive(item.href);
        return (
          <Link
            key={item.href}
            to={item.href}
            title={item.label}
            aria-label={item.label}
            className={cn(iconBtn, active && 'bg-sage-soft text-forest shadow-[0_2px_6px_rgba(31,53,43,0.15)]')}
          >
            <Icon className="h-[18px] w-[18px]" strokeWidth={1.8} />
          </Link>
        );
      })}
      <div className="flex-1" />
      <DropdownMenu>
        <DropdownMenuTrigger
          title="Más ajustes"
          aria-label="Más ajustes"
          className={cn(iconBtn, settingsActive && 'bg-sage-soft text-forest')}
        >
          <SlidersHorizontal className="h-[18px] w-[18px]" strokeWidth={1.8} />
        </DropdownMenuTrigger>
        <DropdownMenuContent side="right" align="end" className="w-56">
          <DropdownMenuLabel className="text-xs font-medium text-muted-foreground">Ajustes de la tienda</DropdownMenuLabel>
          {settingsItems.map((item) => {
            const Icon = item.icon;
            return (
              <DropdownMenuItem key={item.href} onSelect={() => navigate(item.href)} className="gap-2">
                <Icon className="h-4 w-4" />
                {item.label}
              </DropdownMenuItem>
            );
          })}
          <DropdownMenuSeparator />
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
    </aside>
  );
}
