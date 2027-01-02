import React, { useState } from 'react';
import { Money, CreditCard, Receipt, ArrowUUpLeft, Warning } from '@phosphor-icons/react';
import { formatCurrency, formatDate } from '../constants';
import { Sale } from '../types';

interface SalesLogProps {
  sales: Sale[];
  isAdmin: boolean;
  onCancelSale: (sale: Sale) => void;
  onEmitReceipt: (sale: Sale) => void;
  onMarkEmitted: (sale: Sale, numeroDocumento: string) => void;
  receiptsEnabled: boolean;
}

const STALE_PENDING_MS = 3 * 60 * 1000;

type ReceiptView = 'not-required' | 'emitted' | 'pending' | 'failed' | 'unknown';

function receiptView(sale: Sale): ReceiptView {
  if (sale.paymentMethod !== 'carta') return 'not-required';
  if (sale.receiptStatus === 'emitted') return 'emitted';
  if (sale.receiptStatus === 'failed') return 'failed';
  if (sale.receiptStatus === 'pending') {
    const since = new Date(sale.receiptUpdatedAt || sale.createdAt).getTime();
    return Date.now() - since > STALE_PENDING_MS ? 'failed' : 'pending';
  }
  return 'unknown';
}

/** Scontrini da controllare: un carrello conta una volta sola. */
export function missingReceiptCount(sales: Sale[], receiptsEnabled: boolean): number {
  const failed = sales.filter((s) => (receiptsEnabled || s.receiptStatus) && receiptView(s) === 'failed');
  return new Set(failed.map((s) => s.orderId || s.id)).size;
}

