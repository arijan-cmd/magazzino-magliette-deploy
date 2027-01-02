import React, { useEffect, useState } from 'react';
import { Camera, CheckCircle, CreditCard, MagnifyingGlass, Minus, Money, Plus, TShirt, X } from '@phosphor-icons/react';
import { formatCurrency, sortSizes, variantKey } from '../constants';
import { PaymentMethod, Product } from '../types';
import { CartLine, lineId, productVariantKeys, stockOf } from '../utils/cart';
import CameraScanner from './CameraScanner';

export interface CartNotice {
  text: string;
  bad: boolean;
  lineId?: string; // riga appena aggiunta, da evidenziare
}

interface CashRegisterProps {
  products: Product[];
  lines: CartLine[];
  notice: CartNotice | null;
  busy: boolean;
  receiptsEnabled: boolean;
  pickerId: string | null; // capo di cui va scelta la variante
  onPick: (productId: string | null) => void;
  onAdd: (product: Product, key: string | null) => void;
  onSetQuantity: (line: CartLine, quantity: number) => void;
  onClear: () => void;
  onCameraCode: (text: string) => void;
  onCheckout: (input: { commission: number; paymentMethod: PaymentMethod }) => Promise<boolean>;
}

interface Done {
  paymentMethod: PaymentMethod;
  total: number;
  change: number | null;
  receipt: boolean;
}

const card = 'bg-white dark:bg-night-900 border border-slate-200/80 dark:border-night-800 rounded-2xl shadow-softer';
const inputClass =
  'w-full px-3.5 py-2.5 bg-white dark:bg-night-800 border border-slate-200 dark:border-night-700 rounded-xl text-base sm:text-sm text-slate-900 dark:text-night-100 outline-none focus:border-brand-400 focus:ring-4 focus:ring-brand-100 dark:focus:ring-brand-900/40';
const stepButton =
  'w-11 h-11 rounded-xl border border-slate-200 dark:border-night-700 bg-white dark:bg-night-800 text-slate-900 dark:text-white flex items-center justify-center disabled:opacity-40';

const toAmount = (text: string) => {
  const value = Number(text.replace(',', '.'));
  return Number.isFinite(value) && value > 0 ? Math.round(value * 100) / 100 : 0;
};

