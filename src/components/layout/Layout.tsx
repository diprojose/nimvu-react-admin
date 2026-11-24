import { useEffect } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { Sidebar } from './Sidebar';
import { TopNav } from './TopNav';
import { primaryNav, railItems, settingsItems } from './nav-items';

/** Títulos de subrutas que no están en la navegación. */
const EXTRA_TITLES: [RegExp, string][] = [
  [/^\/orders\/new/, 'Nueva orden'],
  [/^\/products\/new/, 'Nuevo producto'],
  [/^\/products\/[^/]+\/edit/, 'Editar producto'],
];

/**
 * Título de la pestaña. Empieza por "Admin" para distinguirla de la tienda
 * aunque el navegador la muestre cortada.
 */
function pageTitle(pathname: string): string {
  const extra = EXTRA_TITLES.find(([re]) => re.test(pathname))?.[1];
  const nav = [...primaryNav, ...railItems, ...settingsItems].find((i) =>
    i.href === '/' ? pathname === '/' : pathname === i.href || pathname.startsWith(`${i.href}/`),
  );
  const section = extra ?? nav?.label;
  return section ? `Admin · ${section}` : 'Admin · Nimvu';
}

/**
 * Páginas que ya siguen el diseño nuevo y arman sus propios paneles.
 * Las demás se muestran dentro de un panel genérico mientras se migran.
 */
const BARE_PATHS = ['/', '/orders', '/products', '/checkout-leads', '/accounting'];
/** Subrutas que también arman sus propios paneles (editores de producto y de orden). */
const BARE_PREFIXES = ['/products/', '/orders/'];

export function Layout() {
  const { pathname } = useLocation();
  const bare = BARE_PATHS.includes(pathname) || BARE_PREFIXES.some((p) => pathname.startsWith(p));

  useEffect(() => {
    document.title = pageTitle(pathname);
  }, [pathname]);

  return (
    <div className="min-h-screen bg-frame p-2 sm:p-4">
      <div className="grid gap-4 md:grid-cols-[64px_minmax(0,1fr)]">
        <Sidebar />
        <div className="flex min-w-0 flex-col gap-4">
          <TopNav />
          <main className="min-w-0">
            {bare ? (
              <Outlet />
            ) : (
              <div className="panel p-4 sm:p-6">
                <Outlet />
              </div>
            )}
          </main>
        </div>
      </div>
    </div>
  );
}
