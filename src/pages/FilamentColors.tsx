import { useState } from 'react';
import { Plus, Trash } from 'lucide-react';
import {
  useCreateFilamentColor,
  useDeleteFilamentColor,
  useFilamentColors,
  useUpdateFilamentColor,
} from '@/hooks/useFilamentColors';
import type { FilamentColor } from '@/types';
import { cn } from '@/lib/utils';

const HEX = /^#[0-9A-Fa-f]{6}$/;

/** Mensaje del backend (400/409) o uno genérico. */
function apiError(err: unknown): string {
  const msg = (err as { response?: { data?: { message?: string | string[] } } })?.response?.data?.message;
  if (Array.isArray(msg)) return msg.join('. ');
  return msg || 'No se pudo guardar. Intenta de nuevo.';
}

function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={cn('relative h-6 w-10 flex-none rounded-full transition-colors', checked ? 'bg-forest' : 'bg-[#CFC8B8]')}
    >
      <span
        className={cn(
          'absolute top-[3px] h-[18px] w-[18px] rounded-full bg-white shadow-[0_1px_2px_rgba(0,0,0,0.2)] transition-[left]',
          checked ? 'left-[19px]' : 'left-[3px]',
        )}
      />
    </button>
  );
}

/** Una tarjeta por color; nombre y tono se guardan al salir del campo. */
function ColorCard({ color }: { color: FilamentColor }) {
  const update = useUpdateFilamentColor();
  const remove = useDeleteFilamentColor();
  const [name, setName] = useState(color.name);
  const [hex, setHex] = useState(color.hex);
  const [error, setError] = useState('');

  const save = (patch: Partial<FilamentColor>) => {
    setError('');
    update.mutate({ id: color.id, ...patch }, { onError: (e) => setError(apiError(e)) });
  };

  const commitName = () => {
    const trimmed = name.trim();
    if (!trimmed) return setName(color.name);
    if (trimmed !== color.name) save({ name: trimmed });
  };

  const commitHex = (value: string) => {
    if (!HEX.test(value)) return setHex(color.hex);
    if (value.toUpperCase() !== color.hex) save({ hex: value });
  };

  return (
    <div
      className={cn(
        'flex flex-col gap-3 rounded-[20px] border bg-white p-3 transition-opacity',
        !color.isActive && 'opacity-60',
      )}
    >
      <label className="relative block h-24 cursor-pointer overflow-hidden rounded-[14px] border border-line" style={{ background: hex }}>
        <input
          type="color"
          value={HEX.test(hex) ? hex : color.hex}
          onChange={(e) => setHex(e.target.value.toUpperCase())}
          onBlur={(e) => commitHex(e.target.value.toUpperCase())}
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
          aria-label={`Tono de ${color.name}`}
        />
        {!color.isActive && (
          <span className="absolute left-2 top-2 rounded-full bg-white/90 px-2 py-0.5 text-xs font-medium">Agotado</span>
        )}
      </label>
      <input
        value={name}
        onChange={(e) => setName(e.target.value)}
        onBlur={commitName}
        maxLength={40}
        className="rounded-md border border-transparent px-1.5 py-1 text-[15px] font-medium outline-none hover:border-line focus:border-forest"
        aria-label="Nombre del color"
      />
      <div className="flex items-center gap-2">
        <input
          value={hex}
          onChange={(e) => setHex(e.target.value.toUpperCase())}
          onBlur={(e) => commitHex(e.target.value.trim().toUpperCase())}
          maxLength={7}
          className="w-[88px] rounded-md border border-line px-2 py-1 font-mono text-xs uppercase outline-none focus:border-forest"
          aria-label="Código hex"
        />
        <div className="ml-auto flex items-center gap-2">
          <Switch
            checked={color.isActive}
            onChange={(v) => save({ isActive: v })}
            label={color.isActive ? 'Desactivar color' : 'Activar color'}
          />
          <button
            type="button"
            onClick={() => {
              if (confirm(`¿Eliminar "${color.name}" de la paleta? Los pedidos ya hechos conservan el color.`)) {
                remove.mutate(color.id, { onError: (e) => setError(apiError(e)) });
              }
            }}
            className="rounded-full p-1.5 text-stone hover:bg-clay-soft hover:text-clay"
            aria-label={`Eliminar ${color.name}`}
          >
            <Trash className="h-4 w-4" />
          </button>
        </div>
      </div>
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}

function NewColorForm({ nextOrder }: { nextOrder: number }) {
  const create = useCreateFilamentColor();
  const [name, setName] = useState('');
  const [hex, setHex] = useState('#E9E1D2');
  const [error, setError] = useState('');

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!name.trim()) return setError('Ponle un nombre al color.');
    if (!HEX.test(hex)) return setError('El código debe tener el formato #RRGGBB.');
    create.mutate(
      { name: name.trim(), hex, order: nextOrder },
      {
        onSuccess: () => setName(''),
        onError: (err) => setError(apiError(err)),
      },
    );
  };

  return (
    <form onSubmit={submit} className="flex flex-wrap items-end gap-3 rounded-[20px] border border-dashed border-line bg-paper p-4">
      <label className="flex flex-col gap-1 text-sm">
        <span className="text-stone-dark">Tono</span>
        <input
          type="color"
          value={hex}
          onChange={(e) => setHex(e.target.value.toUpperCase())}
          className="h-10 w-14 cursor-pointer rounded-md border border-line bg-white"
        />
      </label>
      <label className="flex min-w-[200px] flex-1 flex-col gap-1 text-sm">
        <span className="text-stone-dark">Nombre (como lo ve el cliente)</span>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={40}
          placeholder="Ej: Azul petróleo"
          className="h-10 rounded-md border border-line bg-white px-3 outline-none focus:border-forest"
        />
      </label>
      <button
        type="submit"
        disabled={create.isPending}
        className="flex h-10 items-center gap-2 rounded-full bg-black px-5 text-sm font-medium text-white hover:bg-forest disabled:opacity-60"
      >
        <Plus className="h-4 w-4" /> Agregar color
      </button>
      {error && <p className="w-full text-sm text-destructive">{error}</p>}
    </form>
  );
}

export default function FilamentColors() {
  const { data: colors, isLoading, error } = useFilamentColors();
  const activeCount = colors?.filter((c) => c.isActive).length ?? 0;

  return (
    <div className="panel flex flex-col gap-[18px] p-4 sm:p-6">
      <div className="flex flex-col gap-1.5">
        <h1 className="font-serif text-4xl font-normal leading-[1.05] tracking-tight sm:text-[46px]">Colores de filamento</h1>
        <p className="max-w-2xl text-base text-stone-dark">
          La paleta que el cliente ve en los productos con piezas de color. Si se acaba un filamento, desactívalo y
          desaparece de la tienda sin tocar los productos.
          {colors && ` ${activeCount} de ${colors.length} disponibles.`}
        </p>
      </div>

      {isLoading && <p className="text-stone-dark">Cargando colores…</p>}
      {error && <p className="text-destructive">No pudimos cargar la paleta.</p>}

      {colors && (
        <>
          <NewColorForm nextOrder={colors.length} />
          {colors.length === 0 ? (
            <p className="text-stone-dark">Todavía no hay colores. Agrega los filamentos que tienes en stock.</p>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
              {colors.map((c) => (
                <ColorCard key={c.id} color={c} />
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
