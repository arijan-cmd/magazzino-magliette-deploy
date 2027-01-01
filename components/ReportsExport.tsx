import React, { useMemo, useState } from 'react';
import { FileArrowDown, FileCsv, ShareNetwork, TShirt } from '@phosphor-icons/react';
import {
  buildBlankStockPDF,
  buildInventoryPDF,
  buildReorderPDF,
  buildSalesPDF,
  canShareFiles,
  PdfFile,
  savePdf,
  setReportShop,
  sharePdf,
} from '../utils/pdfExport';
import { exportInventoryToCSV, exportSalesToCSV } from '../utils/csvExport';
import { exportQrLabels } from '../utils/labelExport';
import {
  PeriodPreset,
  periodRange,
  pieceLabel,
  ReorderItem,
  reorderList,
  SalesFilter,
  StockGrid,
  stockGrid,
  summarizeSales,
  variantLabel,
} from '../utils/reportData';
import { formatCurrency, sortSizes, variantKey } from '../constants';
import { BlankGarment, PaymentMethod, Product, Sale } from '../types';

interface ReportsExportProps {
  products: Product[];
  sales: Sale[];
  blankGarments: BlankGarment[];
  isAdmin: boolean;
  shopId: string;
  shopName: string;
  shopLogo?: string;
}

type Tab = 'sales' | 'inventory' | 'reorder' | 'blank' | 'labels';

const PERIODS: { value: PeriodPreset; label: string }[] = [
  { value: 'today', label: 'Oggi' },
  { value: '7d', label: 'Ultimi 7 giorni' },
  { value: 'month', label: 'Questo mese' },
  { value: 'all', label: 'Tutto' },
  { value: 'custom', label: 'Scegli date' },
];

const inputClass =
  'min-h-[44px] px-3.5 py-2 bg-white dark:bg-night-900 border border-slate-200 dark:border-night-700 rounded-xl text-sm text-slate-900 dark:text-night-100 outline-none transition focus:border-brand-400 focus:ring-4 focus:ring-brand-100 dark:focus:ring-brand-900/40';
const cardClass = 'bg-white dark:bg-night-900 border border-slate-200/80 dark:border-night-800 rounded-2xl shadow-softer min-w-0';
const primaryButton =
  'inline-flex items-center justify-center gap-2 min-h-[44px] bg-brand-600 hover:bg-brand-700 active:scale-[0.98] text-white font-bold px-5 rounded-xl text-sm shadow-card transition-all duration-150 disabled:opacity-50';
const secondaryButton =
  'inline-flex items-center justify-center gap-2 min-h-[44px] border border-slate-300 dark:border-night-700 text-slate-700 dark:text-night-100 hover:bg-slate-100 dark:hover:bg-night-800 font-bold px-4 rounded-xl text-sm transition disabled:opacity-50';
const checkboxLabelClass = 'flex items-center gap-2 min-h-[44px] text-sm font-semibold text-slate-700 dark:text-night-200 cursor-pointer';
const checkboxClass = 'w-4 h-4 rounded accent-brand-600';
const thClass = 'py-2 px-2 text-xs font-bold text-slate-500 dark:text-night-400 border-b border-slate-200 dark:border-night-700';
const tdClass = 'py-2.5 px-2 border-b border-slate-100 dark:border-night-800';

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`min-h-[44px] px-4 rounded-full text-[13px] font-bold whitespace-nowrap border transition ${
        active
          ? 'bg-slate-900 border-slate-900 text-white dark:bg-[#bfddeb] dark:border-[#bfddeb] dark:text-[#0f1f3d]'
          : 'border-slate-300 dark:border-night-700 text-slate-600 dark:text-night-200 hover:bg-slate-100 dark:hover:bg-night-800'
      }`}
    >
      {children}
    </button>
  );
}

