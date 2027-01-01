// Il logo viene ritagliato dai bordi vuoti, ridotto e salvato come testo dentro il documento del negozio:
// resta leggero (il limite è controllato anche dalle regole del database) e si usa subito anche nei PDF.
// Lo sfondo è dentro l'immagine: blu scuro per i loghi chiari, bianco per quelli scuri.
const MAX_WIDTH = 480;
const MAX_HEIGHT = 256;
const MAX_RATIO = 3.5; // larghezza / altezza massima del riquadro
const NAVY = '#0f1f3d';
export const MAX_LOGO_CHARS = 150_000;

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new window.Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Non riesco ad aprire questa immagine. Prova con un file PNG o JPG.'));
    };
    img.src = url;
  });
}

function newCanvas(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx || !width || !height) throw new Error('Non riesco a elaborare questa immagine.');
  return { canvas, ctx };
}

// Riquadro che contiene i pixel visibili, se l'immagine è trasparente, e quanto è chiaro il disegno.
function analyze(ctx: CanvasRenderingContext2D, width: number, height: number) {
  const { data } = ctx.getImageData(0, 0, width, height);
  let left = width;
  let top = height;
  let right = -1;
  let bottom = -1;
  let transparent = 0;
  let light = 0;
  let weight = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const alpha = data[i + 3];
      if (alpha <= 16) {
        transparent++;
        continue;
      }
      if (x < left) left = x;
      if (x > right) right = x;
      if (y < top) top = y;
      if (y > bottom) bottom = y;
      light += ((0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]) / 255) * alpha;
      weight += alpha;
    }
  }
  if (right < 0) throw new Error("L'immagine è completamente trasparente.");
  return {
    box: { x: left, y: top, w: right - left + 1, h: bottom - top + 1 },
    transparent: transparent > width * height * 0.02,
    isLight: light / weight > 0.6,
  };
}

export async function fileToLogo(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error('Scegli un file immagine (PNG o JPG).');
  const img = await loadImage(file);

  const workScale = Math.min(1, 1000 / Math.max(img.naturalWidth, img.naturalHeight));
  const work = newCanvas(Math.round(img.naturalWidth * workScale), Math.round(img.naturalHeight * workScale));
  work.ctx.drawImage(img, 0, 0, work.canvas.width, work.canvas.height);
  const { box, transparent, isLight } = analyze(work.ctx, work.canvas.width, work.canvas.height);

  const ratio = Math.min(MAX_RATIO, Math.max(1, box.w / box.h));
  const height = Math.round(Math.min(MAX_HEIGHT, MAX_WIDTH / ratio));
  const width = Math.round(height * ratio);
  const margin = transparent ? Math.round(height * 0.08) : 0;
  const scale = Math.min((width - margin * 2) / box.w, (height - margin * 2) / box.h);
  const w = box.w * scale;
  const h = box.h * scale;

  const out = newCanvas(width, height);
  out.ctx.fillStyle = transparent && isLight ? NAVY : '#ffffff';
  out.ctx.fillRect(0, 0, width, height);
  out.ctx.imageSmoothingQuality = 'high';
  out.ctx.drawImage(work.canvas, box.x, box.y, box.w, box.h, (width - w) / 2, (height - h) / 2, w, h);

  // PNG per i disegni; se è troppo pesante (una foto) passo a JPG.
  let result = out.canvas.toDataURL('image/png');
  if (result.length > MAX_LOGO_CHARS) result = out.canvas.toDataURL('image/jpeg', 0.85);
  if (result.length > MAX_LOGO_CHARS) throw new Error("L'immagine è troppo pesante: provane una più semplice.");
  return result;
}
