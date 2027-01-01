// Calcoli condivisi tra la schermata Report, i PDF e i file per Excel
import { DEFAULT_SIZES, sortSizes, variantKey } from '../constants';
import { Product, Sale } from '../types';

export type PeriodPreset = 'today' | '7d' | 'month' | 'all' | 'custom';

export interface DateRange {
  from: string | null; // yyyy-mm-dd, ora locale
  to: string | null;
}

export function localDay(value: string | Date): string {
  const d = typeof value === 'string' ? new Date(value) : value;
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function parseDay(day: string): Date {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function formatDay(day: string): string {
  return parseDay(day).toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

export function periodRange(preset: PeriodPreset, customFrom: string, customTo: string, now = new Date()): DateRange {
  const today = localDay(now);
  if (preset === 'today') return { from: today, to: today };
  if (preset === '7d') return { from: localDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6)), to: today };
  if (preset === 'month') return { from: localDay(new Date(now.getFullYear(), now.getMonth(), 1)), to: today };
  if (preset === 'custom') return { from: customFrom || null, to: customTo || null };
  return { from: null, to: null };
}

export function rangeLabel({ from, to }: DateRange): string {
  if (from && to) return from === to ? formatDay(from) : `dal ${formatDay(from)} al ${formatDay(to)}`;
  if (from) return `dal ${formatDay(from)}`;
  if (to) return `fino al ${formatDay(to)}`;
  return 'tutte le date';
}

// La chiave è "Colore-Taglia": la taglia non contiene trattini, il colore sì (es. "Blu-notte")
export function splitVariantKey(key: string | null): [string, string] {
  if (!key) return ['-', '-'];
  const idx = key.lastIndexOf('-');
  if (idx === -1) return [key, '-'];
  return [key.slice(0, idx) || '-', key.slice(idx + 1) || '-'];
}

function sizeSortIndex(size: string): number {
  const idx = DEFAULT_SIZES.indexOf(size);
  return idx === -1 ? DEFAULT_SIZES.length : idx;
}

// Prima per colore (alfabetico), poi per taglia dalla più piccola alla più grande
export function compareColorSize(a: { color: string; size: string }, b: { color: string; size: string }): number {
  if (a.color !== b.color) return a.color.localeCompare(b.color, 'it');
  return sizeSortIndex(a.size) - sizeSortIndex(b.size) || a.size.localeCompare(b.size);
}

export function pieceLabel(n: number): string {
  return n === 1 ? '1 pezzo' : `${n} pezzi`;
}

export function variantLabel(color: string, size: string): string {
  return [color, size].filter((v) => v && v !== '-').join(' ');
}

export interface SoldVariant {
  color: string;
  size: string;
  quantity: number;
  total: number;
}

export interface SoldProduct {
  productId: string;
  name: string;
  sku: string;
  image: string | null;
  quantity: number;
  total: number;
  variants: SoldVariant[];
}

export interface ChartPoint {
  key: string;
  label: string;
  total: number;
}

export interface SalesSummary {
  sales: Sale[];
  total: number;
  pieces: number;
  cash: number;
  card: number;
  products: SoldProduct[]; // dal più venduto
  chart: ChartPoint[];
  chartUnit: 'giorno' | 'mese';
}

export interface SalesFilter extends DateRange {
  paymentMethod: 'all' | 'contanti' | 'carta';
  categories: string[] | null; // null = tutte, anche vendite di prodotti eliminati
}

const MONTHS = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic'];

function buildChart(sales: Sale[], range: DateRange): { chart: ChartPoint[]; unit: 'giorno' | 'mese' } {
  if (sales.length === 0) return { chart: [], unit: 'giorno' };
  const days = sales.map((s) => localDay(s.createdAt)).sort();
  const start = parseDay(range.from || days[0]);
  const end = parseDay(range.to || localDay(new Date()));
  const span = Math.round((end.getTime() - start.getTime()) / 86_400_000) + 1;
  const byMonth = span > 31;

  const points = new Map<string, ChartPoint>();
  const cursor = byMonth ? new Date(start.getFullYear(), start.getMonth(), 1) : new Date(start);
  while (cursor <= end) {
    const key = byMonth ? localDay(cursor).slice(0, 7) : localDay(cursor);
    const label = byMonth ? `${MONTHS[cursor.getMonth()]} ${String(cursor.getFullYear()).slice(2)}` : `${cursor.getDate()}/${cursor.getMonth() + 1}`;
    points.set(key, { key, label, total: 0 });
    if (byMonth) cursor.setMonth(cursor.getMonth() + 1);
    else cursor.setDate(cursor.getDate() + 1);
  }
  sales.forEach((s) => {
    const day = localDay(s.createdAt);
    const point = points.get(byMonth ? day.slice(0, 7) : day);
    if (point) point.total += s.totalPrice;
  });
  // Al massimo gli ultimi 24 mesi, per restare leggibile
  return { chart: Array.from(points.values()).slice(-31), unit: byMonth ? 'mese' : 'giorno' };
}

export function summarizeSales(sales: Sale[], products: Product[], filter: SalesFilter): SalesSummary {
  const productById = new Map(products.map((p) => [p.id, p]));
  const filtered = sales.filter((s) => {
    const day = localDay(s.createdAt);
    if (filter.from && day < filter.from) return false;
    if (filter.to && day > filter.to) return false;
    if (filter.paymentMethod !== 'all' && s.paymentMethod !== filter.paymentMethod) return false;
    if (filter.categories && !filter.categories.includes(productById.get(s.productId)?.category || '')) return false;
    return true;
  });

  const byProduct = new Map<string, SoldProduct>();
  let total = 0;
  let pieces = 0;
  let cash = 0;
  filtered.forEach((s) => {
    total += s.totalPrice;
    pieces += s.quantity;
    if (s.paymentMethod === 'contanti') cash += s.totalPrice;

    let group = byProduct.get(s.productId);
    if (!group) {
      const p = productById.get(s.productId);
      group = { productId: s.productId, name: s.productName, sku: p?.sku || '-', image: p?.images[0] || null, quantity: 0, total: 0, variants: [] };
      byProduct.set(s.productId, group);
    }
    group.quantity += s.quantity;
    group.total += s.totalPrice;

    const [color, size] = splitVariantKey(s.variantKey);
    let variant = group.variants.find((v) => v.color === color && v.size === size);
    if (!variant) {
      variant = { color, size, quantity: 0, total: 0 };
      group.variants.push(variant);
    }
    variant.quantity += s.quantity;
    variant.total += s.totalPrice;
  });

  const grouped = Array.from(byProduct.values()).sort((a, b) => b.quantity - a.quantity || b.total - a.total);
  grouped.forEach((g) => g.variants.sort(compareColorSize));
  const { chart, unit } = buildChart(filtered, filter);

  return { sales: filtered, total, pieces, cash, card: total - cash, products: grouped, chart, chartUnit: unit };
}

export interface StockGrid {
  sizes: string[];
  rows: { color: string; cells: number[]; total: number }[];
}

// Griglia colore × taglia di un prodotto; null se il prodotto non ha varianti
export function stockGrid(product: Pick<Product, 'colors' | 'sizes' | 'variants'>): StockGrid | null {
  if (product.colors.length === 0 || product.sizes.length === 0) return null;
  const sizes = sortSizes(product.sizes);
  const rows = [...product.colors]
    .sort((a, b) => a.localeCompare(b, 'it'))
    .map((color) => {
      const cells = sizes.map((size) => product.variants[variantKey(color, size)] || 0);
      return { color, cells, total: cells.reduce((a, b) => a + b, 0) };
    });
  return { sizes, rows };
}

export interface ReorderItem {
  productId: string;
  name: string;
  color: string;
  size: string;
  quantity: number;
  sold7: number; // pezzi venduti negli ultimi 7 giorni
}

// Varianti finite (0) o all'ultimo pezzo (1); prima quelle che si vendono di più
export function reorderList(products: Product[], sales: Sale[], now = new Date()): { out: ReorderItem[]; last: ReorderItem[] } {
  const { from } = periodRange('7d', '', '', now);
  const sold = new Map<string, number>();
  sales.forEach((s) => {
    if (localDay(s.createdAt) < (from as string)) return;
    const key = `${s.productId}|${s.variantKey || ''}`;
    sold.set(key, (sold.get(key) || 0) + s.quantity);
  });

  const items: ReorderItem[] = [];
  products.forEach((p) => {
    const add = (color: string, size: string, quantity: number, key: string) => {
      if (quantity > 1) return;
      items.push({ productId: p.id, name: p.name, color, size, quantity, sold7: sold.get(`${p.id}|${key}`) || 0 });
    };
    const grid = stockGrid(p);
    if (!grid) {
      add('-', '-', p.quantity, '');
      return;
    }
    grid.rows.forEach((row) => row.cells.forEach((qty, i) => add(row.color, grid.sizes[i], qty, variantKey(row.color, grid.sizes[i]))));
  });

  items.sort((a, b) => b.sold7 - a.sold7 || a.name.localeCompare(b.name, 'it') || compareColorSize(a, b));
  return { out: items.filter((i) => i.quantity <= 0), last: items.filter((i) => i.quantity === 1) };
}
