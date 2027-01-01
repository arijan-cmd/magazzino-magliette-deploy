import jsPDF from 'jspdf';
import autoTable, { CellHookData, UserOptions } from 'jspdf-autotable';
import { BlankGarment, Product, Sale } from '../types';
import { formatCurrency, sortSizes, variantKey } from '../constants';
import {
  ChartPoint,
  localDay,
  formatDay,
  pieceLabel,
  rangeLabel,
  reorderList,
  ReorderItem,
  SalesFilter,
  stockGrid,
  summarizeSales,
  variantLabel,
} from './reportData';

export interface InventoryExportOptions {
  onlyInStock: boolean;
  includePrices: boolean;
  includeVariants: boolean;
  categories: string[] | null; // null = tutte
}

export interface BlankStockExportOptions {
  onlyInStock: boolean;
}

export interface PdfFile {
  doc: jsPDF;
  filename: string;
}

interface LoadedImage {
  dataUrl: string;
  width: number;
  height: number;
  format: 'JPEG' | 'PNG' | 'WEBP';
}

type RGB = [number, number, number];
const NAVY: RGB = [15, 31, 61];
const CORAL: RGB = [255, 107, 74];
const AZURE: RGB = [191, 221, 235];
const TINT: RGB = [234, 244, 248];
const SOFT: RGB = [76, 96, 138];
const LINE: RGB = [219, 229, 238];
const LOW: RGB = [255, 217, 208];
const LOW_TEXT: RGB = [122, 35, 18];

const MARGIN = 14;
const PAGE_BOTTOM = 280;

function getImageFormat(dataUrl: string): LoadedImage['format'] {
  if (dataUrl.startsWith('data:image/png')) return 'PNG';
  if (dataUrl.startsWith('data:image/webp')) return 'WEBP';
  return 'JPEG';
}

// Le foto vengono mostrate in un quadratino di ~16 mm: le ridimensioniamo a 160 px
// (circa 250 dpi) e le ricomprimiamo in JPEG, così il PDF resta leggero.
const THUMB_PX = 160;
const THUMB_QUALITY = 0.72;
const imageCache = new Map<string, Promise<LoadedImage | null>>();

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new window.Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

