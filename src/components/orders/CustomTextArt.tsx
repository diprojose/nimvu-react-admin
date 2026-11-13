import { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { downloadToteArt, renderToteArt } from '@/lib/tote-art';

interface CustomTextArtProps {
  /** Frase del cliente, con los saltos de renglón que vio en la tienda. */
  text: string;
  /** Nombre del archivo que se descarga, sin extensión. */
  fileName: string;
}

/**
 * Frase de un producto personalizable dentro del detalle de la orden: una
 * miniatura de cómo queda estampada y el botón para bajar el arte de impresión.
 */
export function CustomTextArt({ text, fileName }: CustomTextArtProps) {
  const [thumbnail, setThumbnail] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    renderToteArt(text, 240)
      .then((canvas) => {
        if (active) setThumbnail(canvas.toDataURL('image/png'));
      })
      // Sin miniatura la frase sigue leyéndose en texto; no hace falta avisar.
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [text]);

  const handleDownload = async () => {
    setDownloading(true);
    setError(null);
    try {
      await downloadToteArt(text, `${fileName}.png`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo generar el arte.');
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="mt-2 flex items-start gap-3 rounded-md border border-amber-200 bg-amber-50 p-2">
      {thumbnail && (
        <img src={thumbnail} alt="" className="w-16 shrink-0 rounded-sm" />
      )}
      <div className="min-w-0 space-y-1.5">
        <p className="text-xs font-semibold uppercase tracking-wide text-amber-800">Frase a estampar</p>
        <p className="whitespace-pre-line text-sm font-medium text-gray-900">{text}.</p>
        <Button type="button" variant="outline" size="sm" onClick={handleDownload} disabled={downloading}>
          <Download className="mr-1.5 h-3.5 w-3.5" />
          {downloading ? 'Generando…' : 'Descargar arte'}
        </Button>
        {error && <p className="text-xs font-medium text-red-600">{error}</p>}
      </div>
    </div>
  );
}
