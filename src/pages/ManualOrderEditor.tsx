declare global { interface Window { dataLayer: unknown[] } }

import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AxiosError } from 'axios';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useCreateManualOrder, type ManualOrderItem } from '@/hooks/useOrders';
import { useProducts } from '@/hooks/useProducts';
import {
  Banknote,
  Check,
  CheckCircle2,
  ChevronRight,
  Circle,
  CreditCard,
  MessageCircle,
  Minus,
  Plus,
  Search,
  ShoppingBag,
  Store,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { avatarBg, initials } from '@/lib/order-status';
import { cn } from '@/lib/utils';
import { useCustomerSearch, type CustomerMatch } from '@/hooks/useUsers';
import { useCheckoutLead } from '@/hooks/useCheckoutLeads';
import { leadDisplayName } from '@/lib/checkout-leads';
import { canonicalizeLocation, citiesOf, departments } from '@/lib/colombia';
import type { Product, Variant } from '@/types';

const formatCurrency = (n: number) =>
  new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', minimumFractionDigits: 0 }).format(n);

interface LineItem extends ManualOrderItem {
  _key: number;
  productName: string;
  variantName?: string;
}

export default function ManualOrderEditor() {
  const navigate = useNavigate();
  const createManualOrder = useCreateManualOrder();
  const { data: products = [] } = useProducts();

  // Conversión de un carrito abandonado: se llega desde la lista de leads con
  // ?leadId=. Sin el parámetro esta pantalla se comporta como siempre.
  const [searchParams] = useSearchParams();
  const leadId = searchParams.get('leadId') ?? undefined;
  const { data: lead, isLoading: loadingLead } = useCheckoutLead(leadId);

  // Cliente
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');

  // Buscador de clientes existentes. La consulta espera a que se deje de
  // escribir para no disparar una petición por tecla.
  const [customerQuery, setCustomerQuery] = useState('');
  const [debouncedCustomerQuery, setDebouncedCustomerQuery] = useState('');
  const [showCustomerResults, setShowCustomerResults] = useState(false);
  const [selectedCustomer, setSelectedCustomer] = useState<CustomerMatch | null>(null);
  useEffect(() => {
    const t = setTimeout(() => setDebouncedCustomerQuery(customerQuery), 300);
    return () => clearTimeout(t);
  }, [customerQuery]);
  const { data: customerMatches = [], isFetching: searchingCustomers } =
    useCustomerSearch(debouncedCustomerQuery);

  // Dirección
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [state, setState] = useState('');
  // Lo que traía una dirección precargada cuando no se pudo casar con la lista:
  // se muestra para no perder el dato y que se elija el equivalente a mano.
  const [unmatchedLocation, setUnmatchedLocation] = useState<{ state?: string; city?: string }>({});

  const cityOptions = citiesOf(state);

  const handleStateChange = (value: string) => {
    // Cambiar de departamento invalida la ciudad: son listas dependientes.
    setState(value);
    setCity('');
    setUnmatchedLocation({});
  };

  // Items
  const [lineItems, setLineItems] = useState<LineItem[]>([]);
  const [productSearch, setProductSearch] = useState('');

  // Pago
  const [paymentMethod, setPaymentMethod] = useState<'WHATSAPP' | 'CASH_ON_DELIVERY' | 'WOMPI' | 'MERCADO_LIBRE'>('WHATSAPP');
  const [shippingCost, setShippingCost] = useState(0);
  const [discount, setDiscount] = useState(0);
  const [discountMode, setDiscountMode] = useState<'amount' | 'percent'>('amount');
  const [notes, setNotes] = useState('');

  const [error, setError] = useState<string | null>(null);
  let keyCounter = 0;

  // Solo se precarga una vez. Sin esta guarda, cualquier refetch de react-query
  // (volver a la pestaña, por ejemplo) le borraría a quien esté editando lo que
  // llevaba escrito y lo reemplazaría por el carrito original.
  const prefilled = useRef(false);

  useEffect(() => {
    if (!lead || prefilled.current) return;
    prefilled.current = true;

    const addr = lead.shippingAddress;

    setCustomerName(leadDisplayName(lead));
    setCustomerPhone(lead.phone || addr?.phone || '');
    // El correo es lo que cierra el ciclo: el backend detecta la conversión
    // cruzando el email de la orden contra el del lead, así que si se borra,
    // el lead se queda para siempre en la lista de pendientes.
    setCustomerEmail(lead.email);

    setAddress(addr?.address_1 || addr?.street || '');

    // La dirección del lead la escribió el cliente en la tienda, así que suele
    // venir con los nombres del catálogo, pero puede traer variantes ("bogota
    // d.c."). Se canoniza para que los selects la reconozcan.
    const rawState = addr?.province || addr?.state || '';
    const rawCity = addr?.city || '';
    const canonical = canonicalizeLocation(rawState, rawCity);
    setState(canonical.department ?? '');
    setCity(canonical.city ?? '');
    setUnmatchedLocation({
      state: canonical.department ? undefined : rawState || undefined,
      city: canonical.city ? undefined : rawCity || undefined,
    });

    setLineItems(
      lead.items.map((item, i) => ({
        _key: Date.now() + i,
        productId: item.productId,
        variantId: item.variantId,
        quantity: item.quantity,
        // Precio del carrito, no el actual: es el que el cliente vio y el que
        // se le prometió. Si el catálogo cambió, se avisa en la línea.
        price: item.price,
        productName: item.name,
        variantName: item.variantName,
      })),
    );

    // El envío es justo lo que se va a negociar, así que se precarga la tarifa
    // vigente de su zona para que solo haya que bajarla a lo acordado.
    setShippingCost(lead.shippingCost ?? 0);
  }, [lead]);

  const selectCustomer = (c: CustomerMatch) => {
    setSelectedCustomer(c);
    setCustomerName(c.name);
    setCustomerPhone(c.phone);
    setCustomerEmail(c.email ?? '');
    setAddress(c.address);

    // Igual que con los carritos: la dirección guardada puede venir escrita a
    // mano ("bogota"), así que se canoniza para que los selects la reconozcan.
    const canonical = canonicalizeLocation(c.state, c.city);
    setState(canonical.department ?? '');
    setCity(canonical.city ?? '');
    setUnmatchedLocation({
      state: canonical.department ? undefined : c.state || undefined,
      city: canonical.city ? undefined : c.city || undefined,
    });

    setCustomerQuery('');
    setShowCustomerResults(false);
  };

  const handleEmailChange = (value: string) => {
    setCustomerEmail(value);
    // Otro correo es otra cuenta: la orden ya no se liga al cliente elegido,
    // sino al que corresponda a ese correo.
    if (selectedCustomer) setSelectedCustomer(null);
  };

  const filteredProducts = products.filter((p) =>
    p.name.toLowerCase().includes(productSearch.toLowerCase())
  );

  // Comodín para lo que no está en el catálogo ("Otro"). Cada línea lleva el
  // nombre de lo que se vendió, que es lo que ve el cliente en su correo.
  const madeToOrderProduct = products.find((p) => p.isMadeToOrder);
  const isMadeToOrder = (productId: string) => products.find((p) => p.id === productId)?.isMadeToOrder ?? false;

  const addProduct = (product: Product, variant?: Variant) => {
    const price = variant?.price ?? product.price;
    setLineItems((prev) => [
      ...prev,
      {
        _key: Date.now() + keyCounter++,
        productId: product.id,
        variantId: variant?.id,
        quantity: 1,
        // Lo hecho a medida no tiene precio de catálogo: se escribe el acordado.
        price: product.isMadeToOrder ? 0 : price,
        productName: product.name,
        variantName: variant?.name,
        ...(product.isMadeToOrder ? { customName: '' } : {}),
      },
    ]);
    // La búsqueda queda abierta para poder sumar varias variantes seguidas.
  };

  const updateItem = (key: number, field: 'quantity' | 'price', value: number) => {
    setLineItems((prev) =>
      prev.map((item) => (item._key === key ? { ...item, [field]: value } : item))
    );
  };

  const updateCustomName = (key: number, value: string) => {
    setLineItems((prev) => prev.map((item) => (item._key === key ? { ...item, customName: value } : item)));
  };

  const removeItem = (key: number) => {
    setLineItems((prev) => prev.filter((item) => item._key !== key));
  };

  /**
   * Contrasta la línea contra el catálogo de hoy. Solo importa al convertir un
   * carrito abandonado: ahí el precio viene congelado del día de la captura y
   * el producto pudo haber cambiado de precio o haber salido del catálogo.
   *
   * Devuelve null cuando todo coincide, que es el caso normal y no merece ruido
   * en pantalla.
   */
  const lineWarning = (item: LineItem): string | null => {
    const product = products.find((p) => p.id === item.productId);
    // Lo hecho a medida siempre lleva un precio negociado.
    if (product?.isMadeToOrder) return null;
    // Desapareció del catálogo (borrado o desactivado). Callarlo llevaría a
    // venderle al cliente algo que ya no se puede despachar.
    if (!product) return 'ya no está en el catálogo';

    const variant = item.variantId
      ? product.variants?.find((v) => v.id === item.variantId)
      : undefined;
    if (item.variantId && !variant) return 'esa variante ya no existe';

    const current = variant?.price ?? product.price;
    if (current === item.price) return null;

    return `hoy en catálogo: ${formatCurrency(current)}`;
  };

  /** Precio de catálogo de un producto o de una de sus variantes. */
  const catalogPrice = (productId: string, variantId?: string) => {
    const product = products.find((p) => p.id === productId);
    if (!product) return undefined;
    const variant = variantId ? product.variants?.find((v) => v.id === variantId) : undefined;
    return variant?.price ?? product.price;
  };

  /**
   * Cambia la variante de una línea. El precio sigue al de la nueva variante
   * solo si la línea tenía el de catálogo; si ya se había negociado otro (o
   * viene congelado de un carrito), se respeta.
   */
  const changeVariant = (key: number, variantId: string) => {
    setLineItems((prev) =>
      prev.map((item) => {
        if (item._key !== key) return item;
        const product = products.find((p) => p.id === item.productId);
        const variant = product?.variants?.find((v) => v.id === variantId);
        const wasCatalog = item.price === catalogPrice(item.productId, item.variantId);
        return {
          ...item,
          variantId: variant?.id,
          variantName: variant?.name,
          price: wasCatalog ? (catalogPrice(item.productId, variant?.id) ?? item.price) : item.price,
        };
      }),
    );
  };

  const subtotal = lineItems.reduce((acc, item) => acc + item.price * item.quantity, 0);
  const units = lineItems.reduce((acc, item) => acc + item.quantity, 0);
  const preDiscountTotal = subtotal + shippingCost;
  // El descuento en % se calcula sobre los productos, no sobre el envío.
  const discountAmount = discountMode === 'percent' ? Math.round((subtotal * Math.min(discount, 100)) / 100) : discount;
  // Clamp so the discount can never push the total below zero, even if items
  // are removed after a discount was entered.
  const effectiveDiscount = Math.min(Math.max(0, discountAmount), preDiscountTotal);
  const total = preDiscountTotal - effectiveDiscount;

  const handleSubmit = async () => {
    setError(null);

    if (!customerName.trim() || !customerPhone.trim()) {
      setError('El nombre y teléfono del cliente son obligatorios.');
      return;
    }
    if (!address.trim() || !city.trim() || !state.trim()) {
      setError('La dirección, ciudad y departamento son obligatorios.');
      return;
    }
    if (lineItems.length === 0) {
      setError('Agrega al menos un producto a la orden.');
      return;
    }
    if (lineItems.some((item) => isMadeToOrder(item.productId) && !item.customName?.trim())) {
      setError('Escribe el nombre de cada producto a medida: es lo que verá el cliente.');
      return;
    }
    if (lineItems.some((item) => isMadeToOrder(item.productId) && item.price <= 0)) {
      setError('Pon el precio acordado de cada producto a medida.');
      return;
    }

    try {
      const order = await createManualOrder.mutateAsync({
        userId: selectedCustomer?.id,
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        customerEmail: customerEmail.trim() || undefined,
        address: address.trim(),
        city: city.trim(),
        state: state.trim(),
        items: lineItems.map(({ productId, variantId, quantity, price, customName }) => ({
          productId, variantId, quantity, price,
          ...(isMadeToOrder(productId) ? { customName: customName?.trim() } : {}),
        })),
        paymentMethod,
        shippingCost,
        discount: effectiveDiscount,
        notes: notes.trim() || undefined,
      });

      // Hash user data for Meta (SHA-256)
      const encoder = new TextEncoder();
      const hashStr = async (str: string) => {
        const buf = await crypto.subtle.digest('SHA-256', encoder.encode(str.trim().toLowerCase()));
        return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
      };

      const phone = customerPhone.trim().replace(/\D/g, '');
      const email = customerEmail.trim().toLowerCase();
      const hashedPhone = phone ? await hashStr(phone) : undefined;
      const hashedEmail = email ? await hashStr(email) : undefined;

      // Fire purchase event to GTM → Meta Pixel
      window.dataLayer = window.dataLayer || [];
      window.dataLayer.push({
        event: 'custom_purchase',
        action_source: 'system_generated',
        user_data: {
          ...(hashedEmail && { em: hashedEmail }),
          ...(hashedPhone && { ph: hashedPhone }),
        },
        ecommerce: {
          transaction_id: order.id,
          currency: 'COP',
          value: total,
          items: lineItems.map((item) => ({
            item_id: item.productId,
            item_name: item.customName?.trim() || item.productName,
            price: item.price,
            quantity: item.quantity,
          })),
        },
      });

      navigate('/orders');
    } catch (e: unknown) {
      const data = e instanceof AxiosError ? (e.response?.data as { message?: string | string[] } | undefined) : undefined;
      const msg = data?.message;
      setError(Array.isArray(msg) ? msg.join(', ') : (msg || 'Error al crear la orden.'));
    }
  };

  const PAYMENT_OPTIONS: { key: typeof paymentMethod; label: string; icon: typeof MessageCircle }[] = [
    { key: 'WHATSAPP', label: 'WhatsApp', icon: MessageCircle },
    { key: 'WOMPI', label: 'Wompi', icon: CreditCard },
    { key: 'CASH_ON_DELIVERY', label: 'Contra entrega', icon: Banknote },
    { key: 'MERCADO_LIBRE', label: 'Mercado Libre', icon: Store },
  ];
  const paymentLabel = PAYMENT_OPTIONS.find((p) => p.key === paymentMethod)?.label ?? paymentMethod;

  const checklist = [
    { label: 'Cliente', ok: !!customerName.trim() && !!customerPhone.trim() },
    { label: 'Dirección', ok: !!address.trim() && !!city.trim() && !!state.trim() },
    { label: 'Productos', ok: lineItems.length > 0 },
    { label: 'Pago', ok: !!paymentMethod },
  ];

  const searchResults = productSearch.trim() ? filteredProducts.slice(0, 8) : [];
  const title = leadId ? 'Cerrar carrito abandonado' : 'Nueva orden manual';

  const fieldLabel = 'mb-1.5 block text-[13px] font-medium text-stone-dark';
  const required = <span className="text-clay">*</span>;
  const optional = (text = '(opcional)') => <span className="font-normal text-[#8A7F72]">{text}</span>;

  const step = (n: number, label: string, extra?: React.ReactNode) => (
    <div className="flex items-center gap-3">
      <span className="flex h-[30px] w-[30px] flex-none items-center justify-center rounded-full bg-forest font-serif text-[15px] font-medium text-white">
        {n}
      </span>
      <span className="flex-1 font-serif text-2xl">{label}</span>
      {extra}
    </div>
  );

  const thumbOf = (productId: string, variantId?: string) => {
    const product = products.find((p) => p.id === productId);
    const variant = variantId ? product?.variants?.find((v) => v.id === variantId) : undefined;
    return variant?.images?.[0] || product?.images?.[0];
  };

  return (
    <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_420px]">
      {/* ── Formulario ── */}
      <div className="panel flex flex-col gap-4 p-4 sm:p-6">
        <div className="flex flex-col gap-1.5 pb-1">
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Link to="/orders" className="hover:text-ink">
              Órdenes
            </Link>
            <ChevronRight className="h-3.5 w-3.5" />
            <span className="truncate text-ink">{title}</span>
          </div>
          <h1 className="font-serif text-4xl font-normal leading-[1.05] tracking-tight sm:text-[46px]">{title}</h1>
        </div>

        {loadingLead && (
          <div className="rounded-2xl bg-white p-3 text-sm text-muted-foreground">Cargando el carrito abandonado...</div>
        )}

        {lead && (
          <div className="flex items-start gap-2.5 rounded-2xl border border-sand-line bg-sand p-3.5 text-sm text-sand-ink">
            <ShoppingBag className="mt-0.5 h-4 w-4 shrink-0" />
            <div className="space-y-1">
              <p className="font-medium">Carrito abandonado de {leadDisplayName(lead) || lead.email}</p>
              {lead.freeShippingGap !== null && (
                <p>
                  Agregando {formatCurrency(lead.freeShippingGap)} más, el envío le sale gratis: puede salir más barato que
                  bajarle el envío.
                </p>
              )}
              {/* Si ya compró, crear otra orden duplica la venta y descuenta
                  el stock dos veces. Es el error que no se puede deshacer
                  solo, asi que se avisa antes y no despues. */}
              {lead.converted && (
                <p className="font-medium text-destructive">
                  Ojo: este cliente ya tiene una orden posterior al carrito. Revisa antes de crear otra.
                </p>
              )}
            </div>
          </div>
        )}

        {/* ── 1. Cliente ── */}
        <section className="flex flex-col gap-3.5 rounded-[20px] bg-white p-5">
          {step(
            1,
            'Cliente',
            selectedCustomer && (
              <span className="flex items-center gap-1.5 rounded-full bg-sage-soft px-2.5 py-[5px] text-xs font-medium text-forest">
                <UserCheck className="h-3.5 w-3.5" /> Cliente existente
              </span>
            ),
          )}

          {/* Al convertir un carrito el cliente ya viene dado, y cambiarlo
              rompería el cruce por correo que marca el lead como convertido. */}
          {!leadId && (
            <div className="relative">
              <label className="flex h-11 items-center gap-2.5 rounded-xl border border-line bg-paper px-3.5 focus-within:border-forest focus-within:bg-white focus-within:shadow-[0_0_0_3px_#DFE9DB]">
                <Search className="h-4 w-4 flex-none text-[#8A7F72]" />
                <input
                  className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-[#8A7F72]"
                  placeholder="Buscar cliente existente por nombre, teléfono o correo…"
                  value={customerQuery}
                  onChange={(e) => {
                    setCustomerQuery(e.target.value);
                    setShowCustomerResults(true);
                  }}
                  onFocus={() => setShowCustomerResults(true)}
                  onBlur={() => setShowCustomerResults(false)}
                />
              </label>

              {showCustomerResults && customerQuery.trim().length >= 2 && (
                <div className="absolute z-50 mt-1.5 max-h-72 w-full overflow-y-auto rounded-2xl border border-line bg-white p-1.5 shadow-[0_24px_60px_-18px_rgba(31,30,26,0.38)]">
                  {customerMatches.length === 0 ? (
                    <p className="p-3 text-sm text-muted-foreground">
                      {searchingCustomers || customerQuery !== debouncedCustomerQuery ? 'Buscando...' : 'Sin resultados'}
                    </p>
                  ) : (
                    customerMatches.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        // mouseDown y no click: el blur del input cierra la
                        // lista antes de que el click alcance a llegar.
                        onMouseDown={(e) => {
                          e.preventDefault();
                          selectCustomer(c);
                        }}
                        className="flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left text-sm hover:bg-cream"
                      >
                        <span
                          className="flex h-9 w-9 flex-none items-center justify-center rounded-full font-serif text-sm font-medium"
                          style={{ background: avatarBg(c.name || c.phone) }}
                        >
                          {initials(c.name || '?')}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center justify-between gap-2">
                            <span className="truncate font-medium">{c.name || 'Sin nombre'}</span>
                            <span className="shrink-0 text-xs text-muted-foreground">
                              {c.ordersCount} {c.ordersCount === 1 ? 'orden' : 'órdenes'}
                            </span>
                          </span>
                          <span className="block truncate text-xs text-muted-foreground">
                            {[c.phone, c.email, [c.city, c.state].filter(Boolean).join(', ')].filter(Boolean).join(' · ')}
                          </span>
                        </span>
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>
          )}

          {selectedCustomer && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-sage-line bg-[#F3F7F1] px-3 py-2 text-sm">
              <span className="flex min-w-0 items-center gap-2 text-forest">
                <UserCheck className="h-4 w-4 shrink-0" />
                <span className="truncate">
                  Ligada a <strong>{selectedCustomer.name || selectedCustomer.phone}</strong> ({selectedCustomer.ordersCount}{' '}
                  {selectedCustomer.ordersCount === 1 ? 'orden' : 'órdenes'})
                </span>
              </span>
              <button
                type="button"
                onClick={() => setSelectedCustomer(null)}
                className="rounded-full p-1 text-forest hover:bg-sage-soft"
                title="Desvincular (los datos escritos se conservan)"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          <div className="grid gap-2.5 sm:grid-cols-3">
            <label>
              <span className={fieldLabel}>Nombre {required}</span>
              <Input value={customerName} onChange={(e) => setCustomerName(e.target.value)} placeholder="Nombre completo" className="h-11" />
            </label>
            <label>
              <span className={fieldLabel}>Teléfono {required}</span>
              <Input value={customerPhone} onChange={(e) => setCustomerPhone(e.target.value)} placeholder="3001234567" className="h-11" />
            </label>
            <label>
              <span className={fieldLabel}>Email {optional()}</span>
              <Input
                value={customerEmail}
                onChange={(e) => handleEmailChange(e.target.value)}
                placeholder="cliente@email.com"
                type="email"
                className="h-11"
              />
            </label>
          </div>
        </section>

        {/* ── 2. Dirección ── */}
        <section className="flex flex-col gap-3.5 rounded-[20px] bg-white p-5">
          {step(2, 'Dirección de envío')}
          <label>
            <span className={fieldLabel}>Dirección {required}</span>
            <Input value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Calle 123 # 45-67" className="h-11" />
          </label>
          {/* Departamento primero: la lista de ciudades depende de él. Son
              selects y no texto libre porque el backend busca la tarifa de
              envío por nombre, y un "Bogota" sin tilde no encuentra la de
              "Bogotá". */}
          <div className="grid gap-2.5 sm:grid-cols-2">
            <div>
              <span className={fieldLabel}>Departamento {required}</span>
              <Select value={state} onValueChange={handleStateChange}>
                <SelectTrigger className="h-11">
                  <SelectValue placeholder="Selecciona un departamento" />
                </SelectTrigger>
                <SelectContent>
                  {departments.map((dept) => (
                    <SelectItem key={dept} value={dept}>
                      {dept}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {unmatchedLocation.state && (
                <p className="mt-1 text-xs text-clay">
                  La dirección decía «{unmatchedLocation.state}»: elige el departamento en la lista.
                </p>
              )}
            </div>
            <div>
              <span className={fieldLabel}>Ciudad {required}</span>
              <Select value={city} onValueChange={setCity} disabled={!state}>
                <SelectTrigger className="h-11">
                  <SelectValue placeholder={state ? 'Selecciona una ciudad' : 'Elige primero el departamento'} />
                </SelectTrigger>
                <SelectContent>
                  {cityOptions.map((option) => (
                    <SelectItem key={option} value={option}>
                      {option}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {unmatchedLocation.city && (
                <p className="mt-1 text-xs text-clay">La dirección decía «{unmatchedLocation.city}»: elige la ciudad en la lista.</p>
              )}
            </div>
          </div>
        </section>

        {/* ── 3. Productos ── */}
        <section className="flex flex-col gap-3.5 rounded-[20px] bg-white p-5">
          {step(
            3,
            'Productos',
            units > 0 && (
              <span className="text-[13px] text-muted-foreground">
                {units} {units === 1 ? 'unidad' : 'unidades'}
              </span>
            ),
          )}

          <div
            className={cn(
              'overflow-hidden rounded-[14px] border',
              productSearch ? 'border-forest shadow-[0_0_0_3px_#DFE9DB]' : 'border-line',
            )}
          >
            <label className="flex h-11 items-center gap-2.5 px-3.5">
              <Search className="h-4 w-4 flex-none text-[#8A7F72]" />
              <input
                className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-[#8A7F72]"
                placeholder="Buscar producto para agregar…"
                value={productSearch}
                onChange={(e) => setProductSearch(e.target.value)}
              />
              {productSearch && (
                <>
                  <span className="text-xs text-[#8A7F72]">
                    {filteredProducts.length} {filteredProducts.length === 1 ? 'resultado' : 'resultados'}
                  </span>
                  <button type="button" onClick={() => setProductSearch('')} aria-label="Limpiar" className="rounded-full p-1 hover:bg-cream">
                    <X className="h-3.5 w-3.5" />
                  </button>
                </>
              )}
            </label>
            {productSearch && (
              <div className="flex max-h-80 flex-col overflow-y-auto border-t border-[#EEE8DC] p-1.5">
                {searchResults.length === 0 && <p className="p-3 text-sm text-muted-foreground">Sin resultados</p>}
                {searchResults.map((product) => {
                  const hasVariants = !!product.variants && product.variants.length > 0;
                  const total = hasVariants ? product.variants!.reduce((s, v) => s + (v.stock ?? 0), 0) : product.stock;
                  return (
                    <div key={product.id} className="flex flex-col">
                      <div className="group flex items-center gap-3 rounded-[10px] p-2 hover:bg-cream">
                        {product.images?.[0] ? (
                          <img src={product.images[0]} alt="" className="h-10 w-10 flex-none rounded-[10px] object-cover" />
                        ) : (
                          <div className="h-10 w-10 flex-none rounded-[10px] bg-[repeating-linear-gradient(135deg,#EEE7D4_0_5px,#E3D9C1_5px_10px)]" />
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-sm font-medium">{product.name}</div>
                          <div className={cn('truncate text-xs', total <= 5 ? 'text-clay' : 'text-muted-foreground')}>
                            {[product.universe?.name, product.category?.name].filter(Boolean).join(' · ')}
                            {' · '}
                            {total <= 5 ? `solo ${total} en stock` : `${total} en stock`}
                          </div>
                        </div>
                        <span className="font-serif text-base font-medium">{formatCurrency(product.price)}</span>
                        <button
                          type="button"
                          onClick={() => addProduct(product)}
                          className="flex items-center gap-1.5 rounded-full bg-black px-3 py-[7px] text-xs font-medium text-white hover:bg-forest"
                        >
                          <Plus className="h-3.5 w-3.5" /> {hasVariants ? 'Base' : 'Agregar'}
                        </button>
                      </div>
                      {/* Variantes debajo del producto */}
                      {product.variants?.map((variant) => (
                        <div key={variant.id} className="flex items-center gap-3 rounded-[10px] py-1.5 pl-[60px] pr-2 hover:bg-cream">
                          <span className="min-w-0 flex-1 truncate text-[13px] text-stone-dark">
                            {variant.name}
                            <span className={cn('ml-2 text-xs', variant.stock <= 5 ? 'text-clay' : 'text-muted-foreground')}>
                              {variant.stock} uds
                            </span>
                          </span>
                          <span className="text-[13px] text-muted-foreground">{formatCurrency(variant.price ?? product.price)}</span>
                          <button
                            type="button"
                            onClick={() => addProduct(product, variant)}
                            className="flex items-center gap-1 rounded-full border border-line bg-white px-2.5 py-1 text-xs font-medium hover:bg-sage-soft"
                          >
                            <Plus className="h-3 w-3" /> Agregar
                          </button>
                        </div>
                      ))}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {madeToOrderProduct && (
            <button
              type="button"
              onClick={() => addProduct(madeToOrderProduct)}
              className="flex h-10 items-center justify-center gap-1.5 rounded-[14px] border border-dashed border-line text-[13px] font-medium text-stone-dark hover:border-forest hover:bg-sage-soft"
            >
              <Plus className="h-3.5 w-3.5" /> Producto a medida (no está en el catálogo)
            </button>
          )}

          {lineItems.length > 0 && (
            <>
              <div className="mt-1 text-xs font-medium uppercase tracking-[0.06em] text-muted-foreground">En la orden</div>
              <div className="flex flex-col gap-2">
                {lineItems.map((item) => {
                  const product = products.find((p) => p.id === item.productId);
                  const variants = product?.variants ?? [];
                  const thumb = thumbOf(item.productId, item.variantId);
                  const warning = lineWarning(item);
                  return (
                    <div
                      key={item._key}
                      className="grid grid-cols-[52px_minmax(0,1fr)_auto] items-center gap-x-3.5 gap-y-2.5 rounded-2xl bg-paper p-2.5 md:grid-cols-[52px_minmax(0,1fr)_200px_112px_96px_32px]"
                    >
                      {thumb ? (
                        <img src={thumb} alt="" className="h-[52px] w-[52px] rounded-xl object-cover" />
                      ) : (
                        <div className="h-[52px] w-[52px] rounded-xl bg-[repeating-linear-gradient(135deg,#DFE9DB_0_6px,#CFDDC9_6px_12px)]" />
                      )}
                      <div className="min-w-0">
                        {item.customName !== undefined ? (
                          <input
                            type="text"
                            value={item.customName}
                            maxLength={120}
                            autoFocus={!item.customName}
                            onChange={(e) => updateCustomName(item._key, e.target.value)}
                            placeholder="¿Qué le vendiste? Ej. Llavero con logo"
                            aria-label="Nombre del producto a medida"
                            className="h-8 w-full rounded-lg border border-line bg-white px-2.5 text-[15px] font-medium outline-none placeholder:font-normal placeholder:text-[#A39A8E] focus:border-forest focus:shadow-[0_0_0_3px_#DFE9DB]"
                          />
                        ) : (
                          <div className="truncate text-[15px] font-medium">{item.productName}</div>
                        )}
                        {/* El precio se puede ajustar a lo negociado. */}
                        <label className="flex items-center gap-1 text-[13px] text-muted-foreground">
                          $
                          <input
                            type="number"
                            min={0}
                            value={item.price}
                            onChange={(e) => updateItem(item._key, 'price', Math.max(0, Number(e.target.value)))}
                            className="w-20 rounded-md border border-transparent bg-transparent px-1 py-0.5 hover:border-line focus:border-forest focus:bg-white focus:outline-none"
                            aria-label="Precio unitario"
                          />
                          c/u
                        </label>
                        {/* Red de seguridad al convertir: si el producto bajó de
                            precio hay que cobrarle lo menos, y si subió conviene
                            saber que se está honrando el precio viejo. */}
                        {warning && <span className="block text-xs text-clay">{warning}</span>}
                      </div>
                      <button
                        type="button"
                        onClick={() => removeItem(item._key)}
                        aria-label="Quitar producto"
                        className="flex h-8 w-8 items-center justify-center rounded-full text-[#8A7F72] hover:bg-clay-soft hover:text-clay md:order-last"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                      <div className="col-span-3 md:col-span-1">
                        {variants.length > 0 ? (
                          <Select value={item.variantId ?? ''} onValueChange={(v) => changeVariant(item._key, v)}>
                            <SelectTrigger className="h-[38px] rounded-[10px] text-[13px]">
                              <SelectValue placeholder="Producto base" />
                            </SelectTrigger>
                            <SelectContent>
                              {variants.map((v) => (
                                <SelectItem key={v.id} value={v.id}>
                                  {v.name} · {v.stock} uds
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        ) : (
                          <div className="flex h-[38px] items-center rounded-[10px] border border-dashed border-line px-3 text-[13px] text-[#8A7F72]">
                            Sin variantes
                          </div>
                        )}
                      </div>
                      <div className="col-span-2 flex h-[38px] items-center justify-between rounded-full border border-line bg-white px-1 md:col-span-1">
                        <button
                          type="button"
                          onClick={() => updateItem(item._key, 'quantity', Math.max(1, item.quantity - 1))}
                          disabled={item.quantity <= 1}
                          aria-label="Quitar una unidad"
                          className="flex h-[30px] w-[30px] items-center justify-center rounded-full hover:bg-cream disabled:text-[#C9C1B3]"
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <span className="text-[15px] font-medium tabular-nums">{item.quantity}</span>
                        <button
                          type="button"
                          onClick={() => updateItem(item._key, 'quantity', item.quantity + 1)}
                          aria-label="Agregar una unidad"
                          className="flex h-[30px] w-[30px] items-center justify-center rounded-full bg-black text-white hover:bg-forest"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <span className="text-right font-serif text-lg font-medium">{formatCurrency(item.price * item.quantity)}</span>
                    </div>
                  );
                })}
              </div>
            </>
          )}

          {lineItems.length === 0 && !productSearch && (
            <p className="rounded-[14px] border border-dashed border-line py-6 text-center text-sm text-muted-foreground">
              Busca y agrega productos a la orden
            </p>
          )}
        </section>

        {/* ── 4. Pago y envío ── */}
        <section className="flex flex-col gap-3.5 rounded-[20px] bg-white p-5">
          {step(4, 'Pago y envío')}
          <div>
            <span className="mb-2 block text-[13px] font-medium text-stone-dark">Método de pago</span>
            <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
              {PAYMENT_OPTIONS.map(({ key, label, icon: Icon }) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setPaymentMethod(key)}
                  aria-pressed={paymentMethod === key}
                  className={cn(
                    'flex h-12 items-center justify-center gap-2 rounded-[14px] text-sm font-medium transition-colors',
                    paymentMethod === key ? 'bg-forest text-white' : 'border border-line bg-white hover:bg-paper',
                  )}
                >
                  <Icon className="h-4 w-4" /> {label}
                </button>
              ))}
            </div>
          </div>
          <div className="grid gap-2.5 sm:grid-cols-2">
            <label>
              <span className={fieldLabel}>Costo de envío</span>
              <span className="flex h-11 items-center gap-1.5 rounded-xl border border-line bg-white px-3.5 focus-within:border-forest focus-within:shadow-[0_0_0_3px_#DFE9DB]">
                <span className="text-[#8A7F72]">$</span>
                <input
                  type="number"
                  min={0}
                  value={shippingCost}
                  onChange={(e) => setShippingCost(Math.max(0, Number(e.target.value)))}
                  placeholder="0"
                  className="min-w-0 flex-1 bg-transparent text-sm outline-none"
                />
              </span>
            </label>
            <div>
              <span className={fieldLabel}>Descuento {optional()}</span>
              <span className="flex h-11 items-center gap-1.5 rounded-xl border border-line bg-white pl-3.5 pr-1.5 focus-within:border-forest focus-within:shadow-[0_0_0_3px_#DFE9DB]">
                <span className="text-[#8A7F72]">{discountMode === 'percent' ? '%' : '$'}</span>
                <input
                  type="number"
                  min={0}
                  max={discountMode === 'percent' ? 100 : undefined}
                  value={discount}
                  onChange={(e) => setDiscount(Math.max(0, Number(e.target.value)))}
                  placeholder="0"
                  aria-label="Descuento"
                  className="min-w-0 flex-1 bg-transparent text-sm outline-none"
                />
                <span className="flex rounded-lg bg-[#ECE9E2] p-0.5">
                  {(
                    [
                      ['amount', '$'],
                      ['percent', '%'],
                    ] as const
                  ).map(([mode, label]) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => {
                        setDiscountMode(mode);
                        setDiscount(0);
                      }}
                      aria-pressed={discountMode === mode}
                      className={cn(
                        'rounded-md px-2.5 py-1 text-xs font-medium',
                        discountMode === mode ? 'bg-white shadow-sm' : 'text-stone-dark',
                      )}
                    >
                      {label}
                    </button>
                  ))}
                </span>
              </span>
            </div>
          </div>
          <label>
            <span className={fieldLabel}>Notas internas {optional()}</span>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Ej: Cliente pagó por Nequi"
              rows={2}
              className="h-[72px] w-full resize-none rounded-xl border border-line bg-white px-3.5 py-3 text-sm outline-none placeholder:text-[#A39A8E] focus:border-forest focus:shadow-[0_0_0_3px_#DFE9DB]"
            />
          </label>
        </section>
      </div>

      {/* ── Resumen fijo ── */}
      <aside className="panel flex flex-col gap-4 p-5 sm:p-[22px] xl:sticky xl:top-4">
        <div className="flex items-center justify-between">
          <span className="font-serif text-[30px]">Resumen</span>
          <span className="rounded-full bg-sand px-2.5 py-[5px] text-xs font-medium text-sand-ink">Borrador</span>
        </div>

        <div className="flex items-center gap-3 rounded-[18px] bg-white p-3.5">
          <span
            className="flex h-11 w-11 flex-none items-center justify-center rounded-full font-serif text-base font-medium"
            style={{ background: customerName.trim() ? avatarBg(customerName) : '#F4F0E6' }}
          >
            {customerName.trim() ? initials(customerName) : '?'}
          </span>
          <div className="min-w-0 flex-1">
            <div className="truncate text-[15px] font-medium">{customerName.trim() || 'Sin cliente todavía'}</div>
            <div className="truncate text-[13px] text-muted-foreground">
              {[[city, state].filter(Boolean).join(', '), customerPhone].filter(Boolean).join(' · ') || 'Completa los pasos 1 y 2'}
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-3 rounded-[18px] bg-white px-4 py-3.5">
          {lineItems.length === 0 && <p className="text-sm text-muted-foreground">Sin productos todavía.</p>}
          {lineItems.map((item) => {
            const thumb = thumbOf(item.productId, item.variantId);
            return (
              <div key={item._key} className="flex items-center gap-2.5">
                {thumb ? (
                  <img src={thumb} alt="" className="h-9 w-9 flex-none rounded-[10px] object-cover" />
                ) : (
                  <div className="h-9 w-9 flex-none rounded-[10px] bg-[repeating-linear-gradient(135deg,#DFE9DB_0_5px,#CFDDC9_5px_10px)]" />
                )}
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[13px] font-medium">{item.productName}</div>
                  <div className="text-xs text-muted-foreground">
                    {item.variantName ? `${item.variantName} · ` : ''}× {item.quantity}
                  </div>
                </div>
                <span className="text-sm font-medium">{formatCurrency(item.price * item.quantity)}</span>
              </div>
            );
          })}
          <div className="flex flex-col gap-[7px] border-t border-[#F0ECE3] pt-3 text-sm text-stone-dark">
            <div className="flex justify-between">
              <span>
                Subtotal · {units} {units === 1 ? 'producto' : 'productos'}
              </span>
              <span>{formatCurrency(subtotal)}</span>
            </div>
            <div className="flex justify-between">
              <span>Envío</span>
              <span>{formatCurrency(shippingCost)}</span>
            </div>
            <div className={cn('flex justify-between', effectiveDiscount > 0 ? 'text-forest' : 'text-[#A39A8E]')}>
              <span>Descuento{discountMode === 'percent' && discount > 0 ? ` (${Math.min(discount, 100)}%)` : ''}</span>
              <span>{effectiveDiscount > 0 ? `−${formatCurrency(effectiveDiscount)}` : '—'}</span>
            </div>
          </div>
        </div>

        <div className="flex items-end justify-between gap-3 rounded-[18px] bg-forest px-5 py-[18px] text-white">
          <div>
            <div className="text-[13px] text-sage">Total a cobrar</div>
            <div className="mt-1 flex items-center gap-1.5 text-[13px] font-medium">
              <span className="h-[7px] w-[7px] rounded-full bg-sage" /> {paymentLabel}
            </div>
          </div>
          <span className="font-serif text-[40px] leading-none tracking-tight">{formatCurrency(total)}</span>
        </div>

        <div className="grid grid-cols-2 gap-2">
          {checklist.map((c) => (
            <span key={c.label} className={cn('flex items-center gap-2 text-[13px]', c.ok ? 'text-forest' : 'text-[#A39A8E]')}>
              {c.ok ? <CheckCircle2 className="h-4 w-4" /> : <Circle className="h-4 w-4" />}
              {c.label}
            </span>
          ))}
        </div>

        {error && <div className="rounded-xl border border-clay-line bg-clay-soft p-3 text-sm text-clay-ink">{error}</div>}

        <button
          type="button"
          onClick={handleSubmit}
          disabled={createManualOrder.isPending}
          className="flex h-[52px] items-center justify-center gap-2 rounded-full bg-black text-base font-medium text-white hover:bg-forest disabled:opacity-50"
        >
          <Check className="h-4 w-4" />
          {createManualOrder.isPending ? 'Creando…' : 'Crear orden'}
        </button>
        <button
          type="button"
          onClick={() => navigate(leadId ? '/checkout-leads' : '/orders')}
          disabled={createManualOrder.isPending}
          className="pill h-[46px] justify-center text-[15px]"
        >
          Cancelar
        </button>
      </aside>
    </div>
  );
}
