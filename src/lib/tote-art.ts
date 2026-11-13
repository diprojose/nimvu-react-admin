/**
 * Arte de impresión del tote bag personalizable.
 *
 * Gemelo de nimvu-store/lib/tote-art.ts: las medidas (TOTE_ART) y
 * `layoutToteText` deben ser idénticos a los de la tienda, porque de ellos
 * depende que el bolso estampado sea el que el cliente vio en la vista previa.
 * Si se toca uno, se toca el otro.
 */
import openSans600 from '@fontsource/open-sans/files/open-sans-latin-600-normal.woff2?url';

export const TOTE_ART = {
  width: 1000,
  height: 1292,
  radius: 96,
  color: '#C5572E',
  textColor: '#FBF3E7',
  dotColor: '#141414',
  textX: 100,
  firstBaseline: 254,
  textBottom: 1050,
  fontSize: 168,
  minFontSize: 96,
  fontStep: 6,
  lineHeight: 1.1,
  fontWeight: 600,
  dotRadius: 0.092,
  dotGap: 0.14,
  logoX: 790,
  logoY: 1113,
  logoScale: 0.144,
} as const;

/**
 * Isologo de marca (isologo-nimvu.svg, lienzo de 800×800): el arco es una
 * figura rellena y el punto un círculo. `originX/Y` es la esquina del dibujo
 * dentro del lienzo, para poder ubicarlo por su borde.
 */
const ISOLOGO = {
  arch:
    'M571.35,499.4h181.39c12.33,0,22.05-10.48,21.2-22.78C766.99,376.16,751,285.3,714.54,214.64' +
    'c-68.76-133.28-213.33-193.42-317-193.42c-103.28,0-242.94,61.04-311.63,193.42' +
    'C16.85,347.75,26.09,551.45,26.78,757.6c0.04,11.71,9.51,21.19,21.22,21.19h183.45' +
    'c11.65,0,21.03-9.47,21.02-21.12c0-0.07,0-0.14,0-0.21c0-77.1-5.03-182.39,0-268.88' +
    'c3.12-53.57,2.35-100.53,10.75-134.24c27.1-108.78,94.62-118.2,139.7-118.2' +
    'c43.62,0,111.56,30.59,134.32,134.32c6.56,29.9,10.54,67.42,12.93,108.93' +
    'C550.81,490.6,560.11,499.4,571.35,499.4z',
  dot: { cx: 663.5, cy: 668.64, r: 110.14 },
  originX: 26.8,
  originY: 21.2,
} as const;

interface ToteLayout {
  fontSize: number;
  lines: string[];
  lastLineWidth: number;
}

type MeasureEm = (text: string) => number;

function layoutToteText(text: string, measure: MeasureEm): ToteLayout | null {
  const { fontSize, minFontSize, fontStep, lineHeight, textX, width } = TOTE_ART;
  const maxWidth = width - textX * 2;
  const maxHeight = TOTE_ART.textBottom - TOTE_ART.firstBaseline;
  const dotEm = TOTE_ART.dotGap + TOTE_ART.dotRadius * 2;
  const paragraphs = text.split('\n');

  for (let size = fontSize; size >= minFontSize; size -= fontStep) {
    const limit = maxWidth / size;
    const lines: string[] = [];
    let fits = true;

    paragraphs.forEach((paragraph, p) => {
      const isLastParagraph = p === paragraphs.length - 1;
      const words = paragraph.split(' ');
      let current = '';

      words.forEach((word, w) => {
        const isLastWord = isLastParagraph && w === words.length - 1;
        const candidate = current ? `${current} ${word}` : word;
        const extra = isLastWord ? dotEm : 0;

        if (measure(candidate) + extra <= limit) {
          current = candidate;
          return;
        }
        if (current) lines.push(current);
        current = word;
        if (measure(word) + extra > limit) fits = false;
      });

      if (current) lines.push(current);
    });

    const height = (lines.length - 1) * size * lineHeight;
    if (fits && height <= maxHeight) {
      return { fontSize: size, lines, lastLineWidth: measure(lines[lines.length - 1]) * size };
    }
  }

  return null;
}

// Nombre propio para no chocar con un "Open Sans" instalado en el computador,
// que podría ser otra versión y partir los renglones distinto.
const FONT_FAMILY = 'Nimvu Tote';
let fontPromise: Promise<unknown> | null = null;

/** Carga la tipografía del estampado una sola vez, la primera que haga falta. */
function loadToteFont() {
  if (!fontPromise) {
    const face = new FontFace(FONT_FAMILY, `url(${openSans600})`, { weight: '600' });
    fontPromise = face.load().then((loaded) => document.fonts.add(loaded));
  }
  return fontPromise;
}

/**
 * Dibuja el recuadro con la frase. `pixelWidth` es el ancho del resultado: 3000
 * para imprimir (unos 25 cm a 300 dpi), algo pequeño para una miniatura.
 *
 * La frase llega con los saltos de renglón que el cliente vio en la tienda, así
 * que aquí normalmente no hay nada que partir: solo se elige el tamaño de letra.
 */
export async function renderToteArt(text: string, pixelWidth = 3000): Promise<HTMLCanvasElement> {
  await loadToteFont();

  const a = TOTE_ART;
  const scale = pixelWidth / a.width;
  const canvas = document.createElement('canvas');
  canvas.width = pixelWidth;
  canvas.height = Math.round(a.height * scale);

  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('El navegador no permite dibujar el arte.');
  ctx.scale(scale, scale);

  ctx.font = `${a.fontWeight} 100px "${FONT_FAMILY}"`;
  const layout = layoutToteText(text, (t) => ctx.measureText(t).width / 100);
  if (!layout) throw new Error('La frase no cabe en el recuadro.');

  // Recuadro
  ctx.fillStyle = a.color;
  ctx.beginPath();
  ctx.roundRect(0, 0, a.width, a.height, a.radius);
  ctx.fill();

  // Frase
  const lineStep = layout.fontSize * a.lineHeight;
  ctx.font = `${a.fontWeight} ${layout.fontSize}px "${FONT_FAMILY}"`;
  ctx.fillStyle = a.textColor;
  ctx.textBaseline = 'alphabetic';
  layout.lines.forEach((line, i) => ctx.fillText(line, a.textX, a.firstBaseline + i * lineStep));

  // Punto negro que cierra la frase
  const dotR = layout.fontSize * a.dotRadius;
  const lastBaseline = a.firstBaseline + (layout.lines.length - 1) * lineStep;
  ctx.fillStyle = a.dotColor;
  ctx.beginPath();
  ctx.arc(
    a.textX + layout.lastLineWidth + layout.fontSize * a.dotGap + dotR,
    lastBaseline - dotR,
    dotR,
    0,
    Math.PI * 2,
  );
  ctx.fill();

  // Isologo
  ctx.save();
  ctx.translate(a.logoX, a.logoY);
  ctx.scale(a.logoScale, a.logoScale);
  ctx.translate(-ISOLOGO.originX, -ISOLOGO.originY);
  ctx.fillStyle = a.textColor;
  ctx.fill(new Path2D(ISOLOGO.arch));
  ctx.fillStyle = a.dotColor;
  ctx.beginPath();
  ctx.arc(ISOLOGO.dot.cx, ISOLOGO.dot.cy, ISOLOGO.dot.r, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  return canvas;
}

/** Descarga el arte en PNG a tamaño de impresión. */
export async function downloadToteArt(text: string, fileName: string) {
  const canvas = await renderToteArt(text);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('No se pudo generar el archivo.');

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
}