async function fetchThumbnail(url: string): Promise<LoadedImage | null> {
  try {
    const response = await fetch(url);
    if (!response.ok) return null;
    const originalUrl = await blobToDataUrl(await response.blob());
    const img = await loadHtmlImage(originalUrl);
    const scale = Math.min(1, THUMB_PX / Math.max(img.naturalWidth, img.naturalHeight));
    const width = Math.max(1, Math.round(img.naturalWidth * scale));
    const height = Math.max(1, Math.round(img.naturalHeight * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return { dataUrl: originalUrl, width: img.naturalWidth, height: img.naturalHeight, format: getImageFormat(originalUrl) };
    ctx.fillStyle = '#ffffff'; // JPEG non ha trasparenza
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);
    return { dataUrl: canvas.toDataURL('image/jpeg', THUMB_QUALITY), width, height, format: 'JPEG' };
  } catch {
    return null;
  }
}

// Stessa foto → una sola scaricata e ridimensionata
function loadImage(url: string | null | undefined): Promise<LoadedImage | null> {
  if (!url) return Promise.resolve(null);
  let cached = imageCache.get(url);
  if (!cached) {
    cached = fetchThumbnail(url);
    imageCache.set(url, cached);
  }
  return cached;
}

function drawPhoto(doc: jsPDF, image: LoadedImage | null | undefined, x: number, y: number, size: number) {
  if (image) {
    const ratio = Math.min(size / image.width, size / image.height);
    const w = image.width * ratio;
    const h = image.height * ratio;
    doc.addImage(image.dataUrl, image.format, x + (size - w) / 2, y + (size - h) / 2, w, h);
  } else {
    doc.setFillColor(...TINT);
    doc.roundedRect(x, y, size, size, 1.5, 1.5, 'F');
  }
}

function newDocument(): jsPDF {
  return new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
}

function text(doc: jsPDF, value: string, x: number, y: number, size: number, color: RGB = NAVY, bold = false, align: 'left' | 'right' | 'center' = 'left') {
  doc.setFont('helvetica', bold ? 'bold' : 'normal');
  doc.setFontSize(size);
  doc.setTextColor(...color);
  doc.text(value, x, y, { align });
}

// Nome e logo del negozio scritti nell'intestazione dei PDF.
let reportShopName = 'T-Shirt Shop';
let reportShopLogo: string | undefined;
export function setReportShop(name: string, logo?: string): void {
  reportShopName = name;
  reportShopLogo = logo;
}

const LOGO_MM = 18; // altezza del logo
const LOGO_MAX_MM = 52; // larghezza massima

// Intestazione blu con riga corallo; restituisce la posizione da cui continuare
function drawHeader(doc: jsPDF, title: string, subtitle: string): number {
  const width = doc.internal.pageSize.getWidth();
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  const size = reportShopLogo ? doc.getImageProperties(reportShopLogo) : null;
  const logoScale = size ? Math.min(LOGO_MM / size.height, LOGO_MAX_MM / size.width) : 0;
  const logoW = size ? size.width * logoScale : 0;
  const logoH = size ? size.height * logoScale : 0;
  const logoSpace = size ? logoW + 6 : 0;
  const lines: string[] = doc.splitTextToSize(`${reportShopName} · ${subtitle}`, width - MARGIN * 2 - logoSpace);
  const height = 26 + lines.length * 4.4;
  doc.setFillColor(...NAVY);
  doc.rect(0, 0, width, height, 'F');
  doc.setFillColor(...CORAL);
  doc.rect(0, height, width, 1.4, 'F');
  text(doc, title, MARGIN, 16, 19, [255, 255, 255], true);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(...AZURE);
  doc.text(lines, MARGIN, 24);
  if (reportShopLogo && size) {
    const format = reportShopLogo.startsWith('data:image/jpeg') ? 'JPEG' : 'PNG';
    doc.addImage(reportShopLogo, format, width - MARGIN - logoW, (height - logoH) / 2, logoW, logoH);
  }
  return height + 9;
}

function drawBoxes(doc: jsPDF, y: number, boxes: [string, string][]): number {
  const width = doc.internal.pageSize.getWidth() - MARGIN * 2;
  const gap = 3;
  const w = (width - gap * (boxes.length - 1)) / boxes.length;
  boxes.forEach(([label, value], i) => {
    const x = MARGIN + i * (w + gap);
    doc.setFillColor(...TINT);
    doc.roundedRect(x, y, w, 18, 2, 2, 'F');
    text(doc, label, x + 4, y + 6, 8, SOFT, true);
    text(doc, value, x + 4, y + 14, 15, NAVY, true);
  });
  return y + 26;
}

function drawFooter(doc: jsPDF) {
  const pageCount = doc.getNumberOfPages();
  const height = doc.internal.pageSize.getHeight();
  const right = doc.internal.pageSize.getWidth() - MARGIN;
  const now = new Date().toLocaleString('it-IT', { dateStyle: 'short', timeStyle: 'short' });
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    text(doc, `Generato il ${now}`, MARGIN, height - 8, 8, SOFT);
    text(doc, `Pagina ${i} di ${pageCount}`, right, height - 8, 8, SOFT, false, 'right');
  }
}