// null = tutte le categorie. Il primo tocco su una categoria mostra solo quella, i successivi aggiungono o tolgono.
function CategoryChips({ all, selected, onChange }: { all: string[]; selected: string[] | null; onChange: (next: string[] | null) => void }) {
  if (all.length < 2) return null;
  const toggle = (category: string) => {
    if (!selected) return onChange([category]);
    const next = selected.includes(category) ? selected.filter((c) => c !== category) : [...selected, category];
    onChange(next.length === 0 || next.length === all.length ? null : next);
  };
  return (
    <div className="flex flex-wrap gap-2" role="group" aria-label="Categorie">
      <Chip active={!selected} onClick={() => onChange(null)}>
        Tutte le categorie
      </Chip>
      {all.map((category) => (
        <Chip key={category} active={!!selected?.includes(category)} onClick={() => toggle(category)}>
          {category}
        </Chip>
      ))}
    </div>
  );
}

function Tile({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className={`${cardClass} px-4 py-4`}>
      <p className="text-xs font-bold text-slate-500 dark:text-night-400">{label}</p>
      <p className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white tracking-tight mt-1 truncate">{value}</p>
      {note && <p className="text-xs text-slate-500 dark:text-night-400 mt-0.5">{note}</p>}
    </div>
  );
}

function Photo({ src, size = 'w-11 h-11' }: { src: string | null | undefined; size?: string }) {
  return src ? (
    <img src={src} alt="" loading="lazy" className={`${size} rounded-lg object-cover shrink-0 bg-white`} />
  ) : (
    <span className={`${size} rounded-lg shrink-0 flex items-center justify-center bg-slate-100 dark:bg-night-800 text-slate-400 dark:text-night-400`}>
      <TShirt size={20} />
    </span>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <div className={`${cardClass} p-8 text-center text-sm font-semibold text-slate-500 dark:text-night-400`}>{children}</div>;
}

function quantityClass(quantity: number) {
  if (quantity <= 0) return 'bg-[#ff6b4a] text-[#0f1f3d] font-extrabold';
  if (quantity === 1) return 'bg-[#ffd9d0] text-[#7a2312] dark:bg-[#5a2f3a] dark:text-[#ffd6cc] font-extrabold';
  return '';
}

function GridTable({ grid, label }: { grid: StockGrid; label: string }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm text-slate-800 dark:text-night-100" aria-label={label}>
        <thead>
          <tr>
            <th scope="col" className={`${thClass} text-left`}>Colore</th>
            {grid.sizes.map((size) => (
              <th key={size} scope="col" className={`${thClass} text-center`}>{size}</th>
            ))}
            <th scope="col" className={`${thClass} text-center`}>Tot.</th>
          </tr>
        </thead>
        <tbody>
          {grid.rows.map((row) => (
            <tr key={row.color}>
              <th scope="row" className={`${tdClass} text-left font-semibold`}>{row.color}</th>
              {row.cells.map((quantity, i) => (
                <td key={grid.sizes[i]} className={`${tdClass} text-center ${quantityClass(quantity)}`}>
                  {quantity}
                </td>
              ))}
              <td className={`${tdClass} text-center font-extrabold`}>{row.total}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ReorderTable({ title, items, urgent }: { title: string; items: ReorderItem[]; urgent?: boolean }) {
  return (
    <div className={`${cardClass} p-4`}>
      <h3 className={`text-sm font-extrabold mb-2 ${urgent ? 'text-brand-600 dark:text-brand-400' : 'text-slate-900 dark:text-white'}`}>
        {title} ({items.length})
      </h3>
      {items.length === 0 ? (
        <p className="text-sm text-slate-500 dark:text-night-400 py-2">Nessuna.</p>
      ) : (
        <div className="overflow-x-auto max-h-[60vh] overflow-y-auto">
          <table className="w-full text-sm text-slate-800 dark:text-night-100">
            <thead>
              <tr>
                <th scope="col" className={`${thClass} text-left`}>Prodotto</th>
                <th scope="col" className={`${thClass} text-left`}>Colore</th>
                <th scope="col" className={`${thClass} text-center`}>Taglia</th>
                <th scope="col" className={`${thClass} text-right`}>Venduti in 7 gg</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={`${item.productId}-${item.color}-${item.size}`}>
                  <th scope="row" className={`${tdClass} text-left font-semibold`}>{item.name}</th>
                  <td className={tdClass}>{item.color}</td>
                  <td className={`${tdClass} text-center`}>{item.size}</td>
                  <td className={`${tdClass} text-right font-bold`}>{item.sold7}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// Pulsanti PDF + Condividi (solo sul telefono)
function PdfButtons({ build, label = 'Scarica PDF', disabled }: { build: () => PdfFile | Promise<PdfFile>; label?: string; disabled?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const canShare = useMemo(canShareFiles, []);

  const run = async (action: (file: PdfFile) => void | Promise<void>) => {
    setBusy(true);
    setError(false);
    try {
      await action(await build());
    } catch (err) {
      console.error('[Report] PDF non generato:', err);
      setError(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <button type="button" onClick={() => run(savePdf)} disabled={busy || disabled} className={primaryButton}>
        <FileArrowDown size={16} /> {busy ? 'Generazione...' : label}
      </button>
      {canShare && (
        <button type="button" onClick={() => run(sharePdf)} disabled={busy || disabled} className={`${secondaryButton} md:hidden`}>
          <ShareNetwork size={16} /> Condividi
        </button>
      )}
      {error && <span className="text-xs font-semibold text-red-600 dark:text-red-400 self-center">PDF non generato, riprova.</span>}
    </>
  );
}

export default function ReportsExport({ products, sales, blankGarments, isAdmin, shopId, shopName, shopLogo }: ReportsExportProps) {
  setReportShop(shopName, shopLogo);
  const [tab, setTab] = useState<Tab>('sales');

  const categories = useMemo(() => Array.from(new Set(products.map((p) => p.category))).filter(Boolean).sort(), [products]);

  // Vendite
  const [period, setPeriod] = useState<PeriodPreset>('7d');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'all' | PaymentMethod>('all');
  const [salesCategories, setSalesCategories] = useState<string[] | null>(null);
  const filter: SalesFilter = { ...periodRange(period, from, to), paymentMethod, categories: salesCategories };
  const summary = summarizeSales(sales, products, filter);
  const chartMax = Math.max(...summary.chart.map((p) => p.total), 1);

  // Inventario
  const [inventoryCategories, setInventoryCategories] = useState<string[] | null>(null);
  const [onlyInStock, setOnlyInStock] = useState(false);
  const [includePrices, setIncludePrices] = useState(true);
  const [includeVariants, setIncludeVariants] = useState(true);
  const inventory = products
    .filter((p) => (onlyInStock ? p.quantity > 0 : true))
    .filter((p) => !inventoryCategories || inventoryCategories.includes(p.category));
  const inventoryPieces = inventory.reduce((sum, p) => sum + p.quantity, 0);

  // Riordino
  const reorder = useMemo(() => reorderList(products, sales), [products, sales]);
  const reorderCount = reorder.out.length + reorder.last.length;

  // Magazzino da stampare
  const [blankOnlyInStock, setBlankOnlyInStock] = useState(true);

  // Etichette
  const [labelProductId, setLabelProductId] = useState('');
  const [labelBusy, setLabelBusy] = useState(false);
  const [labelError, setLabelError] = useState<string | null>(null);

  const handleLabelsExport = async () => {
    setLabelBusy(true);
    setLabelError(null);
    try {
      await exportQrLabels(labelProductId ? products.filter((p) => p.id === labelProductId) : products, shopId);
    } catch (err) {
      setLabelError((err as Error).message || 'Errore nella generazione delle etichette.');
    } finally {
      setLabelBusy(false);
    }
  };

  const tabs: { value: Tab; label: string }[] = [
    { value: 'sales', label: 'Vendite' },
    { value: 'inventory', label: 'Inventario' },
    { value: 'reorder', label: reorderCount > 0 ? `Da riordinare (${reorderCount})` : 'Da riordinare' },
    ...(isAdmin ? [{ value: 'blank' as Tab, label: 'Magazzino' }] : []),
    { value: 'labels', label: 'Etichette QR' },
  ];

  return (
    <div className="max-w-6xl">
      <h2 className="text-xl font-extrabold text-slate-900 dark:text-white tracking-tight mb-3">Report</h2>

      <div role="tablist" aria-label="Tipo di report" className="flex gap-6 overflow-x-auto border-b border-slate-200 dark:border-night-800 mb-4">
        {tabs.map((t) => (
          <button
            key={t.value}
            type="button"
            role="tab"
            aria-selected={tab === t.value}
            onClick={() => setTab(t.value)}
            className={`min-h-[48px] whitespace-nowrap border-b-[3px] text-[15px] font-bold transition ${
              tab === t.value
                ? 'border-[#ff6b4a] text-slate-900 dark:text-white'
                : 'border-transparent text-slate-500 dark:text-night-400 hover:text-slate-800 dark:hover:text-night-200'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'sales' && (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2" role="group" aria-label="Periodo">
            {PERIODS.map((p) => (
              <Chip key={p.value} active={period === p.value} onClick={() => setPeriod(p.value)}>
                {p.label}
              </Chip>
            ))}
          </div>
          {period === 'custom' && (
            <div className="flex flex-wrap gap-3">
              <label className="flex items-center gap-2 text-sm font-semibold text-slate-600 dark:text-night-200">
                Dal <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={inputClass} />
              </label>
              <label className="flex items-center gap-2 text-sm font-semibold text-slate-600 dark:text-night-200">
                Al <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={inputClass} />
              </label>
            </div>
          )}
          <CategoryChips all={categories} selected={salesCategories} onChange={setSalesCategories} />
          <div className="flex flex-wrap gap-2 items-center">
            <select
              aria-label="Metodo di pagamento"
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value as 'all' | PaymentMethod)}
              className={inputClass}
            >
              <option value="all">Contanti e carta</option>
              <option value="contanti">Solo contanti</option>
              <option value="carta">Solo carta</option>
            </select>
            <div className="flex-1" />
            <button type="button" onClick={() => exportSalesToCSV(summary.sales, products)} disabled={summary.sales.length === 0} className={secondaryButton}>
              <FileCsv size={16} /> Excel
            </button>
            <PdfButtons build={() => buildSalesPDF(sales, products, filter)} />
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <Tile label="Incasso" value={formatCurrency(summary.total)} note={`${summary.sales.length} ${summary.sales.length === 1 ? 'vendita' : 'vendite'}`} />
            <Tile label="Pezzi venduti" value={String(summary.pieces)} note={`${summary.products.length} ${summary.products.length === 1 ? 'prodotto' : 'prodotti'}`} />
            <Tile label="Contanti" value={formatCurrency(summary.cash)} />
            <Tile label="Carta" value={formatCurrency(summary.card)} />
          </div>

          {summary.sales.length === 0 ? (
            <Empty>Nessuna vendita con questi filtri. Prova «Questo mese» o «Tutto».</Empty>
          ) : (
            <div className="grid grid-cols-1 xl:grid-cols-3 gap-3">
              <div className={`${cardClass} p-4`}>
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-white mb-3">Incasso per {summary.chartUnit}</h3>
                <div className="flex items-end gap-1 h-52" role="img" aria-label={summary.chart.map((p) => `${p.label}: ${formatCurrency(p.total)}`).join(', ')}>
                  {summary.chart.map((point, i) => (
                    <div key={point.key} title={`${point.label}: ${formatCurrency(point.total)}`} className="flex-1 min-w-0 h-full flex flex-col justify-end items-center gap-1">
                      {summary.chart.length <= 10 && point.total > 0 && (
                        <span className="text-[11px] font-bold text-slate-700 dark:text-night-200">€{Math.round(point.total)}</span>
                      )}
                      <div
                        className={`w-full max-w-[40px] rounded-t-md ${point.total === chartMax ? 'bg-[#ff6b4a]' : 'bg-slate-900 dark:bg-[#bfddeb]'}`}
                        style={{ height: `${(point.total / chartMax) * 78}%` }}
                      />
                      <span className="h-4 text-[10px] text-slate-500 dark:text-night-400 whitespace-nowrap">
                        {summary.chart.length <= 10 || i % Math.ceil(summary.chart.length / 6) === 0 ? point.label : ''}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
              <div className={`${cardClass} p-4 xl:col-span-2`}>
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-white mb-2">Cosa si è venduto</h3>
                <table className="w-full text-sm text-slate-800 dark:text-night-100">
                  <thead>
                    <tr>
                      <th scope="col" className={`${thClass} text-left`}>Prodotto</th>
                      <th scope="col" className={`${thClass} text-right`}>Pezzi</th>
                      <th scope="col" className={`${thClass} text-right`}>Incasso</th>
                    </tr>
                  </thead>
                  <tbody>
                    {summary.products.map((p) => (
                      <tr key={p.productId}>
                        <th scope="row" className={`${tdClass} text-left font-normal`}>
                          <div className="flex items-center gap-3">
                            <Photo src={p.image} />
                            <div className="min-w-0">
                              <div className="font-bold">{p.name}</div>
                              <div className="text-xs text-slate-500 dark:text-night-400">
                                {p.variants.map((v) => `${variantLabel(v.color, v.size) || 'Unica'} ×${v.quantity}`).join(' · ')}
                              </div>
                            </div>
                          </div>
                        </th>
                        <td className={`${tdClass} text-right font-bold`}>{p.quantity}</td>
                        <td className={`${tdClass} text-right font-bold whitespace-nowrap`}>{formatCurrency(p.total)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'inventory' && (
        <div className="space-y-3">
          <CategoryChips all={categories} selected={inventoryCategories} onChange={setInventoryCategories} />
          <div className="flex flex-wrap gap-x-5 gap-y-1 items-center">
            <label className={checkboxLabelClass}>
              <input type="checkbox" checked={onlyInStock} onChange={(e) => setOnlyInStock(e.target.checked)} className={checkboxClass} />
              Solo disponibili
            </label>
            <label className={checkboxLabelClass}>
              <input type="checkbox" checked={includePrices} onChange={(e) => setIncludePrices(e.target.checked)} className={checkboxClass} />
              Prezzi
            </label>
            <label className={checkboxLabelClass}>
              <input type="checkbox" checked={includeVariants} onChange={(e) => setIncludeVariants(e.target.checked)} className={checkboxClass} />
              Colori e taglie
            </label>
            <div className="flex-1" />
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => exportInventoryToCSV(inventory)} disabled={inventory.length === 0} className={secondaryButton}>
                <FileCsv size={16} /> Excel
              </button>
              <PdfButtons
                disabled={inventory.length === 0}
                build={() => buildInventoryPDF(products, { onlyInStock, includePrices, includeVariants, categories: inventoryCategories })}
              />
            </div>
          </div>
          <p className="text-sm text-slate-500 dark:text-night-400">
            {pieceLabel(inventoryPieces)} in {inventory.length} {inventory.length === 1 ? 'prodotto' : 'prodotti'}.
            {includeVariants && ' Le caselle corallo sono finite (0), quelle più tenui hanno un solo pezzo.'}
          </p>
          {inventory.length === 0 ? (
            <Empty>Nessun prodotto con questi filtri.</Empty>
          ) : (
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-3 items-start">
              {inventory.map((p) => {
                const grid = includeVariants ? stockGrid(p) : null;
                return (
                  <div key={p.id} className={`${cardClass} p-4`}>
                    <div className="flex items-center gap-3">
                      <Photo src={p.images[0]} size="w-14 h-14" />
                      <div className="flex-1 min-w-0">
                        <h3 className="text-[15px] font-extrabold text-slate-900 dark:text-white">{p.name}</h3>
                        <p className="text-xs text-slate-500 dark:text-night-400">{[p.sku, p.category].filter(Boolean).join(' · ')}</p>
                      </div>
                      <div className="text-right whitespace-nowrap">
                        <p className="text-sm font-extrabold text-slate-900 dark:text-white">{pieceLabel(p.quantity)}</p>
                        {includePrices && <p className="text-xs text-slate-500 dark:text-night-400">{formatCurrency(p.salePrice)}</p>}
                      </div>
                    </div>
                    {grid && (
                      <div className="mt-2">
                        <GridTable grid={grid} label={`Quantità di ${p.name}`} />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {tab === 'reorder' && (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2 items-center">
            <p className="text-sm text-slate-500 dark:text-night-400 flex-1 min-w-[220px]">
              Taglie finite o all'ultimo pezzo: in cima quelle che hai venduto di più negli ultimi 7 giorni.
            </p>
            <PdfButtons label="Scarica lista PDF" disabled={reorderCount === 0} build={() => buildReorderPDF(products, sales)} />
          </div>
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-3 items-start">
            <ReorderTable title="Finite" items={reorder.out} urgent />
            <ReorderTable title="Ultimo pezzo" items={reorder.last} />
          </div>
        </div>
      )}

      {tab === 'blank' && isAdmin && (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2 items-center">
            <label className={checkboxLabelClass}>
              <input type="checkbox" checked={blankOnlyInStock} onChange={(e) => setBlankOnlyInStock(e.target.checked)} className={checkboxClass} />
              Solo colori con scorta disponibile
            </label>
            <div className="flex-1" />
            <PdfButtons disabled={blankGarments.length === 0} build={() => buildBlankStockPDF(blankGarments, { onlyInStock: blankOnlyInStock })} />
          </div>
          <p className="text-sm text-slate-500 dark:text-night-400">Magliette ancora da stampare, per modello, colore e taglia.</p>
          {blankGarments.length === 0 ? (
            <Empty>Nessun modello in magazzino.</Empty>
          ) : (
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-3 items-start">
              {blankGarments.map((g) => {
                const sizes = sortSizes(g.sizes);
                const rows = [...g.colors]
                  .sort((a, b) => a.localeCompare(b, 'it'))
                  .map((color) => {
                    const cells = sizes.map((size) => g.variants[variantKey(color, size)] || 0);
                    return { color, cells, total: cells.reduce((a, b) => a + b, 0) };
                  })
                  .filter((row) => !blankOnlyInStock || row.total > 0);
                if (rows.length === 0) return null;
                return (
                  <div key={g.id} className={`${cardClass} p-4`}>
                    <h3 className="text-[15px] font-extrabold text-slate-900 dark:text-white mb-2">{g.modello}</h3>
                    <GridTable grid={{ sizes, rows }} label={`Magliette da stampare, modello ${g.modello}`} />
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {tab === 'labels' && (
        <div className={`${cardClass} p-6 max-w-xl space-y-4`}>
          <h3 className="text-base font-extrabold text-slate-900 dark:text-white">Etichette con QR</h3>
          <p className="text-sm text-slate-500 dark:text-night-400 leading-relaxed">
            Etichette 40×30 mm per la stampante Phomemo, una per ogni variante disponibile. Scarica lo ZIP, estrailo sul telefono e
            importa le immagini nell'app Phomemo. Scansionando il QR si apre la vendita già compilata.
          </p>
          <label className="block text-xs font-bold text-slate-500 dark:text-night-400">
            Prodotto
            <select value={labelProductId} onChange={(e) => setLabelProductId(e.target.value)} className={`${inputClass} block w-full mt-1.5`}>
              <option value="">Tutti i prodotti con scorta disponibile</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.sku})
                </option>
              ))}
            </select>
          </label>
          {labelError && (
            <p className="text-xs font-semibold text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-500/10 border border-red-100 dark:border-red-900/40 rounded-lg px-3 py-2">
              {labelError}
            </p>
          )}
          <button type="button" onClick={handleLabelsExport} disabled={labelBusy} className={primaryButton}>
            <FileArrowDown size={16} /> {labelBusy ? 'Generazione...' : 'Genera etichette (ZIP)'}
          </button>
        </div>
      )}
    </div>
  );
}
