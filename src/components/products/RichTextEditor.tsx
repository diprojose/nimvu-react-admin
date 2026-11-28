import { useState } from 'react';
import ReactQuill from 'react-quill-new';
import 'react-quill-new/dist/quill.snow.css';
import { Code, Eye } from 'lucide-react';

type Mode = 'visual' | 'html';

interface RichTextEditorProps {
  value: string;
  onChange: (value: string) => void;
}

/**
 * Editor visual con un modo "HTML" para pegar o corregir el código a mano.
 * Al volver al modo visual, Quill descarta lo que no sabe representar
 * (tablas, divs con clases, estilos propios).
 */
export function RichTextEditor({ value, onChange }: RichTextEditorProps) {
  const [mode, setMode] = useState<Mode>('visual');

  const tabClass = (active: boolean) =>
    `inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm transition-colors ${
      active ? 'bg-forest text-white' : 'text-[#5C5648] hover:bg-[#EFEAE0]'
    }`;

  return (
    <div className="space-y-2">
      <div className="flex justify-end gap-1">
        <button type="button" className={tabClass(mode === 'visual')} onClick={() => setMode('visual')}>
          <Eye className="h-4 w-4" />
          Visual
        </button>
        <button type="button" className={tabClass(mode === 'html')} onClick={() => setMode('html')}>
          <Code className="h-4 w-4" />
          HTML
        </button>
      </div>

      {mode === 'visual' ? (
        <ReactQuill theme="snow" value={value} onChange={onChange} />
      ) : (
        <>
          <textarea
            value={value}
            onChange={(e) => onChange(e.target.value)}
            spellCheck={false}
            placeholder="<h2>Título</h2>&#10;<p>Texto del producto…</p>"
            className="min-h-[260px] w-full rounded-md border border-[#D9D2C3] bg-[#FBF9F5] p-3 font-mono text-sm leading-relaxed outline-none focus:border-forest"
          />
          <p className="text-xs text-[#7A7363]">
            Pega o edita el HTML y vuelve a "Visual" para ver cómo queda. Se conservan títulos, negrita,
            cursiva, listas, enlaces, imágenes y citas; tablas y estilos propios se eliminan.
          </p>
        </>
      )}
    </div>
  );
}
