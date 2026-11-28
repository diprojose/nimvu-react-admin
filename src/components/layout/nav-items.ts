import {
  Calculator,
  Globe,
  Image as ImageIcon,
  LayoutDashboard,
  Palette,
  Layers,
  Package,
  ShoppingBag,
  ShoppingCart,
  Star,
  Tags,
  TicketPercent,
  Truck,
  Users,
  Wallet,
} from 'lucide-react';

/** Secciones del día a día: píldoras de la barra superior. */
export const primaryNav = [
  { href: '/', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/orders', label: 'Órdenes', icon: ShoppingCart },
  { href: '/products', label: 'Productos', icon: Package },
  { href: '/checkout-leads', label: 'Carritos', icon: ShoppingBag },
  { href: '/accounting', label: 'Contabilidad', icon: Wallet },
];

/** Catálogo y herramientas: riel de íconos a la izquierda. */
export const railItems = [
  { href: '/universes', label: 'Universos', icon: Globe },
  { href: '/collections', label: 'Colecciones', icon: Layers },
  { href: '/categories', label: 'Categorías', icon: Tags },
  { href: '/filament-colors', label: 'Colores de filamento', icon: Palette },
  { href: '/price-calculator', label: 'Calculadora de precios', icon: Calculator },
  { href: '/reviews', label: 'Reseñas', icon: Star },
];

/** Lo que queda en el menú de ajustes del riel. */
export const settingsItems = [
  { href: '/banners', label: 'Banners', icon: ImageIcon },
  { href: '/discounts', label: 'Descuentos', icon: TicketPercent },
  { href: '/shipping', label: 'Tarifas de envío', icon: Truck },
  { href: '/users', label: 'Usuarios', icon: Users },
];