export default function CashRegister({
  products,
  lines,
  notice,
  busy,
  receiptsEnabled,
  pickerId,
  onPick,
  onAdd,
  onSetQuantity,
  onClear,
  onCameraCode,
  onCheckout,
}: CashRegisterProps) {
  const [camera, setCamera] = useState(false);
  const [manual, setManual] = useState(false); // sul telefono l'elenco si apre a richiesta
  const [search, setSearch] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod | null>(null);
  const [commissionText, setCommissionText] = useState<string | null>(null);
  const [receivedText, setReceivedText] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);
  const [done, setDone] = useState<Done | null>(null);

  const rows = lines.flatMap((line) => {
    const product = products.find((p) => p.id === line.productId);
    return product ? [{ line, product, stock: stockOf(product, line.variantKey) }] : [];
  });
  const total = rows.reduce((sum, r) => sum + Math.round(r.product.salePrice * 100) * r.line.quantity, 0) / 100;
  const count = rows.reduce((sum, r) => sum + r.line.quantity, 0);
  const commission = commissionText === null ? 0 : toAmount(commissionText);
  const received = toAmount(receivedText);
  const change = received > 0 ? Math.round((received - total) * 100) / 100 : null;

  const overStock = rows.some((r) => r.line.quantity > r.stock);
  const problem = overStock
    ? 'Ci sono capi in quantità superiore alla scorta.'
    : commission > total
      ? 'La commissione supera il totale.'
      : null;
  const canPay = rows.length > 0 && !!paymentMethod && !problem && !busy;

  // Un nuovo carrello chiude il riepilogo della vendita precedente.
  useEffect(() => {
    if (lines.length > 0) setDone(null);
  }, [lines.length]);

  const resetPayment = () => {
    setPaymentMethod(null);
    setCommissionText(null);
    setReceivedText('');
  };

  const pay = async () => {
    if (!canPay || !paymentMethod) return;
    const summary: Done = {
      paymentMethod,
      total,
      change: paymentMethod === 'contanti' && change !== null && change >= 0 ? change : null,
      receipt: paymentMethod === 'carta' && receiptsEnabled,
    };
    if (await onCheckout({ commission, paymentMethod })) {
      setDone(summary);
      setCamera(false);
      resetPayment();
    }
  };

  const wanted = search.trim().toLowerCase();
  const tiles = products.filter(
    (p) => p.quantity > 0 && (!wanted || p.name.toLowerCase().includes(wanted) || p.sku.toLowerCase().includes(wanted))
  );
  const picked = products.find((p) => p.id === pickerId) || null;

  const tap = (product: Product) => {
    if (productVariantKeys(product).length > 0) onPick(product.id);
    else onAdd(product, null);
  };

  return (
    <div className="grid lg:grid-cols-[minmax(0,1fr)_22rem] gap-4 items-start">
      <div className="space-y-3 min-w-0">
        <div
          role="status"
          className={`rounded-xl px-4 py-3 text-sm font-bold border ${
            notice?.bad
              ? 'bg-red-50 dark:bg-red-500/10 border-red-200 dark:border-red-900/40 text-red-700 dark:text-red-400'
              : notice
                ? 'bg-emerald-50 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-900/40 text-emerald-800 dark:text-emerald-400'
                : `${card} text-slate-500 dark:text-night-400`
          }`}
        >
          {notice ? notice.text : 'Cassa pronta: leggi un capo con la pistola o con la fotocamera.'}
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-1 gap-2">
          <button
            type="button"
            onClick={() => setCamera((v) => !v)}
            className="h-12 rounded-xl bg-night-950 dark:bg-night-800 dark:border dark:border-night-700 text-white text-sm font-bold flex items-center justify-center gap-2"
          >
            <Camera size={18} /> {camera ? 'Chiudi fotocamera' : 'Fotocamera'}
          </button>
          <button
            type="button"
            onClick={() => setManual((v) => !v)}
            className={`lg:hidden h-12 rounded-xl text-sm font-bold text-slate-900 dark:text-white ${card}`}
          >
            {manual ? 'Chiudi elenco' : 'Aggiungi a mano'}
          </button>
        </div>

        {camera && <CameraScanner onCode={onCameraCode} onClose={() => setCamera(false)} />}

        <div className={`${manual ? 'block' : 'hidden'} lg:block space-y-3`}>
          <label className="block">
            <span className="block text-xs font-bold text-slate-500 dark:text-night-400 mb-1.5">
              Aggiungi a mano (capi senza etichetta)
            </span>
            <span className="relative block">
              <MagnifyingGlass size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cerca per nome o codice"
                className={`${inputClass} pl-10`}
              />
            </span>
          </label>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(9rem,1fr))] gap-3">
            {tiles.map((p) => (
              <button key={p.id} type="button" onClick={() => tap(p)} className={`${card} p-3 text-left flex flex-col gap-1.5 active:scale-[0.98]`}>
                <span className="h-24 rounded-xl bg-slate-100 dark:bg-night-800 flex items-center justify-center overflow-hidden">
                  {p.images?.[0] ? (
                    <img src={p.images[0]} alt="" loading="lazy" className="w-full h-full object-contain" />
                  ) : (
                    <TShirt size={40} className="text-slate-400 dark:text-night-500" />
                  )}
                </span>
                <span className="text-sm font-bold text-slate-900 dark:text-white leading-tight line-clamp-2">{p.name}</span>
                <span className="text-xs font-semibold text-slate-500 dark:text-night-400">{p.quantity} pz</span>
                <span className="text-base font-extrabold text-slate-900 dark:text-white">{formatCurrency(p.salePrice)}</span>
              </button>
            ))}
          </div>
          {tiles.length === 0 && <p className="text-sm font-semibold text-slate-400 dark:text-night-500">Nessun capo trovato.</p>}
        </div>
      </div>

      <div className={`${card} min-w-0`}>
        <div className="flex items-center justify-between gap-3 px-4 pt-4 pb-2">
          <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">Carrello</h2>
          <div className="flex items-center gap-3">
            <span className="text-sm font-bold text-slate-500 dark:text-night-400">{count === 1 ? '1 capo' : `${count} capi`}</span>
            {rows.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  if (!confirmClear) {
                    setConfirmClear(true);
                    setTimeout(() => setConfirmClear(false), 4000);
                    return;
                  }
                  setConfirmClear(false);
                  resetPayment();
                  onClear();
                }}
                className="text-xs font-bold text-red-700 dark:text-red-400 h-9"
              >
                {confirmClear ? 'Confermi?' : 'Svuota'}
              </button>
            )}
          </div>
        </div>

        <div className="px-4 space-y-2.5">
          {rows.map(({ line, product, stock }) => (
            <div
              key={lineId(line)}
              className={`rounded-xl border p-3 space-y-2 ${
                notice?.lineId === lineId(line)
                  ? 'border-brand-300 dark:border-brand-700 bg-brand-50 dark:bg-brand-500/10'
                  : 'border-slate-200 dark:border-night-800'
              }`}
            >
              <div className="flex justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-bold text-slate-900 dark:text-white break-words">{product.name}</p>
                  <p className="text-xs font-semibold text-slate-500 dark:text-night-400">
                    {line.variantKey ? `${line.variantKey.replace('-', ' / ')} · ` : ''}
                    {formatCurrency(product.salePrice)}
                  </p>
                </div>
                <p className="text-sm font-extrabold text-slate-900 dark:text-white whitespace-nowrap">
                  {formatCurrency(product.salePrice * line.quantity)}
                </p>
              </div>
              {line.quantity > stock && (
                <p className="text-xs font-bold text-red-700 dark:text-red-400">Disponibili solo {stock}.</p>
              )}
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <button type="button" aria-label="Togli un pezzo" disabled={busy} onClick={() => onSetQuantity(line, line.quantity - 1)} className={stepButton}>
                    <Minus size={16} weight="bold" />
                  </button>
                  <span className="min-w-6 text-center text-base font-extrabold text-slate-900 dark:text-white">{line.quantity}</span>
                  <button
                    type="button"
                    aria-label="Aggiungi un pezzo"
                    disabled={busy || line.quantity >= stock}
                    onClick={() => onSetQuantity(line, line.quantity + 1)}
                    className={stepButton}
                  >
                    <Plus size={16} weight="bold" />
                  </button>
                </div>
                <button type="button" disabled={busy} onClick={() => onSetQuantity(line, 0)} className="h-11 text-xs font-bold text-red-700 dark:text-red-400">
                  Rimuovi
                </button>
              </div>
            </div>
          ))}
          {rows.length === 0 && <p className="py-8 text-center text-sm font-bold text-slate-400 dark:text-night-500">Carrello vuoto</p>}
        </div>

        <div className="border-t border-slate-200 dark:border-night-800 mt-4 p-4 space-y-3">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3">
            <span className="text-xs font-extrabold text-slate-500 dark:text-night-400 uppercase tracking-wide">Totale</span>
            <span className="text-3xl font-extrabold text-slate-900 dark:text-white">{formatCurrency(total)}</span>
          </div>

          {commissionText === null ? (
            <button type="button" onClick={() => setCommissionText('')} className="h-8 text-xs font-bold text-slate-600 dark:text-night-300">
              + Commissione
            </button>
          ) : (
            <label className="block">
              <span className="block text-xs font-bold text-slate-500 dark:text-night-400 mb-1.5">Commissione (€)</span>
              <input inputMode="decimal" value={commissionText} onChange={(e) => setCommissionText(e.target.value)} className={inputClass} />
              {commission > 0 && commission <= total && (
                <span className="block mt-1 text-xs font-semibold text-slate-500 dark:text-night-400">
                  Incasso netto {formatCurrency(total - commission)} (lo scontrino resta di {formatCurrency(total)})
                </span>
              )}
            </label>
          )}

          <div className="grid grid-cols-2 gap-2">
            {(['carta', 'contanti'] as const).map((method) => (
              <button
                key={method}
                type="button"
                aria-pressed={paymentMethod === method}
                onClick={() => setPaymentMethod(method)}
                className={`min-h-[3.25rem] rounded-xl border-2 text-sm font-extrabold flex items-center justify-center gap-2 ${
                  paymentMethod === method
                    ? 'bg-night-950 border-night-950 text-white dark:bg-night-100 dark:border-night-100 dark:text-night-950'
                    : 'border-slate-200 dark:border-night-700 text-slate-900 dark:text-white'
                }`}
              >
                {method === 'carta' ? <CreditCard size={18} /> : <Money size={18} />}
                {method === 'carta' ? 'Carta' : 'Contanti'}
              </button>
            ))}
          </div>

          {paymentMethod === 'contanti' && (
            <div className="space-y-2">
              <label className="block">
                <span className="block text-xs font-bold text-slate-500 dark:text-night-400 mb-1.5">Ricevuti dal cliente (€)</span>
                <input inputMode="decimal" value={receivedText} onChange={(e) => setReceivedText(e.target.value)} className={inputClass} />
              </label>
              <div className="flex flex-wrap gap-2">
                {[
                  { label: 'Esatto', value: total },
                  ...[10, 20, 50, 100].filter((v) => v >= total).map((v) => ({ label: `${v} €`, value: v })),
                ].map((q) => (
                  <button
                    key={q.label}
                    type="button"
                    onClick={() => setReceivedText(String(q.value).replace('.', ','))}
                    className="h-10 px-3 rounded-lg border border-slate-200 dark:border-night-700 text-xs font-bold text-slate-900 dark:text-white"
                  >
                    {q.label}
                  </button>
                ))}
              </div>
              {change !== null && (
                <div
                  className={`flex items-baseline justify-between rounded-xl px-4 py-3 ${
                    change >= 0
                      ? 'bg-emerald-50 dark:bg-emerald-500/10 text-emerald-800 dark:text-emerald-400'
                      : 'bg-red-50 dark:bg-red-500/10 text-red-700 dark:text-red-400'
                  }`}
                >
                  <span className="text-sm font-extrabold">{change >= 0 ? 'Resto' : 'Mancano'}</span>
                  <span className="text-2xl font-extrabold">{formatCurrency(Math.abs(change))}</span>
                </div>
              )}
            </div>
          )}

          {problem && <p className="text-xs font-bold text-red-700 dark:text-red-400">{problem}</p>}

          <button
            type="button"
            disabled={!canPay}
            onClick={() => void pay()}
            className="w-full h-16 rounded-2xl bg-brand-600 hover:bg-brand-700 disabled:opacity-45 disabled:cursor-not-allowed text-white dark:text-night-950 text-xl font-extrabold"
          >
            {busy ? 'Registro...' : `Incassa ${formatCurrency(total)}`}
          </button>
          <p className="text-xs font-bold text-center text-slate-500 dark:text-night-400">
            {!paymentMethod
              ? 'Scegli come paga il cliente'
              : paymentMethod === 'contanti'
                ? 'In contanti non parte lo scontrino'
                : receiptsEnabled
                  ? 'Con la carta parte in automatico un solo scontrino'
                  : 'Questo negozio non emette scontrini'}
          </p>
        </div>
      </div>

      {picked && (
        <div className="fixed inset-0 z-50 bg-night-950/70 flex items-end sm:items-center justify-center p-4" onClick={() => onPick(null)}>
          <div role="dialog" aria-label={`Scegli la variante di ${picked.name}`} className={`${card} w-full max-w-md max-h-[80vh] overflow-y-auto p-5 space-y-4`} onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-extrabold text-slate-900 dark:text-white">{picked.name}</h3>
                <p className="text-xs font-bold text-slate-500 dark:text-night-400">Scegli colore e taglia · {formatCurrency(picked.salePrice)}</p>
              </div>
              <button type="button" aria-label="Chiudi" onClick={() => onPick(null)} className={stepButton}>
                <X size={16} weight="bold" />
              </button>
            </div>
            {picked.colors.map((color) => (
              <div key={color}>
                <p className="text-xs font-extrabold text-slate-500 dark:text-night-400 uppercase mb-1.5">{color}</p>
                <div className="flex flex-wrap gap-2">
                  {sortSizes(picked.sizes).map((size) => {
                    const key = variantKey(color, size);
                    const stock = picked.variants[key] || 0;
                    return (
                      <button
                        key={size}
                        type="button"
                        disabled={stock <= 0}
                        onClick={() => {
                          onAdd(picked, key);
                          onPick(null);
                        }}
                        className="min-w-[4rem] h-14 px-3 rounded-xl border border-slate-200 dark:border-night-700 text-slate-900 dark:text-white disabled:opacity-35 flex flex-col items-center justify-center"
                      >
                        <span className="text-sm font-extrabold">{size}</span>
                        <span className="text-[11px] font-semibold text-slate-500 dark:text-night-400">{stock} pz</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {done && (
        <div className="fixed inset-0 z-50 bg-night-950/70 flex items-center justify-center p-4">
          <div role="dialog" aria-label="Vendita completata" className={`${card} w-full max-w-sm p-7 text-center space-y-4`}>
            <CheckCircle size={52} weight="fill" className="mx-auto text-emerald-600 dark:text-emerald-400" />
            <h3 className="text-2xl font-extrabold text-slate-900 dark:text-white">Vendita completata</h3>
            <p className="text-sm font-bold text-slate-600 dark:text-night-300">
              {formatCurrency(done.total)} · {done.paymentMethod === 'carta' ? 'Carta' : 'Contanti'}
            </p>
            {done.change !== null && done.change > 0 && (
              <p className="text-3xl font-extrabold text-emerald-700 dark:text-emerald-400">Resto {formatCurrency(done.change)}</p>
            )}
            {done.receipt && (
              <p className="text-sm font-semibold text-slate-500 dark:text-night-400">
                Scontrino in emissione: l'esito compare in "Storico vendite".
              </p>
            )}
            <button type="button" onClick={() => setDone(null)} className="w-full min-h-[3.25rem] rounded-xl bg-night-950 dark:bg-night-100 text-white dark:text-night-950 text-base font-extrabold">
              Nuovo cliente
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
