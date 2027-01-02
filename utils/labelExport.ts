import QRCode from 'qrcode';
import JSZip from 'jszip';
import { Product } from '../types';
import { variantKey } from '../constants';
import { MAIN_SHOP } from './shops';
import { LabelRow, labelRows } from './labelRows';

// Etichetta 40x30mm alla risoluzione 203dpi della Phomemo M220 (~8 px/mm).
const LABEL_WIDTH = 320;
const LABEL_HEIGHT = 240;
const QR_SIZE = 170;
const MARGIN = 14;
// La stampante ha un po' di gioco: il disegno è rimpicciolito e centrato, leggermente in alto.
const SAFE_SCALE = 0.92;
const OFFSET_X = 17;
const OFFSET_Y = 5;

interface LabelSpec {
  fileName: string;
  nome: string;
  colore: string;
  taglia: string;
  prezzo: number;
  url: string;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new window.Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

function fitFontSize(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxPx: number,
  minPx: number,
  bold: boolean
): number {
  for (let size = maxPx; size >= minPx; size -= 1) {
    ctx.font = `${bold ? 'bold ' : ''}${size}px Arial, sans-serif`;
    if (ctx.measureText(text).width <= maxWidth) return size;
  }
  return minPx;
}

function wrapByLength(ctx: CanvasRenderingContext2D, text: string, maxLength: number): string[] {
  const words = text.split(' ');
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxLength) {
      current = candidate;
      continue;
    }
    if (current) {
      lines.push(current);
      current = '';
    }
    if (ctx.measureText(word).width <= maxLength) {
      current = word;
      continue;
    }
    // Parola singola troppo lunga: la spezza carattere per carattere.
    let piece = '';
    for (const ch of word) {
      const test = piece + ch;
      if (ctx.measureText(test).width <= maxLength || !piece) {
        piece = test;
      } else {
        lines.push(piece);
        piece = ch;
      }
    }
    current = piece;
  }
  if (current) lines.push(current);
  return lines;
}

// Cerca il font piu' grande per cui il nome entra in al massimo 2 "righe" (colonne verticali).
function fitVerticalName(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxLength: number,
  maxPx: number,
  minPx: number
): { size: number; lines: string[] } {
  let fallback: { size: number; lines: string[] } | null = null;
  for (let size = maxPx; size >= minPx; size -= 1) {
    ctx.font = `bold ${size}px Arial, sans-serif`;
    const lines = wrapByLength(ctx, text, maxLength);
    if (lines.length <= 2) return { size, lines };
    fallback = { size, lines };
  }
  return fallback as { size: number; lines: string[] };
}

async function renderLabelCanvas(spec: LabelSpec): Promise<HTMLCanvasElement> {
  const canvas = document.createElement('canvas');
  canvas.width = LABEL_WIDTH;
  canvas.height = LABEL_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas non supportato da questo browser.');

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, LABEL_WIDTH, LABEL_HEIGHT);
  ctx.fillStyle = '#000000';
  ctx.setTransform(SAFE_SCALE, 0, 0, SAFE_SCALE, OFFSET_X, OFFSET_Y);
  ctx.imageSmoothingEnabled = false;

  // QR in alto a sinistra.
  const qrDataUrl = await QRCode.toDataURL(spec.url, { margin: 0, width: Math.round(QR_SIZE * SAFE_SCALE), color: { dark: '#000000', light: '#ffffff' } });
  const qrImg = await loadImage(qrDataUrl);
  const qrTop = 14;
  ctx.drawImage(qrImg, MARGIN, qrTop, QR_SIZE, QR_SIZE);

  // Colore/taglia + prezzo, in orizzontale, sotto al QR.
  const stripTop = qrTop + QR_SIZE + 8;
  const stripWidth = QR_SIZE;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';

  const varianteText = `${spec.colore} / ${spec.taglia}`;
  const varSize = fitFontSize(ctx, varianteText, stripWidth, 16, 9, false);
  ctx.font = `${varSize}px Arial, sans-serif`;
  ctx.fillText(varianteText, MARGIN, stripTop);

  const prezzoText = `€ ${spec.prezzo.toFixed(2)}`;
  const prezzoSize = fitFontSize(ctx, prezzoText, stripWidth, 20, 10, true);
  ctx.font = `bold ${prezzoSize}px Arial, sans-serif`;
  ctx.fillText(prezzoText, MARGIN, stripTop + varSize * 1.15 + 4);

  // Nome prodotto in verticale (si legge inclinando la testa a destra), sulla colonna
  // a destra del QR: sfrutta tutta l'altezza dell'etichetta per un carattere piu' grande.
  const nameColLeft = MARGIN + QR_SIZE + 12;
  const nameColTop = 10;
  const nameColBottom = LABEL_HEIGHT - 10;
  const nameColHeight = nameColBottom - nameColTop;
  const nameColWidth = LABEL_WIDTH - nameColLeft - 8;

  const { size: nomeSize, lines: nomeLines } = fitVerticalName(ctx, spec.nome, nameColHeight, 32, 8);
  ctx.font = `bold ${nomeSize}px Arial, sans-serif`;
  const colWidth = nameColWidth / nomeLines.length;

  nomeLines.forEach((line, i) => {
    const lineLength = ctx.measureText(line).width;
    const colCenterX = nameColLeft + colWidth * i + colWidth / 2;
    const originY = nameColTop + (nameColHeight + lineLength) / 2;

    ctx.save();
    ctx.translate(colCenterX, originY);
    ctx.rotate(-Math.PI / 2);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(line, 0, 0);
    ctx.restore();
  });

  return canvas;
}

