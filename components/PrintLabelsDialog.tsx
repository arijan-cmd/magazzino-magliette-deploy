import React, { useMemo, useState } from 'react';
import { Check, DownloadSimple, Minus, Plus, Printer, X } from '@phosphor-icons/react';
import { formatCurrency } from '../constants';
import { Product } from '../types';
import { LabelRow, labelRows } from '../utils/labelRows';

interface PrintLabelsDialogProps {
  products: Product[];
  shopId: string;
  onClose: () => void;
}

type Mode = 'piece' | 'variant' | 'custom';

const MAX_COPIES = 200;
const stepButton =
  'w-10 h-10 rounded-lg border border-slate-200 dark:border-night-700 text-slate-900 dark:text-white flex items-center justify-center disabled:opacity-35';

const countsFor = (rows: LabelRow[], mode: 'piece' | 'variant') =>
  Object.fromEntries(rows.map((r) => [r.id, mode === 'piece' ? Math.min(r.stock, MAX_COPIES) : 1]));

export default function PrintLabelsDialog({ products, shopId, onClose }: PrintLabelsDialogProps) {
  const rows = useMemo(() => labelRows(products), [products]);
  // Un solo prodotto: di solito si etichetta ogni pezzo. Tutto il catalogo: meglio partire da una per taglia.
  const startMode = products.length === 1 ? 'piece' : 'variant';
  const [mode, setMode] = useState<Mode>(startMode);
  const [counts, setCounts] = useState<Record<string, number>>(() => countsFor(rows, startMode));
  const [busy, setBusy] = useState<'print' | 'zip' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const countOf = (row: LabelRow) => counts[row.id] ?? 0;
  const total = rows.reduce((sum, r) => sum + countOf(r), 0);

  const setCount = (row: LabelRow, value: number) => {
    setCounts((prev) => ({ ...prev, [row.id]: Math.max(0, Math.min(MAX_COPIES, value)) }));
    setMode('custom');
  };

  const choose = (next: Mode) => {
    setMode(next);
    if (next !== 'custom') setCounts(countsFor(rows, next));
    else setCounts({});
  };

  const run = async (what: 'print' | 'zip') => {
    setBusy(what);
    setError(null);
    try {
      const labels = await import('../utils/labelExport');
      if (what === 'print') {
        await labels.printQrLabels(rows.map((row) => ({ row, copies: countOf(row) })), shopId);
      } else {
        await labels.exportQrLabels(products, shopId);
      }
    } catch (err) {
      setError((err as Error).message || 'Errore nella generazione delle etichette.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-night-950/70 flex items-end sm:items-center justify-center p-3" onClick={onClose}>
      <div
        role="dialog"
        aria-label="Stampa etichette"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg max-h-[88vh] flex flex-col bg-white dark:bg-night-900 border border-slate-200 dark:border-night-800 rounded-2xl"
      >
        <div className="p-5 pb-3 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-lg font-extrabold text-slate-900 dark:text-white">Stampa etichette</h3>
              <p className="text-xs font-bold text-slate-500 dark:text-night-400">
                {products.length === 1 ? `${products[0].name} · ${formatCurrency(products[0].salePrice)}` : 'Tutti i prodotti disponibili'}
              </p>
            </div>
            <button type="button" aria-label="Chiudi" onClick={onClose} className={stepButton}>
              <X size={16} weight="bold" />
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            {(
              [
                ['piece', 'Una per pezzo'],
                ['variant', 'Una per taglia'],
                ['custom', 'Scelgo io'],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                aria-pressed={mode === value}
                onClick={() => choose(value)}
                className={`min-h-11 px-3.5 rounded-xl border-2 text-sm font-bold ${
                  mode === value
                    ? 'bg-night-950 border-night-950 text-white dark:bg-night-100 dark:border-night-100 dark:text-night-950'
                    : 'border-slate-200 dark:border-night-700 text-slate-900 dark:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto px-5 space-y-2">
          {rows.map((row, i) => {
            const count = countOf(row);
            const name = row.colore ? `${row.colore} / ${row.taglia}` : 'Taglia unica';
            const newProduct = products.length > 1 && rows[i - 1]?.product.id !== row.product.id;
            return (
              <React.Fragment key={row.id}>
                {newProduct && <p className="pt-2 text-sm font-extrabold text-slate-900 dark:text-white">{row.product.name}</p>}
                <div className="flex items-center gap-3 border border-slate-200 dark:border-night-800 rounded-xl px-3 py-2">
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={count > 0}
                    aria-label={`Stampa ${row.product.name} ${name}`}
                    onClick={() => setCount(row, count > 0 ? 0 : mode === 'variant' ? 1 : row.stock)}
                    className={`w-7 h-7 shrink-0 rounded-md border-2 flex items-center justify-center ${
                      count > 0 ? 'bg-night-950 border-night-950 text-white dark:bg-night-100 dark:text-night-950' : 'border-slate-300 dark:border-night-600'
                    }`}
                  >
                    {count > 0 && <Check size={14} weight="bold" />}
                  </button>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-bold text-slate-900 dark:text-white">{name}</p>
                    <p className="text-xs font-semibold text-slate-500 dark:text-night-400">{row.stock} in magazzino</p>
                  </div>
                  <button type="button" aria-label="Una etichetta in meno" disabled={count === 0} onClick={() => setCount(row, count - 1)} className={stepButton}>
                    <Minus size={14} weight="bold" />
                  </button>
                  <span className="min-w-7 text-center text-base font-extrabold text-slate-900 dark:text-white">{count}</span>
                  <button type="button" aria-label="Una etichetta in più" onClick={() => setCount(row, count + 1)} className={stepButton}>
                    <Plus size={14} weight="bold" />
                  </button>
                </div>
              </React.Fragment>
            );
          })}
          {rows.length === 0 && (
            <p className="py-8 text-center text-sm font-bold text-slate-400 dark:text-night-500">Nessun capo disponibile da etichettare.</p>
          )}
        </div>

        <div className="p-5 pt-3 space-y-2">
          {error && <p className="text-xs font-bold text-red-700 dark:text-red-400">{error}</p>}
          <button
            type="button"
            disabled={total === 0 || busy !== null}
            onClick={() => void run('print')}
            className="w-full h-14 rounded-2xl bg-brand-600 hover:bg-brand-700 disabled:opacity-45 text-white dark:text-night-950 text-base font-extrabold flex items-center justify-center gap-2"
          >
            <Printer size={18} />
            {busy === 'print' ? 'Preparo...' : `Stampa ${total} ${total === 1 ? 'etichetta' : 'etichette'}`}
          </button>
          <p className="text-xs font-semibold text-slate-500 dark:text-night-400 text-center">
            Dal computer con la M220 collegata: nella finestra di stampa scegli M220 e la misura 40×30 mm.
          </p>
          <button
            type="button"
            disabled={rows.length === 0 || busy !== null}
            onClick={() => void run('zip')}
            className="w-full min-h-11 text-xs font-bold text-slate-600 dark:text-night-300 flex items-center justify-center gap-1.5"
          >
            <DownloadSimple size={14} /> {busy === 'zip' ? 'Preparo...' : 'Scarica invece le immagini (ZIP, una per taglia)'}
          </button>
        </div>
      </div>
    </div>
  );
}
