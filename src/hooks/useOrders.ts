import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import api from '@/services/api';
import type { Order, OrderStatus } from '@/types';

export interface ManualOrderItem {
  productId: string;
  variantId?: string;
  quantity: number;
  price: number;
}

export interface CreateManualOrderPayload {
  customerName: string;
  customerPhone: string;
  customerEmail?: string;
  address: string;
  city: string;
  state: string;
  items: ManualOrderItem[];
  paymentMethod?: 'WOMPI' | 'CASH_ON_DELIVERY' | 'WHATSAPP' | 'MERCADO_LIBRE';
  shippingCost?: number;
  discount?: number;
  notes?: string;
}

export function useOrders(status?: OrderStatus) {
  return useQuery<Order[]>({
    queryKey: ['orders', status],
    queryFn: async () => {
      const params = status ? { status } : {};
      console.log('Fetching orders with params:', params);
      const { data } = await api.get('/orders', { params });
      console.log('Orders response data:', data);
      return data;
    },
  });
}

export interface UpdateOrderPayload {
  id: string;
  status?: string;
  shippingCarrier?: 'ENVIA' | 'SERVIENTREGA' | null;
  trackingNumber?: string | null;
}

export function useUpdateOrder() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ id, ...payload }: UpdateOrderPayload) => {
      const { data } = await api.patch(`/orders/${id}`, payload);
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['orders'] });
    },
  });
}

/**
 * Marca o desmarca la impresión de etiquetas de un lote de órdenes.
 * Una sola petición para todo el lote, no una por orden.
 */
export function useMarkLabelsPrinted() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ orderIds, printed = true }: { orderIds: string[]; printed?: boolean }) => {
      const { data } = await api.patch('/orders/labels/printed', { orderIds, printed });
      return data as { updated: number };
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['orders'] });
    },
  });
}

export function useDeleteOrder() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (id: string) => {
      const { data } = await api.delete(`/orders/${id}`);
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['orders'] });
    },
  });
}

export function useSendRecoveryEmail() {
  return useMutation({
    mutationFn: async (orderId: string) => {
      const { data } = await api.post(`/orders/${orderId}/send-recovery`);
      return data;
    },
  });
}

export function useCreateManualOrder() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (payload: CreateManualOrderPayload) => {
      const { data } = await api.post('/orders/manual', payload);
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['orders'] });
    },
  });
}
