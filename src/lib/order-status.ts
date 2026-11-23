import type { OrderStatus } from '@/types';
import { STATUS_LABELS } from '@/lib/dashboard';

/**
 * Sistema único de color para los estados de orden (diseño "Nimvu Admin").
 * Sale de la paleta de marca: terracota para lo que pide atención, verdes
 * para lo que avanza y arena para lo que ya salió.
 */
export interface StatusTone {
  label: string;
  bg: string;
  fg: string;
  dot: string;
  border: string;
}

export const STATUS_TONES: Record<OrderStatus, StatusTone> = {
  PENDING: { label: STATUS_LABELS.PENDING, bg: '#F1DDD2', fg: '#7A3519', dot: '#B55934', border: '#E6C3B1' },
  PROCESSING: { label: STATUS_LABELS.PROCESSING, bg: '#DFE9DB', fg: '#1F352B', dot: '#8FB087', border: '#C7D8C1' },
  PACKED: { label: STATUS_LABELS.PACKED, bg: '#1F352B', fg: '#FFFFFF', dot: '#B6CCB0', border: '#1F352B' },
  SHIPPED: { label: STATUS_LABELS.SHIPPED, bg: '#EEE7D4', fg: '#302720', dot: '#B09A6A', border: '#E0D5BA' },
  DELIVERED: { label: STATUS_LABELS.DELIVERED, bg: '#FFFFFF', fg: '#1F352B', dot: '#1F352B', border: '#C7D8C1' },
  CANCELLED: { label: STATUS_LABELS.CANCELLED, bg: '#ECE9E2', fg: '#6B5F52', dot: '#A39A8E', border: '#E2DDD1' },
};

/** Orden en que se muestran los estados (pestañas, tablero). */
export const STATUS_ORDER: OrderStatus[] = ['PENDING', 'PROCESSING', 'PACKED', 'SHIPPED', 'DELIVERED', 'CANCELLED'];

/** Color del punto de cada canal de pago. */
export const CHANNEL_DOT: Record<string, string> = {
  WOMPI: '#302720',
  WHATSAPP: '#5E8F55',
  CASH_ON_DELIVERY: '#B55934',
  MERCADO_LIBRE: '#B09A6A',
};

/** Fondos suaves para avatares con iniciales, rotando por nombre. */
const AVATAR_BGS = ['#DFE9DB', '#EEE7D4', '#F1DDD2', '#E4E0D6'];

export function avatarBg(seed: string): string {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) | 0;
  return AVATAR_BGS[Math.abs(h) % AVATAR_BGS.length];
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  return ((parts[0][0] || '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
}

/**
 * Color de cada universo, estable entre pantallas: se asigna por el orden del
 * universo en la tienda, no por sus ventas.
 */
const UNIVERSE_COLORS = ['#8FB087', '#B55934', '#302720', '#B09A6A'];

export function universeColors<T extends { id: string; order: number }>(universes: T[]): Map<string, string> {
  const m = new Map<string, string>();
  [...universes]
    .sort((a, b) => a.order - b.order)
    .forEach((u, i) => m.set(u.id, UNIVERSE_COLORS[i % UNIVERSE_COLORS.length]));
  return m;
}
