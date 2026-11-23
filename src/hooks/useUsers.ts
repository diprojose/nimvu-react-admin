import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import api from '@/services/api';
import type { User, Role } from '@/types';

export interface CreateUserInput {
  name: string;
  email: string;
  password: string;
  role: Role;
}

export function useUsers() {
  return useQuery<User[]>({
    queryKey: ['users'],
    queryFn: async () => {
      const { data } = await api.get('/users');
      return data;
    },
  });
}

export function useUpdateUserRole() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ id, role }: { id: string; role: Role }) => {
      const { data } = await api.patch(`/users/${id}`, { role });
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['users'] });
    },
  });
}

export function useCreateUser() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (userData: CreateUserInput) => {
      // POST /users es el registro publico y siempre crea un USER; para
      // asignar rol hay que usar el endpoint de admin.
      const { data } = await api.post('/users/admin', userData);
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['users'] });
    },
  });
}

export function useUpdateUserApproval() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ id, isB2BApproved }: { id: string; isB2BApproved: boolean }) => {
      const { data } = await api.patch(`/users/${id}`, { isB2BApproved });
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['users'] });
    },
  });
}

/** Cliente existente con los datos de su último envío, para precargar una orden manual. */
export interface CustomerMatch {
  id: string;
  name: string;
  /** null cuando el usuario se creó por WhatsApp sin correo real. */
  email: string | null;
  phone: string;
  address: string;
  city: string;
  state: string;
  ordersCount: number;
  lastOrderAt: string | null;
}

/** Busca clientes por nombre, correo o teléfono. No consulta con menos de 2 caracteres. */
export function useCustomerSearch(query: string) {
  const q = query.trim();
  return useQuery<CustomerMatch[]>({
    queryKey: ['customer-search', q],
    enabled: q.length >= 2,
    staleTime: 30_000,
    queryFn: async () => {
      const { data } = await api.get('/users/customer-search', { params: { q } });
      return data;
    },
  });
}
