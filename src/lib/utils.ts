import { type ClassValue, clsx } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/**
 * Mensaje legible de un error de la API (axios): el `message` que manda el
 * backend en los 400/409, o uno genérico para caídas y errores 500.
 */
export function apiErrorMessage(err: unknown): string | null {
  if (!err) return null;
  const res = (err as { response?: { status?: number; data?: { message?: string | string[] } } })?.response;
  const msg = res?.data?.message;
  if (res?.status && res.status < 500 && msg) return Array.isArray(msg) ? msg.join('. ') : msg;
  return 'El servidor tuvo un problema. Revisa los datos e intenta de nuevo; si sigue fallando, avísale a soporte.';
}