function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("Impossibile generare l'immagine."))), 'image/png');
  });
}

function buildSaleUrl(shopId: string, sku: string, variant: string | null): string {
  const base = window.location.origin + window.location.pathname;
  const params = new URLSearchParams();
  // Le etichette di Alvares Shop restano identiche a quelle già stampate.
  if (shopId !== MAIN_SHOP.id) params.set('negozio', shopId);
  params.set('vendi', sku);
  if (variant) params.set('variante', variant);
  return `${base}?${params.toString()}`;
}

function slugify(text: string): string {
  return text.replace(/[^a-zA-Z0-9_-]+/g, '-');
}

function specFor(row: LabelRow, shopId: string): LabelSpec {
  const { product, colore, taglia } = row;
  const key = colore && taglia ? variantKey(colore, taglia) : null;
  return {
    fileName: [product.sku, colore, taglia].filter((x): x is string => !!x).map(slugify).join('_'),
    nome: product.name,
    colore: colore ?? '-',
    taglia: taglia ?? '-',
    prezzo: product.salePrice,
    url: buildSaleUrl(shopId, product.sku, key),
  };
}

// Pagina di stampa: un'etichetta da 40×30 mm per foglio, senza margini.
export function printDocument(images: string[]): string {
  return `<!doctype html><html lang="it"><head><meta charset="utf-8"><title>Etichette QR</title><style>
@page { size: 40mm 30mm; margin: 0 }
html, body { margin: 0; padding: 0 }
div { width: 40mm; height: 29.8mm; overflow: hidden; break-after: page; page-break-after: always }
div:last-child { break-after: auto; page-break-after: auto }
img { display: block; width: 40mm; height: 29.8mm }
</style></head><body>${images.map((src) => `<div><img src="${src}" alt=""></div>`).join('')}</body></html>`;
}

/** Apre la finestra di stampa del computer con tutte le etichette richieste, nell'ordine dato. */
export async function printQrLabels(requests: { row: LabelRow; copies: number }[], shopId: string): Promise<void> {
  const images: string[] = [];
  for (const { row, copies } of requests) {
    if (copies <= 0) continue;
    const image = (await renderLabelCanvas(specFor(row, shopId))).toDataURL('image/png');
    for (let i = 0; i < copies; i += 1) images.push(image);
  }
  if (images.length === 0) throw new Error('Nessuna etichetta da stampare.');

  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
  document.body.appendChild(frame);
  const doc = frame.contentDocument;
  const win = frame.contentWindow;
  if (!doc || !win) {
    frame.remove();
    throw new Error('Questo browser non permette la stampa diretta: scarica le immagini.');
  }
  doc.open();
  doc.write(printDocument(images));
  doc.close();
  await Promise.all(Array.from(doc.images).map((img) => img.decode().catch(() => undefined)));
  win.addEventListener('afterprint', () => setTimeout(() => frame.remove(), 500), { once: true });
  setTimeout(() => frame.remove(), 10 * 60 * 1000);
  win.focus();
  win.print();
}

export async function exportQrLabels(products: Product[], shopId: string): Promise<void> {
  const specs = labelRows(products).map((row) => specFor(row, shopId));

  if (specs.length === 0) {
    throw new Error('Nessuna variante con scorta disponibile da etichettare.');
  }

  const zip = new JSZip();
  for (const spec of specs) {
    const canvas = await renderLabelCanvas(spec);
    const blob = await canvasToPngBlob(canvas);
    zip.file(`${spec.fileName}.png`, blob);
  }

  const zipBlob = await zip.generateAsync({ type: 'blob' });
  const url = URL.createObjectURL(zipBlob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `etichette-qr-${new Date().toISOString().slice(0, 10)}.zip`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
