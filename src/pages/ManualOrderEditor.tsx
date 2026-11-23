declare global { interface Window { dataLayer: unknown[] } }

import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AxiosError } from 'axios';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useCreateManualOrder, type ManualOrderItem } from '@/hooks/useOrders';
import { useProducts } from '@/hooks/useProducts';
import { Trash2, Plus, Search, ChevronRight, ShoppingBag, UserCheck, X } from 'lucide-react';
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
  const [showProductSearch, setShowProductSearch] = useState(false);

  // Pago
  const [paymentMethod, setPaymentMethod] = useState<'WHATSAPP' | 'CASH_ON_DELIVERY' | 'WOMPI' | 'MERCADO_LIBRE'>('WHATSAPP');
  const [shippingCost, setShippingCost] = useState(0);
  const [discount, setDiscount] = useState(0);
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

  const addProduct = (product: Product, variant?: Variant) => {
    const price = variant?.price ?? product.price;
    setLineItems((prev) => [
      ...prev,
      {
        _key: Date.now() + keyCounter++,
        productId: product.id,
        variantId: variant?.id,
        quantity: 1,
        price,
        productName: product.name,
        variantName: variant?.name,
      },
    ]);
    setProductSearch('');
    setShowProductSearch(false);
  };

  const updateItem = (key: number, field: 'quantity' | 'price', value: number) => {
    setLineItems((prev) =>
      prev.map((item) => (item._key === key ? { ...item, [field]: value } : item))
    );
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

  const subtotal = lineItems.reduce((acc, item) => acc + item.price * item.quantity, 0);
  const preDiscountTotal = subtotal + shippingCost;
  // Clamp so the discount can never push the total below zero, even if items
  // are removed after a discount was entered.
  const effectiveDiscount = Math.min(Math.max(0, discount), preDiscountTotal);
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

    try {
      const order = await createManualOrder.mutateAsync({
        userId: selectedCustomer?.id,
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        customerEmail: customerEmail.trim() || undefined,
        address: address.trim(),
        city: city.trim(),
        state: state.trim(),
        items: lineItems.map(({ productId, variantId, quantity, price }) => ({
          productId, variantId, quantity, price,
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
            item_name: item.productName,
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

  return (
    <div className="pb-10">
      {/* Sticky action bar */}
      <div className="sticky top-0 z-20 -mx-4 mb-6 border-b bg-background/95 px-4 py-3 backdrop-blur supports-[backdrop-filter]:bg-background/80 sm:-mx-6 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-1 text-sm text-muted-foreground">
              <Link to="/orders" className="hover:text-foreground">Órdenes</Link>
              <ChevronRight className="h-3.5 w-3.5" />
              <span className="truncate text-foreground">
                {leadId ? 'Cerrar carrito abandonado' : 'Nueva orden manual'}
              </span>
            </div>
            <h1 className="truncate text-xl font-bold tracking-tight sm:text-2xl">
              {leadId ? 'Cerrar carrito abandonado' : 'Nueva orden manual'}
            </h1>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" onClick={() => navigate('/orders')} disabled={createManualOrder.isPending}>
              Cancelar
            </Button>
            <Button
              onClick={handleSubmit}
              disabled={createManualOrder.isPending}
              className="bg-black text-white hover:bg-gray-800 gap-2"
            >
              <Plus className="h-4 w-4" />
              {createManualOrder.isPending ? 'Creando...' : 'Crear Orden'}
            </Button>
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-3xl space-y-6">
        {loadingLead && (
          <div className="rounded border bg-muted/40 p-3 text-sm text-muted-foreground">
            Cargando el carrito abandonado...
          </div>
        )}

        {lead && (
          <div className="rounded border border-blue-200 bg-blue-50 p-3 text-sm">
            <div className="flex items-start gap-2">
              <ShoppingBag className="mt-0.5 h-4 w-4 shrink-0 text-blue-700" />
              <div className="space-y-1">
                <p className="font-medium text-blue-900">
                  Carrito abandonado de {leadDisplayName(lead) || lead.email}
                </p>
                {lead.freeShippingGap !== null && (
                  <p className="text-blue-800">
                    Agregando {formatCurrency(lead.freeShippingGap)} más, el envío
                    le sale gratis: puede salir más barato que bajarle el envío.
                  </p>
                )}
                {/* Si ya compró, crear otra orden duplica la venta y descuenta
                    el stock dos veces. Es el error que no se puede deshacer
                    solo, asi que se avisa antes y no despues. */}
                {lead.converted && (
                  <p className="font-medium text-red-700">
                    Ojo: este cliente ya tiene una orden posterior al carrito.
                    Revisa antes de crear otra.
                  </p>
                )}
              </div>
            </div>
          </div>
        )}

        {error && (
          <div className="bg-red-50 text-red-700 text-sm p-3 rounded border border-red-200">
            {error}
          </div>
        )}

        {/* ── CLIENTE ── */}
        <section className="space-y-3">
          <h3 className="font-semibold text-sm uppercase tracking-wide text-gray-500 border-b pb-1">
            Cliente
          </h3>

          {/* Al convertir un carrito el cliente ya viene dado, y cambiarlo
              rompería el cruce por correo que marca el lead como convertido. */}
          {!leadId && (
            <div className="relative">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
                <Input
                  className="pl-9"
                  placeholder="Buscar cliente existente por nombre, teléfono o correo..."
                  value={customerQuery}
                  onChange={(e) => { setCustomerQuery(e.target.value); setShowCustomerResults(true); }}
                  onFocus={() => setShowCustomerResults(true)}
                  onBlur={() => setShowCustomerResults(false)}
                />
              </div>

              {showCustomerResults && customerQuery.trim().length >= 2 && (
                <div className="absolute z-50 w-full mt-1 bg-white border rounded-md shadow-lg max-h-72 overflow-y-auto">
                  {customerMatches.length === 0 ? (
                    <p className="p-3 text-sm text-gray-500">
                      {searchingCustomers || customerQuery !== debouncedCustomerQuery ? 'Buscando...' : 'Sin resultados'}
                    </p>
                  ) : (
                    customerMatches.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        // mouseDown y no click: el blur del input cierra la
                        // lista antes de que el click alcance a llegar.
                        onMouseDown={(e) => { e.preventDefault(); selectCustomer(c); }}
                        className="w-full text-left px-4 py-2 hover:bg-gray-50 text-sm border-t first:border-t-0"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium truncate">{c.name || 'Sin nombre'}</span>
                          <span className="text-xs text-gray-400 shrink-0">
                            {c.ordersCount} {c.ordersCount === 1 ? 'orden' : 'órdenes'}
                          </span>
                        </div>
                        <div className="text-xs text-gray-500 truncate">
                          {[c.phone, c.email, [c.city, c.state].filter(Boolean).join(', ')].filter(Boolean).join(' · ')}
                        </div>
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>
          )}

          {selectedCustomer && (
            <div className="flex items-center justify-between gap-2 rounded border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm">
              <span className="flex items-center gap-2 text-emerald-800 min-w-0">
                <UserCheck className="h-4 w-4 shrink-0" />
                <span className="truncate">
                  Cliente existente: <strong>{selectedCustomer.name || selectedCustomer.phone}</strong>
                  {' '}({selectedCustomer.ordersCount} {selectedCustomer.ordersCount === 1 ? 'orden' : 'órdenes'})
                </span>
              </span>
              <button
                type="button"
                onClick={() => setSelectedCustomer(null)}
                className="text-emerald-700 hover:text-emerald-900"
                title="Desvincular (los datos escritos se conservan)"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label>Nombre <span className="text-red-500">*</span></Label>
              <Input value={customerName} onChange={(e) => setCustomerName(e.target.value)} placeholder="Nombre completo" />
            </div>
            <div className="space-y-1">
              <Label>Teléfono <span className="text-red-500">*</span></Label>
              <Input value={customerPhone} onChange={(e) => setCustomerPhone(e.target.value)} placeholder="3001234567" />
            </div>
          </div>
          <div className="space-y-1">
            <Label>Email <span className="text-gray-400 text-xs">(opcional)</span></Label>
            <Input value={customerEmail} onChange={(e) => handleEmailChange(e.target.value)} placeholder="cliente@email.com" type="email" />
          </div>
        </section>

        {/* ── DIRECCIÓN ── */}
        <section className="space-y-3">
          <h3 className="font-semibold text-sm uppercase tracking-wide text-gray-500 border-b pb-1">
            Dirección de Envío
          </h3>
          <div className="space-y-1">
            <Label>Dirección <span className="text-red-500">*</span></Label>
            <Input value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Calle 123 # 45-67" />
          </div>
          {/* Departamento primero: la lista de ciudades depende de él. Son
              selects y no texto libre porque el backend busca la tarifa de
              envío por nombre, y un "Bogota" sin tilde no encuentra la de
              "Bogotá". */}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label>Departamento <span className="text-red-500">*</span></Label>
              <Select value={state} onValueChange={handleStateChange}>
                <SelectTrigger><SelectValue placeholder="Selecciona un departamento" /></SelectTrigger>
                <SelectContent>
                  {departments.map((dept) => (
                    <SelectItem key={dept} value={dept}>{dept}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {unmatchedLocation.state && (
                <p className="text-xs text-amber-600">
                  La dirección decía «{unmatchedLocation.state}»: elige el departamento en la lista.
                </p>
              )}
            </div>
            <div className="space-y-1">
              <Label>Ciudad <span className="text-red-500">*</span></Label>
              <Select value={city} onValueChange={setCity} disabled={!state}>
                <SelectTrigger>
                  <SelectValue placeholder={state ? 'Selecciona una ciudad' : 'Elige primero el departamento'} />
                </SelectTrigger>
                <SelectContent>
                  {cityOptions.map((option) => (
                    <SelectItem key={option} value={option}>{option}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {unmatchedLocation.city && (
                <p className="text-xs text-amber-600">
                  La dirección decía «{unmatchedLocation.city}»: elige la ciudad en la lista.
                </p>
              )}
            </div>
          </div>
        </section>

        {/* ── PRODUCTOS ── */}
        <section className="space-y-3">
          <h3 className="font-semibold text-sm uppercase tracking-wide text-gray-500 border-b pb-1">
            Productos
          </h3>

          {/* Buscador */}
          <div className="relative">
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
                <Input
                  className="pl-9"
                  placeholder="Buscar producto..."
                  value={productSearch}
                  onChange={(e) => { setProductSearch(e.target.value); setShowProductSearch(true); }}
                  onFocus={() => setShowProductSearch(true)}
                />
              </div>
            </div>

            {showProductSearch && productSearch && (
              <div className="absolute z-50 w-full mt-1 bg-white border rounded-md shadow-lg max-h-60 overflow-y-auto">
                {filteredProducts.length === 0 ? (
                  <p className="p-3 text-sm text-gray-500">Sin resultados</p>
                ) : (
                  filteredProducts.map((product) => (
                    <div key={product.id}>
                      {/* Producto principal — siempre visible */}
                      <button
                        className="w-full text-left px-4 py-2 hover:bg-gray-50 flex items-center gap-3 text-sm"
                        onClick={() => addProduct(product)}
                      >
                        {product.images?.[0] ? (
                          <img src={product.images[0]} alt="" className="w-8 h-8 object-cover rounded" />
                        ) : (
                          <div className="w-8 h-8 rounded bg-gray-100 flex-shrink-0" />
                        )}
                        <span className="font-medium">{product.name}</span>
                        {product.variants && product.variants.length > 0 && (
                          <span className="text-xs text-gray-400 bg-gray-100 px-1.5 py-0.5 rounded">base</span>
                        )}
                        <span className="ml-auto text-gray-500">{formatCurrency(product.price)}</span>
                      </button>
                      {/* Variantes indentadas debajo del producto */}
                      {product.variants?.map((variant) => (
                        <button
                          key={variant.id}
                          className="w-full text-left pl-10 pr-4 py-2 hover:bg-gray-50 flex items-center gap-3 text-sm border-t border-gray-50"
                          onClick={() => addProduct(product, variant)}
                        >
                          {(variant.images?.[0] || product.images?.[0]) ? (
                            <img src={variant.images?.[0] ?? product.images[0]} alt="" className="w-6 h-6 object-cover rounded flex-shrink-0 opacity-80" />
                          ) : (
                            <div className="w-6 h-6 rounded bg-gray-100 flex-shrink-0" />
                          )}
                          <span className="text-gray-600">{variant.name}</span>
                          <span className="ml-auto text-gray-500">{formatCurrency(variant.price ?? product.price)}</span>
                        </button>
                      ))}
                    </div>
                  ))
                )}
              </div>
            )}
          </div>

          {/* Tabla de items */}
          {lineItems.length > 0 && (
            <div className="border rounded-md overflow-hidden">
              <table className="w-full text-sm">
                <thead className="bg-gray-50">
                  <tr>
                    <th className="text-left p-2 font-medium text-gray-600">Producto</th>
                    <th className="text-center p-2 font-medium text-gray-600 w-20">Cant.</th>
                    <th className="text-right p-2 font-medium text-gray-600 w-32">P. Unit.</th>
                    <th className="text-right p-2 font-medium text-gray-600 w-32">Subtotal</th>
                    <th className="w-10"></th>
                  </tr>
                </thead>
                <tbody>
                  {lineItems.map((item) => (
                    <tr key={item._key} className="border-t">
                      <td className="p-2">
                        <span className="font-medium">{item.productName}</span>
                        {item.variantName && (
                          <span className="text-gray-400 text-xs block">{item.variantName}</span>
                        )}
                        {/* Red de seguridad al convertir: si el producto bajó de
                            precio hay que cobrarle lo menos, y si subió conviene
                            saber que se está honrando el precio viejo. */}
                        {lineWarning(item) && (
                          <span className="text-amber-600 text-xs block">
                            {lineWarning(item)}
                          </span>
                        )}
                      </td>
                      <td className="p-2">
                        <input
                          type="number"
                          min={1}
                          value={item.quantity}
                          onChange={(e) => updateItem(item._key, 'quantity', Math.max(1, Number(e.target.value)))}
                          className="w-16 text-center border rounded px-1 py-0.5 text-sm"
                        />
                      </td>
                      <td className="p-2">
                        <input
                          type="number"
                          min={0}
                          value={item.price}
                          onChange={(e) => updateItem(item._key, 'price', Math.max(0, Number(e.target.value)))}
                          className="w-28 text-right border rounded px-1 py-0.5 text-sm"
                        />
                      </td>
                      <td className="p-2 text-right font-medium">{formatCurrency(item.price * item.quantity)}</td>
                      <td className="p-2">
                        <button onClick={() => removeItem(item._key)} className="text-red-400 hover:text-red-600">
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {lineItems.length === 0 && (
            <p className="text-sm text-gray-400 text-center py-4 border rounded-md border-dashed">
              Busca y agrega productos a la orden
            </p>
          )}
        </section>

        {/* ── PAGO Y ENVÍO ── */}
        <section className="space-y-3">
          <h3 className="font-semibold text-sm uppercase tracking-wide text-gray-500 border-b pb-1">
            Pago y Envío
          </h3>
          <div className="space-y-1">
            <Label>Método de pago</Label>
            <Select value={paymentMethod} onValueChange={(v) => setPaymentMethod(v as typeof paymentMethod)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="WHATSAPP">WhatsApp</SelectItem>
                <SelectItem value="CASH_ON_DELIVERY">Contra Entrega</SelectItem>
                <SelectItem value="WOMPI">Wompi</SelectItem>
                <SelectItem value="MERCADO_LIBRE">Mercado Libre</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label>Costo de envío</Label>
              <Input
                type="number"
                min={0}
                value={shippingCost}
                onChange={(e) => setShippingCost(Math.max(0, Number(e.target.value)))}
                placeholder="0"
              />
            </div>
            <div className="space-y-1">
              <Label>Descuento <span className="text-gray-400 text-xs">(opcional)</span></Label>
              <Input
                type="number"
                min={0}
                value={discount}
                onChange={(e) => setDiscount(Math.max(0, Number(e.target.value)))}
                placeholder="0"
              />
            </div>
          </div>
          <div className="space-y-1">
            <Label>Notas internas <span className="text-gray-400 text-xs">(opcional)</span></Label>
            <Input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Ej: Cliente pagó por Nequi" />
          </div>
        </section>

        {/* ── TOTAL ── */}
        <div className="bg-gray-50 rounded-md p-4 flex flex-col gap-1 text-sm">
          <div className="flex justify-between text-gray-600">
            <span>Subtotal productos</span>
            <span>{formatCurrency(subtotal)}</span>
          </div>
          <div className="flex justify-between text-gray-600">
            <span>Envío</span>
            <span>{formatCurrency(shippingCost)}</span>
          </div>
          {effectiveDiscount > 0 && (
            <div className="flex justify-between text-emerald-600">
              <span>Descuento</span>
              <span>−{formatCurrency(effectiveDiscount)}</span>
            </div>
          )}
          <div className="flex justify-between font-bold text-base pt-1 border-t mt-1">
            <span>Total</span>
            <span>{formatCurrency(total)}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
