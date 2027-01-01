// File CSV che Excel in italiano apre già in colonne: separatore ";" e virgola decimale
import { Product, Sale } from '../types';
import { compareColorSize, localDay, splitVariantKey, stockGrid } from './reportData';

type Cell = string | number;

function toCell(value: Cell): string {
  if (typeof value === 'number') return String(value).replace('.', ',');
  // Un testo che inizia con = + - @ verrebbe letto da Excel come formula
  const safe = /^[=+\-@]/.test(value) ? `'${value}` : value;
  return /[";\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

function download(filename: string, rows: Cell[][]) {
  const text = '\uFEFF' + rows.map((row) => row.map(toCell).join(';')).join('\r\n');
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const blankDash = (value: string) => (value === '-' ? '' : value);
const money = (value: number) => Math.round(value * 100) / 100;

export function exportSalesToCSV(sales: Sale[], products: Product[]): void {
  const skuById = new Map(products.map((p) => [p.id, p.sku]));
  const rows: Cell[][] = [
    ['Data', 'Ora', 'Prodotto', 'SKU', 'Colore', 'Taglia', 'Quantità', 'Prezzo', 'Commissione', 'Incasso', 'Pagamento', 'Venditore'],
  ];
  [...sales]
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .forEach((s) => {
      const [color, size] = splitVariantKey(s.variantKey);
      const [y, m, d] = localDay(s.createdAt).split('-');
      rows.push([
        `${d}/${m}/${y}`,
        new Date(s.createdAt).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' }),
        s.productName,
        skuById.get(s.productId) || '',
        blankDash(color),
        blankDash(size),
        s.quantity,
        money(s.unitPrice),
        money(s.commission || 0),
        money(s.totalPrice),
        s.paymentMethod === 'contanti' ? 'Contanti' : 'Carta',
        s.userName,
      ]);
    });
  download(`vendite-${localDay(new Date())}.csv`, rows);
}

export function exportInventoryToCSV(products: Product[]): void {
  const rows: Cell[][] = [['Prodotto', 'SKU', 'Categoria', 'Colore', 'Taglia', 'Quantità', 'Prezzo']];
  products.forEach((p) => {
    const grid = stockGrid(p);
    if (!grid) {
      rows.push([p.name, p.sku, p.category, '', '', p.quantity, money(p.salePrice)]);
      return;
    }
    grid.rows
      .flatMap((row) => row.cells.map((quantity, i) => ({ color: row.color, size: grid.sizes[i], quantity })))
      .sort(compareColorSize)
      .forEach((v) => rows.push([p.name, p.sku, p.category, v.color, v.size, v.quantity, money(p.salePrice)]));
  });
  download(`inventario-${localDay(new Date())}.csv`, rows);
}