function lastY(doc: jsPDF): number {
  return (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;
}

function tableStyle(extra: UserOptions): UserOptions {
  return {
    theme: 'plain',
    margin: { left: MARGIN, right: MARGIN, bottom: 16 },
    headStyles: { fillColor: NAVY, textColor: 255, fontStyle: 'bold' },
    footStyles: { textColor: NAVY, fontStyle: 'bold', lineColor: NAVY, lineWidth: { top: 0.5 } },
    rowPageBreak: 'avoid',
    ...extra,
    styles: { font: 'helvetica', fontSize: 9, cellPadding: 2.5, valign: 'middle', textColor: NAVY, lineColor: LINE, lineWidth: { bottom: 0.2 }, ...extra.styles },
  };
}

// Numeri allineati a destra anche in intestazione e totale
function alignColumns(data: CellHookData, aligns: Record<number, 'center' | 'right'>) {
  const align = aligns[data.column.index];
  if (align) data.cell.styles.halign = align;
}

function drawChart(doc: jsPDF, y: number, points: ChartPoint[]): number {
  const width = doc.internal.pageSize.getWidth() - MARGIN * 2;
  const height = 30;
  const max = Math.max(...points.map((p) => p.total), 1);
  const slot = width / points.length;
  const barWidth = Math.min(slot * 0.7, 20);
  const dense = points.length > 12;
  points.forEach((p, i) => {
    const center = MARGIN + slot * i + slot / 2;
    const h = (p.total / max) * height;
    const top = y + 5 + height - h;
    doc.setFillColor(...(p.total === max ? CORAL : NAVY));
    if (h > 0) doc.rect(center - barWidth / 2, top, barWidth, h, 'F');
    if (p.total > 0) text(doc, `${Math.round(p.total)}`, center, top - 1.2, dense ? 6 : 8, NAVY, true, 'center');
    if (!dense || i % 3 === 0) text(doc, p.label, center, y + height + 9, dense ? 6.5 : 8, SOFT, false, 'center');
  });
  return y + height + 17;
}

export async function buildSalesPDF(sales: Sale[], products: Product[], filter: SalesFilter): Promise<PdfFile> {
  const summary = summarizeSales(sales, products, filter);
  const doc = newDocument();

  const subtitle = [
    rangeLabel(filter),
    filter.paymentMethod === 'all' ? 'tutti i pagamenti' : filter.paymentMethod === 'contanti' ? 'solo contanti' : 'solo carta',
    ...(filter.categories ? [`categorie: ${filter.categories.join(', ')}`] : []),
  ].join(' · ');
  let y = drawHeader(doc, 'Report vendite', subtitle);

  y = drawBoxes(doc, y, [
    ['Incasso', formatCurrency(summary.total)],
    ['Pezzi venduti', String(summary.pieces)],
    ['Contanti', formatCurrency(summary.cash)],
    ['Carta', formatCurrency(summary.card)],
  ]);

  if (summary.products.length === 0) {
    text(doc, 'Nessuna vendita in questo periodo.', MARGIN, y + 4, 10, SOFT);
  } else {
    text(doc, `Incasso per ${summary.chartUnit} (€)`, MARGIN, y, 11, NAVY, true);
    y = drawChart(doc, y + 2, summary.chart);
    text(doc, 'Cosa si è venduto (dal più venduto)', MARGIN, y, 11, NAVY, true);

    const images = await Promise.all(summary.products.map((p) => loadImage(p.image)));
    autoTable(
      doc,
      tableStyle({
        startY: y + 3,
        head: [['', 'Prodotto', 'Colore e taglia', 'Pezzi', 'Incasso']],
        body: summary.products.map((p) => [
          '',
          `${p.name}\n${p.sku}`,
          p.variants.map((v) => `${variantLabel(v.color, v.size) || 'Unica'} ×${v.quantity}`).join(' · '),
          String(p.quantity),
          formatCurrency(p.total),
        ]),
        foot: [['', 'Totale', '', String(summary.pieces), formatCurrency(summary.total)]],
        showFoot: 'lastPage',
        columnStyles: { 0: { cellWidth: 18 }, 1: { cellWidth: 52, fontStyle: 'bold' }, 3: { cellWidth: 16 }, 4: { cellWidth: 26 } },
        didParseCell: (data) => {
          alignColumns(data, { 3: 'right', 4: 'right' });
          if (data.section === 'body') data.cell.styles.minCellHeight = 17;
        },
        didDrawCell: (data) => {
          if (data.section === 'body' && data.column.index === 0) {
            drawPhoto(doc, images[data.row.index], data.cell.x + 1.5, data.cell.y + (data.cell.height - 14) / 2, 14);
          }
        },
      })
    );
  }

  drawFooter(doc);
  return { doc, filename: `report-vendite-${localDay(new Date())}.pdf` };
}

export async function buildInventoryPDF(products: Product[], options: InventoryExportOptions): Promise<PdfFile> {
  const filtered = products
    .filter((p) => (options.onlyInStock ? p.quantity > 0 : true))
    .filter((p) => !options.categories || options.categories.includes(p.category));
  const doc = newDocument();

  const subtitle = [
    `situazione al ${formatDay(localDay(new Date()))}`,
    options.categories ? `categorie: ${options.categories.join(', ')}` : 'tutte le categorie',
    ...(options.onlyInStock ? ['solo disponibili'] : []),
  ].join(' · ');
  let y = drawHeader(doc, 'Inventario', subtitle);

  const pieces = filtered.reduce((sum, p) => sum + p.quantity, 0);
  const grids = filtered.map((p) => (options.includeVariants ? stockGrid(p) : null));
  const empty = filtered.reduce((sum, p) => sum + (stockGrid(p)?.rows.reduce((n, r) => n + r.cells.filter((q) => q <= 0).length, 0) ?? (p.quantity <= 0 ? 1 : 0)), 0);
  const value = filtered.reduce((sum, p) => sum + p.quantity * p.purchasePrice, 0);

  y = drawBoxes(doc, y, [
    ['Pezzi in magazzino', String(pieces)],
    ['Prodotti', String(filtered.length)],
    ['Varianti finite', String(empty)],
    ...(options.includePrices ? ([['Valore al costo', formatCurrency(value)]] as [string, string][]) : []),
  ]);

  if (options.includeVariants) {
    doc.setFillColor(...CORAL);
    doc.rect(MARGIN, y - 3, 3.5, 3.5, 'F');
    text(doc, 'Finita (0)', MARGIN + 5.5, y, 8, SOFT);
    doc.setFillColor(...LOW);
    doc.rect(MARGIN + 28, y - 3, 3.5, 3.5, 'F');
    text(doc, 'Ultimo pezzo (1)', MARGIN + 33.5, y, 8, SOFT);
    y += 7;
  }

  const images = await Promise.all(filtered.map((p) => loadImage(p.images[0])));
  const PHOTO = 18;
  const gridX = MARGIN + PHOTO + 4;
  const right = doc.internal.pageSize.getWidth() - MARGIN;

  filtered.forEach((p, index) => {
    const grid = grids[index];
    const needed = 8 + (grid ? 7 + grid.rows.length * 6.6 : 14);
    if (y + Math.max(needed, PHOTO) > PAGE_BOTTOM && needed < PAGE_BOTTOM - 20) {
      doc.addPage();
      y = 18;
    }
    const top = y;
    const startPage = doc.getNumberOfPages();
    drawPhoto(doc, images[index], MARGIN, top, PHOTO);

    const stockLabel = options.includePrices ? `${pieceLabel(p.quantity)} · ${formatCurrency(p.salePrice)}` : pieceLabel(p.quantity);
    text(doc, stockLabel, right, top + 4, 9, NAVY, true, 'right');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    const nameLines: string[] = doc.splitTextToSize(p.name, right - gridX - 48);
    const name = nameLines.length > 1 ? `${nameLines[0].trimEnd()}…` : nameLines[0];
    text(doc, name, gridX, top + 4, 11, NAVY, true);
    text(doc, [p.sku, p.category].filter(Boolean).join(' · '), gridX, top + 8.5, 8, SOFT);

    let bottom = top + PHOTO;
    if (grid) {
      autoTable(
        doc,
        tableStyle({
          startY: top + 10.5,
          margin: { left: gridX, right: MARGIN, bottom: 16, top: 18 },
          head: [['Colore', ...grid.sizes, 'Tot.']],
          body: grid.rows.map((r) => [r.color, ...r.cells.map(String), String(r.total)]),
          styles: { fontSize: 8.5, cellPadding: 1.5, halign: 'center' },
          columnStyles: { 0: { halign: 'left', fontStyle: 'bold', cellWidth: 34 } },
          didParseCell: (data) => {
            const column = data.column.index;
            if (column === 0) data.cell.styles.halign = 'left';
            if (data.section !== 'body') return;
            if (column === grid.sizes.length + 1) {
              data.cell.styles.fontStyle = 'bold';
            } else if (column > 0) {
              const quantity = grid.rows[data.row.index].cells[column - 1];
              if (quantity <= 0) {
                data.cell.styles.fillColor = CORAL;
                data.cell.styles.fontStyle = 'bold';
              } else if (quantity === 1) {
                data.cell.styles.fillColor = LOW;
                data.cell.styles.textColor = LOW_TEXT;
                data.cell.styles.fontStyle = 'bold';
              }
            }
          },
        })
      );
      bottom = doc.getNumberOfPages() > startPage ? lastY(doc) : Math.max(bottom, lastY(doc));
    }
    y = bottom + 7;
  });

  if (filtered.length === 0) text(doc, 'Nessun prodotto con questi filtri.', MARGIN, y + 4, 10, SOFT);

  drawFooter(doc);
  return { doc, filename: `report-inventario-${localDay(new Date())}.pdf` };
}

function checkbox(doc: jsPDF, data: CellHookData) {
  doc.setDrawColor(...NAVY);
  doc.setLineWidth(0.3);
  doc.roundedRect(data.cell.x + data.cell.width / 2 - 2, data.cell.y + data.cell.height / 2 - 2, 4, 4, 0.7, 0.7, 'S');
}

export function buildReorderPDF(products: Product[], sales: Sale[]): PdfFile {
  const { out, last } = reorderList(products, sales);
  const doc = newDocument();
  let y = drawHeader(doc, 'Da riordinare', `situazione al ${formatDay(localDay(new Date()))} · da portare con te quando ordini`);
  y = drawBoxes(doc, y, [
    ['Varianti finite', String(out.length)],
    ['All’ultimo pezzo', String(last.length)],
  ]);

  const section = (title: string, color: RGB, items: ReorderItem[]) => {
    if (items.length === 0) return;
    if (y > PAGE_BOTTOM - 30) {
      doc.addPage();
      y = 20;
    }
    text(doc, title, MARGIN, y, 12, color, true);
    autoTable(
      doc,
      tableStyle({
        startY: y + 3,
        head: [['Fatto', 'Prodotto', 'Colore', 'Taglia', 'Venduti 7 gg', 'Quanti ordino']],
        body: items.map((i) => ['', i.name, i.color, i.size, String(i.sold7), '']),
        columnStyles: { 0: { cellWidth: 14 }, 1: { fontStyle: 'bold' }, 2: { cellWidth: 26 }, 3: { cellWidth: 16 }, 4: { cellWidth: 26 }, 5: { cellWidth: 28 } },
        didParseCell: (data) => alignColumns(data, { 3: 'center', 4: 'center', 5: 'center' }),
        didDrawCell: (data) => {
          if (data.section !== 'body') return;
          if (data.column.index === 0) checkbox(doc, data);
          if (data.column.index === 5) {
            doc.setDrawColor(...SOFT);
            doc.setLineWidth(0.3);
            const base = data.cell.y + data.cell.height - 1.8;
            doc.line(data.cell.x + 6, base, data.cell.x + data.cell.width - 6, base);
          }
        },
      })
    );
    y = lastY(doc) + 10;
  };

  section('Finite: da ordinare subito', [185, 58, 31], out);
  section('Ultimo pezzo: da tenere d’occhio', NAVY, last);
  if (out.length + last.length === 0) text(doc, 'Niente da riordinare: tutte le varianti hanno almeno 2 pezzi.', MARGIN, y + 2, 10, SOFT);

  drawFooter(doc);
  return { doc, filename: `da-riordinare-${localDay(new Date())}.pdf` };
}

export function buildBlankStockPDF(garments: BlankGarment[], options: BlankStockExportOptions): PdfFile {
  const doc = newDocument();

  const shown = garments
    .map((g) => ({
      garment: g,
      colors: [...g.colors].sort((a, b) => a.localeCompare(b, 'it')).filter(
        (color) => !options.onlyInStock || g.sizes.some((size) => (g.variants[variantKey(color, size)] || 0) > 0)
      ),
    }))
    .filter((entry) => entry.colors.length > 0);

  const totalPieces = shown.reduce(
    (sum, { garment, colors }) =>
      sum + colors.reduce((s, color) => s + garment.sizes.reduce((t, size) => t + (garment.variants[variantKey(color, size)] || 0), 0), 0),
    0
  );

  let y = drawHeader(doc, 'Magazzino da stampare', `situazione al ${formatDay(localDay(new Date()))}`);
  y = drawBoxes(doc, y, [
    ['Magliette non stampate', String(totalPieces)],
    ['Modelli', String(shown.length)],
  ]);

  shown.forEach(({ garment, colors }) => {
    const sizes = sortSizes(garment.sizes);
    if (y + 14 + (colors.length + 1) * 8 > PAGE_BOTTOM) {
      doc.addPage();
      y = 20;
    }
    text(doc, garment.modello, MARGIN, y, 11, NAVY, true);

    const body = colors.map((color) => {
      const quantities = sizes.map((size) => garment.variants[variantKey(color, size)] || 0);
      return [color, ...quantities.map(String), String(quantities.reduce((a, b) => a + b, 0))];
    });

    autoTable(
      doc,
      tableStyle({
        startY: y + 3,
        head: [['Colore', ...sizes, 'Totale']],
        body,
        styles: { halign: 'center' },
        columnStyles: { 0: { halign: 'left', fontStyle: 'bold' } },
        didParseCell: (data) => {
          if (data.column.index === 0) data.cell.styles.halign = 'left';
        },
      })
    );
    y = lastY(doc) + 12;
  });

  if (shown.length === 0) text(doc, 'Nessuna maglietta non stampata disponibile.', MARGIN, y + 2, 10, SOFT);

  drawFooter(doc);
  return { doc, filename: `report-magazzino-${localDay(new Date())}.pdf` };
}

export function savePdf({ doc, filename }: PdfFile): void {
  doc.save(filename);
}

export function canShareFiles(): boolean {
  if (typeof navigator === 'undefined' || !navigator.canShare) return false;
  return navigator.canShare({ files: [new File([''], 'prova.pdf', { type: 'application/pdf' })] });
}

// Apre il menu di condivisione del telefono; se non si può, scarica il file
export async function sharePdf({ doc, filename }: PdfFile): Promise<void> {
  const file = new File([doc.output('blob')], filename, { type: 'application/pdf' });
  try {
    await navigator.share({ files: [file] });
  } catch (err) {
    if ((err as Error).name !== 'AbortError') doc.save(filename);
  }
}
