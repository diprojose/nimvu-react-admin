import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import api from '@/services/api';
import type { FilamentColor } from '@/types';

const KEY = ['filament-colors'];

export function useFilamentColors() {
  return useQuery({
    queryKey: KEY,
    queryFn: async () => {
      const { data } = await api.get<FilamentColor[]>('/filament-colors');
      return data;
    },
  });
}

export function useCreateFilamentColor() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (color: Pick<FilamentColor, 'name' | 'hex'> & Partial<FilamentColor>) => {
      const { data } = await api.post<FilamentColor>('/filament-colors', color);
      return data;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: KEY }),
  });
}

export function useUpdateFilamentColor() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...color }: Partial<FilamentColor> & { id: string }) => {
      const { data } = await api.patch<FilamentColor>(`/filament-colors/${id}`, color);
      return data;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: KEY }),
  });
}

export function useDeleteFilamentColor() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      await api.delete(`/filament-colors/${id}`);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: KEY }),
  });
}
