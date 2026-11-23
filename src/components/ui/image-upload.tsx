import { useCallback, useState } from 'react';
import { useDropzone } from 'react-dropzone';
import { Loader2, Plus, Upload, X } from 'lucide-react';
import api from '@/services/api';
import { cn } from '@/lib/utils';

interface ImageUploadProps {
  value: string[];
  onChange: (value: string[]) => void;
  disabled?: boolean;
}

export function ImageUpload({ value, onChange, disabled }: ImageUploadProps) {
  const [loading, setLoading] = useState(false);

  const onDrop = useCallback(async (acceptedFiles: File[]) => {
    try {
      setLoading(true);
      const newUrls: string[] = [];

      for (const file of acceptedFiles) {
        const formData = new FormData();
        formData.append('file', file);

        const { data } = await api.post('/files/upload', formData);

        newUrls.push(data.url);
      }

      onChange([...value, ...newUrls]);
    } catch (error) {
      console.error('Error uploading image:', error);
      alert('No se pudo subir la imagen. Intenta de nuevo.');
    } finally {
      setLoading(false);
    }
  }, [value, onChange]);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: {
      'image/*': ['.png', '.jpg', '.jpeg', '.webp']
    },
    disabled: disabled || loading,
    multiple: true
  });

  const handleRemove = (urlToRemove: string) => {
    onChange(value.filter((url) => url !== urlToRemove));
  };

  const handleSetMain = (urlToMakeMain: string) => {
    const newUrls = [urlToMakeMain, ...value.filter((url) => url !== urlToMakeMain)];
    onChange(newUrls);
  };

  // Un solo recuadro de subida: grande si no hay fotos, como tile "Agregar" si ya hay.
  const dropzone = (compact: boolean) => (
    <div
      {...getRootProps()}
      className={cn(
        'flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-2xl border-[1.5px] border-dashed border-[#CFC8B8] text-center text-[13px] font-medium text-stone-dark transition-colors hover:bg-paper',
        compact ? 'aspect-square' : 'h-32 px-4',
        isDragActive && 'border-forest bg-sage-soft',
        (disabled || loading) && 'cursor-not-allowed opacity-50',
      )}
    >
      <input {...getInputProps()} />
      {loading ? <Loader2 className="h-5 w-5 animate-spin" /> : compact ? <Plus className="h-5 w-5" /> : <Upload className="h-5 w-5" />}
      {loading ? 'Subiendo…' : compact ? 'Agregar' : 'Arrastra imágenes aquí o haz clic para seleccionar'}
    </div>
  );

  if (value.length === 0) return dropzone(false);

  return (
    <div className="space-y-2.5">
      <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4">
        {value.map((url, index) => (
          <div
            key={url}
            className={cn(
              'group relative overflow-hidden rounded-2xl bg-cream',
              index === 0 ? 'col-span-2 row-span-2 aspect-square' : 'aspect-square',
            )}
          >
            <img src={url} alt="" className="h-full w-full object-cover" />
            <div className="absolute left-2.5 top-2.5 z-10">
              {index === 0 ? (
                <span className="rounded-full bg-black px-2.5 py-1 text-xs font-medium text-white">Principal</span>
              ) : (
                <button
                  type="button"
                  onClick={() => handleSetMain(url)}
                  className="rounded-full bg-white/90 px-2.5 py-1 text-xs font-medium opacity-100 transition-opacity hover:bg-white sm:opacity-0 sm:group-hover:opacity-100"
                >
                  Hacer principal
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={() => handleRemove(url)}
              aria-label="Quitar imagen"
              className="absolute right-2 top-2 z-10 flex h-7 w-7 items-center justify-center rounded-full bg-white/90 text-destructive opacity-100 transition-opacity hover:bg-white sm:opacity-0 sm:group-hover:opacity-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        ))}
        {dropzone(true)}
      </div>
      <p className="text-[13px] text-muted-foreground">
        {value.length} {value.length === 1 ? 'foto' : 'fotos'} · la primera es la principal. Arrastra nuevas imágenes al recuadro "Agregar".
      </p>
    </div>
  );
}