export default function SalesLog({ sales, isAdmin, onCancelSale, onEmitReceipt, onMarkEmitted, receiptsEnabled }: SalesLogProps) {
  // Negozio con scontrini spenti: le vendite senza stato non richiedono lo scontrino.
  const viewOf = (sale: Sale): ReceiptView =>
    !receiptsEnabled && !sale.receiptStatus ? 'not-required' : receiptView(sale);
  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);
  const [confirmReceiptId, setConfirmReceiptId] = useState<string | null>(null);
  const [markId, setMarkId] = useState<string | null>(null);
  const [markNumber, setMarkNumber] = useState('');

  const missingReceipts = missingReceiptCount(sales, receiptsEnabled);
  const orderSize = (sale: Sale) => (sale.orderId ? sales.filter((s) => s.orderId === sale.orderId).length : 1);

  return (
    <div>
      <h3 className="text-base font-extrabold text-slate-900 dark:text-white tracking-tight mb-4">Storico vendite</h3>

      {missingReceipts > 0 && (
        <div className="mb-4 bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-900/40 text-red-700 dark:text-red-400 text-sm font-semibold px-4 py-3 rounded-xl flex items-start gap-2.5">
          <Warning size={18} className="shrink-0 mt-0.5" />
          <span>
            {missingReceipts} vendit{missingReceipts === 1 ? 'a' : 'e'} a carta senza esito dello scontrino. Prima controlla
            su Billy: se lo scontrino esiste già usa "Già emesso", altrimenti "Riprova". Non riprovare a occhi chiusi: si
            rischia un doppio scontrino fiscale.
          </span>
        </div>
      )}

      <div className="bg-white dark:bg-night-900 border border-slate-200/80 dark:border-night-800 rounded-2xl overflow-hidden shadow-softer">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50/80 dark:bg-night-800/40">
              <tr>
                <th className="text-left px-4 py-3.5 font-bold text-slate-500 dark:text-night-400 text-xs uppercase tracking-wide">
                  Prodotto
                </th>
                <th className="text-right px-4 py-3.5 font-bold text-slate-500 dark:text-night-400 text-xs uppercase tracking-wide">
                  Q.tà
                </th>
                <th className="text-left px-4 py-3.5 font-bold text-slate-500 dark:text-night-400 text-xs uppercase tracking-wide">
                  Pagamento
                </th>
                <th className="text-right px-4 py-3.5 font-bold text-slate-500 dark:text-night-400 text-xs uppercase tracking-wide">
                  Totale
                </th>
                <th className="text-left px-4 py-3.5 font-bold text-slate-500 dark:text-night-400 text-xs uppercase tracking-wide">
                  Venditore
                </th>
                <th className="text-left px-4 py-3.5 font-bold text-slate-500 dark:text-night-400 text-xs uppercase tracking-wide">
                  Data
                </th>
                <th className="text-left px-4 py-3.5 font-bold text-slate-500 dark:text-night-400 text-xs uppercase tracking-wide">
                  Scontrino
                </th>
                <th className="text-right px-4 py-3.5 font-bold text-slate-500 dark:text-night-400 text-xs uppercase tracking-wide">
                  Azioni
                </th>
              </tr>
            </thead>
            <tbody>
              {sales.map((sale) => (
                <tr
                  key={sale.id}
                  className="border-t border-slate-100 dark:border-night-800 hover:bg-slate-50/60 dark:hover:bg-night-800/40 transition-colors"
                >
                  <td className="px-4 py-3 font-bold text-slate-900 dark:text-white">
                    {sale.productName}
                    {sale.variantKey && (
                      <span className="text-slate-400 dark:text-night-500 font-medium"> · {sale.variantKey.replace('-', ' / ')}</span>
                    )}
                    {orderSize(sale) > 1 && (
                      <span className="block text-[11px] font-semibold text-slate-400 dark:text-night-500">
                        Carrello con {orderSize(sale)} righe · un solo scontrino
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right font-extrabold text-slate-700 dark:text-night-200">{sale.quantity}</td>
                  <td className="px-4 py-3">
                    <span
                      className={`inline-flex items-center gap-1.5 font-bold px-2.5 py-1 rounded-full text-xs ${
                        sale.paymentMethod === 'contanti'
                          ? 'text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-500/10'
                          : 'text-sky-700 dark:text-sky-400 bg-sky-50 dark:bg-sky-500/10'
                      }`}
                    >
                      {sale.paymentMethod === 'contanti' ? <Money size={12} /> : <CreditCard size={12} />}
                      {sale.paymentMethod === 'contanti' ? 'Contanti' : 'Carta'}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right font-extrabold text-slate-900 dark:text-white">
                    {formatCurrency(sale.totalPrice)}
                  </td>
                  <td className="px-4 py-3 text-slate-500 dark:text-night-400 font-medium">{sale.userName}</td>
                  <td className="px-4 py-3 text-slate-400 dark:text-night-500 font-medium">{formatDate(sale.createdAt)}</td>
                  <td className="px-4 py-3">
                    {(() => {
                      const view = viewOf(sale);
                      const badge = 'inline-flex items-center gap-1.5 font-bold px-2.5 py-1 rounded-full text-xs whitespace-nowrap';
                      if (view === 'not-required') return <span className="text-slate-300 dark:text-night-600">—</span>;
                      if (view === 'emitted')
                        return (
                          <span
                            className={`${badge} ${
                              sale.receiptTest
                                ? 'text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-500/10'
                                : 'text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-500/10'
                            }`}
                            title={sale.receiptNumber ? `Documento ${sale.receiptNumber}` : undefined}
                          >
                            {sale.receiptTest ? 'Emesso (TEST)' : 'Emesso'}
                            {sale.receiptNumber ? ` · ${sale.receiptNumber}` : ''}
                          </span>
                        );
                      if (view === 'pending')
                        return <span className={`${badge} text-sky-700 dark:text-sky-400 bg-sky-50 dark:bg-sky-500/10`}>In corso...</span>;

                      const failed = view === 'failed';
                      const canAct = failed || isAdmin;
                      return (
                        <div className="flex flex-col items-start gap-1">
                          <span
                            className={`${badge} ${
                              failed
                                ? 'text-red-700 dark:text-red-400 bg-red-50 dark:bg-red-500/10'
                                : 'text-slate-500 dark:text-night-400 bg-slate-100 dark:bg-night-800'
                            }`}
                            title={sale.receiptError || undefined}
                          >
                            {failed ? 'Non emesso' : 'Non verificato'}
                          </span>
                          {failed && (
                            <span className="text-[11px] text-red-500 dark:text-red-400 font-medium max-w-[200px] leading-tight">
                              {sale.receiptError || 'Esito non confermato: controlla su Billy se lo scontrino esiste prima di riprovare.'}
                            </span>
                          )}
                          {isAdmin &&
                            confirmReceiptId !== sale.id &&
                            (markId === sale.id ? (
                              <div className="flex flex-col gap-1">
                                <input
                                  value={markNumber}
                                  onChange={(e) => setMarkNumber(e.target.value)}
                                  placeholder="N. documento (facoltativo)"
                                  className="text-xs px-2 py-1 rounded-lg border border-slate-200 dark:border-night-700 bg-white dark:bg-night-800 text-slate-800 dark:text-night-100 w-44"
                                />
                                <div className="flex gap-2">
                                  <button
                                    onClick={() => {
                                      onMarkEmitted(sale, markNumber);
                                      setMarkId(null);
                                      setMarkNumber('');
                                    }}
                                    className="text-xs font-bold text-emerald-600 dark:text-emerald-400 hover:underline whitespace-nowrap"
                                  >
                                    Conferma: è già emesso
                                  </button>
                                  <button
                                    onClick={() => {
                                      setMarkId(null);
                                      setMarkNumber('');
                                    }}
                                    className="text-xs font-bold text-slate-400 dark:text-night-500 hover:underline"
                                  >
                                    Annulla
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <button
                                onClick={() => setMarkId(sale.id)}
                                className="text-xs font-bold text-emerald-600 dark:text-emerald-400 hover:underline"
                              >
                                Già emesso
                              </button>
                            ))}
                          {canAct &&
                            (confirmReceiptId === sale.id ? (
                              <div className="flex flex-col gap-1">
                                <span className="text-[11px] font-semibold text-slate-500 dark:text-night-400 max-w-[200px] leading-tight">
                                  Emette uno scontrino fiscale reale
                                  {orderSize(sale) > 1 ? ' per tutto il carrello' : ''}. Controlla prima su Billy che non esista già.
                                </span>
                                <div className="flex gap-2">
                                  <button
                                    onClick={() => {
                                      onEmitReceipt(sale);
                                      setConfirmReceiptId(null);
                                    }}
                                    className="text-xs font-bold text-red-600 dark:text-red-400 hover:underline whitespace-nowrap"
                                  >
                                    Conferma
                                  </button>
                                  <button
                                    onClick={() => setConfirmReceiptId(null)}
                                    className="text-xs font-bold text-slate-400 dark:text-night-500 hover:underline"
                                  >
                                    Annulla
                                  </button>
                                </div>
                              </div>
                            ) : markId === sale.id ? null : (
                              <button
                                onClick={() => setConfirmReceiptId(sale.id)}
                                className="text-xs font-bold text-brand-600 dark:text-brand-400 hover:underline"
                              >
                                {failed ? 'Riprova' : 'Emetti scontrino'}
                              </button>
                            ))}
                        </div>
                      );
                    })()}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-1">
                      {confirmCancelId === sale.id ? (
                        <>
                          <button
                            onClick={() => {
                              onCancelSale(sale);
                              setConfirmCancelId(null);
                            }}
                            className="text-xs font-bold text-red-600 dark:text-red-400 px-2 hover:underline whitespace-nowrap"
                          >
                            Conferma storno
                          </button>
                          <button
                            onClick={() => setConfirmCancelId(null)}
                            className="text-xs font-bold text-slate-400 dark:text-night-500 px-2 hover:underline"
                          >
                            Annulla
                          </button>
                        </>
                      ) : (
                        <button
                          onClick={() => setConfirmCancelId(sale.id)}
                          className="p-2 text-slate-400 dark:text-night-500 hover:text-amber-600 dark:hover:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-500/10 rounded-lg transition-colors"
                          title="Storna vendita"
                        >
                          <ArrowUUpLeft size={15} />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {sales.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-4 py-16 text-center">
                    <div className="flex flex-col items-center gap-2 text-slate-300 dark:text-night-700">
                      <Receipt size={32} />
                      <p className="text-sm text-slate-400 dark:text-night-500 font-semibold">Nessuna vendita registrata.</p>
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
